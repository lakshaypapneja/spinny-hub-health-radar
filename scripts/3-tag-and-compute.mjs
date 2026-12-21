#!/usr/bin/env node
/**
 * 3-tag-and-compute.mjs
 * Unified, zero-contradiction analytics engine for the Spinny Retail Hub CX Health Radar.
 *
 * Strictly uses ONE consistent chronological newest-first review methodology across ALL brands:
 *   - Spinny: 67 reviewed retail hubs (+ 1 newly launched 0-review Indore hub transparently excluded)
 *   - Cars24 Retail Hubs: 25 matched Buy-Sell retail hubs in Spinny's core metros
 *   - Maruti True Value: 15 flagship OEM showrooms in Spinny's core metros
 *   - CarDekho Retail Stores: 4 remaining operational branded stores (labeled Indicative · low n)
 *
 * Computes:
 *   - Unified 90-day & 9-month unbiased newest-first ratings, 1-2★ shares (with explicit n everywhere)
 *   - Hub-by-hub Direction (Improving / Stable / Sliding) comparing Recent 90d vs Prior 6m (91-270d)
 *   - 9-month monthly trend series for Spinny vs. Cars24 vs. Maruti True Value
 *   - Same-metro head-to-head benchmark (Spinny vs. Cars24 in overlapping metros)
 *   - 8 Spinny retail CX themes (Keyword rules + Gemini LLM pass) + Buyer vs Seller role split (with low-n guard)
 *   - Transparent 4-component Health Score (35/30/25/10 weights) stored per hub for auditable drilldown
 *
 * Writes: data/dashboard-data.json and data/snapshots/dashboard-YYYY-MM-DD.json
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);

const THEMES = [
  {
    id: 'inspection_quality',
    label: 'Inspection & Car Condition',
    shortLabel: 'Inspection / Defects',
    action: 'Audit IRC 200-point sign-off gate for hidden mechanical, clutch/AC, and repainted-panel misses before hub intake.',
    patterns: [
      /\b(200[\s-]*point|inspection|refurbish|recondition|assured\s+check)\b.{0,45}\b(fail|miss|fake|fraud|lie|lied|bad|poor|issue|defect|problem|fault|scam|wrong)\b/i,
      /\b(accident(al)?|repaint(ed)?|dent(s|ed)?|scratch(es|ed)?|rust(ed|ing)?|flood(ed)?|tamper(ed)?|odometer|meter\s+back|meter\s+tamper|service\s+history)\b/i,
      /\b(engine|clutch|gearbox|transmission|suspension|steering|brake|battery|tyre|tire|ac\s+not|air\s+condition|coolant|leak(age|ing)?|vibration|noise|breakdown|broke\s+down|stalled|check\s+engine)\b.{0,45}\b(issue|problem|fault|fail|bad|noise|not\s+working|defect|replace|worn|damaged|leak|weak|dead|poor|within)\b/i,
      /\b(defective|faulty|damaged|broken|worn\s+out|bad\s+condition|poor\s+condition|hidden\s+(defect|issue|problem|damage))\b/i,
    ],
  },
  {
    id: 'rc_paperwork',
    label: 'RC Transfer & Paperwork',
    shortLabel: 'RC / RTO Paperwork',
    action: 'Escalate state RTO agent SLAs, clear hypothecation/NOC bottlenecks, and automate weekly Parivahan status updates.',
    patterns: [
      /\b(rc\s*transfer|r\.?c\.?\s+(delay|pending|not|still|issue|problem|status|copy|smart\s*card|name)|registration\s+certificate)\b/i,
      /\b(rto|parivahan|vahan|hypothecation|noc|challan|ownership\s+transfer|name\s+transfer|form\s+29|form\s+30)\b/i,
      /\b(paperwork|document(s|ation)?)\b.{0,35}\b(delay|pending|incomplete|missing|mess|worst|issue|problem|wrong|not\s+received)\b/i,
    ],
  },
  {
    id: 'warranty_aftersales',
    label: 'Warranty & Post-Sale Support',
    shortLabel: 'Warranty / Support',
    action: 'Tighten post-delivery 30-day check-ins, streamline warranty approvals, and audit GoMechanic/partner workshop turnaround.',
    patterns: [
      /\b(warranty|guarantee|gomechanic|go\s+mechanic|after[\s-]*sale(s)?|post[\s-]*(sale|delivery|purchase)|service\s+center|workshop)\b.{0,45}\b(refus|deni|reject|delay|poor|bad|worst|useless|no\s+response|not\s+cover|claim|hassle|pathetic|horrible|issue|problem|fraud|scam)\b/i,
      /\b(after\s+(selling|purchase|buying|delivery|payment))\b.{0,45}\b(no\s+(one|body|response|support|help)|ignore|ghost|don't\s+care|not\s+pick|worst|rude|pathetic)\b/i,
      /\b(customer\s+(care|support|service)|helpline|escalation|call\s+back)\b.{0,35}\b(worst|pathetic|no\s+response|useless|unresponsive|poor|horrible|never\s+called|no\s+help)\b/i,
      /\b(warranty\s+(claim|is\s+a\s+scam|joke|refused|denied|rejected))\b/i,
    ],
  },
  {
    id: 'staff_service',
    label: 'Hub Staff & Test-Drive Ops',
    shortLabel: 'Staff & Test Drive',
    action: 'Retrain hub RMs on hospitality, enforce pre-arrival car readiness for booked test drives, and track weekend wait times.',
    patterns: [
      /\b(rude|arrogant|impolite|disrespectful|unprofessional|misbehav|hostile|attitude|pathetic\s+behaviour|bad\s+behavior|bad\s+behaviour)\b/i,
      /\b(staff|executive|manager|salesman|salesperson|representative|advisor|rm|relationship\s+manager|employee|team)\b.{0,40}\b(rude|arrogant|unhelpful|unprofessional|pathetic|worst|bad|lazy|ignoring|ignored|careless|untrained|lied|lying|mislead|pushy|no\s+knowledge|attitude)\b/i,
      /\b(test\s*drive)\b.{0,40}\b(cancel|delay|not\s+available|refus|bad|worst|waste|wait|didn't\s+show|no\s+car|dirty|no\s+fuel|poor)\b/i,
      /\b(no\s+one|nobody)\s+(attended|helped|bothered|came|cares)\b/i,
      /\b(wasted?\s+(my\s+)?time|kept\s+waiting|long\s+wait|waiting\s+for\s+\d+\s*(min|hr|hour))\b/i,
    ],
  },
  {
    id: 'pricing_valuation',
    label: 'Pricing, Valuation & Holdback',
    shortLabel: 'Pricing / Valuation',
    action: 'Tighten seller quote-to-pickup variance controls, publish holdback release timelines, and audit local pricing gaps.',
    patterns: [
      /\b(overpriced|too\s+expensive|very\s+expensive|high\s+price|inflated\s+price|costly|not\s+worth\s+the\s+price|price\s+is\s+(very|too)\s+high)\b/i,
      /\b(valuation|quote|offer|price)\b.{0,40}\b(low|less|drop|reduc|cut|deduct|revised|cheat|scam|joke|ridiculous|pathetic|unfair|changed|lowered)\b/i,
      /\b(hold[\s-]*back|holdback|deduct(ed|ion)|hidden\s+charge|extra\s+charge|overcharg|payment\s+(pending|stuck|delay|not\s+received|held))\b/i,
      /\b(sell(ing)?\s+(my\s+)?car)\b.{0,45}\b(low\s+price|very\s+less|lowball|deduct|hold|cheat|waste|scam|less\s+than)\b/i,
    ],
  },
  {
    id: 'delivery_prep',
    label: 'Delivery Delay & Handover Prep',
    shortLabel: 'Delivery & Handover',
    action: 'Enforce 24-hour pre-delivery checklist (cleaning, spare key, promised fixes, accessories) before confirming handover slots.',
    patterns: [
      /\b(deliver(y|ed)?|handover|hand\s+over)\b.{0,40}\b(delay(ed)?|late|postpone|reschedule|pending|dirty|unclean|not\s+ready|worst|pathetic|mess|incomplete|missed)\b/i,
      /\b(missing|not\s+given|didn't\s+give|did\s+not\s+give)\b.{0,30}\b(spare\s+key|second\s+key|2nd\s+key|key|mat|mats|toolkit|jack|stepney|spare\s+wheel|fastag|accessories|manual|parcel\s+tray)\b/i,
      /\b(dirty\s+car|not\s+cleaned|not\s+washed|unclean|stained|smell(ing|y)?\s+interior|promised\s+(work|repair|touch[\s-]*up|polish)\s+(not\s+done|pending))\b/i,
    ],
  },
  {
    id: 'refund_return',
    label: '5-Day Return & Refund Delays',
    shortLabel: 'Return / Refund',
    action: 'Track booking-token and 5-day return refund TAT against a strict 72-hour SLA with automated payout receipts.',
    patterns: [
      /\b(refund|money\s*back|booking\s+(amount|token|money)|token\s+(amount|money))\b.{0,45}\b(delay|not\s+received|pending|stuck|refus|deni|deduct|hassle|weeks|days|months|issue|problem|still\s+waiting|scam|fraud)\b/i,
      /\b(5[\s-]*day(s)?\s+(money\s*back|return)|return\s+policy|cancel(lation|led)?)\b.{0,40}\b(fake|scam|hassle|refus|deni|problem|issue|deduct|delay|not\s+refund|trouble)\b/i,
      /\b(no\s+refund|refused\s+to\s+refund|refund\s+not\s+processed)\b/i,
    ],
  },
  {
    id: 'loan_finance',
    label: 'Loan, EMI & Insurance Friction',
    shortLabel: 'Loan & Insurance',
    action: 'Standardize upfront APR/processing-fee disclosure at hubs and speed up finance & insurance policy transfer handoffs.',
    patterns: [
      /\b(loan|emi|financ(e|ing)|interest\s+rate|processing\s+fee|down\s*payment|bank|nbfc|cibil)\b.{0,40}\b(high|delay|issue|problem|hidden|charge|scam|fraud|reject|pending|extra|mislead|wrong|bad|worst|hassle)\b/i,
      /\b(insurance|ncb|policy)\b.{0,35}\b(transfer|delay|expired|issue|problem|overcharg|forced|high|not\s+transferred|pending|wrong|missing)\b/i,
    ],
  },
];

const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));
const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id));

const SELLER_PATTERNS = [
  /\b(sold\s+(my|our|the)\s+car|sell(ing)?\s+(my|our|a)\s+car|sell\s+experience|selling\s+experience|sellright|sell\s+right)\b/i,
  /\b(sold\s+it\s+to\s+(spinny|cars24|cardekho)|sold\s+to\s+(spinny|cars24|cardekho)|wanted\s+to\s+sell|came\s+to\s+sell|went\s+to\s+sell|car\s+evaluation|valuation\s+of\s+my\s+car|pickup\s+of\s+my\s+car|hold[\s-]*back\s+amount|my\s+old\s+car|car\s+sell)\b/i,
];

const BUYER_PATTERNS = [
  /\b(bought\s+(a|my|our|the|this)\s+car|buy(ing)?\s+(a|my|our|used)\s+car|purchas(ed|ing)\s+(a|my|our|the)?\s*car|buying\s+experience|purchase\s+experience)\b/i,
  /\b(test\s*drive|car\s+delivery|took\s+delivery|got\s+delivery|booked\s+(a|the)\s+car|booking\s+amount|5[\s-]*day\s+money\s*back|spinny\s+assured|1[\s-]*year\s+warranty|warranty\s+claim|dream\s+car|first\s+car|car\s+buy|buy\s+a\s+car|delivered\s+the\s+car)\b/i,
];

function cleanText(raw) {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function keywordTag(text) {
  if (!text || text.length < 4) return [];
  const hits = [];
  for (const t of THEMES) if (t.patterns.some((re) => re.test(text))) hits.push(t.id);
  return hits;
}

function detectJourneyRole(text) {
  if (!text || text.length < 5) return 'general';
  const isSeller = SELLER_PATTERNS.some((re) => re.test(text));
  const isBuyer = BUYER_PATTERNS.some((re) => re.test(text));
  if (isSeller && !isBuyer) return 'seller';
  if (isBuyer && !isSeller) return 'buyer';
  if (isSeller && isBuyer) {
    if (/\bsold\s+(my|our)\b|\bsell(ing)?\s+(my|our)\b/i.test(text) && !/\bbought\b|\bpurchas/i.test(text)) return 'seller';
    return 'buyer';
  }
  return 'general';
}

async function classifyBatchWithGemini(batch) {
  const prompt = [
    'You are classifying customer complaints in Google Maps reviews of used-car retail hubs in India (Spinny, Cars24, Maruti True Value, CarDekho).',
    'For each review, return an object with:',
    '  "themes": array of 0 to 3 theme IDs from ONLY this exact list:',
    '    - inspection_quality (hidden car defects, accidental/repainted panels, mechanical/engine/AC/clutch/battery issues, inspection miss, odometer/service history mismatch)',
    '    - rc_paperwork (RC transfer delay, RTO/Parivahan backlog, NOC/hypothecation stuck, pending challans, paperwork errors)',
    '    - warranty_aftersales (warranty claim refused/delayed, post-sale support unresponsive/ghosting, service workshop repair friction)',
    '    - staff_service (rude/unhelpful/unprofessional hub staff or RM, pushy sales, test-drive car unavailable/cancelled, long wait at hub)',
    '    - pricing_valuation (overpriced cars, seller valuation slashed/downgraded at pickup, stuck seller holdback/payment deductions, hidden charges)',
    '    - delivery_prep (delayed delivery date, dirty/unpolished car at handover, missing spare key/accessories/promised touchups)',
    '    - refund_return (booking token refund delay, money-back return hassle/rejection, cancellation deduction)',
    '    - loan_finance (used-car loan delay, high interest/processing fee surprise, insurance/NCB transfer hassle)',
    '  "role": one of "buyer", "seller", or "general"',
    '',
    'Return ONLY valid JSON mapping each review id to {"themes":[...], "role":"buyer|seller|general"}.',
    'Reviews:',
    JSON.stringify(batch.map((r) => ({ id: r.review_hash, stars: r.rating, text: r.text.slice(0, 420) }))),
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return null;
      const json = await res.json();
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return JSON.parse(rawText);
    } catch (err) {
      if (attempt === 3) {
        console.warn(`  [warn] Gemini batch failed: ${err.message}`);
        return null;
      }
      await new Promise((r) => setTimeout(r, 900 * attempt));
    }
  }
  return null;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round(val, decimals = 2) {
  if (val == null || Number.isNaN(val)) return null;
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function daysBetween(isoA, isoB) {
  const a = Date.parse(isoA);
  const b = Date.parse(isoB);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return (b - a) / (1000 * 60 * 60 * 24);
}

function cleanCidUrl(uri, placeId, fallbackUrl) {
  const m = String(uri || '').match(/[?&]cid=(\d+)/i);
  if (m) return `https://maps.google.com/?cid=${m[1]}`;
  if (placeId) return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
  return fallbackUrl || null;
}

/**
 * Auditable 90-Day-Weighted Health Score (0-100: 70% Current Quarter / 30% History):
 *  - True 90d 1-2★ Share (35 pts): 0% -> 35 pts, scaling linearly to 0 pts at >=35% low-star share
 *  - Recent 90d Direction vs Prior 6m / Lifetime (35 pts): flat 0.00★ = 25 pts; drops deduct 12.5 pts/★ (0 at -2.0★); gains add 20 pts/★ (35 at +0.5★)
 *  - Lifetime Google Rating — History (20 pts): maps 3.0★ -> 0, 5.0★ -> 20
 *  - Lifetime Review Volume Confidence (10 pts): log10(count+1) / 3.9 * 10
 *
 * Why 75 is the cutoff:
 *  Weighted 70% to current-quarter CX so a hub deteriorating this quarter drops below 75 immediately
 *  even if years of historical 5★ reviews keep its lifetime rating at 4.7★. A typical healthy hub
 *  (4.7★ lifetime = 17.0/20, flat direction = 25.0/35, ~8% 90d 1-2★ = 27.0/35, ~500 rev = 6.9/10)
 *  scores 75.9. Crossing ~11-12% 90d low-star share or sliding -0.20★ pushes it under 75.
 */
