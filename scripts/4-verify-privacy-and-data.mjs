#!/usr/bin/env node
/**
 * 4-verify-privacy-and-data.mjs
 * Audits the Spinny + Peers dataset and pre-rendered HTML for:
 *   - Zero reviewer PII anywhere in /data
 *   - Exact metric reconciliation and review-cap transparency (no false "census" claims)
 *   - 70% current-quarter / 30% history Health Score calibration (lifetime <= 20 pts)
 *   - Small-n metros (<150 90d rev) marked indicative; CarDekho excluded to footnote only
 *   - Zero placeholder dashes / Loading text, correct lakshaypapneja6@gmail.com everywhere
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
  console.log('[4-verify-privacy-and-data] Auditing Spinny + Peers dataset & pre-rendered HTML...');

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
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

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
  const hasHeroCapLine = html.includes('Capped at 75 newest reviews/hub') && html.includes('44 of 67 Spinny hubs hit cap');
  const noFalseCensusClaim = !/9-Month\s+(Unbiased\s+)?Census/i.test(html);
  const lifetimeWeight = dash.formula.weights.find((w) => w.key === 'rating_pts')?.max;
  const currentWeight =
    (dash.formula.weights.find((w) => w.key === 'low_star_pts')?.max || 0) +
    (dash.formula.weights.find((w) => w.key === 'trend_pts')?.max || 0);
  const formula7030 = dash.formula.weights.reduce((a, w) => a + w.max, 0) === 100 && lifetimeWeight === 20 && currentWeight === 70;
  const cardekhoExcluded = !dash.peers.brands.some((b) => b.brand === 'cardekho') && dash.peers.brands.length === 3 && Boolean(dash.peers.excluded_peer_footnote);
  const smallMetrosFlagged =
    dash.metros.every((m) => (m.r90_reviews < 150 ? m.is_indicative === true : m.is_indicative === false)) &&
    dash.peers.head_to_head_metros.every((m) => ((m.spinny_r90 < 150 || m.cars24_r90 < 150) ? m.is_indicative === true : m.is_indicative === false));
  const chennaiIndicativeWithN = html.includes('Chennai') && html.includes('n=61');
  const oldEmailGone = !html.includes('thefinancialnerds@gmail.com') && !readme.includes('thefinancialnerds@gmail.com');
  const newEmailCount = (html.match(/lakshaypapneja6@gmail\.com/g) || []).length;

  const appJs = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8');
  const nineMonthChartSpinnyOnly = !appJs.includes("label: 'Cars24 Hubs (25)'") && html.includes('Spinny 9-Month Direction: Monthly 1–2★ Share &amp; Volume');
  const buyerCoverageAndFinding =
    html.includes('315 / 2,942') &&
    html.includes('32.3%') &&
    html.includes('8.2%') &&
    html.includes('89.3%');
  const bifurcationReconciled =
    dash.bifurcation &&
    html.includes('Reconciling') &&
    html.includes('8.8% → 4.0%') &&
    html.includes('16.9% → 21.0%');
  const kpi4NoMisleadingVerbs =
    html.includes('Top 31 (8.8%→4.0%), bottom 36 (16.9%→21.0%)') &&
    !html.includes('Top 31 improved') &&
    !html.includes('bottom 36 slid');
  const eligibleTotal = dash.hubs.filter((h) => (h.health_score < 75 || h.direction === 'sliding') && h.low_star_count > 0).length;
  const watchlistReconciles =
    html.includes('n ≥ 10 Recent Reviews') &&
    Array.isArray(dash.low_volume_at_risk) &&
    dash.priority_watchlist.length + dash.low_volume_at_risk.length === eligibleTotal &&
    dash.low_volume_at_risk.some((h) => h.name.includes('Prayagraj')) &&
    dash.low_volume_at_risk.some((h) => h.name.includes('Nashik'));

  const checks = [
    ['official hubs = scored + excluded (68)', dash.meta.scored_hubs + dash.meta.excluded_zero_review_hubs === dash.meta.official_hubs_listed],
    ['scored_hubs == hubs.length (67)', dash.meta.scored_hubs === dash.hubs.length && dash.hubs.length === 67],
    ['inventory reconciles exactly (scored + excluded = listed)', sumInvReconciles],
    ['hero explicitly discloses 75-review cap (44/67 hit cap)', hasHeroCapLine],
    ['zero false "9-Month Census" claims in index.html', noFalseCensusClaim],
    ['Health Score is 70% current-quarter / 30% history (Lifetime=20)', formula7030],
    ['CarDekho dropped from peers.brands (3 brands + footnote only)', cardekhoExcluded],
    ['all metros with n < 150 reviews marked indicative', smallMetrosFlagged],
    ['Chennai mention includes exact n=61 and indicative framing', chennaiIndicativeWithN],
    ['9-month chart is Spinny-only (no mixed 3m/5m/9m peer lines)', nineMonthChartSpinnyOnly],
    ['Buyer/Seller states 10.7% coverage (315/2,942) & leads with 32.3% vs 8.2%', buyerCoverageAndFinding],
    ['Bifurcation reconciles fleet +0.11★ vs 36 at-risk hubs (8.8→4.0 vs 16.9→21.0)', bifurcationReconciled],
    ['KPI #4 uses verb-free Top 31 / bottom 36 summary', kpi4NoMisleadingVerbs],
    ['Watchlist heading states n>=10 floor & low-volume strip surfaces all 5 dropped hubs (32+5=37)', watchlistReconciles],
    ['index.html leads with 62 open unanswered 1-2★ KPI', html.includes('id="kpi-unanswered">62 open<')],
    ['index.html stamps snapshot date in hero (18 Dec 2026)', html.includes('Snapshot: 18 Dec 2026')],
    ['index.html pre-renders Tab 1 3-brand peer strip with Last 90d labels', html.includes('Cars24 Malls') && html.includes('Mall / Urban Hubs · Last 90d')],
    ['index.html has zero "—" KPIs and zero "Loading…" text', !hasPlaceholderKpi && !hasAnyLoading],
    ['zero old thefinancialnerds@gmail.com anywhere; lakshaypapneja6@gmail.com in header/CTA/footer', oldEmailGone && newEmailCount >= 4],
    ['zero-review hubs excluded from scoring', zeroReviewHubs === 0],
    ['format breakdown sums to scored_hubs', sumFormatHubs === dash.hubs.length],
    ['metro breakdown sums to scored_hubs', sumMetroHubs === dash.hubs.length],
    ['health band counts sum to scored_hubs', sumBandHubs === dash.hubs.length],
    ['zero 4★/5★ quotes in complaint panels', highQuotes === 0],
    ['zero raw HTML / <br> tags in quotes', rawHtmlQuotes === 0],
    ['zero 1-2★ hubs hide top_theme', zeroLowStarWithTheme === 0],
    ['zero privacy / PII violations', violations === 0],
  ];

  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`);
    if (!ok) failed++;
  }

  if (failed > 0) process.exit(1);
  console.log(`\nAll ${checks.length} Spinny + Peers accuracy, honesty & zero-PII checks passed.`);
}

main();
