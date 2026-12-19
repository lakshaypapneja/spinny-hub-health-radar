#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits the unified Spinny + Peers 9-month dataset and pre-rendered HTML for:
 *   - Zero reviewer PII anywhere in /data
 *   - Exact metric reconciliation (zero hero/body contradictions)
 *   - Zero 4★/5★ quotes in complaint panels and zero raw HTML/<br> tags
 *   - Pre-rendered HTML contains zero placeholder dashes in KPI cards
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
    for (let i = 0; i < Math.min(obj.length, 60000); i++) scanObject(obj[i], file, `${keyPath}[${i}]`);
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.has(k)) {
      console.error(`  [FAIL] Forbidden key "${k}" found in ${file} at ${keyPath}.${k}`);
      violations++;
    }
    if (v && typeof v === 'object') scanObject(v, file, `${keyPath}.${k}`);
  }
}

function main() {
  console.log('[4-verify-privacy-and-data] Auditing unified Spinny + Peers dataset...');

  const files = ['hubs-latest.json', 'places-latest.json', 'peers-latest.json', 'reviews-spinny-9m-latest.json', 'reviews-peers-9m-latest.json', 'dashboard-data.json'];
  for (const f of files) {
    const full = path.join(DATA_DIR, f);
    if (!fs.existsSync(full)) {
      console.error(`  [FAIL] Missing ${f}`);
      process.exit(1);
    }
    scanObject(JSON.parse(fs.readFileSync(full, 'utf8')), f);
  }

  const dash = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dashboard-data.json'), 'utf8'));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const zeroReviewHubs = dash.hubs.filter((h) => !h.review_count || h.review_count <= 0).length;
  const allQuotes = [
    ...dash.priority_watchlist.flatMap((h) => h.quotes || []),
    ...dash.hubs.flatMap((h) => h.quotes || []),
  ];
  const highQuotes = allQuotes.filter((q) => q.rating >= 4).length;
  const rawHtmlQuotes = allQuotes.filter((q) => /<br\s*\/?>|<\/?[a-z]+>/i.test(q.text || '')).length;
  const zeroLowStarWithTheme = dash.hubs.filter((h) => h.low_star_count === 0 && h.top_theme != null).length;
  const sumFormatHubs = dash.format_breakdown.reduce((a, f) => a + f.hub_count, 0);
  const sumMetroHubs = dash.metros.reduce((a, m) => a + m.hub_count, 0);
  const sumBandHubs = dash.kpis.critical_hubs + dash.kpis.watch_hubs + dash.kpis.healthy_hubs + dash.kpis.strong_hubs;
  const sumInvReconciles = dash.meta.total_live_inventory + dash.meta.excluded_inventory === dash.meta.total_listed_inventory;
  const hasPlaceholderKpi = /id="kpi-[^"]+"[^>]*>\s*(—|Loading…)\s*</i.test(html);
  const hasAnyLoading = /Loading\s*(…|\.\.\.|peer|live)/i.test(html);
  const hasPreRenderedPeerStrip = html.includes('Cars24 Malls') && html.includes('CarDekho Retail Stores');
  const hasHeroDateStamp = html.includes('Snapshot: 18 Dec 2026');
  const leadsWith62Open = html.includes('id="kpi-unanswered">62 open<');
  const hasFormula = dash.formula && dash.formula.weights.reduce((a, w) => a + w.max, 0) === 100 && dash.formula.cutoff_at_risk === 75;
  const hasPeers = dash.peers.brands.length >= 3 && dash.peers.brands.find((b) => b.brand === 'cars24')?.r90_reviews > 100 && (dash.peers.same_format_comparison || []).length === 3;
  const hasMonthly9m = dash.monthly_series.spinny.length >= 6;
  const sellerLowNMarked = dash.journey_split.every((j) => (j.total_reviews < 30 ? j.is_indicative === true : true));
  const cardekhoMarked = dash.peers.brands.find((b) => b.brand === 'cardekho')?.is_indicative === true;

  const checks = [
    ['official hubs = scored + excluded (68)', dash.meta.scored_hubs + dash.meta.excluded_zero_review_hubs === dash.meta.official_hubs_listed],
    ['scored_hubs == hubs.length (67)', dash.meta.scored_hubs === dash.hubs.length && dash.hubs.length === 67],
    ['inventory reconciles exactly (scored + excluded = listed)', sumInvReconciles],
    ['Spinny 9-month unbiased reviews > 1500', dash.meta.total_9m_reviews > 1500],
    ['Spinny 90d unbiased reviews > 500', dash.meta.total_90d_reviews > 500],
    ['Peer benchmark includes Cars24 + same-format split', hasPeers],
    ['CarDekho (4 remaining stores) marked indicative', cardekhoMarked],
    ['Monthly series has >= 6 months of direction data', hasMonthly9m],
    ['Health score formula sums to 100 pts with 75 cutoff', hasFormula],
    ['Low-n journey segments (<30 rev) flagged indicative', sellerLowNMarked],
    ['zero-review hubs excluded from scoring', zeroReviewHubs === 0],
    ['format breakdown sums to scored_hubs', sumFormatHubs === dash.hubs.length],
    ['metro breakdown sums to scored_hubs', sumMetroHubs === dash.hubs.length],
    ['health band counts sum to scored_hubs', sumBandHubs === dash.hubs.length],
    ['zero 4★/5★ quotes in complaint panels', highQuotes === 0],
    ['zero raw HTML / <br> tags in quotes', rawHtmlQuotes === 0],
    ['zero 1-2★ hubs hide top_theme', zeroLowStarWithTheme === 0],
    ['index.html leads with 62 open unanswered 1-2★ KPI', leadsWith62Open],
    ['index.html stamps snapshot date in hero', hasHeroDateStamp],
    ['index.html pre-renders Tab 1 peer comparison strip', hasPreRenderedPeerStrip],
    ['index.html has zero "—" KPIs and zero "Loading…" text', !hasPlaceholderKpi && !hasAnyLoading],
    ['zero privacy / PII violations', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log(`\nAll ${checks.length} Spinny + Peers privacy, reconciliation & pre-render checks passed.`);
}

main();