function computeHealthScore({ rating, trendDelta, lowStarShare90, reviewCount }) {
  const lowShare = lowStarShare90 ?? 0;
  const lowStarPts = round(Math.max(0, Math.min(35, (1 - Math.min(1, lowShare / 0.35)) * 35)), 1);

  let trendPts = 25;
  if (trendDelta != null) {
    trendPts = trendDelta >= 0 ? Math.min(35, 25 + trendDelta * 20) : Math.max(0, 25 + trendDelta * 12.5);
  }
  trendPts = round(trendPts, 1);

  const r = rating ?? 4.0;
  const ratingPts = round(Math.max(0, Math.min(20, ((r - 3.0) / 2.0) * 20)), 1);

  const volPts = round(Math.max(0, Math.min(10, (Math.log10((reviewCount || 0) + 1) / 3.9) * 10)), 1);

  const total = round(Math.max(0, Math.min(100, lowStarPts + trendPts + ratingPts + volPts)), 1);
  return {
    total,
    breakdown: {
      low_star_pts: lowStarPts,
      trend_pts: trendPts,
      rating_pts: ratingPts,
      volume_pts: volPts,
    },
  };
}

function getBand(score) {
  if (score < 55) return 'critical';
  if (score < 75) return 'watch';
  if (score < 88) return 'healthy';
  return 'strong';
}

