#!/usr/bin/env node
/**
 * 3-tag-and-compute.mjs
 * Computes the Spinny Retail Hub CX Health Radar payload from two strictly separated,
 * apples-to-apples public datasets (never blending incompatible sampling frames):
 *
 *   Layer 1 — All-India 68-Hub Network (67 reviewed & scored + 1 newly launched 0-review Indore hub):
 *     - Official Spinny hub catalog (format, city, metro, state, live inventory count = 9,280 cars)
 *     - Google Places API (New) live lifetime rating, review count (91,071 reviews), and uniform
 *       5-review public sample per hub (330 anonymized reviews nationwide).
 *
 *   Layer 2 — 16-Hub Expansion & Tier-2 Unbiased 90-Day Audit:
 *     - 100% uncapped chronological newest-first Google Maps reviews from the last 90 days
 *       (313 anonymized reviews across 16 newest/expansion hubs via Apify, personalData=false),
 *       including Spinny owner reply rate on 1-2★ reviews.
 *
 * Classification:
 *   - Stage 1: Deterministic keyword rules across 8 Spinny-specific retail hub CX themes
 *     + Buyer vs. Seller vs. General customer journey role tagging.
 *   - Stage 2: Batched Gemini LLM classification pass (gemini-3.5-flash-lite) for every
 *     1-3★ text review (>= 15 chars) across both layers.
 *
 * Writes:
 *   - data/dashboard-data.json
 *   - data/snapshots/dashboard-YYYY-MM-DD.json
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
  /\b(sold\s+it\s+to\s+spinny|sold\s+to\s+spinny|wanted\s+to\s+sell|came\s+to\s+sell|went\s+to\s+sell|car\s+evaluation|valuation\s+of\s+my\s+car|pickup\s+of\s+my\s+car|hold[\s-]*back\s+amount|my\s+old\s+car|car\s+sell)\b/i,
];

const BUYER_PATTERNS = [
  /\b(bought\s+(a|my|our|the|this)\s+car|buy(ing)?\s+(a|my|our|used)\s+car|purchas(ed|ing)\s+(a|my|our|the)?\s*car|buying\s+experience|purchase\s+experience)\b/i,
  /\b(test\s*drive|car\s+delivery|took\s+delivery|got\s+delivery|booked\s+(a|the)\s+car|booking\s+amount|5[\s-]*day\s+money\s*back|spinny\s+assured|1[\s-]*year\s+warranty|warranty\s+claim|dream\s+car|first\s+car|car\s+buy|buy\s+a\s+car|delivered\s+the\s+car)\b/i,
];

function keywordTag(text) {
  if (!text || text.length < 4) return [];
  const hits = [];
  for (const t of THEMES) {
    if (t.patterns.some((re) => re.test(text))) hits.push(t.id);
  }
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
    'You are classifying customer complaints in Google Maps reviews of Spinny used-car retail hubs (Spinny Car Hubs / Spinny Parks) in India.',
    'For each review, return an object with:',
    '  "themes": array of 0 to 3 theme IDs from ONLY this exact list:',
    '    - inspection_quality (hidden car defects, accidental/repainted panels, mechanical/engine/AC/clutch/battery issues, 200-pt inspection miss, odometer/service history mismatch)',
    '    - rc_paperwork (RC transfer delay, RTO/Parivahan backlog, NOC/hypothecation stuck, pending challans, paperwork errors)',
    '    - warranty_aftersales (warranty claim refused/delayed, post-sale support unresponsive/ghosting, GoMechanic/service workshop repair friction)',
    '    - staff_service (rude/unhelpful/unprofessional hub staff or RM, pushy sales, test-drive car unavailable/cancelled, long wait at hub)',
    '    - pricing_valuation (overpriced cars, seller valuation slashed/downgraded at pickup, stuck seller holdback/payment deductions, hidden charges)',
    '    - delivery_prep (delayed delivery date, dirty/unpolished car at handover, missing spare key/accessories/promised touchups)',
    '    - refund_return (booking token refund delay, 5-day money-back return hassle/rejection, cancellation deduction)',
    '    - loan_finance (used-car loan delay, high interest/processing fee surprise, insurance/NCB transfer hassle)',
    '  "role": one of "buyer", "seller", or "general"',
    '',
    'Return ONLY valid JSON mapping each review id to {"themes":[...], "role":"buyer|seller|general"}.',
    'Reviews:',
    JSON.stringify(batch.map((r) => ({ id: r.review_hash, stars: r.rating, text: r.text.slice(0, 480) }))),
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
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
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

function computeHealthScore({ rating, deltaSample, lowStarShare, reviewCount }) {
  // 1. Live lifetime Google rating (0..40 pts): maps 3.0★ -> 0, 5.0★ -> 40
  const r = rating ?? 4.0;
  const ratingPts = Math.max(0, Math.min(40, ((r - 3.0) / 2.0) * 40));

  // 2. Sampled recent momentum vs lifetime (0..25 pts): 0.0 -> 18 pts, -2.5 -> 0 pts, +0.7 -> 25 pts
  let trendPts = 18;
  if (deltaSample != null) {
    if (deltaSample >= 0) trendPts = Math.min(25, 18 + deltaSample * 10);
    else trendPts = Math.max(0, 18 + deltaSample * 7.2);
  }

  // 3. Sampled 1-2★ share (0..25 pts): 0% -> 25 pts, 100% -> 0 pts
  const lowShare = lowStarShare ?? 0;
  const lowStarPts = Math.max(0, Math.min(25, (1 - lowShare) * 25));

  // 4. Lifetime review volume confidence (0..10 pts): log10(count + 1) / 3.9 * 10
  const volPts = Math.max(0, Math.min(10, (Math.log10((reviewCount || 0) + 1) / 3.9) * 10));

  return round(Math.max(0, Math.min(100, ratingPts + trendPts + lowStarPts + volPts)), 1);
}

function getBand(score) {
  if (score < 55) return 'critical';
  if (score < 75) return 'watch';
  if (score < 88) return 'healthy';
  return 'strong';
}

function isoWeekStart(isoDateStr) {
  const d = new Date(isoDateStr);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function cleanReviewText(raw) {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function classifyReviewsPool(reviewsList, llmCache) {
  for (const r of reviewsList) {
    r.text = cleanReviewText(r.text);
    r.role = detectJourneyRole(r.text);
    r.keyword_themes = r.rating <= 3 ? keywordTag(r.text) : [];
    r.themes = [...r.keyword_themes];
    r.tag_source = r.keyword_themes.length > 0 ? 'keyword' : 'none';
  }

  const candidates = reviewsList.filter((r) => r.rating <= 3 && r.text.length >= 15);
  const uncached = [];
  let llmProcessed = 0;

  for (const r of candidates) {
    const cached = llmCache[r.review_hash];
    if (cached && typeof cached === 'object') {
      const validTags = (Array.isArray(cached.themes) ? cached.themes : []).filter((t) => VALID_THEME_IDS.has(t));
      r.themes = [...new Set([...r.keyword_themes, ...validTags])];
      if (r.role === 'general' && ['buyer', 'seller', 'general'].includes(cached.role)) r.role = cached.role;
      if (validTags.length > 0) r.tag_source = r.keyword_themes.length > 0 ? 'keyword+llm' : 'llm';
      llmProcessed++;
    } else {
      uncached.push(r);
    }
  }

  if (GEMINI_API_KEY && uncached.length > 0) {
    console.log(`  Gemini (${GEMINI_MODEL}): classifying ${uncached.length} 1-3★ text reviews (${llmProcessed} cached)...`);
    const BATCH_SIZE = 45;
    const byHash = new Map(uncached.map((r) => [r.review_hash, r]));
    for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
      const batch = uncached.slice(i, i + BATCH_SIZE);
      const res = await classifyBatchWithGemini(batch);
      if (res && typeof res === 'object') {
        let hits = 0;
        for (const [hash, entry] of Object.entries(res)) {
          const r = byHash.get(hash);
          if (!r || !entry) continue;
          const rawThemes = Array.isArray(entry) ? entry : (Array.isArray(entry.themes) ? entry.themes : []);
          const role = !Array.isArray(entry) && ['buyer', 'seller', 'general'].includes(entry.role) ? entry.role : r.role;
          const validTags = rawThemes.filter((t) => VALID_THEME_IDS.has(t));
          llmCache[hash] = { themes: validTags, role };
          r.themes = [...new Set([...r.keyword_themes, ...validTags])];
          if (r.role === 'general' && role !== 'general') r.role = role;
          if (validTags.length > 0) {
            hits++;
            r.tag_source = r.keyword_themes.length > 0 ? 'keyword+llm' : 'llm';
          }
          llmProcessed++;
        }
        console.log(`    Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(uncached.length / BATCH_SIZE)}: +${hits} tagged`);
      }
      if (i + BATCH_SIZE < uncached.length) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  return llmProcessed;
}

async function main() {
  const hubsPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'hubs-latest.json'), 'utf8'));
  const placesPayload = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'places-latest.json'), 'utf8'));
  const apify16Path = path.join(DATA_DIR, 'reviews-apify-16hubs-latest.json');
  const apify16Payload = fs.existsSync(apify16Path) ? JSON.parse(fs.readFileSync(apify16Path, 'utf8')) : { meta: {}, reviews: [] };

  const rawHubs = hubsPayload.hubs || [];
  const placeByCode = new Map((placesPayload.hub_summaries || []).map((p) => [p.hub_code, p]));
  const snapshotDate = placesPayload.meta?.snapshot_date || SNAPSHOT_DATE;
  const refDateIso = `${snapshotDate}T23:59:59Z`;

  // Load LLM cache
  const llmCachePath = path.join(DATA_DIR, 'llm-tags-cache.json');
  let llmCache = {};
  if (fs.existsSync(llmCachePath)) {
    try { llmCache = JSON.parse(fs.readFileSync(llmCachePath, 'utf8')); } catch { llmCache = {}; }
  }

  // Layer 1 reviews: uniform Google Places API sample across ALL 67 reviewed hubs
  const placesReviews = (placesPayload.reviews || []).filter((r) => r.hub_code && r.rating != null).map((r) => ({
    ...r,
    hub_code: String(r.hub_code).toUpperCase(),
  }));

  // Layer 2 reviews: unbiased chronological newest-first 90d Apify reviews across 16 expansion/tier-2 hubs
  const apifyReviews = (apify16Payload.reviews || []).filter((r) => r.hub_code && r.rating != null).map((r) => ({
    ...r,
    hub_code: String(r.hub_code).toUpperCase(),
  }));

  console.log(`[3-tag-and-compute] Layer 1 (All-India Places sample): ${placesReviews.length} reviews across ${rawHubs.length} hubs.`);
  console.log(`[3-tag-and-compute] Layer 2 (16-Hub Unbiased 90d Audit): ${apifyReviews.length} consecutive newest reviews.`);

  const llm1 = await classifyReviewsPool(placesReviews, llmCache);
  const llm2 = await classifyReviewsPool(apifyReviews, llmCache);
  fs.writeFileSync(llmCachePath, JSON.stringify(llmCache, null, 2));

  // Group Layer 1 reviews by hub_code
  const placesRevByHub = new Map();
  for (const r of placesReviews) {
    if (!placesRevByHub.has(r.hub_code)) placesRevByHub.set(r.hub_code, []);
    placesRevByHub.get(r.hub_code).push(r);
  }

  // Build Layer 1 hubs (All-India 67 scored hubs + 1 excluded 0-review hub)
  const excludedHubs = [];
  const scoredHubs = [];
  const globalThemeCounts = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  const roleStats = {
    buyer: { total: 0, low_star: 0, rating_sum: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
    seller: { total: 0, low_star: 0, rating_sum: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
    general: { total: 0, low_star: 0, rating_sum: 0, themes: Object.fromEntries(THEMES.map((t) => [t.id, 0])) },
  };

  let total13Star = 0;
  let total13StarTagged = 0;
  let total12Star = 0;
  let sampleWithin90d = 0;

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

    const hubRevs = (placesRevByHub.get(h.hub_code) || []).sort((a, b) =>
      String(b.published_at || '').localeCompare(String(a.published_at || ''))
    );

    const sampledCount = hubRevs.length;
    const sampleMean = sampledCount > 0 ? round(hubRevs.reduce((a, r) => a + r.rating, 0) / sampledCount, 2) : null;
    const deltaSample = sampleMean != null ? round(sampleMean - lifetimeRating, 2) : null;

    const r90 = hubRevs.filter((r) => {
      const age = r.published_at ? daysBetween(r.published_at, refDateIso) : null;
      return age != null && age >= -2 && age <= 90;
    });
    sampleWithin90d += r90.length;
    const r90Mean = r90.length > 0 ? round(r90.reduce((a, r) => a + r.rating, 0) / r90.length, 2) : null;

    const lowStar = hubRevs.filter((r) => r.rating <= 2);
    const lowStarShare = sampledCount > 0 ? lowStar.length / sampledCount : 0;
    total12Star += lowStar.length;

    const themeCounts = {};
    const hubRoles = { buyer: 0, seller: 0, general: 0, buyer_low: 0, seller_low: 0 };

    for (const r of hubRevs) {
      const rs = roleStats[r.role] || roleStats.general;
      rs.total++;
      rs.rating_sum += r.rating;
      if (r.rating <= 2) rs.low_star++;
      hubRoles[r.role] = (hubRoles[r.role] || 0) + 1;
      if (r.rating <= 2 && r.role === 'buyer') hubRoles.buyer_low++;
      if (r.rating <= 2 && r.role === 'seller') hubRoles.seller_low++;

      if (r.rating <= 3) {
        total13Star++;
        if (r.themes.length > 0) {
          total13StarTagged++;
          for (const tid of r.themes) {
            themeCounts[tid] = (themeCounts[tid] || 0) + 1;
            globalThemeCounts[tid] = (globalThemeCounts[tid] || 0) + 1;
            rs.themes[tid] = (rs.themes[tid] || 0) + 1;
          }
        }
      }
    }

    const sortedThemes = Object.entries(themeCounts).sort((a, b) => b[1] - a[1]);
    // Strict honesty rule: hide top_theme when sampled 1-2★ share is 0%
    const topTheme = lowStar.length > 0 ? (sortedThemes[0]?.[0] || null) : null;

    const healthScore = computeHealthScore({
      rating: lifetimeRating,
      deltaSample,
      lowStarShare,
      reviewCount: lifetimeReviews,
    });

    // Strictly 1-3★ anonymized quotes only (deduplicated by normalized prefix)
    const seenQuoteKeys = new Set();
    const complaintQuotes = [];
    for (const r of hubRevs
      .filter((r) => r.rating <= 3 && r.text && r.text.length >= 15)
      .sort((a, b) => a.rating - b.rating || b.text.length - a.text.length)) {
      const qKey = r.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
      if (seenQuoteKeys.has(qKey)) continue;
      seenQuoteKeys.add(qKey);
      complaintQuotes.push({
        rating: r.rating,
        date: r.published_at ? r.published_at.slice(0, 10) : null,
        role: r.role,
        themes: r.themes,
        text: r.text.length > 340 ? `${r.text.slice(0, 337)}…` : r.text,
      });
      if (complaintQuotes.length >= 5) break;
    }

    // Flag newly launched / ramp-up hubs (<= 60 lifetime reviews)
    const isNewRamp = lifetimeReviews <= 60;

    scoredHubs.push({
      code: h.hub_code,
      name: h.name,
      google_name: place?.google_display_name || h.name,
      city: h.city,
      metro: h.metro,
      state: h.state,
      locality: h.locality,
      address: h.address,
      lat: h.lat,
      lng: h.lng,
      hub_format: h.hub_format,
      location_type: h.location_type,
      inventory_count: h.inventory_count,
      is_ramp_hub: isNewRamp,
      allow_home_testdrive: h.allow_home_testdrive,
      allow_home_delivery: h.allow_home_delivery,
      rating: round(lifetimeRating, 2),
      review_count: lifetimeReviews,
      sampled_reviews: sampledCount,
      sample_mean: sampleMean,
      sample_delta: deltaSample,
      r90_sampled_count: r90.length,
      r90_sampled_mean: r90Mean,
      low_star_count: lowStar.length,
      low_star_share: round(lowStarShare * 100, 1),
      top_theme: topTheme,
      themes: themeCounts,
      role_counts: hubRoles,
      health_score: healthScore,
      health_band: getBand(healthScore),
      recommended_action: topTheme ? THEME_BY_ID.get(topTheme)?.action || null : null,
      maps_url: cleanCidUrl(place?.google_maps_uri, place?.place_id, h.google_maps_url),
      spinny_url: h.spinny_url || null,
      quotes: complaintQuotes,
    });
  }

  // Monthly 1-2★ share in Layer 1 sampled reviews (last 12 months with >= 8 reviews)
  const monthlyMap = new Map();
  for (const r of placesReviews) {
    if (!r.published_at) continue;
    const age = daysBetween(r.published_at, refDateIso);
    if (age == null || age < -2 || age > 365) continue;
    const ym = r.published_at.slice(0, 7);
    if (!monthlyMap.has(ym)) monthlyMap.set(ym, { month: ym, total: 0, low_star: 0, rating_sum: 0 });
    const b = monthlyMap.get(ym);
    b.total++;
    b.rating_sum += r.rating;
    if (r.rating <= 2) b.low_star++;
  }
  const monthlySeries = [...monthlyMap.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .filter((b) => b.total >= 5)
    .map((b) => ({
      month: b.month,
      total: b.total,
      low_star: b.low_star,
      low_star_share: round((b.low_star / b.total) * 100, 1),
      avg_rating: round(b.rating_sum / b.total, 2),
    }));

  // Format breakdown: Spinny Park vs. Car Hub vs. Mini Park / Hub
  const formatOrder = ['Spinny Park', 'Car Hub', 'Mini Park / Hub'];
  const formatBreakdown = formatOrder.map((fmt) => {
    const list = scoredHubs.filter((h) => h.hub_format === fmt);
    const sampled = list.reduce((a, h) => a + h.sampled_reviews, 0);
    const low = list.reduce((a, h) => a + h.low_star_count, 0);
    const inv = list.reduce((a, h) => a + h.inventory_count, 0);
    const themes = {};
    const buckets = { critical: 0, watch: 0, healthy: 0, strong: 0 };
    for (const h of list) {
      buckets[h.health_band]++;
      for (const [k, v] of Object.entries(h.themes)) themes[k] = (themes[k] || 0) + v;
    }
    const topTheme = Object.entries(themes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return {
      format: fmt,
      hub_count: list.length,
      inventory_count: inv,
      median_lifetime_rating: round(median(list.map((h) => h.rating)), 2),
      median_sample_rating: round(median(list.map((h) => h.sample_mean).filter((v) => v != null)), 2),
      median_health: round(median(list.map((h) => h.health_score)), 1),
      sampled_reviews: sampled,
      low_star_count: low,
      low_star_share: sampled > 0 ? round((low / sampled) * 100, 1) : 0,
      top_theme: topTheme,
      buckets,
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
      const sampled = list.reduce((a, h) => a + h.sampled_reviews, 0);
      const low = list.reduce((a, h) => a + h.low_star_count, 0);
      const inv = list.reduce((a, h) => a + h.inventory_count, 0);
      const buckets = { critical: 0, watch: 0, healthy: 0, strong: 0 };
      const themes = {};
      for (const h of list) {
        buckets[h.health_band]++;
        for (const [k, v] of Object.entries(h.themes)) themes[k] = (themes[k] || 0) + v;
      }
      const topTheme = Object.entries(themes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      return {
        metro,
        state: list[0]?.state || 'Unknown',
        hub_count: list.length,
        inventory_count: inv,
        median_lifetime_rating: round(median(list.map((h) => h.rating)), 2),
        median_sample_rating: round(median(list.map((h) => h.sample_mean).filter((v) => v != null)), 2),
        median_health: round(median(list.map((h) => h.health_score)), 1),
        sampled_reviews: sampled,
        low_star_count: low,
        low_star_share: sampled > 0 ? round((low / sampled) * 100, 1) : 0,
        top_theme: topTheme,
        buckets,
      };
    })
    .sort((a, b) => b.hub_count - a.hub_count || b.inventory_count - a.inventory_count);

  // Priority Watchlist (At-Risk & Friction-Heavy Hubs):
  // Volume guard: requires >= 10 lifetime Google reviews so brand-new 2-3 review listings don't distort priority triage.
  const priorityWatchlist = scoredHubs
    .filter((h) => h.review_count >= 10 && (h.health_score < 75 || h.low_star_share >= 40) && h.low_star_count > 0)
    .sort((a, b) => a.health_score - b.health_score || b.inventory_count - a.inventory_count)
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
      sampled_reviews: h.sampled_reviews,
      sample_mean: h.sample_mean,
      sample_delta: h.sample_delta,
      low_star_count: h.low_star_count,
      low_star_share: h.low_star_share,
      health_score: h.health_score,
      health_band: h.health_band,
      top_theme: h.top_theme,
      recommended_action: h.recommended_action,
      maps_url: h.maps_url,
      quotes: h.quotes.slice(0, 3),
    }));

  // Layer 2: 16-Hub Expansion & Tier-2 Unbiased 90-Day Audit (chronological newest-first)
  const apifyByHub = new Map();
  for (const r of apifyReviews) {
    if (!apifyByHub.has(r.hub_code)) apifyByHub.set(r.hub_code, []);
    apifyByHub.get(r.hub_code).push(r);
  }
  const hubByCode = new Map(scoredHubs.map((h) => [h.code, h]));
  const apifyHubsList = [];
  const apifyThemes = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  const apifyWeeklyMap = new Map();
  let apifyTotalLow = 0;
  let apifyLowReplied = 0;
  let apifyTotalRatingSum = 0;

  for (const r of apifyReviews) {
    apifyTotalRatingSum += r.rating;
    if (r.rating <= 2) {
      apifyTotalLow++;
      if (r.has_owner_response) apifyLowReplied++;
    }
    if (r.rating <= 3) {
      for (const tid of r.themes) apifyThemes[tid] = (apifyThemes[tid] || 0) + 1;
    }
    if (r.published_at) {
      const wk = isoWeekStart(r.published_at);
      if (wk) {
        if (!apifyWeeklyMap.has(wk)) apifyWeeklyMap.set(wk, { week: wk, total: 0, low_star: 0, rating_sum: 0 });
        const b = apifyWeeklyMap.get(wk);
        b.total++;
        b.rating_sum += r.rating;
        if (r.rating <= 2) b.low_star++;
      }
    }
  }

  for (const [code, revs] of apifyByHub.entries()) {
    const base = hubByCode.get(code);
    if (!base) continue;
    const low = revs.filter((r) => r.rating <= 2);
    const lowReplied = low.filter((r) => r.has_owner_response).length;
    const mean90 = round(revs.reduce((a, r) => a + r.rating, 0) / revs.length, 2);
    const delta90 = round(mean90 - base.rating, 2);
    const tCounts = {};
    for (const r of revs.filter((x) => x.rating <= 3)) {
      for (const tid of r.themes) tCounts[tid] = (tCounts[tid] || 0) + 1;
    }
    const topT = low.length > 0 ? (Object.entries(tCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null) : null;
    const seenAqKeys = new Set();
    const quotes = [];
    for (const r of revs
      .filter((r) => r.rating <= 3 && r.text.length >= 15)
      .sort((a, b) => a.rating - b.rating || (b.has_owner_response ? 1 : 0) - (a.has_owner_response ? 1 : 0) || b.text.length - a.text.length)) {
      const qKey = r.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
      if (seenAqKeys.has(qKey)) continue;
      seenAqKeys.add(qKey);
      quotes.push({
        rating: r.rating,
        date: r.published_at ? r.published_at.slice(0, 10) : null,
        role: r.role,
        themes: r.themes,
        has_owner_response: Boolean(r.has_owner_response),
        text: r.text.length > 340 ? `${r.text.slice(0, 337)}…` : r.text,
      });
      if (quotes.length >= 3) break;
    }
    apifyHubsList.push({
      code: base.code,
      name: base.name,
      city: base.city,
      state: base.state,
      hub_format: base.hub_format,
      inventory_count: base.inventory_count,
      lifetime_rating: base.rating,
      lifetime_reviews: base.review_count,
      r90_count: revs.length,
      r90_mean: mean90,
      delta_90d: delta90,
      low_star_count: low.length,
      low_star_share: round((low.length / revs.length) * 100, 1),
      owner_reply_rate_low: low.length > 0 ? round((lowReplied / low.length) * 100, 1) : null,
      unanswered_low_count: low.length - lowReplied,
      top_theme: topT,
      recommended_action: topT ? THEME_BY_ID.get(topT)?.action || null : null,
      maps_url: base.maps_url,
      quotes,
    });
  }
  apifyHubsList.sort((a, b) => b.low_star_share - a.low_star_share || b.r90_count - a.r90_count);

  const apifyWeekly = [...apifyWeeklyMap.values()]
    .sort((a, b) => a.week.localeCompare(b.week))
    .filter((b) => b.total >= 5)
    .map((b) => ({
      week: b.week,
      total: b.total,
      low_star: b.low_star,
      low_star_share: round((b.low_star / b.total) * 100, 1),
      avg_rating: round(b.rating_sum / b.total, 2),
    }));

  // National KPIs (strictly Layer 1 — uniform 67-hub Places API network)
  const nationalMedianLifetime = round(median(scoredHubs.map((h) => h.rating)), 2);
  const nationalMedianSample = round(median(scoredHubs.map((h) => h.sample_mean).filter((v) => v != null)), 2);
  const totalLifetimeReviews = scoredHubs.reduce((a, h) => a + h.review_count, 0);
  const totalLiveInventory = scoredHubs.reduce((a, h) => a + h.inventory_count, 0);
  const atRiskHubs = scoredHubs.filter((h) => h.health_band === 'critical' || h.health_band === 'watch');
  const inventoryAtRisk = atRiskHubs.reduce((a, h) => a + h.inventory_count, 0);

  const themesOutput = THEMES.map((t) => ({
    id: t.id,
    label: t.label,
    short_label: t.shortLabel,
    action: t.action,
    count: globalThemeCounts[t.id] || 0,
    share_of_tagged: total13StarTagged > 0 ? round(((globalThemeCounts[t.id] || 0) / total13StarTagged) * 100, 1) : 0,
    apify_90d_count: apifyThemes[t.id] || 0,
  })).sort((a, b) => b.count - a.count);

  const journeySplit = ['buyer', 'seller', 'general'].map((k) => {
    const s = roleStats[k];
    const topT = Object.entries(s.themes).sort((a, b) => b[1] - a[1])[0];
    return {
      role: k,
      label: k === 'buyer' ? 'Car Buyers' : k === 'seller' ? 'Car Sellers' : 'General / Unspecified',
      total_reviews: s.total,
      share_of_reviews: placesReviews.length > 0 ? round((s.total / placesReviews.length) * 100, 1) : 0,
      avg_rating: s.total > 0 ? round(s.rating_sum / s.total, 2) : null,
      low_star_count: s.low_star,
      low_star_share: s.total > 0 ? round((s.low_star / s.total) * 100, 1) : 0,
      top_theme: topT && topT[1] > 0 ? topT[0] : null,
      themes: s.themes,
    };
  });

  // Sort All-India hub table by Health Score ascending (most urgent hubs first? No, default by Inventory descending or Health Score ascending — let's default by Health Score ascending so CX ops sees highest-risk hubs immediately, with full column sorting!)
  scoredHubs.sort((a, b) => a.health_score - b.health_score || b.inventory_count - a.inventory_count);

  const dashboard = {
    meta: {
      scope: 'All-India Spinny Retail Hub CX Health Radar',
      snapshot_date: snapshotDate,
      generated_at: new Date().toISOString(),
      official_hubs_listed: rawHubs.length,
      scored_hubs: scoredHubs.length,
      excluded_zero_review_hubs: excludedHubs.length,
      distinct_cities: new Set(scoredHubs.map((h) => h.city)).size,
      distinct_metros: metros.length,
      distinct_states: new Set(scoredHubs.map((h) => h.state)).size,
      total_lifetime_reviews: totalLifetimeReviews,
      total_sampled_reviews: placesReviews.length,
      sampled_within_90d: sampleWithin90d,
      total_live_inventory: totalLiveInventory,
      total_1_to_3_star_sampled: total13Star,
      tagged_1_to_3_star_sampled: total13StarTagged,
      llm_classified_reviews: llm1 + llm2,
      llm_model: GEMINI_API_KEY ? GEMINI_MODEL : 'keywords-only',
      privacy_guarantee: 'Zero reviewer names, user IDs, profile URLs, avatars, or phone numbers are stored anywhere in /data.',
    },
    kpis: {
      median_lifetime_rating: nationalMedianLifetime,
      median_sample_rating: nationalMedianSample,
      sampled_low_star_count: total12Star,
      sampled_low_star_share: placesReviews.length > 0 ? round((total12Star / placesReviews.length) * 100, 1) : 0,
      priority_watchlist_count: priorityWatchlist.length,
      at_risk_hubs_count: atRiskHubs.length,
      inventory_at_risk: inventoryAtRisk,
      inventory_at_risk_share: totalLiveInventory > 0 ? round((inventoryAtRisk / totalLiveInventory) * 100, 1) : 0,
      critical_hubs: scoredHubs.filter((h) => h.health_band === 'critical').length,
      watch_hubs: scoredHubs.filter((h) => h.health_band === 'watch').length,
      healthy_hubs: scoredHubs.filter((h) => h.health_band === 'healthy').length,
      strong_hubs: scoredHubs.filter((h) => h.health_band === 'strong').length,
      top_theme_id: themesOutput[0]?.id || null,
      top_theme_label: themesOutput[0]?.label || null,
    },
    monthly_series: monthlySeries,
    themes: themesOutput,
    format_breakdown: formatBreakdown,
    journey_split: journeySplit,
    metros,
    priority_watchlist: priorityWatchlist,
    expansion_90d_audit: {
      meta: {
        hubs_covered: apifyHubsList.length,
        cutoff_date: apify16Payload.meta?.cutoff_date || '2026-09-19',
        window_days: apify16Payload.meta?.window_days || 90,
        total_reviews: apifyReviews.length,
        hubs_at_cap: apifyHubsList.filter((h) => h.r90_count >= (apify16Payload.meta?.max_reviews_per_hub || 60)).length,
        avg_90d_rating: apifyReviews.length > 0 ? round(apifyTotalRatingSum / apifyReviews.length, 2) : null,
        low_star_count: apifyTotalLow,
        low_star_share: apifyReviews.length > 0 ? round((apifyTotalLow / apifyReviews.length) * 100, 1) : 0,
        owner_reply_rate_low: apifyTotalLow > 0 ? round((apifyLowReplied / apifyTotalLow) * 100, 1) : null,
        unanswered_low_count: apifyTotalLow - apifyLowReplied,
      },
      weekly_series: apifyWeekly,
      hubs: apifyHubsList,
    },
    excluded_hubs: excludedHubs,
    hubs: scoredHubs,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `dashboard-${snapshotDate}.json`);
  const activePath = path.join(DATA_DIR, 'dashboard-data.json');
  fs.writeFileSync(datedPath, JSON.stringify(dashboard, null, 2));
  fs.writeFileSync(activePath, JSON.stringify(dashboard, null, 2));

  console.log('\nDone! Computed Spinny All-India Retail Hub CX Health Radar:');
  console.log(`  - Scored hubs: ${scoredHubs.length} (${excludedHubs.length} excluded 0-review) across ${metros.length} metros`);
  console.log(`  - Layer 1 (Places uniform sample): ${placesReviews.length} reviews (${sampleWithin90d} in last 90d), ${total12Star} are 1-2★ (${dashboard.kpis.sampled_low_star_share}%)`);
  console.log(`  - Layer 2 (16-Hub unbiased 90d newest audit): ${apifyReviews.length} reviews, ${apifyTotalLow} are 1-2★ (${dashboard.expansion_90d_audit.meta.low_star_share}%), owner reply on 1-2★: ${dashboard.expansion_90d_audit.meta.owner_reply_rate_low}%`);
  console.log(`  - Health bands: Critical=${dashboard.kpis.critical_hubs}, Watch=${dashboard.kpis.watch_hubs}, Healthy=${dashboard.kpis.healthy_hubs}, Strong=${dashboard.kpis.strong_hubs}`);
  console.log(`  - Live inventory at risk (Critical+Watch): ${inventoryAtRisk.toLocaleString()} / ${totalLiveInventory.toLocaleString()} cars (${dashboard.kpis.inventory_at_risk_share}%)`);
  console.log(`  - Top 4 themes:`, themesOutput.slice(0, 4).map((t) => `${t.label} (${t.count})`).join(' | '));
  console.log(`  - Format breakdown:`, formatBreakdown.map((f) => `${f.format}: ${f.hub_count} hubs, med ${f.median_lifetime_rating}★, low-star ${f.low_star_share}%`).join(' | '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
