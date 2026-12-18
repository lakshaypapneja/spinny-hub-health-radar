#!/usr/bin/env node
/**
 * 1-scrape-hubs.mjs
 * Pulls all active Spinny retail hubs (Car Hubs, Spinny Parks, Mini Parks) across India
 * directly from Spinny's official hub directory page (window.__INITIAL_STATE__.hubPage.data.hubsDetailList),
 * cross-checked against https://www.spinny.com/car-hub-locations-sitemap.xml.
 *
 * Also expands shortened maps.app.goo.gl links to canonical Google Maps URLs so downstream
 * Places API and Apify scripts match the exact official Google Business Profile.
 *
 * Saves dated snapshot to data/snapshots/hubs-YYYY-MM-DD.json and data/hubs-latest.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const SEED_HUB_PAGE = 'https://www.spinny.com/car-hub-locations/bangalore/blr-spinny-park-yelahanka/';
const SITEMAP_URL = 'https://www.spinny.com/car-hub-locations-sitemap.xml';

const CITY_DISPLAY_NORMALIZE = {
  bangalore: 'Bengaluru',
  gurgaon: 'Gurugram',
  trivandrum: 'Thiruvananthapuram',
  mysore: 'Mysuru',
  mangalore: 'Mangaluru',
  vizag: 'Visakhapatnam',
};

const METRO_GROUP = {
  Delhi: 'Delhi-NCR',
  Gurugram: 'Delhi-NCR',
  Noida: 'Delhi-NCR',
  'Greater Noida': 'Delhi-NCR',
  Ghaziabad: 'Delhi-NCR',
  Faridabad: 'Delhi-NCR',
  Sonipat: 'Delhi-NCR',
  Kolkata: 'Kolkata MMR',
  Howrah: 'Kolkata MMR',
  Chandigarh: 'Chandigarh Tricity',
  Mohali: 'Chandigarh Tricity',
};

function cleanCity(name) {
  const raw = String(name || '').trim();
  return CITY_DISPLAY_NORMALIZE[raw.toLowerCase()] || raw || 'Unknown';
}

function deriveFormat(hub) {
  const slug = String(hub.name || '').toLowerCase();
  const display = String(hub.display_name || '').toLowerCase();
  const locType = String(hub.location_type || '').toLowerCase();
  if (/mini/.test(slug) || /mini/.test(display)) return 'Mini Park / Hub';
  if (locType === 'park' || /\bspinny park\b/.test(display)) return 'Spinny Park';
  return 'Car Hub';
}

async function resolveShortMapsUrl(url) {
  if (!url) return null;
  if (!/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return url;
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(12000),
    });
    return res.url || url;
  } catch {
    return url;
  }
}

async function main() {
  console.log('[1-scrape-hubs] Fetching Spinny official hub registry & sitemap...');
  const [pageRes, smRes] = await Promise.all([
    fetch(SEED_HUB_PAGE, { headers: { 'User-Agent': 'Mozilla/5.0' } }),
    fetch(SITEMAP_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } }),
  ]);

  if (!pageRes.ok) throw new Error(`Failed to fetch seed hub page: HTTP ${pageRes.status}`);
  const html = await pageRes.text();
  const smXml = smRes.ok ? await smRes.text() : '';
  const sitemapUrls = [...smXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  const sitemapBySlug = new Map();
  for (const u of sitemapUrls) {
    const parts = u.replace(/\/+$/, '').split('/');
    sitemapBySlug.set(parts[parts.length - 1], u);
  }

  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  const initScriptObj = scripts.find((m) => m[1].includes('window.__INITIAL_STATE__'));
  if (!initScriptObj) throw new Error('window.__INITIAL_STATE__ not found on Spinny hub page');

  const ctx = { window: {} };
  vm.runInNewContext(initScriptObj[1], ctx);
  const rawList = ctx.window.__INITIAL_STATE__?.hubPage?.data?.hubsDetailList || [];
  if (!rawList.length) throw new Error('hubPage.data.hubsDetailList is empty');

  console.log(`[1-scrape-hubs] Found ${rawList.length} hubs in official registry (sitemap has ${sitemapUrls.length}). Expanding short Google Maps links...`);

  const hubs = [];
  for (let i = 0; i < rawList.length; i += 8) {
    const slice = rawList.slice(i, i + 8);
    const expanded = await Promise.all(
      slice.map(async (h) => {
        const city = cleanCity(h.city?.display_name || h.locality?.city?.display_name || h.city?.name);
        const state = String(h.locality?.city?.state || 'Unknown').trim();
        const metro = METRO_GROUP[city] || city;
        const format = deriveFormat(h);
        const rawMapsUrl = h.google_maps_link || null;
        const resolvedMapsUrl = await resolveShortMapsUrl(rawMapsUrl);
        return {
          hub_code: `SPN-${String(h.id).padStart(3, '0')}`,
          spinny_id: h.id,
          slug: h.name,
          name: String(h.display_name || h.name).trim(),
          short_name: String(h.short_name || '').trim() || null,
          city,
          metro,
          state,
          locality: String(h.locality?.display_name || '').trim() || null,
          address: String(h.address || '').trim().replace(/\s+/g, ' '),
          lat: typeof h.lat === 'number' ? h.lat : null,
          lng: typeof h.lng === 'number' ? h.lng : null,
          location_type: h.location_type || null,
          hub_format: format,
          hub_type: h.hub_type || 'assured',
          inventory_count: typeof h.inventory_count === 'number' ? h.inventory_count : 0,
          active: h.active === 1 || h.active === true,
          allow_home_testdrive: Boolean(h.allow_home_testdrive),
          allow_showroom_testdrive: Boolean(h.allow_showroom_testdrive),
          allow_home_delivery: Boolean(h.allow_home_delivery),
          opening_time: h.opening_time || null,
          closing_time: h.closing_time || null,
          spinny_url: sitemapBySlug.get(h.name) || null,
          google_maps_short_url: rawMapsUrl,
          google_maps_url: resolvedMapsUrl,
        };
      })
    );
    hubs.push(...expanded);
  }

  hubs.sort((a, b) => b.inventory_count - a.inventory_count || a.name.localeCompare(b.name));

  const formatCounts = {};
  let totalInventory = 0;
  for (const h of hubs) {
    formatCounts[h.hub_format] = (formatCounts[h.hub_format] || 0) + 1;
    totalInventory += h.inventory_count;
  }

  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Spinny official hub directory (hubPage.data.hubsDetailList) + car-hub-locations-sitemap.xml',
      total_hubs: hubs.length,
      sitemap_urls: sitemapUrls.length,
      distinct_cities: new Set(hubs.map((h) => h.city)).size,
      distinct_metros: new Set(hubs.map((h) => h.metro)).size,
      distinct_states: new Set(hubs.map((h) => h.state)).size,
      total_live_inventory: totalInventory,
      format_counts: formatCounts,
    },
    hubs,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `hubs-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, 'hubs-latest.json');
  fs.writeFileSync(datedPath, JSON.stringify(payload, null, 2));
  fs.writeFileSync(latestPath, JSON.stringify(payload, null, 2));

  console.log(`\nDone! Saved ${hubs.length} active Spinny hubs across ${payload.meta.distinct_cities} cities (${payload.meta.distinct_metros} metros, ${payload.meta.distinct_states} states):`);
  console.log(`  - Formats:`, formatCounts);
  console.log(`  - Total live car inventory: ${totalInventory.toLocaleString()}`);
  console.log(`  - Written to: ${latestPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
