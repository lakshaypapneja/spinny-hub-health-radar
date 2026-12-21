#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every live headline figure, review-cap disclosure, explicit window label,
 * 70/30 current-quarter formula weights, 3-brand Same-Format Peer strip, Tab 2 verdict,
 * and OpenGraph meta tags directly into index.html.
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
const sf = peers.same_format_comparison || [];
const mallRow = sf[0] || {};
const parkRow = sf[1] || {};
const allRow = sf[2] || {};
const top1 = themes[0];
const top2 = themes[1];
const h2h = peers.head_to_head_metros || [];
const highNDeficit = h2h.find((m) => !m.is_indicative && m.gap_pp > 0);
const chennaiRow = h2h.find((m) => m.metro === 'Chennai');

const dirDeltaStr =
  kpis.direction_rating_delta != null
    ? `${kpis.direction_rating_delta >= 0 ? '+' : ''}${kpis.direction_rating_delta.toFixed(2)}★ vs prior 6m`
    : '90d vs prior 6m';

const buyerJ = (dash.journey_split || []).find((j) => j.role === 'buyer') || {};
const sellerJ = (dash.journey_split || []).find((j) => j.role === 'seller') || {};
const genJ = (dash.journey_split || []).find((j) => j.role === 'general') || {};
const jCov = dash.journey_coverage || {};
const bif = dash.bifurcation || {};
const topG = bif.healthy_ge_75 || {};
const botG = bif.at_risk_lt_75 || {};
const critG = bif.critical_lt_55 || {};

const insightHtml =
  `<strong>Executive Takeaway (Last 90d: Sep 19–Dec 18 · Snapshot ${esc(humanDate)} · capped at ${meta.max_reviews_per_hub_cap}/hub, ${meta.hubs_at_review_cap}/${meta.scored_hubs} hit cap):</strong> ` +
  `<strong>${kpis.unanswered_low_90d} recent 1–2★ reviews remain unanswered</strong> — an immediate fix this week. ` +
  `At the exact same format, Spinny’s <strong>Mall/Urban Car Hubs (${mallRow.spinny_hubs})</strong> run <strong>+${mallRow.gap_pp}pp worse than Cars24 Mall Hubs</strong> (${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}% 1–2★), whereas <strong>Spinny Parks (${parkRow.spinny_hubs})</strong> beat Cars24 Yards by <strong>${Math.abs(parkRow.gap_pp)}pp</strong> (${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%). ` +
  (highNDeficit ? `Among high-volume metros (n≥150 each), <strong>${esc(highNDeficit.metro)}</strong> shows a <strong>+${highNDeficit.gap_pp}pp</strong> deficit vs. Cars24 (n=${highNDeficit.spinny_r90} vs n=${highNDeficit.cars24_r90})` : '') +
  (chennaiRow ? `; Chennai is sharpest at +${chennaiRow.gap_pp}pp (<em>indicative</em>, n=${chennaiRow.spinny_r90} vs n=${chennaiRow.cars24_r90}). ` : '. ') +
  `<strong>Buyer Signal (${jCov.classified_share}% role coverage, ${jCov.classified_n}/${fmtNum(jCov.total_90d_n)} reviews):</strong> Explicit buyers are just <strong>${buyerJ.share_of_reviews}%</strong> of 90d reviews (n=${buyerJ.total_reviews}), yet <strong>${buyerJ.low_star_share}%</strong> are 1–2★ vs. <strong>${genJ.low_star_share}%</strong> for unspecified reviews (${genJ.share_of_reviews}% of corpus) — led by ` +
  `<strong>${esc(top1?.label)}</strong> (${top1?.share_90d}%, n=${top1?.count_90d}) and <strong>${esc(top2?.label)}</strong> (${top2?.share_90d}%, n=${top2?.count_90d}).`;

const fmtPct1 = (n) => (n == null ? '—' : `${Number(n).toFixed(1)}%`);

const bifurcationHtml =
  `<strong>Reconciling “Fleet Improving (+${kpis.direction_rating_delta.toFixed(2)}★, ${fmtPct1(kpis.prior_6m_low_star_share)} → ${fmtPct1(kpis.true_90d_low_star_share)})” vs. “Half the Network At Risk (${botG.hubs}/${meta.scored_hubs} hubs, ${fmtPct1(botG.cars_share)} of cars)”:</strong> ` +
  `The network is <strong>bifurcating</strong>. Improvement is concentrated in the <strong>top ${topG.hubs} healthy hubs (≥75, ${fmtNum(topG.cars)} cars)</strong>, where 1–2★ share fell from <strong>${fmtPct1(topG.prior_low_share)} → ${fmtPct1(topG.r90_low_share)}</strong> (${topG.r90_low_n}/${fmtNum(topG.r90_n)}, ${topG.improving}↑ / ${topG.sliding}↓) — pulling the high-volume weighted fleet average up. Meanwhile the <strong>bottom ${botG.hubs} at-risk hubs (&lt;75, ${fmtNum(botG.cars)} cars)</strong> deteriorated from <strong>${fmtPct1(botG.prior_low_share)} → ${fmtPct1(botG.r90_low_share)}</strong> (${botG.r90_low_n}/${fmtNum(botG.r90_n)}, <strong>${botG.sliding}↓ sliding</strong> vs ${botG.improving}↑), led by <strong>${critG.hubs} critical hubs</strong> at <strong>${fmtPct1(critG.r90_low_share)}</strong> 1–2★ (${critG.r90_low_n}/${critG.r90_n}, ${fmtNum(critG.cars)} cars).`;

