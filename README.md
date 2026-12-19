# Spinny Retail Hub CX Health Radar — All-India 9-Month Census & Peer Benchmark

An independent, zero-backend CX intelligence dashboard auditing **all 67 reviewed Spinny retail hubs** (`9,247` live cars; +1 newly launched 0-review Indore hub with 33 cars excluded from scoring = `9,280` listed) using **3,902 chronological newest-first 9-month Google Maps reviews**, benchmarked under the **exact same methodology** against **25 Cars24 Retail Hubs** (`n = 1,346`), **15 Maruti Suzuki True Value Showrooms** (`n = 801`), and **4 remaining CarDekho Retail Stores** (`n = 4`, flagged *Indicative · low n*).

**Live Dashboard (GitHub Pages):** https://lakshaypapneja.github.io/spinny-hub-health-radar/

> **Disclaimer:** Independent public-data analysis built by Lakshay Papneja (`thefinancialnerds@gmail.com` · `lakshaypapneja.me`). Not affiliated with Valuedrive Technologies Ltd. (Spinny), Cars24, Maruti Suzuki, or CarDekho. Zero reviewer names or personal identifiers are stored anywhere in `/data`.

---

## Key Empirical Findings (Unified Unbiased 90-Day Window, Snapshot `2026-12-18`)

- **Same-Format Peer Gap:** Spinny’s true unbiased 90-day 1–2★ share is **11.1%** (`326 / 2,942` newest reviews, `4.50★` avg, `81.0%` owner reply rate) vs. **Cars24 Retail Hubs at 9.9%** (`129 / 1,300`, `4.56★`, `86.0%` reply rate — **Spinny is +1.2pp worse** overall and trails Cars24 in **8 of 11 overlapping metros**, led by Chennai **+30.2pp** and Kochi **+21.7pp**) and **Maruti True Value at 2.6%** (`18 / 698`, `4.86★`).
- **Format Gap Confirmed Unbiased:** Mall/urban **Car Hubs (`37` hubs, `5,706` cars, `n = 1,845`)** show **12.7%** 1–2★ share (median health **69.8 — Watch**) vs. **Spinny Parks (`18` hubs, `2,910` cars, `n = 787`)** at **9.5%** (median health **78.5 — Healthy**) and **Mini Parks (`12` hubs, `n = 310`)** at **5.2%**.
- **Hub Direction (90d vs. Prior 6m):** **23 hubs Sliding (`↓`)** vs. **12 Improving (`↑`)** and **27 Stable (`→`)**. **33 of 67 hubs score below 75**, exposing **4,565 live cars (49.4%)**.
- **Top 90-Day Failure Themes (Keywords + `gemini-3.5-flash-lite`):**
  1. **Hub Staff & Test-Drive Ops** (`58.5%`, `n = 175`)
  2. **Inspection & Car Condition** (`28.1%`, `n = 84`)
  3. **Warranty & Post-Sale Support** (`27.1%`, `n = 81`)
  4. **RC Transfer & Paperwork** (`17.1%`, `n = 51`)

---

## Auditable 0–100 Health Score Formula & Why 75 Is the Cutoff

- **Lifetime Google Rating (35 pts):** Linearly maps `3.0★ → 0` to `5.0★ → 35`.
- **Recent 90d Direction (30 pts):** Flat (`0.00★`) = `22 pts`; negative slides deduct `11 pts/★`; gains add `16 pts/★`.
- **True 90d 1–2★ Share (25 pts):** `0% = 25 pts`, scaling linearly to `0 pts` at `≥ 30%`.
- **Review Volume Depth (10 pts):** `log10(lifetimeReviews + 1) / 3.9 × 10`.
- **Why 75 is the line:** A hub at Spinny’s median lifetime rating (`4.7★ = 29.8`), flat trend (`22.0`), ~8% unbiased 90d 1–2★ share (`18.3`), and ~500 reviews (`6.9`) scores **77.0**. Dropping under **75** requires either a material recent slide (`≤ −0.25★`), low-star share jumping past `~12–15%`, or a weak lifetime baseline (`< 4.4★`).

---

## Re-Running the Full Pipeline

```bash
cp .env.example .env   # add GOOGLE_PLACES_API_KEY, GEMINI_API_KEY, APIFY_TOKENS
./scripts/run-monthly-refresh.sh
```