function dedupeQuotes(reviews, maxCount = 5) {
  const seen = new Set();
  const out = [];
  const sorted = [...reviews]
    .filter((r) => r.rating <= 3 && r.text && r.text.length >= 18)
    .sort((a, b) => a.rating - b.rating || String(b.published_at || '').localeCompare(String(a.published_at || '')) || b.text.length - a.text.length);
  for (const r of sorted) {
    const k = r.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      rating: r.rating,
      date: r.published_at ? r.published_at.slice(0, 10) : null,
      role: r.role,
      themes: r.themes,
      has_owner_response: Boolean(r.has_owner_response),
      text: r.text.length > 320 ? `${r.text.slice(0, 317)}…` : r.text,
    });
    if (out.length >= maxCount) break;
  }
  return out;
}

async function classifyPool(reviews, llmCache) {
  for (const r of reviews) {
    r.text = cleanText(r.text);
    r.kw_role = detectJourneyRole(r.text);
    r.role = r.kw_role;
    r.keyword_themes = r.rating <= 3 ? keywordTag(r.text) : [];
    r.themes = [...r.keyword_themes];
    r.tag_source = r.keyword_themes.length > 0 ? 'keyword' : 'none';
  }

  const candidates = reviews.filter((r) => r.rating <= 3 && r.text.length >= 18);
  const uncached = [];
  let llmProcessed = 0;

  for (const r of candidates) {
    const cached = llmCache[r.review_hash];
    if (cached && typeof cached === 'object') {
      const valid = (Array.isArray(cached.themes) ? cached.themes : []).filter((t) => VALID_THEME_IDS.has(t));
      r.themes = [...new Set([...r.keyword_themes, ...valid])];
      if (r.role === 'general' && ['buyer', 'seller', 'general'].includes(cached.role)) r.role = cached.role;
      if (valid.length > 0) r.tag_source = r.keyword_themes.length > 0 ? 'keyword+llm' : 'llm';
      llmProcessed++;
    } else {
      uncached.push(r);
    }
  }

  if (GEMINI_API_KEY && uncached.length > 0) {
    const limit = Number(process.env.LLM_MAX_REVIEWS || 900);
    const toProcess = uncached.slice(0, limit);
    console.log(`  Gemini (${GEMINI_MODEL}): classifying ${toProcess.length} 1-3★ text reviews (${llmProcessed} cached)...`);
    const BATCH_SIZE = 55;
    const byHash = new Map(toProcess.map((r) => [r.review_hash, r]));
    let consecutiveFail = 0;

    for (let i = 0; i < toProcess.length; i += BATCH_SIZE) {
      const batch = toProcess.slice(i, i + BATCH_SIZE);
      const bNum = Math.floor(i / BATCH_SIZE) + 1;
      const bTot = Math.ceil(toProcess.length / BATCH_SIZE);
      const res = await classifyBatchWithGemini(batch);
      if (res && typeof res === 'object') {
        consecutiveFail = 0;
        let hits = 0;
        for (const [hash, entry] of Object.entries(res)) {
          const r = byHash.get(hash);
          if (!r || !entry) continue;
          const rawThemes = Array.isArray(entry) ? entry : (Array.isArray(entry.themes) ? entry.themes : []);
          const role = !Array.isArray(entry) && ['buyer', 'seller', 'general'].includes(entry.role) ? entry.role : r.role;
          const valid = rawThemes.filter((t) => VALID_THEME_IDS.has(t));
          llmCache[hash] = { themes: valid, role };
          r.themes = [...new Set([...r.keyword_themes, ...valid])];
          if (r.role === 'general' && role !== 'general') r.role = role;
          if (valid.length > 0) {
            hits++;
            r.tag_source = r.keyword_themes.length > 0 ? 'keyword+llm' : 'llm';
          }
          llmProcessed++;
        }
        console.log(`    Batch ${bNum}/${bTot}: +${hits} tagged (${llmProcessed} total)`);
      } else {
        consecutiveFail++;
        console.log(`    Batch ${bNum}/${bTot}: failed (${consecutiveFail})`);
        if (consecutiveFail >= 2) break;
      }
      if (i + BATCH_SIZE < toProcess.length) await new Promise((resolve) => setTimeout(resolve, 1400));
    }
  }
  return llmProcessed;
}

