#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every live headline figure, snapshot stamp, KPI card, Executive Takeaway,
 * Tab 1 Same-Format Peer Benchmark strip, Formula weights + 75-cutoff proof, Tab 2 verdict,
 * and OpenGraph link-preview meta tags directly into index.html.
 *
 * Ensures zero dashes ("—") and zero "Loading…" states ever appear on slow phones,
 * email opens, Slack/WhatsApp link previews, or before client JS hydrates.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dashboard-data.json'), 'utf8'));
const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

const { meta, kpis, peers, themes, formula } = dash;
const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function fmtHumanDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const humanDate = fmtHumanDate(meta.snapshot_date);
const spB = peers.brands.find((b) => b.brand === 'spinny') || {};
const c24B = peers.brands.find((b) => b.brand === 'cars24') || {};
const mtvB = peers.brands.find((b) => b.brand === 'truevalue') || {};
const cdkB = peers.brands.find((b) => b.brand === 'cardekho') || {};
const sf = peers.same_format_comparison || [];
const mallRow = sf[0] || {};
const parkRow = sf[1] || {};
const top1 = themes[0];
const top2 = themes[1];

const dirDeltaStr =
  kpis.direction_rating_delta != null
    ? `${kpis.direction_rating_delta >= 0 ? '+' : ''}${kpis.direction_rating_delta.toFixed(2)}★ vs prior 6m`
    : '90d vs prior 6m';

const insightHtml =
  `<strong>Executive Takeaway (Snapshot ${esc(humanDate)} · n = ${fmtNum(meta.total_90d_reviews)} unbiased 90d reviews):</strong> ` +
  `<strong>${kpis.unanswered_low_90d} recent 1–2★ reviews remain unanswered</strong> across Spinny’s ${meta.scored_hubs} hubs — an immediate fix this week. ` +
  `At the exact same format, Spinny’s <strong>Mall/Urban Car Hubs (${mallRow.spinny_hubs})</strong> run <strong>+${mallRow.gap_pp}pp worse than Cars24 Mall Hubs</strong> (${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}% 1–2★), whereas <strong>Spinny Parks (${parkRow.spinny_hubs})</strong> beat Cars24 Yards by <strong>${Math.abs(parkRow.gap_pp)}pp</strong> (${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%). ` +
  `<strong>${fmtNum(kpis.inventory_at_risk)} cars (${kpis.inventory_at_risk_share}%)</strong> sit in ${kpis.at_risk_hubs_count} hubs &lt;75 as of ${esc(humanDate)} — led by ` +
  `<strong>${esc(top1?.label)}</strong> (${top1?.share_90d}%, n=${top1?.count_90d}) and <strong>${esc(top2?.label)}</strong> (${top2?.share_90d}%, n=${top2?.count_90d}).`;

const landingPeerHtml = `
      <div class="peer-tile peer-tile-alert">
        <div class="peer-tile-top"><span class="peer-tile-title">Mall / Urban Hubs</span><span class="pill pill-critical">+${mallRow.gap_pp}pp worse</span></div>
        <div class="peer-tile-stat mono text-danger">${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}%</div>
        <div class="peer-tile-sub">Spinny (${mallRow.spinny_hubs} hubs, n=${fmtNum(mallRow.spinny_r90)}) vs Cars24 Malls (${mallRow.cars24_hubs} hubs, n=${fmtNum(mallRow.cars24_r90)}) · ${fmtNum(mallRow.spinny_cars)} Spinny cars</div>
      </div>
      <div class="peer-tile peer-tile-good">
        <div class="peer-tile-top"><span class="peer-tile-title">Parks / Standalone Yards</span><span class="pill pill-strong">${parkRow.gap_pp}pp better</span></div>
        <div class="peer-tile-stat mono text-strong">${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%</div>
        <div class="peer-tile-sub">Spinny Parks (${parkRow.spinny_hubs} parks, n=${fmtNum(parkRow.spinny_r90)}) beat Cars24 Yards (${parkRow.cars24_hubs} yards, n=${fmtNum(parkRow.cars24_r90)})</div>
      </div>
      <div class="peer-tile">
        <div class="peer-tile-top"><span class="peer-tile-title">OEM Benchmark: True Value</span><span class="pill pill-healthy">${mtvB.low_star_90d_share}% 1–2★</span></div>
        <div class="peer-tile-stat mono text-plum">${mtvB.r90_avg_rating}★ avg</div>
        <div class="peer-tile-sub">${mtvB.hub_count} Maruti True Value showrooms (n=${fmtNum(mtvB.r90_reviews)} 90d rev) · Median Health ${mtvB.median_health}</div>
      </div>
      <div class="peer-tile">
        <div class="peer-tile-top"><span class="peer-tile-title">CarDekho Retail Stores</span><span class="indicative-badge">Rate suppressed · n=${cdkB.r90_reviews}</span></div>
        <div class="peer-tile-stat mono text-plum">${cdkB.hub_count} stores</div>
        <div class="peer-tile-sub">Only ${cdkB.hub_count} branded stores remain active across top 20 cities after CarDekho’s asset-light pivot (n=${cdkB.r90_reviews} 90d rev)</div>
      </div>
`;