const journeyLeadHtml =
  `<strong>Sharpest Finding on the Page (Coverage Caveat: ${jCov.classified_n} of ${fmtNum(jCov.total_90d_n)} reviews = ${jCov.classified_share}% matched; ${jCov.unspecified_share}% General/Unspecified):</strong> ` +
  `Explicit <strong>Car Buyers are only ${buyerJ.share_of_reviews}%</strong> of 90d reviews (n=${buyerJ.total_reviews}), yet <strong>${buyerJ.low_star_share}% (${buyerJ.low_star_count}/${buyerJ.total_reviews}) are 1–2★</strong> — nearly <strong>4× the ${genJ.low_star_share}% rate</strong> (${genJ.low_star_count}/${fmtNum(genJ.total_reviews)}) of unspecified reviews. ` +
  `Sellers are only n=${sellerJ.total_reviews} (${sellerJ.low_star_count} low-star), so the seller rate is suppressed as low-n.`;

const landingPeerHtml = `
      <div class="peer-tile peer-tile-alert">
        <div class="peer-tile-top"><span class="peer-tile-title">Mall / Urban Hubs · Last 90d</span><span class="pill pill-critical">+${mallRow.gap_pp}pp worse</span></div>
        <div class="peer-tile-stat mono text-danger">${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}%</div>
        <div class="peer-tile-sub">Spinny (${mallRow.spinny_hubs} hubs, n=${fmtNum(mallRow.spinny_r90)}) vs Cars24 Malls (${mallRow.cars24_hubs} hubs, n=${fmtNum(mallRow.cars24_r90)}) · ${fmtNum(mallRow.spinny_cars)} Spinny cars</div>
      </div>
      <div class="peer-tile peer-tile-good">
        <div class="peer-tile-top"><span class="peer-tile-title">Parks / Yards · Last 90d</span><span class="pill pill-strong">${parkRow.gap_pp}pp better</span></div>
        <div class="peer-tile-stat mono text-strong">${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%</div>
        <div class="peer-tile-sub">Spinny Parks (${parkRow.spinny_hubs} parks, n=${fmtNum(parkRow.spinny_r90)}) beat Cars24 Yards (${parkRow.cars24_hubs} yards, n=${fmtNum(parkRow.cars24_r90)})</div>
      </div>
      <div class="peer-tile">
        <div class="peer-tile-top"><span class="peer-tile-title">All Hubs Combined · Last 90d</span><span class="pill pill-watch">+${allRow.gap_pp}pp vs C24</span></div>
        <div class="peer-tile-stat mono text-plum">${allRow.spinny_low_share}% vs ${allRow.cars24_low_share}%</div>
        <div class="peer-tile-sub">All ${meta.scored_hubs} Spinny hubs (n=${fmtNum(allRow.spinny_r90)}, 75/hub cap) vs 25 Cars24 Hubs (n=${fmtNum(allRow.cars24_r90)}, 55/hub cap)</div>
      </div>
      <div class="peer-tile">
        <div class="peer-tile-top"><span class="peer-tile-title">OEM Peer: True Value · Last 90d</span><span class="pill pill-healthy">${mtvB.low_star_90d_share}% 1–2★</span></div>
        <div class="peer-tile-stat mono text-plum">${mtvB.r90_avg_rating}★ avg</div>
        <div class="peer-tile-sub">${mtvB.hub_count} Maruti True Value showrooms (n=${fmtNum(mtvB.r90_reviews)} 90d rev) · Median Health ${mtvB.median_health}</div>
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

const worstAny = h2h[0];
const gapAll = Number((spB.low_star_90d_share - c24B.low_star_90d_share).toFixed(1));
const peerVerdictHtml =
  `Over the last 90 days (capped newest-first sample: 75/hub Spinny, 55/hub peers), Spinny’s 1–2★ share (${spB.low_star_90d_share}%, n=${fmtNum(spB.r90_reviews)}) runs <strong>+${gapAll}pp higher than Cars24 Retail Hubs</strong> (${c24B.low_star_90d_share}%, n=${fmtNum(c24B.r90_reviews)}) — driven by Mall/Urban Hubs (+${mallRow.gap_pp}pp) — while Maruti True Value sits at ${mtvB.low_star_90d_share}% (n=${fmtNum(mtvB.r90_reviews)}).` +
  (highNDeficit ? ` Largest high-volume metro deficit (n≥150 each): <strong>${esc(highNDeficit.metro)}</strong> (+${highNDeficit.gap_pp}pp, n=${highNDeficit.spinny_r90} vs n=${highNDeficit.cars24_r90}).` : '') +
  (worstAny && worstAny.is_indicative ? ` Sharpest indicative gap (n&lt;150): <strong>${esc(worstAny.metro)}</strong> (+${worstAny.gap_pp}pp, n=${worstAny.spinny_r90} vs n=${worstAny.cars24_r90}).` : '');

const ogDesc =
  `Snapshot ${humanDate} (capped at 75 rev/hub, ${meta.hubs_at_review_cap}/67 hit cap): ${kpis.unanswered_low_90d} unanswered 90d 1–2★ reviews across 67 Spinny hubs (9,247 cars). Spinny Mall Car Hubs run +${mallRow.gap_pp}pp worse than Cars24 Malls (${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}%).`;

function replaceById(src, id, inner) {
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
  if (endIdx < 0) return src;
  return src.slice(0, startIdx) + inner + src.slice(endIdx);
}

function replaceMeta(src, attrName, attrVal, content) {
  const re = new RegExp(`(<meta\\s+${attrName}="${attrVal}"\\s+content=")[^"]*(")`, 'i');
  return re.test(src) ? src.replace(re, `$1${esc(content)}$2`) : src;
}

