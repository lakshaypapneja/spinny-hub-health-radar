#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== Spinny Retail Hub CX Health Radar: Capped 9-Month Sample + Peer Refresh ==="
node scripts/1-scrape-hubs.mjs
node --env-file=.env scripts/1b-discover-peers.mjs
node --env-file=.env scripts/2-fetch-google-places.mjs
node --env-file=.env scripts/2b-scrape-apify-9m.mjs --brand spinny --days 270 --max-reviews 75
node --env-file=.env scripts/2b-scrape-apify-9m.mjs --brand peers --days 270 --max-reviews 55
node --env-file=.env scripts/3-tag-and-compute.mjs
node scripts/5-prerender-html.mjs
node scripts/4-verify-privacy-and-data.mjs
echo "=== Full refresh complete! ==="
