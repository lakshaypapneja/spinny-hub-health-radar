# Spinny Retail Hub CX Health Radar — All-India Newest-First Audit & Peer Benchmark

An independent, zero-backend CX intelligence dashboard auditing **all 67 reviewed Spinny retail hubs** (`9,247` live cars as of 18 Dec 2026; +1 newly launched 0-review Indore hub with 33 cars excluded from scoring = `9,280` listed) using a **capped newest-first 9-month Google Maps sample** (`3,902` reviews; capped at **75 reviews/hub**, with **44 of 67 hubs hitting the cap**), benchmarked under the exact same method against **25 Cars24 Retail Hubs** (`n = 1,346`, capped at 55/hub) and **15 Maruti Suzuki True Value Showrooms** (`n = 801`, capped at 55/hub).

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/spinny-hub-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`lakshaypapneja6@gmail.com` · `lakshaypapneja.me`). Not affiliated with Valuedrive Technologies Ltd. (Spinny), Cars24, or Maruti Suzuki. CarDekho was audited across India’s top 20 cities and excluded from peer comparisons (only 4 operational branded stores remain, n = 4 reviews in 9 months). Zero reviewer names or personal identifiers are stored anywhere in `/data`.

---

## Key Empirical Findings (Unified Unbiased 90-Day Window, Snapshot `2026-12-18`)

- **Same-Format Peer Gap:** Spinny’s true unbiased 90-day 1–2★ share is **11.1%** (`326 / 2,942` newest reviews, `4.50★` avg, `81.0%` owner reply rate) vs. **Cars24 Retail Hubs at 9.9%** (`129 / 1,300`, `4.56★`, `86.0%` reply rate — **Spinny is +1.2pp worse** overall and trails Cars24 in **8 of 11 overlapping metros**, led by Chennai **+30.2pp** and Kochi **+21.7pp**) and **Maruti True Value at 2.6%** (`18 / 698`, `4.86★`).
- **Format Gap Confirmed (Capped Newest-First):** Mall/urban **Car Hubs (`37` hubs, `5,706` cars, `n = 1,845`)** show **12.7%** 1–2★ share (90d-weighted median health **68.2 — Watch**) vs. **Spinny Parks (`18` hubs, `2,910` cars, `n = 787`)** at **9.5%** (median health **77.2 — Healthy**) and **Mini Parks (`12` hubs, `n = 310`)** at **5.2%**.
- **Hub Direction (90d vs. Prior 6m):** **23 hubs Sliding (`↓`)** vs. **12 Improving (`↑`)** and **27 Stable (`→`)**. Under the 70% current-quarter score, **36 of 67 hubs score below 75**, exposing **4,746 live cars (51.3%)** as of 18 Dec 2026.
- **Top 90-Day Failure Themes (Keywords + `gemini-3.5-flash-lite`):**
  1. **Hub Staff & Test-Drive Ops** (`58.5%`, `n = 175`)
  2. **Inspection & Car Condition** (`28.1%`, `n = 84`)
  3. **Warranty & Post-Sale Support** (`27.1%`, `n = 81`)
  4. **RC Transfer & Paperwork** (`17.1%`, `n = 51`)

---

## Auditable 90-Day-Weighted Health Score (70% Current Quarter / 30% History)

- **90-Day 1–2★ Share (35 pts):** `0% = 35 pts`, scaling linearly to `0 pts` at `≥ 35%`.
- **90-Day Direction vs. Prior 6m (35 pts):** Flat (`0.00★`) = `25 pts`; slides deduct `12.5 pts/★`; gains add `20 pts/★`.
- **Lifetime Google Rating — History (20 pts):** Linearly maps `3.0★ → 0` to `5.0★ → 20` (capped at 20% weight so legacy ratings cannot mask a bad quarter).
- **Lifetime Review Depth (10 pts):** `log10(lifetimeReviews + 1) / 3.9 × 10`.
- **Why 75 is the line:** A healthy hub at Spinny’s median lifetime rating (`4.7★ = 17.0/20`), flat trend (`25.0/35`), ~8% 90d 1–2★ share (`27.0/35`), and ~500 reviews (`6.9/10`) scores **75.9**. Crossing `~11–12%` 90d low-star share or sliding `−0.20★` drops it below **75** immediately.

---

## Re-Running the Full Pipeline

```bash
cp .env.example .env   # add GOOGLE_PLACES_API_KEY, GEMINI_API_KEY, APIFY_TOKENS
./scripts/run-monthly-refresh.sh
```
