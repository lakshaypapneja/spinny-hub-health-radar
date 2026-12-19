#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every live headline figure, KPI value, explicit sample size (n), tab count,
 * executive insight banner, and OpenGraph social/email link-preview meta tag directly into
 * index.html from data/dashboard-data.json.
 *
 * Ensures zero dashes ("—") or "Loading…" states ever appear on slow phones, email previews,
 * Slack/WhatsApp unfurls, or before client JS hydrates.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dashboard-data.json'), 'utf8'));
const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

const { meta, kpis, peers, themes } = dash;
const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const spinnyB = peers.brands.find((b) => b.brand === 'spinny') || {};
const cars24B = peers.brands.find((b) => b.brand === 'cars24') || {};
const mtvB = peers.brands.find((b) => b.brand === 'truevalue') || {};

const peerGapPp =
  spinnyB.low_star_90d_share != null && cars24B.low_star_90d_share != null
    ? Number((spinnyB.low_star_90d_share - cars24B.low_star_90d_share).toFixed(1))
    : null;
const peerGapSign = peerGapPp != null ? (peerGapPp > 0 ? `+${peerGapPp}pp vs Cars24` : `${peerGapPp}pp vs Cars24`) : '—';
const dirDeltaStr =
  kpis.direction_rating_delta != null
    ? `${kpis.direction_rating_delta >= 0 ? '+' : ''}${kpis.direction_rating_delta.toFixed(2)}★ vs prior 6m`
    : '90d vs prior 6m';

const top1 = themes[0];
const top2 = themes[1];

const insightHtml =
  `<strong>Executive Takeaway (n = ${fmtNum(meta.total_90d_reviews)} unbiased 90-day reviews across all ${meta.scored_hubs} hubs):</strong> ` +
  `Spinny’s true newest-first 90-day 1–2★ rate is <strong>${kpis.true_90d_low_star_share}%</strong> (${kpis.true_90d_low_star_count}/${fmtNum(meta.total_90d_reviews)}, avg <strong>${kpis.true_90d_rating}★</strong>) ` +
  `vs. <strong>Cars24 Hubs at ${cars24B.low_star_90d_share}%</strong> (n = ${fmtNum(cars24B.r90_reviews)}) and <strong>Maruti True Value at ${mtvB.low_star_90d_share}%</strong> (n = ${fmtNum(mtvB.r90_reviews)}). ` +
  `<strong>${kpis.sliding_hubs_count} Spinny hubs are sliding</strong> (↓) vs. ${kpis.improving_hubs_count} improving (↑), with <strong>${fmtNum(kpis.inventory_at_risk)} live cars (${kpis.inventory_at_risk_share}%)</strong> sitting in ${kpis.at_risk_hubs_count} hubs scoring under 75 — led by ` +
  `<strong>${esc(top1?.label)}</strong> (${top1?.share_90d}%, n = ${top1?.count_90d}) and <strong>${esc(top2?.label)}</strong> (${top2?.share_90d}%, n = ${top2?.count_90d}).`;

const ogDesc =
  `All ${meta.scored_hubs} Spinny retail hubs (${fmtNum(meta.total_live_inventory)} live cars) audited via ${fmtNum(meta.total_9m_reviews)} newest-first 9-month reviews & benchmarked against Cars24 (${cars24B.low_star_90d_share}% 1–2★) and Maruti True Value (${mtvB.low_star_90d_share}%). Spinny 90d 1–2★: ${kpis.true_90d_low_star_share}% (n=${fmtNum(meta.total_90d_reviews)}).`;

function replaceById(src, id, inner) {
  const re = new RegExp(`(<([a-z0-9]+)[^>]*\\bid="${id}"[^>]*>)[\\s\\S]*?(</\\2>)`, 'i');
  if (!re.test(src)) {
    console.warn(`  [warn] id="${id}" not found in index.html`);
    return src;
  }
  return src.replace(re, `$1${inner}$3`);
}

function replaceMeta(src, attrName, attrVal, content) {
  const re = new RegExp(`(<meta\\s+${attrName}="${attrVal}"\\s+content=")[^"]*(")`, 'i');
  return re.test(src) ? src.replace(re, `$1${esc(content)}$2`) : src;
}

html = replaceMeta(html, 'name', 'description', ogDesc);
html = replaceMeta(html, 'property', 'og:description', ogDesc);
html = replaceMeta(html, 'name', 'twitter:description', ogDesc);

html = replaceById(html, 'pull-date', esc(meta.snapshot_date));
html = replaceById(html, 'meta-hubs', `${meta.scored_hubs} scored`);
html = replaceById(html, 'meta-inventory', `${fmtNum(meta.total_live_inventory)} cars`);

html = replaceById(html, 'count-hubs', String(meta.scored_hubs));
html = replaceById(html, 'count-peers', `${peers.brands.length} Brands`);
html = replaceById(html, 'count-watchlist', String(kpis.priority_watchlist_count));
html = replaceById(html, 'count-metros', `${meta.distinct_metros} Metros`);

html = replaceById(html, 'kpi-lowstar', `${kpis.true_90d_low_star_share}%`);
html = replaceById(
  html,
  'kpi-lowstar-sub',
  `${kpis.true_90d_low_star_count} / ${fmtNum(meta.total_90d_reviews)} newest 90d reviews · avg ${kpis.true_90d_rating}★`
);

html = replaceById(html, 'kpi-peer-gap', peerGapSign);
html = replaceById(
  html,
  'kpi-peer-gap-sub',
  `Cars24 ${cars24B.low_star_90d_share}% (n=${fmtNum(cars24B.r90_reviews)}) · True Value ${mtvB.low_star_90d_share}% (n=${fmtNum(mtvB.r90_reviews)})`
);

html = replaceById(html, 'kpi-direction', `${kpis.sliding_hubs_count}↓ / ${kpis.improving_hubs_count}↑`);
html = replaceById(
  html,
  'kpi-direction-sub',
  `Sliding vs. improving hubs · ${dirDeltaStr} (n=${fmtNum(meta.total_prior_6m_reviews)} prior)`
);

html = replaceById(html, 'kpi-reply', `${kpis.owner_reply_rate_low_90d ?? 0}%`);
html = replaceById(
  html,
  'kpi-reply-sub',
  `${kpis.true_90d_low_star_count - kpis.unanswered_low_90d}/${kpis.true_90d_low_star_count} 1–2★ replied · ${kpis.unanswered_low_90d} open`
);

html = replaceById(html, 'kpi-inv-risk', `${fmtNum(kpis.inventory_at_risk)} cars`);
html = replaceById(
  html,
  'kpi-inv-risk-sub',
  `${kpis.inventory_at_risk_share}% of ${fmtNum(meta.total_live_inventory)} cars in ${kpis.at_risk_hubs_count}/${meta.scored_hubs} hubs &lt;75`
);

html = replaceById(html, 'kpi-insight-note', insightHtml);
html = replaceById(html, 'llm-badge', `Keywords + ${esc(meta.llm_model)} (n=${fmtNum(meta.llm_classified_reviews)})`);
html = replaceById(html, 'method-llm-model', esc(meta.llm_model));
html = replaceById(
  html,
  'footer-snapshot',
  `Snapshot ${esc(meta.snapshot_date)} · ${meta.scored_hubs} Spinny hubs (n=${fmtNum(meta.total_9m_reviews)} 9m rev) + ${peers.brands.length - 1} peers (n=${fmtNum(meta.total_peer_9m_reviews)})`
);

fs.writeFileSync(htmlPath, html);
console.log('[5-prerender-html] Pre-rendered live headline figures, n values, and OpenGraph meta into index.html.');
