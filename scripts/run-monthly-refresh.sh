#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== Spinny Hub Health Radar: Monthly Refresh Pipeline ==="
node scripts/1-scrape-hubs.mjs
node --env-file=.env scripts/2-fetch-google-places.mjs
node --env-file=.env scripts/2b-scrape-apify-90d.mjs
node --env-file=.env scripts/3-tag-and-compute.mjs
node scripts/4-verify-privacy-and-data.mjs
echo "=== Refresh complete! ==="
