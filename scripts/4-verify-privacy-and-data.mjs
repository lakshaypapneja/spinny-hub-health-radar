#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Automated privacy & metric integrity audit across all Spinny Retail Hub CX Health Radar JSON outputs.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');

const FORBIDDEN_KEYS = new Set([
  'authorAttribution',
  'author_name',
  'reviewer_name',
  'reviewerName',
  'authorName',
  'reviewerId',
  'reviewerUrl',
  'profile_photo_url',
  'photoUri',
  'reviewerPhotoUrl',
  'contact_number',
  'store_manager_name',
  'store_manager_mobile',
]);

let violations = 0;

function scanObject(obj, file, keyPath = '') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (let i = 0; i < Math.min(obj.length, 50000); i++) {
      scanObject(obj[i], file, `${keyPath}[${i}]`);
    }
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.has(k)) {
      console.error(`  [FAIL] Forbidden key "${k}" found in ${file} at ${keyPath}.${k}`);
      violations++;
    }
    if (v && typeof v === 'object') {
      scanObject(v, file, `${keyPath}.${k}`);
    }
  }
}

function main() {
  console.log('[4-verify-privacy-and-data] Auditing Spinny Retail Hub CX Health Radar JSON outputs...');

  const filesToScan = ['hubs-latest.json', 'places-latest.json', 'reviews-apify-16hubs-latest.json', 'dashboard-data.json'];
  for (const f of filesToScan) {
    const full = path.join(DATA_DIR, f);
    if (!fs.existsSync(full)) {
      console.error(`  [FAIL] Missing ${f}`);
      process.exit(1);
    }
    scanObject(JSON.parse(fs.readFileSync(full, 'utf8')), f);
  }

  const dash = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dashboard-data.json'), 'utf8'));
  const zeroReviewHubs = dash.hubs.filter((h) => !h.review_count || h.review_count <= 0).length;
  const watchlistHighQuotes = dash.priority_watchlist.flatMap((h) => h.quotes || []).filter((q) => q.rating >= 4).length;
  const hubDrawerHighQuotes = dash.hubs.flatMap((h) => h.quotes || []).filter((q) => q.rating >= 4).length;
  const auditHighQuotes = dash.expansion_90d_audit.hubs.flatMap((h) => h.quotes || []).filter((q) => q.rating >= 4).length;
  const zeroLowStarWithTheme = dash.hubs.filter((h) => h.low_star_share === 0 && h.top_theme != null).length;
  const sumFormatHubs = dash.format_breakdown.reduce((a, f) => a + f.hub_count, 0);
  const sumMetroHubs = dash.metros.reduce((a, m) => a + m.hub_count, 0);
  const sumBandHubs = dash.kpis.critical_hubs + dash.kpis.watch_hubs + dash.kpis.healthy_hubs + dash.kpis.strong_hubs;

  const allQuotes = [
    ...dash.priority_watchlist.flatMap((h) => h.quotes || []),
    ...dash.hubs.flatMap((h) => h.quotes || []),
    ...dash.expansion_90d_audit.hubs.flatMap((h) => h.quotes || []),
  ];
  const rawHtmlQuotes = allQuotes.filter((q) => /<br\s*\/?>|<\/?[a-z]+>/i.test(q.text || '')).length;

  const checks = [
    ['official hubs = scored + excluded (68)', dash.meta.scored_hubs + dash.meta.excluded_zero_review_hubs === dash.meta.official_hubs_listed],
    ['scored_hubs == hubs.length (>= 65)', dash.meta.scored_hubs === dash.hubs.length && dash.hubs.length >= 65],
    ['Layer 1 Places sample >= 300 reviews', dash.meta.total_sampled_reviews >= 300],
    ['Layer 2 16-hub unbiased 90d audit >= 300 reviews', dash.expansion_90d_audit.meta.total_reviews >= 300],
    ['zero-review hubs excluded from scoring', zeroReviewHubs === 0],
    ['format breakdown sums to scored_hubs', sumFormatHubs === dash.hubs.length],
    ['metro breakdown sums to scored_hubs', sumMetroHubs === dash.hubs.length],
    ['health band counts sum to scored_hubs', sumBandHubs === dash.hubs.length],
    ['priority watchlist has zero 4★/5★ quotes', watchlistHighQuotes === 0],
    ['hub drawers have zero 4★/5★ quotes', hubDrawerHighQuotes === 0],
    ['16-hub 90d audit has zero 4★/5★ quotes', auditHighQuotes === 0],
    ['zero raw HTML / <br> tags in quotes', rawHtmlQuotes === 0],
    ['zero 1-2★ share hubs hide top_theme', zeroLowStarWithTheme === 0],
    ['themes == 8', dash.themes.length === 8],
    ['snapshot_date valid YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(dash.meta.snapshot_date)],
    ['zero privacy / PII violations', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log('\nAll 15 Spinny Hub Health Radar privacy & integrity checks passed.');
}

main();
