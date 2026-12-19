#!/usr/bin/env node
/**
 * 1b-discover-peers.mjs
 * Discovers verified operational physical used-car retail hubs for direct peers across
 * Spinny's core metros using Google Places API (New):
 *   1. Cars24 Buy-Sell Hubs (C24-001..C24-025) — exact same mall/yard retail format as Spinny
 *   2. Maruti Suzuki True Value (MTV-001..MTV-015) — OEM physical showroom benchmark
 *   3. CarDekho TrustMark / Gaadi Stores (CDK-001..CDK-004) — remaining operational retail stores
 *
 * Writes: data/peers-latest.json and data/snapshots/peers-YYYY-MM-DD.json
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || '').trim().replace(/^["']|["']$/g, '');
if (!API_KEY) {
  console.error('Error: GOOGLE_PLACES_API_KEY required in .env');
  process.exit(1);
}

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);

const TARGET_METROS = [
  { metro: 'Delhi-NCR', cities: ['Delhi', 'Gurugram', 'Noida'] },
  { metro: 'Bengaluru', cities: ['Bengaluru'] },
  { metro: 'Mumbai', cities: ['Mumbai', 'Thane', 'Navi Mumbai'] },
  { metro: 'Hyderabad', cities: ['Hyderabad'] },
  { metro: 'Pune', cities: ['Pune'] },
  { metro: 'Chennai', cities: ['Chennai'] },
  { metro: 'Kolkata MMR', cities: ['Kolkata'] },
  { metro: 'Ahmedabad', cities: ['Ahmedabad'] },
  { metro: 'Jaipur', cities: ['Jaipur'] },
  { metro: 'Lucknow', cities: ['Lucknow'] },
  { metro: 'Kochi', cities: ['Kochi'] },
];

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.businessStatus',
].join(',');

function cleanCidUrl(uri, placeId) {
  const m = String(uri || '').match(/[?&]cid=(\d+)/i);
  if (m) return `https://maps.google.com/?cid=${m[1]}`;
  return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
}

async function searchPlaces(textQuery) {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery,
      maxResultCount: 15,
      languageCode: 'en',
      regionCode: 'IN',
    }),
  });
  if (!res.ok) return [];
  const j = await res.json();
  return (j.places || []).filter((p) => !p.businessStatus || p.businessStatus === 'OPERATIONAL');
}

async function discoverBrand({ brandKey, prefix, brandName, queries, filterFn, minReviews, maxPerMetro, maxTotal }) {
  const byPlaceId = new Map();
  for (const m of TARGET_METROS) {
    for (const city of m.cities) {
      for (const qPat of queries) {
        const places = await searchPlaces(qPat.replace('{city}', city));
        for (const p of places) {
          if (!p.id || byPlaceId.has(p.id)) continue;
          const displayName = String(p.displayName?.text || '').trim();
          const addr = String(p.formattedAddress || '').trim();
          if (!filterFn(displayName, addr)) continue;
          if ((p.userRatingCount || 0) < minReviews) continue;
          byPlaceId.set(p.id, {
            brand: brandKey,
            brand_name: brandName,
            place_id: p.id,
            name: displayName,
            metro: m.metro,
            city,
            address: addr,
            lat: p.location?.latitude ?? null,
            lng: p.location?.longitude ?? null,
            google_rating: typeof p.rating === 'number' ? p.rating : null,
            google_review_count: p.userRatingCount || 0,
            google_maps_uri: cleanCidUrl(p.googleMapsUri, p.id),
          });
        }
      }
    }
  }

  const byMetro = new Map();
  for (const item of byPlaceId.values()) {
    if (!byMetro.has(item.metro)) byMetro.set(item.metro, []);
    byMetro.get(item.metro).push(item);
  }
  const selected = [];
  for (const list of byMetro.values()) {
    list.sort((a, b) => b.google_review_count - a.google_review_count);
    selected.push(...list.slice(0, maxPerMetro));
  }
  selected.sort((a, b) => b.google_review_count - a.google_review_count);
  const finalList = selected.slice(0, maxTotal).map((item, i) => ({
    hub_code: `${prefix}-${String(i + 1).padStart(3, '0')}`,
    ...item,
  }));

  console.log(`[1b-discover-peers] ${brandName}: ${byPlaceId.size} operational found -> selected ${finalList.length} across ${new Set(finalList.map((x) => x.metro)).size} metros.`);
  return { discovered_total: byPlaceId.size, hubs: finalList };
}

async function main() {
  // 1. Cars24 Buy+Sell Retail Hubs (strictly matching retail hub format, excluding sell-only kiosks & corporate HQ)
  const cars24 = await discoverBrand({
    brandKey: 'cars24',
    prefix: 'C24',
    brandName: 'Cars24 Retail Hubs',
    queries: ['Cars24 Buy Sell Finance Used Cars {city}'],
    filterFn: (name, addr) =>
      /cars24/i.test(name) &&
      /\bbuy\b/i.test(name) &&
      !/corporate|head\s*office|fourdoor|bikes24|service\s*center/i.test(`${name} ${addr}`),
    minReviews: 100,
    maxPerMetro: 3,
    maxTotal: 25,
  });

  // 2. Maruti Suzuki True Value Showrooms (OEM physical retail showroom benchmark across same metros)
  const truevalue = await discoverBrand({
    brandKey: 'truevalue',
    prefix: 'MTV',
    brandName: 'Maruti True Value',
    queries: ['Maruti Suzuki True Value {city}'],
    filterFn: (name) => /true\s*value/i.test(name) && !/service|workshop|bodyshop|arena\s+service/i.test(name),
    minReviews: 150,
    maxPerMetro: 2,
    maxTotal: 15,
  });

  // 3. CarDekho TrustMark / Gaadi Operational Retail Stores (all active branded retail locations; excludes corporate HQ)
  const cardekho = await discoverBrand({
    brandKey: 'cardekho',
    prefix: 'CDK',
    brandName: 'CarDekho Retail Stores',
    queries: ['CarDekho TrustMark {city}', 'CarDekho Gaadi Store {city}', 'CarDekho {city}'],
    filterFn: (name, addr) =>
      /cardekho|car dekho/i.test(name) &&
      !/girnar|head\s*office|corporate|m3m\s*ifc|bikedekho|rupyy|insurance|software|pvt\s*ltd|private\s*limited|hitec\s*city/i.test(`${name} ${addr}`),
    minReviews: 5,
    maxPerMetro: 4,
    maxTotal: 15,
  });

  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Google Places API (New) — places:searchText across Spinny core metros',
      counts: {
        cars24: { discovered: cars24.discovered_total, selected: cars24.hubs.length },
        truevalue: { discovered: truevalue.discovered_total, selected: truevalue.hubs.length },
        cardekho: { discovered: cardekho.discovered_total, selected: cardekho.hubs.length },
      },
    },
    peers: {
      cars24: cars24.hubs,
      truevalue: truevalue.hubs,
      cardekho: cardekho.hubs,
    },
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `peers-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, 'peers-latest.json');
  fs.writeFileSync(datedPath, JSON.stringify(payload, null, 2));
  fs.writeFileSync(latestPath, JSON.stringify(payload, null, 2));

  for (const [k, list] of Object.entries(payload.peers)) {
    console.log(`\n${k.toUpperCase()} (${list.length}):`);
    list.slice(0, 6).forEach((h) => console.log(`  ${h.hub_code} | ${h.name} (${h.metro}) | ${h.google_rating}★ (${h.google_review_count})`));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
