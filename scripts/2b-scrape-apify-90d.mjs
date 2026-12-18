#!/usr/bin/env node
/**
 * 2b-scrape-apify-90d.mjs
 * Pulls chronological newest-first Google Maps reviews from the last 90 days across
 * all matched active Spinny retail hubs in India using Apify's
 * compass/google-maps-reviews-scraper (reviewsSort="newest", personalData=false).
 *
 * Privacy: Sets personalData=false on Apify AND strips all reviewer-identifying metadata
 * immediately upon ingestion. Zero reviewer names, user IDs, profile links, or avatars stored.
 *
 * Cost-safe & Resumable:
 *  - Checkpoints after every chunk to data/snapshots/.checkpoint-apify-90d-YYYY-MM-DD.json
 *  - Checks Apify credit budget before launching chunks and stops cleanly if below MIN_BUDGET_USD
 *
 * Usage:
 *   node --env-file=.env scripts/2b-scrape-apify-90d.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const WINDOW_DAYS = Number(process.env.WINDOW_DAYS || 90);
const MAX_REVIEWS = Number(process.env.APIFY_MAX_REVIEWS || 60);
const CHUNK_SIZE = Number(process.env.APIFY_CHUNK_SIZE || 23);
const CONCURRENCY = Number(process.env.APIFY_CONCURRENCY || 3);
const MIN_BUDGET_USD = Number(process.env.APIFY_MIN_BUDGET_USD || 0.15);

const cutoffDateObj = new Date(Date.parse(`${SNAPSHOT_DATE}T00:00:00Z`) - WINDOW_DAYS * 24 * 60 * 60 * 1000);
const CUTOFF_DATE = cutoffDateObj.toISOString().slice(0, 10);

function getApifyTokens() {
  const raw = (process.env.APIFY_TOKENS || process.env.APIFY_TOKEN || '').trim().replace(/^["']|["']$/g, '');
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

async function getTokenBudget(token) {
  const res = await fetch(`https://api.apify.com/v2/users/me/limits?token=${encodeURIComponent(token)}`);
  if (!res.ok) return { remaining: 0, used: 0, max: 0 };
  const d = await res.json();
  const max = d.data?.limits?.maxMonthlyUsageUsd ?? 0;
  const used = d.data?.current?.monthlyUsageUsd ?? 0;
  return { max, used, remaining: max - used };
}

function makeReviewHash(hubCode, publishTime, rating, text) {
  const h = crypto.createHash('sha256');
  h.update(`${hubCode}|${publishTime || ''}|${rating ?? ''}|${(text || '').slice(0, 120)}`);
  return h.digest('hex').slice(0, 16);
}

function sanitizeApifyReview(r, fallbackHubCode) {
  const hubCode = String(r.userData?.hub_code || fallbackHubCode || '').trim().toUpperCase();
  const publishedAt = r.publishedAtDate || r.publishAt || null;
  const rating = typeof r.stars === 'number' ? r.stars : (typeof r.rating === 'number' ? r.rating : null);
  const text = String(r.textTranslated || r.text || '').trim();
  return {
    review_hash: makeReviewHash(hubCode, publishedAt, rating, text),
    hub_code: hubCode,
    place_id: r.placeId || null,
    rating,
    published_at: publishedAt,
    text,
    language: r.originalLanguage || r.translatedLanguage || null,
    has_owner_response: Boolean(r.responseFromOwnerText && String(r.responseFromOwnerText).trim().length > 0),
    source: 'apify_90d_newest',
  };
}

function cleanCidUrl(uri, placeId, fallbackUrl) {
  const m = String(uri || '').match(/[?&]cid=(\d+)/i);
  if (m) return `https://maps.google.com/?cid=${m[1]}`;
  if (placeId) return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
  return fallbackUrl;
}

async function runApifyChunk(token, chunk, chunkIdx, totalChunks) {
  const startUrls = chunk.map((h) => ({
    url: cleanCidUrl(h.google_maps_uri, h.place_id, h.google_maps_url),
    userData: { hub_code: h.hub_code },
  }));

  const input = {
    startUrls,
    maxReviews: MAX_REVIEWS,
    reviewsSort: 'newest',
    reviewsStartDate: CUTOFF_DATE,
    language: 'en',
    personalData: false,
  };

  const startRes = await fetch(
    `https://api.apify.com/v2/acts/compass~google-maps-reviews-scraper/runs?token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  if (!startRes.ok) {
    const errTxt = await startRes.text();
    throw new Error(`Apify start failed (HTTP ${startRes.status}): ${errTxt.slice(0, 200)}`);
  }
  const runData = (await startRes.json()).data;
  const runId = runData.id;
  const datasetId = runData.defaultDatasetId;
  console.log(`  [chunk ${chunkIdx + 1}/${totalChunks}] Started Apify run ${runId} (${chunk.length} hubs)...`);

  const pollStart = Date.now();
  let status = runData.status;
  while (status === 'READY' || status === 'RUNNING') {
    if (Date.now() - pollStart > 12 * 60 * 1000) {
      throw new Error(`Chunk ${chunkIdx + 1} timed out after 12m (runId=${runId})`);
    }
    await new Promise((r) => setTimeout(r, 6000));
    const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`);
    if (!checkRes.ok) continue;
    const checkJson = await checkRes.json();
    status = checkJson.data?.status;
  }

  if (status !== 'SUCCEEDED') {
    throw new Error(`Chunk ${chunkIdx + 1} ended with status=${status} (runId=${runId})`);
  }

  const itemsRes = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?clean=true&format=json&token=${encodeURIComponent(token)}`
  );
  if (!itemsRes.ok) {
    throw new Error(`Failed to download dataset ${datasetId} (HTTP ${itemsRes.status})`);
  }
  const items = await itemsRes.json();

  const codeByUrl = new Map();
  const codeByPlaceId = new Map();
  const codeByCid = new Map();
  const getCid = (u) => (u ? String(u).match(/[?&]cid=(\d+)/i)?.[1] || null : null);

  for (const h of chunk) {
    for (const u of [h.google_maps_uri, h.google_maps_url]) {
      if (u) {
        codeByUrl.set(u, h.hub_code);
        const cid = getCid(u);
        if (cid) codeByCid.set(cid, h.hub_code);
      }
    }
    if (h.place_id) codeByPlaceId.set(h.place_id, h.hub_code);
  }

  const sanitized = [];
  for (const item of items) {
    if (item.error) continue;
    const itemCid = item.cid || getCid(item.url) || getCid(item.searchPageUrl);
    const fallbackCode =
      item.userData?.hub_code ||
      codeByPlaceId.get(item.placeId) ||
      codeByUrl.get(item.url) ||
      (itemCid ? codeByCid.get(String(itemCid)) : null) ||
      null;
    const clean = sanitizeApifyReview(item, fallbackCode);
    if (clean.hub_code && clean.rating != null) {
      sanitized.push(clean);
    }
  }

  console.log(`  [chunk ${chunkIdx + 1}/${totalChunks}] SUCCEEDED — ${chunk.length} hubs -> ${sanitized.length} newest ${WINDOW_DAYS}d reviews`);
  return {
    runId,
    hubCodes: chunk.map((h) => h.hub_code),
    reviews: sanitized,
  };
}

async function main() {
  const tokens = getApifyTokens();
  if (!tokens.length) {
    console.error('Error: APIFY_TOKENS required in .env');
    process.exit(1);
  }

  let chosenToken = null;
  let chosenBudget = null;
  for (let i = 0; i < tokens.length; i++) {
    const b = await getTokenBudget(tokens[i]);
    console.log(`  Apify Token #${i + 1}: $${b.used.toFixed(2)} / $${b.max.toFixed(2)} ($${b.remaining.toFixed(2)} remaining)`);
    if (!chosenBudget || b.remaining > chosenBudget.remaining) {
      chosenToken = tokens[i];
      chosenBudget = b;
    }
  }

  if (!chosenToken || chosenBudget.remaining < MIN_BUDGET_USD) {
    console.error(`Error: Insufficient Apify credit remaining ($${chosenBudget?.remaining?.toFixed(2) || 0}).`);
    process.exit(1);
  }

  const hubs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'hubs-latest.json'), 'utf8')).hubs || [];
  const places = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'places-latest.json'), 'utf8')).hub_summaries || [];
  const placeByCode = new Map(places.map((p) => [p.hub_code, p]));

  // Deduplicate by place_id so we don't pay twice for any shared listing
  const seenPlaceIds = new Set();
  const targetHubs = [];
  for (const h of hubs) {
    const p = placeByCode.get(h.hub_code);
    const placeId = p?.place_id || null;
    const mapsUri = p?.google_maps_uri || h.google_maps_url || null;
    if (!placeId && !mapsUri) continue;
    if (!p?.google_review_count || p.google_review_count <= 0) continue;
    if (placeId && seenPlaceIds.has(placeId)) continue;
    if (placeId) seenPlaceIds.add(placeId);
    targetHubs.push({
      hub_code: h.hub_code,
      place_id: placeId,
      google_maps_uri: mapsUri,
      google_maps_url: h.google_maps_url || null,
      review_count: p?.google_review_count || 0,
    });
  }

  const checkpointPath = path.join(SNAPSHOTS_DIR, `.checkpoint-apify-90d-${SNAPSHOT_DATE}.json`);
  let checkpoint = { completed_hub_codes: [], reviews: [] };
  if (fs.existsSync(checkpointPath)) {
    try {
      checkpoint = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
      console.log(`[2b-scrape-apify-90d] Resuming from checkpoint: ${checkpoint.completed_hub_codes.length} hubs done, ${checkpoint.reviews.length} reviews.`);
    } catch {
      checkpoint = { completed_hub_codes: [], reviews: [] };
    }
  }

  const doneSet = new Set(checkpoint.completed_hub_codes);
  const todo = targetHubs.filter((h) => !doneSet.has(h.hub_code));

  const chunks = [];
  for (let i = 0; i < todo.length; i += CHUNK_SIZE) {
    chunks.push(todo.slice(i, i + CHUNK_SIZE));
  }

  console.log(`[2b-scrape-apify-90d] Pulling newest ${WINDOW_DAYS}d reviews since ${CUTOFF_DATE} (cap=${MAX_REVIEWS}/hub) for ${todo.length}/${targetHubs.length} hubs in ${chunks.length} chunks...`);

  let chunkCursor = 0;
  let stopForBudget = false;

  function saveCheckpoint() {
    fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));
  }

  async function worker() {
    while (chunkCursor < chunks.length && !stopForBudget) {
      const myIdx = chunkCursor++;
      const chunk = chunks[myIdx];
      try {
        const result = await runApifyChunk(chosenToken, chunk, myIdx, chunks.length);
        checkpoint.completed_hub_codes.push(...result.hubCodes);
        checkpoint.reviews.push(...result.reviews);
        saveCheckpoint();
      } catch (err) {
        console.warn(`  [warn] Chunk ${myIdx + 1} failed: ${err.message}`);
      }
      const b = await getTokenBudget(chosenToken);
      console.log(`  [budget] $${b.used.toFixed(2)} used / $${b.max.toFixed(2)} max ($${b.remaining.toFixed(2)} remaining)`);
      if (b.remaining < MIN_BUDGET_USD) {
        console.warn(`  [budget guard] Remaining ($${b.remaining.toFixed(2)}) below $${MIN_BUDGET_USD}. Stopping cleanly.`);
        stopForBudget = true;
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, chunks.length)) }, () => worker()));

  const seen = new Set();
  const dedupedReviews = [];
  for (const r of checkpoint.reviews) {
    if (!seen.has(r.review_hash)) {
      seen.add(r.review_hash);
      dedupedReviews.push(r);
    }
  }

  const finalBudget = await getTokenBudget(chosenToken);
  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'Apify compass/google-maps-reviews-scraper (reviewsSort=newest, personalData=false)',
      cutoff_date: CUTOFF_DATE,
      window_days: WINDOW_DAYS,
      max_reviews_per_hub: MAX_REVIEWS,
      target_hubs: targetHubs.length,
      completed_hubs: new Set(checkpoint.completed_hub_codes).size,
      total_90d_reviews: dedupedReviews.length,
      apify_usd_used_total: Number(finalBudget.used.toFixed(2)),
      apify_usd_remaining: Number(finalBudget.remaining.toFixed(2)),
      stopped_for_budget: stopForBudget,
    },
    reviews: dedupedReviews,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `reviews-90d-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, 'reviews-90d-latest.json');
  fs.writeFileSync(datedPath, JSON.stringify(payload));
  fs.writeFileSync(latestPath, JSON.stringify(payload));

  if (!stopForBudget && payload.meta.completed_hubs >= targetHubs.length && fs.existsSync(checkpointPath)) {
    fs.unlinkSync(checkpointPath);
  }

  console.log(`\nDone! Saved ${dedupedReviews.length} newest ${WINDOW_DAYS}d reviews across ${payload.meta.completed_hubs}/${targetHubs.length} hubs.`);
  console.log(`  - Apify credit used: $${finalBudget.used.toFixed(2)} | remaining: $${finalBudget.remaining.toFixed(2)}`);
  console.log(`  - Written to: ${latestPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