html = replaceMeta(html, 'name', 'description', ogDesc);
html = replaceMeta(html, 'property', 'og:description', ogDesc);
html = replaceMeta(html, 'name', 'twitter:description', ogDesc);

html = replaceById(html, 'hero-snapshot-badge', `Snapshot: ${esc(humanDate)} · 9m Pull (${meta.max_reviews_per_hub_cap}/hub cap) · 90d KPIs`);
html = replaceById(html, 'hero-date-inline', esc(humanDate));
html = replaceById(html, 'pull-date', esc(meta.snapshot_date));
html = replaceById(html, 'meta-hubs', `${meta.scored_hubs} scored`);
html = replaceById(html, 'meta-inventory', `${fmtNum(meta.total_live_inventory)} cars`);

html = replaceById(html, 'count-hubs', String(meta.scored_hubs));
html = replaceById(html, 'count-peers', `${peers.brands.length} Brands`);
html = replaceById(html, 'count-watchlist', String(kpis.priority_watchlist_count));
html = replaceById(html, 'count-metros', `${meta.distinct_metros} Metros`);

html = replaceById(html, 'kpi-unanswered', `${kpis.unanswered_low_90d} open`);
html = replaceById(html, 'kpi-unanswered-sub', `Last 90d (Sep 19–Dec 18): ${kpis.unanswered_low_90d} of ${kpis.true_90d_low_star_count} open (${kpis.owner_reply_rate_low_90d}% replied) · Click →`);

html = replaceById(html, 'kpi-peer-gap', mallRow.gap_pp > 0 ? `+${mallRow.gap_pp}pp worse` : `${mallRow.gap_pp}pp better`);
html = replaceById(html, 'kpi-peer-gap-sub', `Last 90d: Spinny Car Hubs ${mallRow.spinny_low_share}% (n=${fmtNum(mallRow.spinny_r90)}) vs Cars24 Malls ${mallRow.cars24_low_share}% (n=${fmtNum(mallRow.cars24_r90)})`);

html = replaceById(html, 'kpi-lowstar', `${kpis.true_90d_low_star_share}%`);
html = replaceById(html, 'kpi-lowstar-sub', `Last 90d: ${kpis.true_90d_low_star_count} / ${fmtNum(meta.total_90d_reviews)} capped newest rev · avg ${kpis.true_90d_rating}★`);

html = replaceById(html, 'kpi-direction', `${kpis.sliding_hubs_count}↓ / ${kpis.improving_hubs_count}↑`);
html = replaceById(html, 'kpi-direction-sub', `Top ${topG.hubs} (${fmtPct1(topG.prior_low_share)}→${fmtPct1(topG.r90_low_share)}), bottom ${botG.hubs} (${fmtPct1(botG.prior_low_share)}→${fmtPct1(botG.r90_low_share)})`);

html = replaceById(html, 'kpi-inv-date-tag', esc(humanDate));
html = replaceById(html, 'kpi-inv-risk', `${fmtNum(kpis.inventory_at_risk)} cars`);
html = replaceById(html, 'kpi-inv-risk-sub', `Point-in-time ${esc(humanDate)} · ${kpis.inventory_at_risk_share}% of ${fmtNum(meta.total_live_inventory)} cars in ${kpis.at_risk_hubs_count} hubs &lt;75 (moves daily)`);

html = replaceById(html, 'kpi-insight-note', insightHtml);
html = replaceById(html, 'bifurcation-strip', bifurcationHtml);
html = replaceById(html, 'journey-lead-callout', journeyLeadHtml);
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
  `Snapshot ${esc(humanDate)} · ${meta.scored_hubs} Spinny hubs (n=${fmtNum(meta.total_9m_reviews)} 9m capped rev) + ${peers.brands.length - 1} peers (n=${fmtNum(meta.total_peer_9m_reviews)})`
);

fs.writeFileSync(htmlPath, html);
console.log('[5-prerender-html] Pre-rendered updated 70/30 scores, cap disclosure, 3-brand peer strip & lakshaypapneja6@gmail.com into index.html.');