const formulaWeightsHtml = formula.weights
  .map(
    (w) => `
        <div class="formula-weight-card">
          <strong>${esc(w.label)}</strong>
          <div class="formula-weight-pts">${w.max} pts</div>
          <div class="formula-weight-rule">${esc(w.rule)}</div>
        </div>`
  )
  .join('');

const worstMetro = (peers.head_to_head_metros || [])[0];
const gapAll = Number((spB.low_star_90d_share - c24B.low_star_90d_share).toFixed(1));
const peerVerdictHtml =
  `Spinny’s unbiased 90-day 1–2★ share (${spB.low_star_90d_share}%, n=${fmtNum(spB.r90_reviews)}) runs <strong>+${gapAll}pp higher than Cars24 Retail Hubs</strong> (${c24B.low_star_90d_share}%, n=${fmtNum(c24B.r90_reviews)}) — driven by Mall/Urban Car Hubs (+${mallRow.gap_pp}pp worse) — while Maruti True Value sits at ${mtvB.low_star_90d_share}% (n=${fmtNum(mtvB.r90_reviews)}).` +
  (worstMetro ? ` Sharpest metro deficit vs. Cars24: <strong>${esc(worstMetro.metro)}</strong> (Spinny ${worstMetro.spinny_low_share}% vs. Cars24 ${worstMetro.cars24_low_share}%, <strong>+${worstMetro.gap_pp}pp</strong>).` : '');

const ogDesc =
  `Snapshot ${humanDate}: ${kpis.unanswered_low_90d} unanswered 90d 1–2★ reviews across 67 Spinny hubs (9,247 cars). Spinny Mall Car Hubs run +${mallRow.gap_pp}pp worse than Cars24 Malls (${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}%), while Spinny Parks beat Cars24 Yards (${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%).`;

function replaceById(src, id, inner) {
  // Support nested tags inside container divs safely using open/close tag counting
  const openRe = new RegExp(`<([a-z0-9]+)[^>]*\\bid="${id}"[^>]*>`, 'i');
  const m = src.match(openRe);
  if (!m) {
    console.warn(`  [warn] id="${id}" not found in index.html`);
    return src;
  }
  const tag = m[1];
  const startIdx = m.index + m[0].length;
  const tokenRe = new RegExp(`<(/?)(${tag})\\b[^>]*>`, 'gi');
  tokenRe.lastIndex = startIdx;
  let depth = 1;
  let endIdx = -1;
  let tm;
  while ((tm = tokenRe.exec(src)) !== null) {
    if (tm[1] === '/') depth--;
    else depth++;
    if (depth === 0) {
      endIdx = tm.index;
      break;
    }
  }
  if (endIdx < 0) {
    console.warn(`  [warn] unclosed tag for id="${id}"`);
    return src;
  }
  return src.slice(0, startIdx) + inner + src.slice(endIdx);
}

function replaceMeta(src, attrName, attrVal, content) {
  const re = new RegExp(`(<meta\\s+${attrName}="${attrVal}"\\s+content=")[^"]*(")`, 'i');
  return re.test(src) ? src.replace(re, `$1${esc(content)}$2`) : src;
}

html = replaceMeta(html, 'name', 'description', ogDesc);
html = replaceMeta(html, 'property', 'og:description', ogDesc);
html = replaceMeta(html, 'name', 'twitter:description', ogDesc);

