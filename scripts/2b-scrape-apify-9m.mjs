#!/usr/bin/env node
/**
 * 2b-scrape-apify-9m.mjs
 * Pulls chronological newest-first Google Maps reviews over a unified 9-month (270-day)
 * window across:
 *   - All 67 reviewed Spinny retail hubs (brand = "spinny")
 *   - Discovered Cars24 retail hubs (brand = "cars24")
 *   - Discovered CarDekho Gaadi stores (brand = "cardekho")
 *
 * Privacy: Sets personalData=false on Apify AND strips all reviewer-identifying metadata
 * immediately upon ingestion. Zero reviewer names, user IDs, profile URLs, or avatars stored.
 *
 * Budget-safe & Resumable:
 *   - Uses concurrency <= 3 (well within 5 concurrent run limit)
 *   - Checkpoints every chunk to data/snapshots/.checkpoint-apify-9m-<brand>-YYYY-MM-DD.json
 *   - Checks Apify credit balance after each chunk and stops cleanly if remaining < MIN_BUDGET_USD
 *
 * Usage:
 *   node --env-file=.env scripts/2b-scrape-apify-9m.mjs --brand spinny --max-reviews 90
 *   node --env-file=.env scripts/2b-scrape-apify-9m.mjs --brand peers --max-reviews 60
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const BRAND_MODE = getArg('--brand', 'spinny'); // 'spinny' | 'peers' | 'cars24' | 'cardekho'
const MAX_REVIEWS = Number(getArg('--max-reviews', BRAND_MODE === 'spinny' ? '90' : '60'));
const WINDOW_DAYS = Number(getArg('--days', '270'));
const CHUNK_SIZE = Number(getArg('--chunk-size', '18'));
const CONCURRENCY = Number(getArg('--concurrency', '3'));
const MIN_BUDGET_USD = Number(getArg('--min-budget', '0.20'));
const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);

const cutoffDateObj = new Date(Date.parse(`${SNAPSHOT_DATE}T00:00:00Z`) - WINDOW_DAYS * 24 * 60 * 60 * 1000);
const CUTOFF_DATE = cutoffDateObj.toISOString().slice(0, 10);

function getApifyToken() {
  const raw = (process.env.APIFY_TOKENS || process.env.APIFY_TOKEN || '').trim().replace(/^["']|["']$/g, '');
  return raw.split(',').map((s) => s.trim()).filter(Boolean)[0] || null;
}

async function getTokenBudget(token) {
  const res = await fetch(`https://api.apify.com/v2/users/me/limits?token=${encodeURIComponent(token)}`);
  if (!res.ok) return { remaining: 0, used: 0, max: 0 };
  const d = await res.json();
  const max = d.data?.limits?.maxMonthlyUsageUsd ?? 0;
  const used = d.data?.current?.monthlyUsageUsd ?? 0;
  return { max, used, remaining: max - used };
}

function cleanCidUrl(uri, placeId, fallbackUrl) {
  const m = String(uri || '').match(/[?&]cid=(\d+)/i);
  if (m) return `https://maps.google.com/?cid=${m[1]}`;
  if (placeId) return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
  return fallbackUrl;
}

function makeReviewHash(hubCode, publishTime, rating, text) {
  const h = crypto.createHash('sha256');
  h.update(`${hubCode}|${publishTime || ''}|${rating ?? ''}|${(text || '').slice(0, 120)}`);
  return h.digest('hex').slice(0, 16);
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeReview(r, fallbackHubCode, fallbackBrand) {
  const hubCode = String(r.userData?.hub_code || fallbackHubCode || '').trim().toUpperCase();
  const brand = String(r.userData?.brand || fallbackBrand || 'spinny').toLowerCase();
  const publishedAt = r.publishedAtDate || r.publishAt || null;
  const rating = typeof r.stars === 'number' ? r.stars : (typeof r.rating === 'number' ? r.rating : null);
  const text = cleanText(r.textTranslated || r.text || '');
  return {
    review_hash: makeReviewHash(hubCode, publishedAt, rating, text),
    hub_code: hubCode,
    brand,
    place_id: r.placeId || null,
    rating,
    published_at: publishedAt,
    text,
    language: r.originalLanguage || r.translatedLanguage || null,
    has_owner_response: Boolean(r.responseFromOwnerText && String(r.responseFromOwnerText).trim().length > 0),
    source: `apify_${WINDOW_DAYS}d_newest`,
  };
}

async function runApifyChunk(token, chunk, chunkIdx, totalChunks) {
  const startUrls = chunk.map((h) => ({
    url: cleanCidUrl(h.google_maps_uri, h.place_id, h.google_maps_url),
    userData: { hub_code: h.hub_code, brand: h.brand },
  }));

  const input = {
    startUrls,
    maxReviews: MAX_REVIEWS,
    reviewsSort: 'newest',
    reviewsStartDate: CUTOFF_DATE,
    language: 'en',
    personalData: false,
  };

  const startRes = await fetch(
    `https://api.apify.com/v2/acts/compass~google-maps-reviews-scraper/runs?token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  if (!startRes.ok) {
    const errTxt = await startRes.text();
    throw new Error(`Apify start failed (HTTP ${startRes.status}): ${errTxt.slice(0, 220)}`);
  }
  const runData = (await startRes.json()).data;
  const runId = runData.id;
  const datasetId = runData.defaultDatasetId;
  console.log(`  [${BRAND_MODE} chunk ${chunkIdx + 1}/${totalChunks}] Started run ${runId} (${chunk.length} hubs)...`);

  const pollStart = Date.now();
  let status = runData.status;
  while (status === 'READY' || status === 'RUNNING') {
    if (Date.now() - pollStart > 14 * 60 * 1000) {
      throw new Error(`Chunk ${chunkIdx + 1} timed out after 14m (runId=${runId})`);
    }
    await new Promise((r) => setTimeout(r, 6000));
    const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`);
    if (!checkRes.ok) continue;
    const checkJson = await checkRes.json();
    status = checkJson.data?.status;
  }

  if (status !== 'SUCCEEDED') {
    throw new Error(`Chunk ${chunkIdx + 1} ended with status=${status} (runId=${runId})`);
  }

  const itemsRes = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?clean=true&format=json&token=${encodeURIComponent(token)}`
  );
  if (!itemsRes.ok) throw new Error(`Dataset fetch failed (HTTP ${itemsRes.status})`);
  const items = await itemsRes.json();

  const metaByPlaceId = new Map();
  const metaByCid = new Map();
  const getCid = (u) => (u ? String(u).match(/[?&]cid=(\d+)/i)?.[1] || null : null);
  for (const h of chunk) {
    if (h.place_id) metaByPlaceId.set(h.place_id, h);
    const cid = getCid(h.google_maps_uri) || getCid(h.google_maps_url);
    if (cid) metaByCid.set(cid, h);
  }

  const sanitized = [];
  for (const item of items) {
    if (item.error) continue;
    const itemCid = item.cid || getCid(item.url) || getCid(item.searchPageUrl);
    const matched = metaByPlaceId.get(item.placeId) || (itemCid ? metaByCid.get(String(itemCid)) : null);
    const clean = sanitizeReview(item, matched?.hub_code, matched?.brand);
    if (clean.hub_code && clean.rating != null) sanitized.push(clean);
  }

  console.log(`  [${BRAND_MODE} chunk ${chunkIdx + 1}/${totalChunks}] SUCCEEDED — ${chunk.length} hubs -> ${sanitized.length} newest ${WINDOW_DAYS}d reviews`);
  return { hubCodes: chunk.map((h) => h.hub_code), reviews: sanitized };
}

function loadTargets() {
  const targets = [];
  const seenPlaceIds = new Set();

  if (BRAND_MODE === 'spinny') {
    const hubs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'hubs-latest.json'), 'utf8')).hubs || [];
    const places = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'places-latest.json'), 'utf8')).hub_summaries || [];
    const placeByCode = new Map(places.map((p) => [p.hub_code, p]));
    for (const h of hubs) {
      const p = placeByCode.get(h.hub_code);
      if (!p?.place_id || !p.google_review_count || p.google_review_count <= 0) continue;
      if (seenPlaceIds.has(p.place_id)) continue;
      seenPlaceIds.add(p.place_id);
      targets.push({
        hub_code: h.hub_code,
        brand: 'spinny',
        place_id: p.place_id,
        google_maps_uri: p.google_maps_uri,
        google_maps_url: h.google_maps_url,
      });
    }
  } else {
    const peers = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'peers-latest.json'), 'utf8')).peers || {};
    const brands = BRAND_MODE === 'peers' ? ['cars24', 'truevalue', 'cardekho'] : [BRAND_MODE];
    for (const b of brands) {
      for (const h of peers[b] || []) {
        if (!h.place_id || seenPlaceIds.has(h.place_id)) continue;
        seenPlaceIds.add(h.place_id);
        targets.push({
          hub_code: h.hub_code,
          brand: b,
          place_id: h.place_id,
          google_maps_uri: h.google_maps_uri,
          google_maps_url: h.google_maps_uri,
        });
      }
    }
  }
  return targets;
}

async function main() {
  const token = getApifyToken();
  if (!token) {
    console.error('Error: APIFY_TOKENS required in .env');
    process.exit(1);
  }

  const initBudget = await getTokenBudget(token);
  console.log(`[2b-scrape-apify-9m] Mode=${BRAND_MODE} | Window=${WINDOW_DAYS}d (since ${CUTOFF_DATE}) | Cap=${MAX_REVIEWS}/hub`);
  console.log(`  Apify budget: $${initBudget.used.toFixed(2)} / $${initBudget.max.toFixed(2)} ($${initBudget.remaining.toFixed(2)} remaining)`);
  if (initBudget.remaining < MIN_BUDGET_USD) {
    console.error('Insufficient Apify credit.');
    process.exit(1);
  }

  const targets = loadTargets();
  const cpPath = path.join(SNAPSHOTS_DIR, `.checkpoint-apify-9m-${BRAND_MODE}-${SNAPSHOT_DATE}.json`);
  let checkpoint = { completed_hub_codes: [], reviews: [] };
  if (fs.existsSync(cpPath)) {
    try {
      checkpoint = JSON.parse(fs.readFileSync(cpPath, 'utf8'));
      console.log(`  Resuming from checkpoint: ${checkpoint.completed_hub_codes.length} hubs done, ${checkpoint.reviews.length} reviews.`);
    } catch {
      checkpoint = { completed_hub_codes: [], reviews: [] };
    }
  }

  const doneSet = new Set(checkpoint.completed_hub_codes);
  const todo = targets.filter((t) => !doneSet.has(t.hub_code));
  const chunks = [];
  for (let i = 0; i < todo.length; i += CHUNK_SIZE) chunks.push(todo.slice(i, i + CHUNK_SIZE));

  console.log(`  Pulling ${todo.length}/${targets.length} hubs across ${chunks.length} chunks (concurrency=${CONCURRENCY})...`);

  let cursor = 0;
  let stopForBudget = false;
  const saveCp = () => fs.writeFileSync(cpPath, JSON.stringify(checkpoint));

  async function worker() {
    while (cursor < chunks.length && !stopForBudget) {
      const idx = cursor++;
      const chunk = chunks[idx];
      try {
        const res = await runApifyChunk(token, chunk, idx, chunks.length);
        checkpoint.completed_hub_codes.push(...res.hubCodes);
        checkpoint.reviews.push(...res.reviews);
        saveCp();
      } catch (err) {
        console.warn(`  [warn] Chunk ${idx + 1} failed: ${err.message}`);
      }
      const b = await getTokenBudget(token);
      console.log(`  [budget] $${b.used.toFixed(2)} used / $${b.max.toFixed(2)} max ($${b.remaining.toFixed(2)} remaining)`);
      if (b.remaining < MIN_BUDGET_USD) {
        console.warn(`  [budget guard] Remaining ($${b.remaining.toFixed(2)}) < $${MIN_BUDGET_USD}. Stopping cleanly.`);
        stopForBudget = true;
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, chunks.length)) }, () => worker()));

  const seen = new Set();
  const deduped = [];
  for (const r of checkpoint.reviews) {
    if (!seen.has(r.review_hash)) {
      seen.add(r.review_hash);
      deduped.push(r);
    }
  }

  if (deduped.length === 0) {
    console.error('No reviews retrieved; refusing to overwrite existing output files.');
    process.exit(1);
  }

  const finalBudget = await getTokenBudget(token);
  const payload = {
    meta: {
      brand_mode: BRAND_MODE,
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: `Apify compass/google-maps-reviews-scraper (reviewsSort=newest, personalData=false, ${WINDOW_DAYS}d window)`,
      cutoff_date: CUTOFF_DATE,
      window_days: WINDOW_DAYS,
      max_reviews_per_hub: MAX_REVIEWS,
      target_hubs: targets.length,
      completed_hubs: new Set(checkpoint.completed_hub_codes).size,
      total_reviews: deduped.length,
      apify_usd_used_total: Number(finalBudget.used.toFixed(2)),
      apify_usd_remaining: Number(finalBudget.remaining.toFixed(2)),
      stopped_for_budget: stopForBudget,
    },
    reviews: deduped,
  };

  const outName = BRAND_MODE === 'spinny' ? 'reviews-spinny-9m' : `reviews-${BRAND_MODE}-9m`;
  const datedPath = path.join(SNAPSHOTS_DIR, `${outName}-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, `${outName}-latest.json`);
  fs.writeFileSync(datedPath, JSON.stringify(payload));
  fs.writeFileSync(latestPath, JSON.stringify(payload));

  if (!stopForBudget && payload.meta.completed_hubs >= targets.length && fs.existsSync(cpPath)) {
    fs.unlinkSync(cpPath);
  }

  console.log(`\nDone [${BRAND_MODE}]! Saved ${deduped.length} newest ${WINDOW_DAYS}d reviews across ${payload.meta.completed_hubs}/${targets.length} hubs.`);
  console.log(`  Apify budget: $${finalBudget.used.toFixed(2)} used | $${finalBudget.remaining.toFixed(2)} remaining`);
  console.log(`  Written to: ${latestPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
