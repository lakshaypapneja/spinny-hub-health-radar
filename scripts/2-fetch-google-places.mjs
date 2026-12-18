#!/usr/bin/env node
/**
 * 2-fetch-google-places.mjs
 * Resolves every active Spinny retail hub in data/hubs-latest.json against the
 * Google Places API (New) to capture:
 *   - Canonical Google Place ID
 *   - Verified Google Maps Place URI
 *   - Live lifetime Google rating & total review count
 *   - Baseline anonymized sampled reviews (author metadata stripped immediately)
 *
 * Saves dated snapshot to data/snapshots/places-YYYY-MM-DD.json and data/places-latest.json.
 *
 * Usage:
 *   node --env-file=.env scripts/2-fetch-google-places.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim().replace(/^["']|["']$/g, '');
if (!API_KEY) {
  console.error('Error: GOOGLE_PLACES_API_KEY is required in .env');
  process.exit(1);
}

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const CONCURRENCY = Number(process.env.GOOGLE_CONCURRENCY || 8);
const SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.businessStatus',
  'places.reviews',
].join(',');

function makeReviewHash(hubCode, publishTime, rating, text) {
  const h = crypto.createHash('sha256');
  h.update(`${hubCode}|${publishTime || ''}|${rating ?? ''}|${(text || '').slice(0, 120)}`);
  return h.digest('hex').slice(0, 16);
}

// Strip all reviewer-identifying metadata immediately upon ingestion
function sanitizeReview(r, hubCode, placeId) {
  const text = (r.text?.text || r.originalText?.text || '').trim();
  const publishedAt = r.publishTime || null;
  const rating = typeof r.rating === 'number' ? r.rating : null;
  return {
    review_hash: makeReviewHash(hubCode, publishedAt, rating, text),
    hub_code: hubCode,
    place_id: placeId,
    rating,
    published_at: publishedAt,
    text,
    language: r.originalText?.languageCode || r.text?.languageCode || null,
    source: 'google_places_sample',
  };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => typeof v !== 'number')) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function searchPlaces(textQuery, lat, lng, radiusMeters = 2000, retries = 3) {
  const body = {
    textQuery,
    maxResultCount: 5,
    languageCode: 'en',
  };
  if (lat != null && lng != null) {
    body.locationBias = {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: radiusMeters,
      },
    };
  }
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': API_KEY,
          'X-Goog-FieldMask': SEARCH_FIELD_MASK,
        },
        body: JSON.stringify(body),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const txt = await res.text();
        return { ok: false, status: res.status, error: txt.slice(0, 200) };
      }
      const json = await res.json();
      return { ok: true, places: json.places || [] };
    } catch (err) {
      if (attempt === retries) return { ok: false, error: err.message };
      await new Promise((r) => setTimeout(r, 500 * attempt * attempt));
    }
  }
  return { ok: false, error: 'exhausted retries' };
}

function pickBestSpinnyPlace(places, hub) {
  const candidates = (places || []).filter((p) => {
    const name = String(p.displayName?.text || '').toLowerCase();
    return name.includes('spinny');
  });
  if (!candidates.length) return null;

  // Score by proximity + having reviews + operational status
  let best = null;
  let bestScore = -Infinity;
  for (const p of candidates) {
    const dist = haversineKm(hub.lat, hub.lng, p.location?.latitude, p.location?.longitude);
    const reviews = p.userRatingCount || 0;
    const isOperational = !p.businessStatus || p.businessStatus === 'OPERATIONAL';
    const nameLower = String(p.displayName?.text || '').toLowerCase();
    const isSellOnly = /\bsell\s*store\b|\bsellright\b/.test(nameLower);
    let score = 0;
    if (dist != null) {
      if (dist <= 0.5) score += 60;
      else if (dist <= 2.0) score += 45;
      else if (dist <= 5.0) score += 25;
      else if (dist <= 15.0) score += 5;
      else score -= 40;
    }
    score += Math.min(30, Math.log10(reviews + 1) * 10);
    if (isSellOnly) score -= 35;
    if (!isOperational) score -= 25;
    if (score > bestScore) {
      bestScore = score;
      best = { place: p, distance_km: dist != null ? Number(dist.toFixed(2)) : null };
    }
  }
  return best;
}

async function resolveHub(hub) {
  // Try up to 3 progressively broader queries
  const queries = [
    { q: `${hub.name} ${hub.city}`, r: 2000 },
    { q: `Spinny ${hub.locality || hub.short_name || ''} ${hub.city}`.replace(/\s+/g, ' ').trim(), r: 5000 },
    { q: `Spinny Car Hub ${hub.city}`, r: 12000 },
  ];

  // Also check if resolved Google Maps URL contains explicit place name in /maps/place/<Name>/
  if (hub.google_maps_url) {
    const m = hub.google_maps_url.match(/\/maps\/place\/([^/@]+)/);
    if (m) {
      const placeLabel = decodeURIComponent(m[1].replace(/\+/g, ' '));
      queries.unshift({ q: `${placeLabel} ${hub.city}`, r: 1500 });
    }
  }

  for (const { q, r } of queries) {
    const res = await searchPlaces(q, hub.lat, hub.lng, r);
    if (!res.ok) continue;
    const picked = pickBestSpinnyPlace(res.places, hub);
    if (picked) {
      return { ok: true, query_used: q, ...picked };
    }
  }
  return { ok: false, error: 'no_spinny_place_matched' };
}

async function main() {
  const hubsPath = path.join(DATA_DIR, 'hubs-latest.json');
  if (!fs.existsSync(hubsPath)) {
    console.error('Error: data/hubs-latest.json not found. Run scripts/1-scrape-hubs.mjs first.');
    process.exit(1);
  }
  const hubs = JSON.parse(fs.readFileSync(hubsPath, 'utf8')).hubs || [];
  console.log(`[2-fetch-google-places] Resolving ${hubs.length} Spinny hubs via Google Places API (New)...`);

  const summaries = [];
  const allReviews = [];
  const seenHashes = new Set();
  let idx = 0;
  let matched = 0;
  let missed = 0;

  async function worker() {
    while (idx < hubs.length) {
      const hub = hubs[idx++];
      const res = await resolveHub(hub);
      if (res.ok && res.place) {
        matched++;
        const p = res.place;
        const reviews = Array.isArray(p.reviews)
          ? p.reviews.map((r) => sanitizeReview(r, hub.hub_code, p.id))
          : [];
        for (const r of reviews) {
          if (!seenHashes.has(r.review_hash)) {
            seenHashes.add(r.review_hash);
            allReviews.push(r);
          }
        }
        summaries.push({
          hub_code: hub.hub_code,
          name: hub.name,
          city: hub.city,
          place_id: p.id,
          google_display_name: p.displayName?.text || null,
          google_formatted_address: p.formattedAddress || null,
          google_maps_uri: p.googleMapsUri || hub.google_maps_url || null,
          google_rating: typeof p.rating === 'number' ? p.rating : null,
          google_review_count: typeof p.userRatingCount === 'number' ? p.userRatingCount : 0,
          business_status: p.businessStatus || 'OPERATIONAL',
          match_distance_km: res.distance_km,
          query_used: res.query_used,
          sampled_review_count: reviews.length,
          fetched_at: new Date().toISOString(),
        });
      } else {
        missed++;
        console.warn(`  [MISS] ${hub.hub_code} ${hub.name} (${hub.city}): ${res.error}`);
        summaries.push({
          hub_code: hub.hub_code,
          name: hub.name,
          city: hub.city,
          place_id: null,
          google_display_name: null,
          google_formatted_address: null,
          google_maps_uri: hub.google_maps_url || null,
          google_rating: null,
          google_review_count: 0,
          business_status: 'UNMATCHED',
          match_distance_km: null,
          query_used: null,
          sampled_review_count: 0,
          fetched_at: new Date().toISOString(),
        });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, hubs.length) }, () => worker()));
  summaries.sort((a, b) => a.hub_code.localeCompare(b.hub_code));

  // Check for duplicate Place IDs mapped to different hubs
  const placeCounts = new Map();
  for (const s of summaries) {
    if (s.place_id) placeCounts.set(s.place_id, (placeCounts.get(s.place_id) || 0) + 1);
  }
  const dupPlaceIds = [...placeCounts.entries()].filter(([, c]) => c > 1);
  if (dupPlaceIds.length) {
    console.warn(`[warn] Duplicate place_ids detected (${dupPlaceIds.length}):`, dupPlaceIds);
  }

  const totalLifetimeReviews = summaries.reduce((acc, s) => acc + (s.google_review_count || 0), 0);
  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Google Places API (New) — places:searchText',
      hubs_total: summaries.length,
      hubs_matched: matched,
      hubs_missed: missed,
      duplicate_place_ids: dupPlaceIds.length,
      total_lifetime_reviews: totalLifetimeReviews,
      total_sampled_reviews: allReviews.length,
    },
    hub_summaries: summaries,
    reviews: allReviews,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `places-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, 'places-latest.json');
  fs.writeFileSync(datedPath, JSON.stringify(payload, null, 2));
  fs.writeFileSync(latestPath, JSON.stringify(payload, null, 2));

  console.log(`\nDone! Matched ${matched}/${summaries.length} hubs (${missed} missed, ${dupPlaceIds.length} duplicate place_ids).`);
  console.log(`  - Combined lifetime Google reviews: ${totalLifetimeReviews.toLocaleString()}`);
  console.log(`  - Baseline sampled reviews (anonymized): ${allReviews.length}`);
  console.log(`  - Written to: ${latestPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