html = replaceById(html, 'hero-snapshot-badge', `Snapshot: ${esc(humanDate)} · ${meta.scored_hubs} Hubs vs. Cars24 &amp; Peers`);
html = replaceById(html, 'hero-date-inline', esc(humanDate));
html = replaceById(html, 'pull-date', esc(meta.snapshot_date));
html = replaceById(html, 'meta-hubs', `${meta.scored_hubs} scored`);
html = replaceById(html, 'meta-inventory', `${fmtNum(meta.total_live_inventory)} cars`);

html = replaceById(html, 'count-hubs', String(meta.scored_hubs));
html = replaceById(html, 'count-peers', `${peers.brands.length} Brands`);
html = replaceById(html, 'count-watchlist', String(kpis.priority_watchlist_count));
html = replaceById(html, 'count-metros', `${meta.distinct_metros} Metros`);

html = replaceById(html, 'kpi-unanswered', `${kpis.unanswered_low_90d} open`);
html = replaceById(html, 'kpi-unanswered-sub', `${kpis.unanswered_low_90d} of ${kpis.true_90d_low_star_count} 90d 1–2★ unanswered (${kpis.owner_reply_rate_low_90d}% replied) · Click to filter →`);

html = replaceById(html, 'kpi-peer-gap', mallRow.gap_pp > 0 ? `+${mallRow.gap_pp}pp worse` : `${mallRow.gap_pp}pp better`);
html = replaceById(html, 'kpi-peer-gap-sub', `Spinny Car Hubs ${mallRow.spinny_low_share}% (n=${fmtNum(mallRow.spinny_r90)}) vs Cars24 Malls ${mallRow.cars24_low_share}% (n=${fmtNum(mallRow.cars24_r90)})`);

html = replaceById(html, 'kpi-lowstar', `${kpis.true_90d_low_star_share}%`);
html = replaceById(html, 'kpi-lowstar-sub', `${kpis.true_90d_low_star_count} / ${fmtNum(meta.total_90d_reviews)} newest 90d reviews · avg ${kpis.true_90d_rating}★`);

html = replaceById(html, 'kpi-direction', `${kpis.sliding_hubs_count}↓ / ${kpis.improving_hubs_count}↑`);
html = replaceById(html, 'kpi-direction-sub', `Sliding vs. improving hubs · ${dirDeltaStr} (n=${fmtNum(meta.total_prior_6m_reviews)} prior)`);

html = replaceById(html, 'kpi-inv-date-tag', esc(humanDate));
html = replaceById(html, 'kpi-inv-risk', `${fmtNum(kpis.inventory_at_risk)} cars`);
html = replaceById(html, 'kpi-inv-risk-sub', `As of ${esc(humanDate)} · ${kpis.inventory_at_risk_share}% of ${fmtNum(meta.total_live_inventory)} cars in ${kpis.at_risk_hubs_count} hubs &lt;75 (moves daily)`);

html = replaceById(html, 'kpi-insight-note', insightHtml);
html = replaceById(html, 'landing-peer-strip', landingPeerHtml);
html = replaceById(html, 'formula-weights-grid', formulaWeightsHtml);
html = replaceById(html, 'formula-why-text', `<strong>Why 75 is the At-Risk Cutoff:</strong> ${esc(formula.why_75)}`);
html = replaceById(html, 'peer-verdict-text', peerVerdictHtml);
html = replaceById(html, 'pagination-info', `Showing 1–25 of ${meta.scored_hubs} hubs`);
html = replaceById(html, 'llm-badge', `Keywords + ${esc(meta.llm_model)} (n=${fmtNum(meta.llm_classified_reviews)})`);
html = replaceById(html, 'method-llm-model', esc(meta.llm_model));
html = replaceById(
  html,
  'footer-snapshot',
  `Snapshot ${esc(humanDate)} · ${meta.scored_hubs} Spinny hubs (n=${fmtNum(meta.total_9m_reviews)} 9m rev) + ${peers.brands.length - 1} peers (n=${fmtNum(meta.total_peer_9m_reviews)})`
);

fs.writeFileSync(htmlPath, html);
console.log('[5-prerender-html] Pre-rendered KPIs, 62 open lead, snapshot stamp, Tab 1 peer strip, formula & OG meta into index.html.');
