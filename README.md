# Spinny Retail Hub CX Health Radar

An independent, zero-backend customer experience (CX) analytics dashboard auditing **all 68 active Spinny retail locations** (Car Hubs, Spinny Parks, and Mini Parks) across **41 cities / 32 metros** in India — combining live Google Maps ratings, **9,247 active hub cars**, Gemini-classified retail CX complaint themes, operational fix playbooks, and a **16-hub unbiased 90-day newest-reviews audit**.

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja.me`). Not affiliated with, sponsored by, or endorsed by Valuedrive Technologies Ltd. (Spinny). Zero reviewer names or personal identifiers are stored anywhere in `/data`.

---

## Key Empirical Findings (Snapshot: `2026-12-18`)

- **Physical Format Friction Gap (2.2×):** Mall/urban **Car Hubs (37)** generate **26.7%** 1–2★ sampled reviews vs. **12.2%** at multi-acre **Spinny Parks (18)** and **10.0%** at **Mini Parks/Hubs (12)**.
- **Balance-Sheet Inventory Exposure:** **28 At-Risk hubs** (`11 Critical <55`, `17 Watch 55–74`) hold **3,858 of 9,247 live retail cars (41.7%)**.
- **Top Complaint Drivers (Keyword + `gemini-3.5-flash-lite`):**
  1. **Hub Staff & Test-Drive Ops** (`58.6%` of tagged 1–3★ complaints)
  2. **Inspection & Car Condition** (`38.6%`)
  3. **Warranty & Post-Sale Support** (`25.7%`)
  4. **Pricing, Valuation & Holdback** (`20.0%`)
- **16-Hub Unbiased 90-Day Audit (313 consecutive newest reviews, 0 hubs capped):** True unbiased newest-first 90-day 1–2★ share is **8.3%** (`26/313`, avg `4.64★`), with a **76.9%** Spinny owner reply rate (`20/26` replied, `6` open).

---

## Dashboard Views

1. **All India Hubs (67 Scored + 1 Excluded 0-Review Indore Hub)** — Sortable & filterable nationwide table, format friction gap chart, clickable 8-theme complaint chart, CSV export, and slide-over **Hub Deep-Dive Drawer** with tailored operational fix playbooks & anonymized 1–3★ quotes.
2. **Priority Watchlist** — Highest-risk hubs (10+ lifetime reviews volume guard) pairing live car inventory exposure, recommended ops fix playbooks, and verbatim 1–3★ quotes.
3. **Formats, Metros & Journey** — Spinny Park vs. Car Hub vs. Mini Park scorecards, Buyer vs. Seller friction split, and 32-metro health distribution table with one-click drilldown.
4. **16-Hub Unbiased 90d Audit** — Strictly separated chronological newest-first 90-day census across 16 expansion & Tier-2 hubs, tracking weekly 1–2★ share and Spinny owner response rates.
5. **Methodology & Privacy** — Full two-layer separation rationale, 8-theme classification pipeline, 100-point Health Score formula, and automated 15-check zero-PII audit.

---

## Local Preview & Re-Running the Pipeline

```bash
# Preview locally
python3 -m http.server 8092
# Open http://localhost:8092

# Re-run the full pipeline (requires Node.js 20+, zero npm dependencies)
cp .env.example .env   # add GOOGLE_PLACES_API_KEY, GEMINI_API_KEY, APIFY_TOKENS
./scripts/run-monthly-refresh.sh
```