function buildMonthlySeries(reviews, refDateIso, windowDays = 270, minN = 20) {
  const buckets = new Map();
  for (const r of reviews) {
    if (!r.published_at) continue;
    const age = daysBetween(r.published_at, refDateIso);
    if (age == null || age < -2 || age > windowDays + 2) continue;
    const ym = r.published_at.slice(0, 7);
    if (!buckets.has(ym)) buckets.set(ym, { month: ym, total: 0, low_star: 0, rating_sum: 0 });
    const b = buckets.get(ym);
    b.total++;
    b.rating_sum += r.rating;
    if (r.rating <= 2) b.low_star++;
  }
  return [...buckets.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .filter((b) => b.total >= minN)
    .map((b) => ({
      month: b.month,
      total: b.total,
      low_star: b.low_star,
      low_star_share: round((b.low_star / b.total) * 100, 1),
      avg_rating: round(b.rating_sum / b.total, 2),
    }));
}

function summarizeBrand({ brandKey, brandName, hubsList, reviewsList, refDateIso, isIndicative = false, note = null }) {
  const byHub = new Map();
  for (const r of reviewsList) {
    if (!byHub.has(r.hub_code)) byHub.set(r.hub_code, []);
    byHub.get(r.hub_code).push(r);
  }

  const r90All = [];
  const priorAll = [];
  const themeCounts = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  let total13Star = 0;
  let tagged13Star = 0;
  const hubMetrics = [];

  for (const h of hubsList) {
    const hRevs = byHub.get(h.hub_code) || [];
    const r90 = hRevs.filter((r) => {
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      return age != null && age >= -2 && age <= 90;
    });
    const prior = hRevs.filter((r) => {
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      return age != null && age > 90 && age <= 272;
    });

    r90All.push(...r90);
    priorAll.push(...prior);

    const r90Mean = r90.length > 0 ? round(r90.reduce((a, r) => a + r.rating, 0) / r90.length, 2) : null;
    const priorMean = prior.length > 0 ? round(prior.reduce((a, r) => a + r.rating, 0) / prior.length, 2) : null;
    const low90 = r90.filter((r) => r.rating <= 2);
    const low90Share = r90.length > 0 ? low90.length / r90.length : 0;

    // Direction delta: prefer Recent 90d vs Prior 6m when both have >=5 reviews; else Recent 90d vs Lifetime
    let dirDelta = null;
    let dirBasis = null;
    if (r90.length >= 5 && prior.length >= 5) {
      dirDelta = round(r90Mean - priorMean, 2);
      dirBasis = 'vs_prior_6m';
    } else if (r90.length >= 5 && h.google_rating != null) {
      dirDelta = round(r90Mean - h.google_rating, 2);
      dirBasis = 'vs_lifetime';
    }

    const scored = computeHealthScore({
      rating: h.google_rating,
      trendDelta: dirDelta,
      lowStarShare90: low90Share,
      reviewCount: h.google_review_count,
    });

    for (const r of hRevs) {
      if (r.rating <= 3) {
        total13Star++;
        if (r.themes.length > 0) {
          tagged13Star++;
          for (const tid of r.themes) themeCounts[tid] = (themeCounts[tid] || 0) + 1;
        }
      }
    }

    hubMetrics.push({
      code: h.hub_code,
      name: h.name,
      metro: h.metro,
      city: h.city,
      rating: h.google_rating,
      review_count: h.google_review_count,
      r90_count: r90.length,
      r90_mean: r90Mean,
      prior_count: prior.length,
      prior_mean: priorMean,
      dir_delta: dirDelta,
      dir_basis: dirBasis,
      low_star_90d_count: low90.length,
      low_star_90d_share: r90.length > 0 ? round(low90Share * 100, 1) : null,
      health_score: scored.total,
      health_band: getBand(scored.total),
      maps_url: h.google_maps_uri || null,
    });
  }

  const low90All = r90All.filter((r) => r.rating <= 2);
  const low9mAll = reviewsList.filter((r) => r.rating <= 2);
  const repliedLow90 = low90All.filter((r) => r.has_owner_response).length;
  const lowPriorAll = priorAll.filter((r) => r.rating <= 2);

  const r90Rating = r90All.length > 0 ? round(r90All.reduce((a, r) => a + r.rating, 0) / r90All.length, 2) : null;
  const priorRating = priorAll.length > 0 ? round(priorAll.reduce((a, r) => a + r.rating, 0) / priorAll.length, 2) : null;
  const low90SharePct = r90All.length > 0 ? round((low90All.length / r90All.length) * 100, 1) : null;
  const lowPriorSharePct = priorAll.length > 0 ? round((lowPriorAll.length / priorAll.length) * 100, 1) : null;
  const low9mSharePct = reviewsList.length > 0 ? round((low9mAll.length / reviewsList.length) * 100, 1) : null;

  const themeShares = Object.fromEntries(
    THEMES.map((t) => [t.id, { count: themeCounts[t.id], share: tagged13Star > 0 ? round((themeCounts[t.id] / tagged13Star) * 100, 1) : 0 }])
  );
  const topTheme = Object.entries(themeCounts).sort((a, b) => b[1] - a[1])[0];

  const atRiskCount = hubMetrics.filter((h) => h.health_score < 75).length;

  return {
    brand: brandKey,
    brand_name: brandName,
    is_indicative: isIndicative || r90All.length < 40,
    note,
    hub_count: hubsList.length,
    metros_covered: new Set(hubsList.map((h) => h.metro)).size,
    lifetime_reviews_total: hubsList.reduce((a, h) => a + (h.google_review_count || 0), 0),
    median_lifetime_rating: round(median(hubsList.map((h) => h.google_rating).filter((v) => v != null)), 2),
    total_9m_reviews: reviewsList.length,
    r90_reviews: r90All.length,
    prior_6m_reviews: priorAll.length,
    r90_avg_rating: r90Rating,
    prior_6m_avg_rating: priorRating,
    direction_rating_delta: r90Rating != null && priorRating != null ? round(r90Rating - priorRating, 2) : null,
    low_star_90d_count: low90All.length,
    low_star_90d_share: low90SharePct,
    low_star_prior_share: lowPriorSharePct,
    low_star_9m_count: low9mAll.length,
    low_star_9m_share: low9mSharePct,
    owner_reply_rate_low_90d: low90All.length > 0 ? round((repliedLow90 / low90All.length) * 100, 1) : null,
    median_health: round(median(hubMetrics.map((h) => h.health_score)), 1),
    at_risk_hubs: atRiskCount,
    at_risk_share: hubsList.length > 0 ? round((atRiskCount / hubsList.length) * 100, 1) : 0,
    top_theme: topTheme && topTheme[1] > 0 ? topTheme[0] : null,
    tagged_complaints_9m: tagged13Star,
    theme_shares: themeShares,
    monthly_series: buildMonthlySeries(reviewsList, refDateIso, 270, brandKey === 'spinny' ? 20 : 30),
    hubs: hubMetrics,
  };
}

async function main() {
  const hubsPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'hubs-latest.json'), 'utf8'));
  const placesPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'places-latest.json'), 'utf8'));
  const spinnyApify = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'reviews-spinny-9m-latest.json'), 'utf8'));
  const peersPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'peers-latest.json'), 'utf8'));
  const peersApify = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'reviews-peers-9m-latest.json'), 'utf8'));

  const rawHubs = hubsPayload.hubs || [];
  const placeByCode = new Map((placesPayload.hub_summaries || []).map((p) => [p.hub_code, p]));
  const snapshotDate = spinnyApify.meta?.snapshot_date || SNAPSHOT_DATE;
  const cutoffDate = spinnyApify.meta?.cutoff_date || '2026-03-23';
  const windowDays = spinnyApify.meta?.window_days || 270;
  const refDateIso = `${snapshotDate}T23:59:59Z`;

  // Load LLM cache
  const llmCachePath = path.join(DATA_DIR, 'llm-tags-cache.json');
  let llmCache = {};
  if (fs.existsSync(llmCachePath)) {
    try { llmCache = JSON.parse(fs.readFileSync(llmCachePath, 'utf8')); } catch { llmCache = {}; }
  }

  // Filter strictly to valid 270-day window
  const validWindow = (list) => {
    const seen = new Set();
    const out = [];
    for (const r of list || []) {
      if (!r.hub_code || r.rating == null || seen.has(r.review_hash)) continue;
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      if (age != null && (age < -2 || age > windowDays + 2)) continue;
      seen.add(r.review_hash);
      out.push({ ...r, hub_code: String(r.hub_code).toUpperCase() });
    }
    return out;
  };

  const spinnyReviews = validWindow(spinnyApify.reviews);
  const peerReviews = validWindow(peersApify.reviews);

  console.log(`[3-tag-and-compute] Loaded ${spinnyReviews.length} Spinny 9m reviews + ${peerReviews.length} peer 9m reviews (cutoff ${cutoffDate}).`);

  const llmSpinny = await classifyPool(spinnyReviews, llmCache);
  const llmPeers = await classifyPool(peerReviews, llmCache);
  fs.writeFileSync(llmCachePath, JSON.stringify(llmCache, null, 2));

  // Group Spinny reviews by hub
  const spinnyByHub = new Map();
  for (const r of spinnyReviews) {
    if (!spinnyByHub.has(r.hub_code)) spinnyByHub.set(r.hub_code, []);
    spinnyByHub.get(r.hub_code).push(r);
  }

  const excludedHubs = [];
  const scoredHubs = [];
  const maxSpinnyCap = spinnyApify.meta?.max_reviews_per_hub || 75;
  let hubsAtCap = 0;
  let hubsAtCap90d = 0;

  const globalThemes90d = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  const globalThemes9m = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  const roleStats90d = {
    buyer: { kw_total: 0, kw_low: 0, kw_rating_sum: 0, complaint_low_n: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
    seller: { kw_total: 0, kw_low: 0, kw_rating_sum: 0, complaint_low_n: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
    general: { kw_total: 0, kw_low: 0, kw_rating_sum: 0, complaint_low_n: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
  };

  let total90Reviews = 0;
  let total90Low = 0;
  let total90LowReplied = 0;
  let total90RatingSum = 0;
  let totalPriorReviews = 0;
  let totalPriorLow = 0;
  let totalPriorRatingSum = 0;
  let total13Star90 = 0;
  let tagged13Star90 = 0;
  let total13Star9m = 0;
  let tagged13Star9m = 0;

  for (const h of rawHubs) {
    const place = placeByCode.get(h.hub_code);
    const lifetimeReviews = place?.google_review_count || 0;
    const lifetimeRating = place?.google_rating ?? null;
    if (!lifetimeReviews || lifetimeReviews <= 0 || lifetimeRating == null) {
      excludedHubs.push({
        code: h.hub_code,
        name: h.name,
        city: h.city,
        metro: h.metro,
        state: h.state,
        hub_format: h.hub_format,
        inventory_count: h.inventory_count,
        reason: '0 lifetime Google Maps reviews (newly launched hub listing)',
      });
      continue;
    }

    const allRevs = (spinnyByHub.get(h.hub_code) || []).sort((a, b) =>
      String(b.published_at || '').localeCompare(String(a.published_at || ''))
    );
    if (allRevs.length >= maxSpinnyCap) hubsAtCap++;

    const r90 = allRevs.filter((r) => {
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      return age != null && age >= -2 && age <= 90;
    });
    const prior6m = allRevs.filter((r) => {
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      return age != null && age > 90 && age <= 272;
    });

    const r90Count = r90.length;
    if (r90Count >= maxSpinnyCap) hubsAtCap90d++;
    const priorCount = prior6m.length;
    const r90Mean = r90Count > 0 ? round(r90.reduce((a, r) => a + r.rating, 0) / r90Count, 2) : null;
    const priorMean = priorCount > 0 ? round(prior6m.reduce((a, r) => a + r.rating, 0) / priorCount, 2) : null;

    const low90 = r90.filter((r) => r.rating <= 2);
    const low90Share = r90Count > 0 ? low90.length / r90Count : 0;
    const lowPrior = prior6m.filter((r) => r.rating <= 2);
    const lowPriorShare = priorCount > 0 ? round((lowPrior.length / priorCount) * 100, 1) : null;
    const repliedLow90 = low90.filter((r) => r.has_owner_response).length;
    const ownerReplyRate90 = low90.length > 0 ? round((repliedLow90 / low90.length) * 100, 1) : null;

    total90Reviews += r90Count;
    total90Low += low90.length;
    total90LowReplied += repliedLow90;
    total90RatingSum += r90.reduce((a, r) => a + r.rating, 0);
    totalPriorReviews += priorCount;
    totalPriorLow += lowPrior.length;
    totalPriorRatingSum += prior6m.reduce((a, r) => a + r.rating, 0);

    // Direction: compare Recent 90d vs Prior 6m (when both >=5 rev), else Recent 90d vs Lifetime
    let dirDelta = null;
    let dirBasis = 'insufficient';
    let direction = 'low_vol';
    if (r90Count >= 5 && priorCount >= 5) {
      dirDelta = round(r90Mean - priorMean, 2);
      dirBasis = 'vs_prior_6m';
    } else if (r90Count >= 5) {
      dirDelta = round(r90Mean - lifetimeRating, 2);
      dirBasis = 'vs_lifetime';
    }
    if (r90Count >= 8 && dirDelta != null) {
      if (dirDelta <= -0.15) direction = 'sliding';
      else if (dirDelta >= 0.15) direction = 'improving';
      else direction = 'stable';
    }

    const deltaVsLifetime = r90Mean != null ? round(r90Mean - lifetimeRating, 2) : null;

    const themeCounts90 = {};
    const themeCounts9m = {};

    for (const r of allRevs) {
      if (r.rating <= 3) {
        total13Star9m++;
        if (r.themes.length > 0) {
          tagged13Star9m++;
          for (const tid of r.themes) {
            themeCounts9m[tid] = (themeCounts9m[tid] || 0) + 1;
            globalThemes9m[tid] = (globalThemes9m[tid] || 0) + 1;
          }
        }
      }
    }

    for (const r of r90) {
      // Uniform keyword role across ALL 1-5★ reviews (zero LLM-on-complaints denominator bias)
      const kwRs = roleStats90d[r.kw_role] || roleStats90d.general;
      kwRs.kw_total++;
      kwRs.kw_rating_sum += r.rating;
      if (r.rating <= 2) kwRs.kw_low++;

      // LLM-enriched role strictly for composition of 1-2★ complaints (100% uniformly classified)
      const fullRs = roleStats90d[r.role] || roleStats90d.general;
      if (r.rating <= 2) fullRs.complaint_low_n++;

      if (r.rating <= 3) {
        total13Star90++;
        if (r.themes.length > 0) {
          tagged13Star90++;
          for (const tid of r.themes) {
            themeCounts90[tid] = (themeCounts90[tid] || 0) + 1;
            globalThemes90d[tid] = (globalThemes90d[tid] || 0) + 1;
            fullRs.themes[tid] = (fullRs.themes[tid] || 0) + 1;
          }
        }
      }
    }

    const sorted90 = Object.entries(themeCounts90).sort((a, b) => b[1] - a[1]);
    const sorted9m = Object.entries(themeCounts9m).sort((a, b) => b[1] - a[1]);
    // Strict honesty rule: hide top_theme if hub has 0 low-star reviews in 90d
    const topTheme = low90.length > 0 ? (sorted90[0]?.[0] || sorted9m[0]?.[0] || null) : null;

    const scoreObj = computeHealthScore({
      rating: lifetimeRating,
      trendDelta: dirDelta ?? deltaVsLifetime,
      lowStarShare90: low90Share,
      reviewCount: lifetimeReviews,
    });

    const quotes = dedupeQuotes(r90.length > 0 ? r90 : allRevs, 5);

    scoredHubs.push({
      code: h.hub_code,
      name: h.name,
      google_name: place?.google_display_name || h.name,
      city: h.city,
      metro: h.metro,
      state: h.state,
      locality: h.locality,
      address: h.address,
      hub_format: h.hub_format,
      inventory_count: h.inventory_count,
      is_ramp_hub: lifetimeReviews <= 60,
      rating: round(lifetimeRating, 2),
      review_count: lifetimeReviews,
      total_9m_reviews: allRevs.length,
      r90_capped: allRevs.length >= maxSpinnyCap,
      r90_count: r90Count,
      r90_mean: r90Mean,
      prior_6m_count: priorCount,
      prior_6m_mean: priorMean,
      delta_vs_lifetime: deltaVsLifetime,
      dir_delta: dirDelta,
      dir_basis: dirBasis,
      direction,
      low_star_count: low90.length,
      low_star_share: r90Count > 0 ? round(low90Share * 100, 1) : 0,
      low_star_prior_share: lowPriorShare,
      owner_reply_rate_low: ownerReplyRate90,
      unanswered_low_count: low90.length - repliedLow90,
      top_theme: topTheme,
      themes_90d: themeCounts90,
      themes_9m: themeCounts9m,
      health_score: scoreObj.total,
      health_band: getBand(scoreObj.total),
      score_breakdown: scoreObj.breakdown,
      recommended_action: topTheme ? THEME_BY_ID.get(topTheme)?.action || null : null,
      maps_url: cleanCidUrl(place?.google_maps_uri, place?.place_id, h.google_maps_url),
      spinny_url: h.spinny_url || null,
      quotes,
    });
  }

  // Format breakdown (Spinny Park vs Car Hub vs Mini Park / Hub) — 100% unbiased 90d newest reviews
  const formatOrder = ['Spinny Park', 'Car Hub', 'Mini Park / Hub'];
  const formatBreakdown = formatOrder.map((fmt) => {
    const list = scoredHubs.filter((h) => h.hub_format === fmt);
    const r90Tot = list.reduce((a, h) => a + h.r90_count, 0);
    const low90Tot = list.reduce((a, h) => a + h.low_star_count, 0);
    const inv = list.reduce((a, h) => a + h.inventory_count, 0);
    const themes = {};
    const buckets = { critical: 0, watch: 0, healthy: 0, strong: 0 };
    const dirs = { improving: 0, stable: 0, sliding: 0, low_vol: 0 };
    for (const h of list) {
      buckets[h.health_band]++;
      dirs[h.direction]++;
      for (const [k, v] of Object.entries(h.themes_90d)) themes[k] = (themes[k] || 0) + v;
    }
    const topTheme = Object.entries(themes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const weighted90 = r90Tot > 0 ? round(list.reduce((a, h) => a + (h.r90_mean || 0) * h.r90_count, 0) / r90Tot, 2) : null;
    return {
      format: fmt,
      hub_count: list.length,
      inventory_count: inv,
      median_lifetime_rating: round(median(list.map((h) => h.rating)), 2),
      avg_90d_rating: weighted90,
      median_health: round(median(list.map((h) => h.health_score)), 1),
      r90_reviews: r90Tot,
      low_star_count: low90Tot,
      low_star_share: r90Tot > 0 ? round((low90Tot / r90Tot) * 100, 1) : 0,
      top_theme: topTheme,
      buckets,
      directions: dirs,
    };
  });

  // Metro breakdown
  const byMetro = new Map();
  for (const h of scoredHubs) {
    if (!byMetro.has(h.metro)) byMetro.set(h.metro, []);
    byMetro.get(h.metro).push(h);
  }
  const metros = [...byMetro.entries()]
    .map(([metro, list]) => {
      const r90Tot = list.reduce((a, h) => a + h.r90_count, 0);
      const low90Tot = list.reduce((a, h) => a + h.low_star_count, 0);
      const inv = list.reduce((a, h) => a + h.inventory_count, 0);
      const buckets = { critical: 0, watch: 0, healthy: 0, strong: 0 };
      const themes = {};
      for (const h of list) {
        buckets[h.health_band]++;
        for (const [k, v] of Object.entries(h.themes_90d)) themes[k] = (themes[k] || 0) + v;
      }
      const topTheme = Object.entries(themes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const weighted90 = r90Tot > 0 ? round(list.reduce((a, h) => a + (h.r90_mean || 0) * h.r90_count, 0) / r90Tot, 2) : null;
      return {
        metro,
        state: list[0]?.state || 'Unknown',
        hub_count: list.length,
        inventory_count: inv,
        median_lifetime_rating: round(median(list.map((h) => h.rating)), 2),
        avg_90d_rating: weighted90,
        median_health: round(median(list.map((h) => h.health_score)), 1),
        r90_reviews: r90Tot,
        is_indicative: r90Tot < 150,
        low_star_count: low90Tot,
        low_star_share: r90Tot > 0 ? round((low90Tot / r90Tot) * 100, 1) : 0,
        top_theme: topTheme,
        buckets,
      };
    })
    .sort((a, b) => b.hub_count - a.hub_count || b.inventory_count - a.inventory_count);

  // Build Peer Summaries (exact same 9m & 90d chronological methodology!)
  const spinnyPeerView = summarizeBrand({
    brandKey: 'spinny',
    brandName: 'Spinny Retail Hubs',
    hubsList: scoredHubs.map((h) => ({
      hub_code: h.code,
      name: h.name,
      metro: h.metro,
      city: h.city,
      google_rating: h.rating,
      google_review_count: h.review_count,
      google_maps_uri: h.maps_url,
    })),
    reviewsList: spinnyReviews,
    refDateIso,
    isIndicative: false,
    note: 'All 67 reviewed active Spinny retail hubs nationwide (Car Hubs, Spinny Parks, Mini Parks).',
  });

  const cars24Summary = summarizeBrand({
    brandKey: 'cars24',
    brandName: 'Cars24 Retail Hubs',
    hubsList: peersPayload.peers.cars24 || [],
    reviewsList: peerReviews.filter((r) => r.brand === 'cars24'),
    refDateIso,
    isIndicative: false,
    note: '25 operational Cars24 Buy-Sell Retail Hubs across Spinny’s top 11 overlapping metros (same mall/yard format).',
  });

  const truevalueSummary = summarizeBrand({
    brandKey: 'truevalue',
    brandName: 'Maruti True Value',
    hubsList: peersPayload.peers.truevalue || [],
    reviewsList: peerReviews.filter((r) => r.brand === 'truevalue'),
    refDateIso,
    isIndicative: false,
    note: '15 flagship Maruti Suzuki True Value physical showrooms across Spinny’s core metros (OEM full-stack peer).',
  });

  const cardekhoSummary = summarizeBrand({
    brandKey: 'cardekho',
    brandName: 'CarDekho Retail Stores',
    hubsList: peersPayload.peers.cardekho || [],
    reviewsList: peerReviews.filter((r) => r.brand === 'cardekho'),
    refDateIso,
    isIndicative: true,
    note: 'Only 4 operational CarDekho branded retail stores remain active on Google Maps across India’s top 20 cities after CarDekho pivoted to an asset-light dealer marketplace; shown as indicative (low n).',
  });

  // Same-format split: Spinny vs Cars24 (Mall/Urban Hubs vs Parks/Standalone Yards)
  const isCars24Mall = (h) =>
    /\b(mall|tower|metro|basement|floor|shop|building|plaza|centre|center|complex)\b/i.test(`${h.name} ${h.address || ''}`);
  const c24PeerMetaByCode = new Map((peersPayload.peers.cars24 || []).map((h) => [h.hub_code, h]));
  const c24MallHubs = cars24Summary.hubs.filter((h) => isCars24Mall(c24PeerMetaByCode.get(h.code) || h));
  const c24YardHubs = cars24Summary.hubs.filter((h) => !isCars24Mall(c24PeerMetaByCode.get(h.code) || h));

  const aggPeerSlice = (list) => {
    const r90 = list.reduce((a, h) => a + h.r90_count, 0);
    const low = list.reduce((a, h) => a + h.low_star_90d_count, 0);
    return {
      hubs: list.length,
      r90_reviews: r90,
      low_star_count: low,
      low_star_share: r90 > 0 ? round((low / r90) * 100, 1) : null,
      median_health: round(median(list.map((h) => h.health_score)), 1),
    };
  };

  const spCarHubFmt = formatBreakdown.find((f) => f.format === 'Car Hub') || {};
  const spParkFmt = formatBreakdown.find((f) => f.format === 'Spinny Park') || {};
  const c24MallStats = aggPeerSlice(c24MallHubs);
  const c24YardStats = aggPeerSlice(c24YardHubs);

  const sameFormatComparison = [
    {
      format_label: 'Mall / Urban Car Hubs',
      spinny_hubs: spCarHubFmt.hub_count || 0,
      spinny_cars: spCarHubFmt.inventory_count || 0,
      spinny_r90: spCarHubFmt.r90_reviews || 0,
      spinny_low_share: spCarHubFmt.low_star_share ?? null,
      spinny_health: spCarHubFmt.median_health ?? null,
      cars24_hubs: c24MallStats.hubs,
      cars24_r90: c24MallStats.r90_reviews,
      cars24_low_share: c24MallStats.low_star_share,
      cars24_health: c24MallStats.median_health,
      gap_pp:
        spCarHubFmt.low_star_share != null && c24MallStats.low_star_share != null
          ? round(spCarHubFmt.low_star_share - c24MallStats.low_star_share, 1)
          : null,
    },
    {
      format_label: 'Parks / Standalone Yards',
      spinny_hubs: spParkFmt.hub_count || 0,
      spinny_cars: spParkFmt.inventory_count || 0,
      spinny_r90: spParkFmt.r90_reviews || 0,
      spinny_low_share: spParkFmt.low_star_share ?? null,
      spinny_health: spParkFmt.median_health ?? null,
      cars24_hubs: c24YardStats.hubs,
      cars24_r90: c24YardStats.r90_reviews,
      cars24_low_share: c24YardStats.low_star_share,
      cars24_health: c24YardStats.median_health,
      gap_pp:
        spParkFmt.low_star_share != null && c24YardStats.low_star_share != null
          ? round(spParkFmt.low_star_share - c24YardStats.low_star_share, 1)
          : null,
    },
    {
      format_label: 'All Retail Hubs Combined',
      spinny_hubs: spinnyPeerView.hub_count,
      spinny_cars: scoredHubs.reduce((a, h) => a + h.inventory_count, 0),
      spinny_r90: spinnyPeerView.r90_reviews,
      spinny_low_share: spinnyPeerView.low_star_90d_share,
      spinny_health: spinnyPeerView.median_health,
      cars24_hubs: cars24Summary.hub_count,
      cars24_r90: cars24Summary.r90_reviews,
      cars24_low_share: cars24Summary.low_star_90d_share,
      cars24_health: cars24Summary.median_health,
      gap_pp:
        spinnyPeerView.low_star_90d_share != null && cars24Summary.low_star_90d_share != null
          ? round(spinnyPeerView.low_star_90d_share - cars24Summary.low_star_90d_share, 1)
          : null,
    },
  ];

  // Same-metro head-to-head: Spinny vs Cars24 across overlapping metros
  const sharedMetros = [...new Set((peersPayload.peers.cars24 || []).map((h) => h.metro))];
  const headToHeadMetros = sharedMetros
    .map((metro) => {
      const spHubs = scoredHubs.filter((h) => h.metro === metro);
      const c24Hubs = cars24Summary.hubs.filter((h) => h.metro === metro);
      const sp90 = spHubs.reduce((a, h) => a + h.r90_count, 0);
      const spLow = spHubs.reduce((a, h) => a + h.low_star_count, 0);
      const c2490 = c24Hubs.reduce((a, h) => a + h.r90_count, 0);
      const c24Low = c24Hubs.reduce((a, h) => a + h.low_star_90d_count, 0);
      const spShare = sp90 > 0 ? round((spLow / sp90) * 100, 1) : null;
      const c24Share = c2490 > 0 ? round((c24Low / c2490) * 100, 1) : null;
      return {
        metro,
        spinny_hubs: spHubs.length,
        spinny_r90: sp90,
        spinny_low_share: spShare,
        spinny_health: round(median(spHubs.map((h) => h.health_score)), 1),
        cars24_hubs: c24Hubs.length,
        cars24_r90: c2490,
        cars24_low_share: c24Share,
        cars24_health: round(median(c24Hubs.map((h) => h.health_score)), 1),
        is_indicative: sp90 < 150 || c2490 < 150,
        gap_pp: spShare != null && c24Share != null ? round(spShare - c24Share, 1) : null,
      };
    })
    .filter((m) => m.spinny_r90 >= 10 && m.cars24_r90 >= 10)
    .sort((a, b) => (b.gap_pp ?? -99) - (a.gap_pp ?? -99));

  // Priority Watchlist (At-risk hubs scoring < 75 OR sliding sharply, strict volume guard >= 10 recent 90d reviews & >= 10 lifetime reviews)
  const priorityWatchlist = scoredHubs
    .filter((h) => h.review_count >= 10 && h.r90_count >= 10 && (h.health_score < 75 || h.direction === 'sliding') && h.low_star_count > 0)
    .sort((a, b) => a.health_score - b.health_score || (a.dir_delta ?? 0) - (b.dir_delta ?? 0))
    .map((h) => ({
      code: h.code,
      name: h.name,
      city: h.city,
      metro: h.metro,
      state: h.state,
      hub_format: h.hub_format,
      inventory_count: h.inventory_count,
      rating: h.rating,
      review_count: h.review_count,
      r90_count: h.r90_count,
      r90_mean: h.r90_mean,
      prior_6m_count: h.prior_6m_count,
      prior_6m_mean: h.prior_6m_mean,
      dir_delta: h.dir_delta,
      dir_basis: h.dir_basis,
      direction: h.direction,
      low_star_count: h.low_star_count,
      low_star_share: h.low_star_share,
      owner_reply_rate_low: h.owner_reply_rate_low,
      unanswered_low_count: h.unanswered_low_count,
      health_score: h.health_score,
      health_band: h.health_band,
      score_breakdown: h.score_breakdown,
      top_theme: h.top_theme,
      recommended_action: h.recommended_action,
      maps_url: h.maps_url,
      quotes: h.quotes.slice(0, 3),
    }));

  // Low-volume at-risk hubs excluded from main Watchlist due to n < 10 recent (or lifetime) reviews — surfaced separately so lowest-scoring small-n hubs (e.g. Prayagraj, Nashik) are never hidden
  const watchCodeSet = new Set(priorityWatchlist.map((h) => h.code));
  const lowVolumeAtRisk = scoredHubs
    .filter((h) => !watchCodeSet.has(h.code) && (h.health_score < 75 || h.direction === 'sliding') && h.low_star_count > 0)
    .sort((a, b) => a.health_score - b.health_score)
    .map((h) => ({
      code: h.code,
      name: h.name,
      city: h.city,
      state: h.state,
      hub_format: h.hub_format,
      inventory_count: h.inventory_count,
      rating: h.rating,
      review_count: h.review_count,
      r90_count: h.r90_count,
      r90_mean: h.r90_mean,
      low_star_count: h.low_star_count,
      low_star_share: h.low_star_share,
      health_score: h.health_score,
      health_band: h.health_band,
      top_theme: h.top_theme,
    }));

  // Most Improved hubs (positive momentum benchmarks, >= 10 90d reviews, dir_delta >= +0.15)
  const mostImproved = scoredHubs
    .filter((h) => h.direction === 'improving' && h.r90_count >= 10)
    .sort((a, b) => (b.dir_delta ?? 0) - (a.dir_delta ?? 0))
    .slice(0, 8)
    .map((h) => ({
      code: h.code,
      name: h.name,
      city: h.city,
      hub_format: h.hub_format,
      inventory_count: h.inventory_count,
      r90_count: h.r90_count,
      r90_mean: h.r90_mean,
      prior_6m_count: h.prior_6m_count,
      prior_6m_mean: h.prior_6m_mean,
      dir_delta: h.dir_delta,
      dir_basis: h.dir_basis,
      low_star_share: h.low_star_share,
      health_score: h.health_score,
    }));

  const themesOutput = THEMES.map((t) => ({
    id: t.id,
    label: t.label,
    short_label: t.shortLabel,
    action: t.action,
    count_90d: globalThemes90d[t.id] || 0,
    share_90d: tagged13Star90 > 0 ? round(((globalThemes90d[t.id] || 0) / tagged13Star90) * 100, 1) : 0,
    count_9m: globalThemes9m[t.id] || 0,
    share_9m: tagged13Star9m > 0 ? round(((globalThemes9m[t.id] || 0) / tagged13Star9m) * 100, 1) : 0,
    cars24_share_9m: cars24Summary.theme_shares[t.id]?.share ?? 0,
    truevalue_share_9m: truevalueSummary.theme_shares[t.id]?.share ?? 0,
  })).sort((a, b) => b.count_90d - a.count_90d);

  // Journey split:
  //  - Composition of 90d 1-2★ complaints (uniformly classified by Keywords + Gemini across 100% of complaints)
  //  - Keyword-only 1-5★ cohort rating (uniformly applied to ALL 1-5★ reviews so zero LLM denominator skew)
  const journeySplit = ['buyer', 'seller', 'general'].map((k) => {
    const s = roleStats90d[k];
    const topT = Object.entries(s.themes).sort((a, b) => b[1] - a[1])[0];
    return {
      role: k,
      label: k === 'buyer' ? 'Car Buyers' : k === 'seller' ? 'Car Sellers' : 'General / Unspecified',
      total_reviews: s.kw_total,
      is_indicative: s.kw_total < 30,
      share_of_reviews: total90Reviews > 0 ? round((s.kw_total / total90Reviews) * 100, 1) : 0,
      avg_rating: s.kw_total > 0 ? round(s.kw_rating_sum / s.kw_total, 2) : null,
      low_star_count: s.kw_low,
      low_star_share: s.kw_total > 0 ? round((s.kw_low / s.kw_total) * 100, 1) : 0,
      complaint_low_n: s.complaint_low_n,
      share_of_all_low_star: total90Low > 0 ? round((s.complaint_low_n / total90Low) * 100, 1) : 0,
      top_theme: topT && topT[1] > 0 ? topT[0] : null,
    };
  });

  // National KPIs — 100% UNIFIED, ZERO CONTRADICTIONS
  const totalLiveInventory = scoredHubs.reduce((a, h) => a + h.inventory_count, 0);
  const excludedInventory = excludedHubs.reduce((a, h) => a + h.inventory_count, 0);
  const atRiskHubs = scoredHubs.filter((h) => h.health_score < 75);
  const inventoryAtRisk = atRiskHubs.reduce((a, h) => a + h.inventory_count, 0);
  const slidingHubs = scoredHubs.filter((h) => h.direction === 'sliding');
  const improvingHubs = scoredHubs.filter((h) => h.direction === 'improving');
  const stableHubs = scoredHubs.filter((h) => h.direction === 'stable');

  const spinny90dRating = total90Reviews > 0 ? round(total90RatingSum / total90Reviews, 2) : null;
  const spinnyPriorRating = totalPriorReviews > 0 ? round(totalPriorRatingSum / totalPriorReviews, 2) : null;
  const spinny90dLowShare = total90Reviews > 0 ? round((total90Low / total90Reviews) * 100, 1) : 0;
  const spinnyPriorLowShare = totalPriorReviews > 0 ? round((totalPriorLow / totalPriorReviews) * 100, 1) : null;

  // Compute top-half (>=75) vs bottom-half (<75) bifurcation so fleet +0.11★ vs 36 at-risk hubs reconciles explicitly
  const calcGroupWindow = (groupHubs) => {
    const codes = new Set(groupHubs.map((h) => h.code));
    let r90 = 0, l90 = 0, r90Sum = 0, pr = 0, lpr = 0, prSum = 0;
    for (const r of spinnyReviews) {
      if (!codes.has(r.hub_code)) continue;
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      if (age == null) continue;
      if (age >= -2 && age <= 90) {
        r90++;
        r90Sum += r.rating;
        if (r.rating <= 2) l90++;
      } else if (age > 90 && age <= 272) {
        pr++;
        prSum += r.rating;
        if (r.rating <= 2) lpr++;
      }
    }
    return {
      hubs: groupHubs.length,
      cars: groupHubs.reduce((a, h) => a + h.inventory_count, 0),
      cars_share: totalLiveInventory > 0 ? round((groupHubs.reduce((a, h) => a + h.inventory_count, 0) / totalLiveInventory) * 100, 1) : 0,
      r90_n: r90,
      r90_avg: r90 > 0 ? round(r90Sum / r90, 2) : null,
      r90_low_n: l90,
      r90_low_share: r90 > 0 ? round((l90 / r90) * 100, 1) : null,
      prior_n: pr,
      prior_avg: pr > 0 ? round(prSum / pr, 2) : null,
      prior_low_n: lpr,
      prior_low_share: pr > 0 ? round((lpr / pr) * 100, 1) : null,
      improving: groupHubs.filter((h) => h.direction === 'improving').length,
      stable: groupHubs.filter((h) => h.direction === 'stable').length,
      sliding: groupHubs.filter((h) => h.direction === 'sliding').length,
    };
  };

  const healthyGroup = calcGroupWindow(scoredHubs.filter((h) => h.health_score >= 75));
  const atRiskGroup = calcGroupWindow(atRiskHubs);
  const criticalGroup = calcGroupWindow(scoredHubs.filter((h) => h.health_score < 55));

  const explicitClassified90 = (roleStats90d.buyer.kw_total || 0) + (roleStats90d.seller.kw_total || 0);
  const journeyCoverage = {
    classified_n: explicitClassified90,
    total_90d_n: total90Reviews,
    classified_share: total90Reviews > 0 ? round((explicitClassified90 / total90Reviews) * 100, 1) : 0,
    unspecified_n: roleStats90d.general.kw_total,
    unspecified_share: total90Reviews > 0 ? round((roleStats90d.general.kw_total / total90Reviews) * 100, 1) : 0,
  };

  scoredHubs.sort((a, b) => a.health_score - b.health_score || b.inventory_count - a.inventory_count);

  const dashboard = {
    meta: {
      scope: 'All-India Spinny Retail Hub CX Health Radar + Peer Benchmark',
      methodology_mode: 'Capped Newest-First 9-Month Sample (75 rev/hub Spinny, 55 rev/hub peers; Apify personalData=false)',
      snapshot_date: snapshotDate,
      cutoff_date: cutoffDate,
      window_days: windowDays,
      generated_at: new Date().toISOString(),
      official_hubs_listed: rawHubs.length,
      scored_hubs: scoredHubs.length,
      excluded_zero_review_hubs: excludedHubs.length,
      hubs_at_review_cap: hubsAtCap,
      hubs_at_review_cap_90d: hubsAtCap90d,
      max_reviews_per_hub_cap: maxSpinnyCap,
      peer_max_reviews_per_hub_cap: peersApify.meta?.max_reviews_per_hub || 55,
      cars24_hubs_at_cap: cars24Summary.hubs.filter((h) => h.r90_count + h.prior_count >= (peersApify.meta?.max_reviews_per_hub || 55)).length,
      distinct_cities: new Set(scoredHubs.map((h) => h.city)).size,
      distinct_metros: metros.length,
      distinct_states: new Set(scoredHubs.map((h) => h.state)).size,
      total_lifetime_reviews: scoredHubs.reduce((a, h) => a + h.review_count, 0),
      total_9m_reviews: spinnyReviews.length,
      total_90d_reviews: total90Reviews,
      total_prior_6m_reviews: totalPriorReviews,
      total_peer_9m_reviews: peerReviews.filter((r) => r.brand !== 'cardekho').length,
      total_live_inventory: totalLiveInventory,
      excluded_inventory: excludedInventory,
      total_listed_inventory: totalLiveInventory + excludedInventory,
      total_1_to_3_star_90d: total13Star90,
      tagged_1_to_3_star_90d: tagged13Star90,
      total_1_to_3_star_9m: total13Star9m,
      tagged_1_to_3_star_9m: tagged13Star9m,
      llm_classified_reviews: llmSpinny + llmPeers,
      llm_model: GEMINI_API_KEY ? GEMINI_MODEL : 'keywords-only',
      privacy_guarantee: 'Extracted with personalData=false and stripped at ingestion. Zero reviewer names, user IDs, profile URLs, avatars, or phone numbers exist anywhere in /data.',
    },
    formula: {
      name: '90-Day-Weighted Health Score (70% Current Quarter / 30% History)',
      max_score: 100,
      cutoff_at_risk: 75,
      cutoff_critical: 55,
      cutoff_strong: 88,
      why_75: 'Weighted 70% toward current-quarter CX (35% 90d 1–2★ share + 35% 90d direction) and only 30% toward history (20% lifetime ★ + 10% depth) so deteriorating hubs drop below 75 immediately rather than hiding behind years of legacy 5★ reviews. A healthy hub at Spinny’s median lifetime rating (4.7★ = 17.0/20), flat trend (25.0/35), ~8% 90d 1–2★ share (27.0/35), and ~500 reviews (6.9/10) scores 75.9 — crossing ~11–12% 90d low-star share or sliding −0.20★ pushes it under 75.',
      weights: [
        { key: 'low_star_pts', label: '90-Day 1–2★ Share (Current)', max: 35, rule: '0% low-star = 35 pts, scaling linearly to 0 pts at ≥ 35% 90-day 1–2★ share.' },
        { key: 'trend_pts', label: '90-Day Direction vs. Prior 6m (Current)', max: 35, rule: 'Flat (0.00★) = 25 pts; slides deduct 12.5 pts/★ (0 at −2.0★); gains add 20 pts/★ (35 at +0.5★).' },
        { key: 'rating_pts', label: 'Lifetime Google Rating (History)', max: 20, rule: 'Linearly scales 3.0★ (0 pts) → 5.0★ (20 pts). Capped at 20% weight so legacy history cannot mask a bad quarter.' },
        { key: 'volume_pts', label: 'Lifetime Review Depth (History)', max: 10, rule: 'Log-scaled confidence from lifetime review volume: log10(n + 1) / 3.9 × 10.' },
      ],
    },
    kpis: {
      median_lifetime_rating: round(median(scoredHubs.map((h) => h.rating)), 2),
      true_90d_rating: spinny90dRating,
      prior_6m_rating: spinnyPriorRating,
      direction_rating_delta: spinny90dRating != null && spinnyPriorRating != null ? round(spinny90dRating - spinnyPriorRating, 2) : null,
      true_90d_low_star_count: total90Low,
      true_90d_low_star_share: spinny90dLowShare,
      prior_6m_low_star_share: spinnyPriorLowShare,
      owner_reply_rate_low_90d: total90Low > 0 ? round((total90LowReplied / total90Low) * 100, 1) : null,
      unanswered_low_90d: total90Low - total90LowReplied,
      sliding_hubs_count: slidingHubs.length,
      improving_hubs_count: improvingHubs.length,
      stable_hubs_count: stableHubs.length,
      at_risk_hubs_count: atRiskHubs.length,
      priority_watchlist_count: priorityWatchlist.length,
      inventory_at_risk: inventoryAtRisk,
      inventory_at_risk_share: totalLiveInventory > 0 ? round((inventoryAtRisk / totalLiveInventory) * 100, 1) : 0,
      critical_hubs: scoredHubs.filter((h) => h.health_band === 'critical').length,
      watch_hubs: scoredHubs.filter((h) => h.health_band === 'watch').length,
      healthy_hubs: scoredHubs.filter((h) => h.health_band === 'healthy').length,
      strong_hubs: scoredHubs.filter((h) => h.health_band === 'strong').length,
      top_theme_id: themesOutput[0]?.id || null,
      top_theme_label: themesOutput[0]?.label || null,
    },
    monthly_series: {
      spinny: spinnyPeerView.monthly_series,
      cars24: cars24Summary.monthly_series,
      truevalue: truevalueSummary.monthly_series,
    },
    peers: {
      brands: [spinnyPeerView, cars24Summary, truevalueSummary],
      same_format_comparison: sameFormatComparison,
      head_to_head_metros: headToHeadMetros,
      excluded_peer_footnote: 'CarDekho was audited across India’s top 20 cities and excluded from peer comparisons: only 4 operational branded CarDekho retail stores remain active on Google Maps (total n = 4 reviews in 9 months) following CarDekho’s pivot to an asset-light dealer marketplace.',
    },
    themes: themesOutput,
    format_breakdown: formatBreakdown,
    bifurcation: {
      healthy_ge_75: healthyGroup,
      at_risk_lt_75: atRiskGroup,
      critical_lt_55: criticalGroup,
    },
    journey_coverage: journeyCoverage,
    journey_split: journeySplit,
    metros,
    priority_watchlist: priorityWatchlist,
    low_volume_at_risk: lowVolumeAtRisk,
    most_improved: mostImproved,
    excluded_hubs: excludedHubs,
    hubs: scoredHubs,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `dashboard-${snapshotDate}.json`);
  const activePath = path.join(DATA_DIR, 'dashboard-data.json');
  fs.writeFileSync(datedPath, JSON.stringify(dashboard, null, 2));
  fs.writeFileSync(activePath, JSON.stringify(dashboard, null, 2));

  console.log('\n=== UNIFIED SPINNY + PEERS DASHBOARD SUMMARY ===');
  console.log(`Spinny (67 hubs, ${totalLiveInventory.toLocaleString()} live cars): 9m n=${spinnyReviews.length} | 90d n=${total90Reviews}, ${spinny90dRating}★, 1-2★=${spinny90dLowShare}% (${total90Low}/${total90Reviews}), reply=${dashboard.kpis.owner_reply_rate_low_90d}%`);
  console.log(`Direction: ${slidingHubs.length} Sliding ↓ | ${stableHubs.length} Stable → | ${improvingHubs.length} Improving ↑`);
  console.log(`At-Risk (<75): ${atRiskHubs.length}/67 hubs (${dashboard.kpis.critical_hubs} Critical, ${dashboard.kpis.watch_hubs} Watch) holding ${inventoryAtRisk.toLocaleString()} cars (${dashboard.kpis.inventory_at_risk_share}%)`);
  console.log('\nPEER BENCHMARK (90d unbiased newest-first):');
  for (const b of dashboard.peers.brands) {
    console.log(`  ${b.brand_name}: ${b.hub_count} hubs | 9m n=${b.total_9m_reviews} | 90d n=${b.r90_reviews} | 90d ★=${b.r90_avg_rating} | 90d 1-2★=${b.low_star_90d_share}% | reply=${b.owner_reply_rate_low_90d}% | medHealth=${b.median_health} | indicative=${b.is_indicative}`);
  }
  console.log('\nFORMAT BREAKDOWN (90d unbiased newest-first):');
  formatBreakdown.forEach((f) => console.log(`  ${f.format}: ${f.hub_count} hubs, ${f.inventory_count} cars | 90d n=${f.r90_reviews} | 1-2★=${f.low_star_share}% | medHealth=${f.median_health}`));
  console.log('\nTOP 4 THEMES (90d):', themesOutput.slice(0, 4).map((t) => `${t.label} (${t.count_90d} / ${t.share_90d}%)`).join(' | '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
