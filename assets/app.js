(() => {
  'use strict';

  let DATA = null;
  let THEME_MAP = new Map();
  let charts = {};

  const state = {
    tab: 'hubs',
    sortKey: 'health_score',
    sortDir: 'asc',
    page: 1,
    pageSize: 25,
    search: '',
    metro: '',
    format: '',
    direction: '',
    theme: '',
    band: '',
    watchFormat: '',
    watchTheme: '',
    watchSearch: '',
    metroSearch: '',
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('en-IN'));
  const fmtStar = (n) => (n == null ? '—' : `${Number(n).toFixed(2).replace(/\.00$/, '.0')}★`);
  const fmtPct = (n) => (n == null ? '—' : `${Number(n).toFixed(1)}%`);

  function bandPill(score) {
    if (score == null) return '<span class="pill pill-neutral">—</span>';
    if (score < 55) return `<span class="pill pill-critical">${score} · Critical</span>`;
    if (score < 75) return `<span class="pill pill-watch">${score} · Watch</span>`;
    if (score < 88) return `<span class="pill pill-healthy">${score} · Healthy</span>`;
    return `<span class="pill pill-strong">${score} · Strong</span>`;
  }

  function formatPill(fmt) {
    if (fmt === 'Spinny Park') return '<span class="fmt-pill fmt-park">Spinny Park</span>';
    if (fmt === 'Car Hub') return '<span class="fmt-pill fmt-hub">Car Hub</span>';
    return `<span class="fmt-pill fmt-mini">${esc(fmt || 'Mini Park')}</span>`;
  }

  function directionPill(h) {
    const d = h.dir_delta;
    const basisTag = h.dir_basis === 'vs_prior_6m' ? `vs prior 6m (n=${h.prior_6m_count})` : 'vs lifetime';
    if (h.direction === 'sliding') {
      return `<span class="dir-pill dir-sliding" title="${esc(basisTag)}">↓ ${d != null ? d.toFixed(2) : ''}★ Sliding</span>`;
    }
    if (h.direction === 'improving') {
      return `<span class="dir-pill dir-improving" title="${esc(basisTag)}">↑ +${d != null ? d.toFixed(2) : ''}★ Improving</span>`;
    }
    if (h.direction === 'stable') {
      return `<span class="dir-pill dir-stable" title="${esc(basisTag)}">→ ${d >= 0 ? '+' : ''}${d != null ? d.toFixed(2) : '0.00'}★ Stable</span>`;
    }
    return `<span class="dir-pill dir-low" title="Requires ≥8 recent 90d reviews">Low Vol (n=${h.r90_count})</span>`;
  }

  function themeLabel(id, short = false) {
    if (!id) return null;
    const t = THEME_MAP.get(id);
    if (!t) return id;
    return short ? t.short_label || t.label : t.label;
  }

  function themePill(id) {
    const lbl = themeLabel(id, true);
    if (!lbl) return '<span class="delta-flat">—</span>';
    return `<span class="theme-pill">${esc(lbl)}</span>`;
  }

  function roleBadge(role) {
    if (role === 'buyer') return '<span class="role-pill role-buyer">Buyer</span>';
    if (role === 'seller') return '<span class="role-pill role-seller">Seller</span>';
    return '<span class="role-pill role-general">General</span>';
  }

  function distBarHtml(b) {
    const total = (b.critical || 0) + (b.watch || 0) + (b.healthy || 0) + (b.strong || 0);
    if (!total) return '—';
    const pct = (v) => ((v / total) * 100).toFixed(1);
    return `
      <div class="dist-bar" title="Critical: ${b.critical}, Watch: ${b.watch}, Healthy: ${b.healthy}, Strong: ${b.strong}">
        ${b.critical ? `<div class="dist-seg-critical" style="width:${pct(b.critical)}%"></div>` : ''}
        ${b.watch ? `<div class="dist-seg-watch" style="width:${pct(b.watch)}%"></div>` : ''}
        ${b.healthy ? `<div class="dist-seg-healthy" style="width:${pct(b.healthy)}%"></div>` : ''}
        ${b.strong ? `<div class="dist-seg-strong" style="width:${pct(b.strong)}%"></div>` : ''}
      </div>
    `;
  }

  function fmtHumanDate(iso) {
    if (!iso) return '—';
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  function renderHeaderAndKpis() {
    const { meta, kpis, peers, themes, formula } = DATA;
    const cars24B = peers.brands.find((b) => b.brand === 'cars24') || {};
    const mtvB = peers.brands.find((b) => b.brand === 'truevalue') || {};
    const sf = peers.same_format_comparison || [];
    const mallRow = sf[0] || {};
    const parkRow = sf[1] || {};
    const allRow = sf[2] || {};
    const humanDate = fmtHumanDate(meta.snapshot_date);

    $('hero-snapshot-badge').textContent = `Snapshot: ${humanDate} · 9m Pull (${meta.max_reviews_per_hub_cap}/hub cap) · 90d KPIs`;
    $('hero-date-inline').textContent = humanDate;
    $('pull-date').textContent = meta.snapshot_date;
    $('meta-hubs').textContent = `${meta.scored_hubs} scored`;
    $('meta-inventory').textContent = `${fmtNum(meta.total_live_inventory)} cars`;

    $('count-hubs').textContent = meta.scored_hubs;
    $('count-peers').textContent = `${peers.brands.length} Brands`;
    $('count-watchlist').textContent = kpis.priority_watchlist_count;
    $('count-metros').textContent = `${meta.distinct_metros} Metros`;

    // KPI #1: Lead with concrete unanswered 1-2★ count (ops head can fix this week!)
    $('kpi-unanswered').textContent = `${kpis.unanswered_low_90d} open`;
    $('kpi-unanswered-sub').textContent = `Last 90d (Sep 19–Dec 18): ${kpis.unanswered_low_90d} of ${kpis.true_90d_low_star_count} open (${kpis.owner_reply_rate_low_90d}% replied) · Click →`;

    // KPI #2: Same-format Mall Hub Gap vs Cars24
    const mallGap = mallRow.gap_pp;
    const peerEl = $('kpi-peer-gap');
    if (mallGap != null) {
      peerEl.textContent = mallGap > 0 ? `+${mallGap}pp worse` : `${mallGap}pp better`;
      peerEl.className = `kpi-value mono ${mallGap > 0.5 ? 'text-danger' : 'text-strong'}`;
    }
    $('kpi-peer-gap-sub').textContent = `Last 90d: Spinny Car Hubs ${mallRow.spinny_low_share}% (n=${fmtNum(mallRow.spinny_r90)}) vs Cars24 Malls ${mallRow.cars24_low_share}% (n=${fmtNum(mallRow.cars24_r90)})`;

    // KPI #3: Single capped 90d 1-2★ share
    $('kpi-lowstar').textContent = fmtPct(kpis.true_90d_low_star_share);
    $('kpi-lowstar-sub').textContent = `Last 90d: ${kpis.true_90d_low_star_count} / ${fmtNum(meta.total_90d_reviews)} capped newest rev · avg ${kpis.true_90d_rating}★`;

    // KPI #4: Hub Direction (reconciled top-half vs bottom-half)
    const bif = DATA.bifurcation || {};
    const topG = bif.healthy_ge_75 || {};
    const botG = bif.at_risk_lt_75 || {};
    const critG = bif.critical_lt_55 || {};
    $('kpi-direction').textContent = `${kpis.sliding_hubs_count}↓ / ${kpis.improving_hubs_count}↑`;
    $('kpi-direction-sub').textContent = `Top ${topG.hubs} (${fmtPct(topG.prior_low_share)}→${fmtPct(topG.r90_low_share)}), bottom ${botG.hubs} (${fmtPct(botG.prior_low_share)}→${fmtPct(botG.r90_low_share)})`;

    // KPI #5: Snapshot-stamped At-Risk Inventory (using 70% current-quarter score)
    $('kpi-inv-date-tag').textContent = humanDate;
    $('kpi-inv-risk').textContent = `${fmtNum(kpis.inventory_at_risk)} cars`;
    $('kpi-inv-risk-sub').textContent = `Point-in-time ${humanDate} · ${kpis.inventory_at_risk_share}% of ${fmtNum(meta.total_live_inventory)} cars in ${kpis.at_risk_hubs_count} hubs <75 (moves daily)`;

    const top1 = themes[0];
    const top2 = themes[1];
    const highNDeficit = (peers.head_to_head_metros || []).find((m) => !m.is_indicative && m.gap_pp > 0);
    const chennaiRow = (peers.head_to_head_metros || []).find((m) => m.metro === 'Chennai');
    const buyerJ = (DATA.journey_split || []).find((j) => j.role === 'buyer') || {};
    const genJ = (DATA.journey_split || []).find((j) => j.role === 'general') || {};
    const jCov = DATA.journey_coverage || {};

    $('kpi-insight-note').innerHTML = `
      <strong>Executive Takeaway (Last 90d: Sep 19–Dec 18 · Snapshot ${esc(humanDate)} · capped at ${meta.max_reviews_per_hub_cap}/hub, ${meta.hubs_at_review_cap}/${meta.scored_hubs} hit cap):</strong>
      <strong>${kpis.unanswered_low_90d} recent 1–2★ reviews remain unanswered</strong> — an immediate fix this week.
      At the exact same format, Spinny’s <strong>Mall/Urban Car Hubs (${mallRow.spinny_hubs})</strong> run <strong>+${mallRow.gap_pp}pp worse than Cars24 Mall Hubs</strong> (${mallRow.spinny_low_share}% vs ${mallRow.cars24_low_share}% 1–2★), whereas <strong>Spinny Parks (${parkRow.spinny_hubs})</strong> beat Cars24 Yards by <strong>${Math.abs(parkRow.gap_pp)}pp</strong> (${parkRow.spinny_low_share}% vs ${parkRow.cars24_low_share}%).
      ${highNDeficit ? `Among high-volume metros (n≥150 each), <strong>${esc(highNDeficit.metro)}</strong> shows a <strong>+${highNDeficit.gap_pp}pp</strong> deficit vs. Cars24 (n=${highNDeficit.spinny_r90} vs n=${highNDeficit.cars24_r90})` : ''}${chennaiRow ? `; Chennai is sharpest at +${chennaiRow.gap_pp}pp (<em>indicative</em>, n=${chennaiRow.spinny_r90} vs n=${chennaiRow.cars24_r90})` : ''}.
      <strong>Buyer Signal (${jCov.classified_share}% role coverage, ${jCov.classified_n}/${fmtNum(jCov.total_90d_n)} reviews):</strong> Explicit buyers are just <strong>${buyerJ.share_of_reviews}%</strong> of 90d reviews (n=${buyerJ.total_reviews}), yet <strong>${buyerJ.low_star_share}%</strong> are 1–2★ vs. <strong>${genJ.low_star_share}%</strong> for unspecified reviews (${genJ.share_of_reviews}% of corpus) — led by <strong>${esc(top1?.label)}</strong> (${top1?.share_90d}%, n=${top1?.count_90d}) and <strong>${esc(top2?.label)}</strong> (${top2?.share_90d}%, n=${top2?.count_90d}).
    `;

    $('bifurcation-strip').innerHTML = `
      <strong>Reconciling “Fleet Improving (+${kpis.direction_rating_delta.toFixed(2)}★, ${fmtPct(kpis.prior_6m_low_star_share)} → ${fmtPct(kpis.true_90d_low_star_share)})” vs. “Half the Network At Risk (${botG.hubs}/${meta.scored_hubs} hubs, ${fmtPct(botG.cars_share)} of cars)”:</strong>
      The network is <strong>bifurcating</strong>. Improvement is concentrated in the <strong>top ${topG.hubs} healthy hubs (≥75, ${fmtNum(topG.cars)} cars)</strong>, where 1–2★ share fell from <strong>${fmtPct(topG.prior_low_share)} → ${fmtPct(topG.r90_low_share)}</strong> (${topG.r90_low_n}/${fmtNum(topG.r90_n)}, ${topG.improving}↑ / ${topG.sliding}↓) — pulling the high-volume weighted fleet average up. Meanwhile the <strong>bottom ${botG.hubs} at-risk hubs (&lt;75, ${fmtNum(botG.cars)} cars)</strong> deteriorated from <strong>${fmtPct(botG.prior_low_share)} → ${fmtPct(botG.r90_low_share)}</strong> (${botG.r90_low_n}/${fmtNum(botG.r90_n)}, <strong>${botG.sliding}↓ sliding</strong> vs ${botG.improving}↑), led by <strong>${critG.hubs} critical hubs</strong> at <strong>${fmtPct(critG.r90_low_share)}</strong> 1–2★ (${critG.r90_low_n}/${critG.r90_n}, ${fmtNum(critG.cars)} cars).
    `;

    // Tab 1 Same-Format Peer Comparison Strip (3 high-n peer formats + All Combined; CarDekho moved strictly to footnote)
    $('landing-peer-strip').innerHTML = `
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
        <div class="peer-tile-sub">All 67 Spinny hubs (n=${fmtNum(allRow.spinny_r90)}, 75/hub cap) vs 25 Cars24 Hubs (n=${fmtNum(allRow.cars24_r90)}, 55/hub cap)</div>
      </div>
      <div class="peer-tile">
        <div class="peer-tile-top"><span class="peer-tile-title">OEM Peer: True Value · Last 90d</span><span class="pill pill-healthy">${mtvB.low_star_90d_share}% 1–2★</span></div>
        <div class="peer-tile-stat mono text-plum">${mtvB.r90_avg_rating}★ avg</div>
        <div class="peer-tile-sub">${mtvB.hub_count} Maruti True Value showrooms (n=${fmtNum(mtvB.r90_reviews)} 90d rev) · Median Health ${mtvB.median_health}</div>
      </div>
    `;

    // Inline Formula Panel
    $('formula-weights-grid').innerHTML = formula.weights
      .map(
        (w) => `
        <div class="formula-weight-card">
          <strong>${esc(w.label)}</strong>
          <div class="formula-weight-pts">${w.max} pts</div>
          <div class="formula-weight-rule">${esc(w.rule)}</div>
        </div>
      `
      )
      .join('');
    $('formula-why-text').innerHTML = `<strong>Why 75 is the At-Risk Cutoff:</strong> ${esc(formula.why_75)}`;

    $('llm-badge').textContent = `Keywords + ${meta.llm_model} (n=${fmtNum(meta.llm_classified_reviews)})`;
    $('method-llm-model').textContent = meta.llm_model;
    $('footer-snapshot').textContent = `Snapshot ${humanDate} · ${meta.scored_hubs} Spinny hubs (n=${fmtNum(meta.total_9m_reviews)} 9m rev) + ${peers.brands.length - 1} peers (n=${fmtNum(meta.total_peer_9m_reviews)})`;
  }

  function populateFilterSelects() {
    const metroSel = $('filter-metro');
    DATA.metros.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.metro;
      opt.textContent = `${m.metro} (${m.hub_count})`;
      metroSel.appendChild(opt);
    });

    const themeSel1 = $('filter-theme');
    const themeSel2 = $('watch-theme-filter');
    DATA.themes.forEach((t) => {
      const o1 = document.createElement('option');
      o1.value = t.id;
      o1.textContent = `${t.short_label} (n=${t.count_90d})`;
      themeSel1.appendChild(o1);

      const o2 = document.createElement('option');
      o2.value = t.id;
      o2.textContent = `${t.short_label} (n=${t.count_90d})`;
      themeSel2.appendChild(o2);
    });
  }

  function renderPrimaryCharts() {
    if (typeof Chart === 'undefined') return;

    // 1. Spinny-Only 9-Month Direction Series (Apr-Dec 2026: 1-2★ share line + monthly volume bars; peers live strictly in matched Last-90d views)
    const spSeries = DATA.monthly_series.spinny || [];
    const ctxDir = $('chart-monthly-direction').getContext('2d');
    if (charts.monthlyDir) charts.monthlyDir.destroy();
    charts.monthlyDir = new Chart(ctxDir, {
      data: {
        labels: spSeries.map((x) => x.month),
        datasets: [
          {
            type: 'line',
            label: 'Spinny 1–2★ Share (%) — 9m Capped Pull',
            data: spSeries.map((x) => x.low_star_share),
            borderColor: '#ed264f',
            backgroundColor: 'rgba(237, 38, 79, 0.10)',
            borderWidth: 2.8,
            pointRadius: 4,
            tension: 0.25,
            fill: true,
            yAxisID: 'y',
          },
          {
            type: 'bar',
            label: 'Monthly Reviews Captured (n, 75/hub cap)',
            data: spSeries.map((x) => x.total),
            backgroundColor: 'rgba(46, 5, 78, 0.18)',
            borderRadius: 4,
            maxBarThickness: 32,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11.5 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const pt = spSeries[ctx.dataIndex];
                if (!pt) return '';
                return ctx.datasetIndex === 0
                  ? ` Spinny 1–2★ Share: ${pt.low_star_share}% (${pt.low_star}/${pt.total}, avg ${pt.avg_rating}★)`
                  : ` Reviews captured in month: n = ${pt.total}`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 11 } } },
          y: {
            position: 'left',
            beginAtZero: true,
            title: { display: true, text: '1–2★ Share (%)', font: { size: 11 } },
            ticks: { callback: (v) => `${v}%`, font: { size: 11 } },
            grid: { color: '#efeaf5' },
          },
          y1: {
            position: 'right',
            beginAtZero: true,
            title: { display: true, text: 'Monthly n', font: { size: 11 } },
            grid: { drawOnChartArea: false },
            ticks: { font: { size: 11 } },
          },
        },
      },
    });

    // 2. 90-Day Complaint Themes (clickable to filter)
    const themes = DATA.themes;
    const ctxThemes = $('chart-themes').getContext('2d');
    if (charts.themes) charts.themes.destroy();
    charts.themes = new Chart(ctxThemes, {
      type: 'bar',
      data: {
        labels: themes.map((t) => `${t.short_label} (n=${t.count_90d})`),
        datasets: [
          {
            label: 'Spinny 90d 1–3★ Mentions',
            data: themes.map((t) => t.count_90d),
            backgroundColor: themes.map((_t, i) => (i === 0 ? '#ed264f' : i === 1 ? '#6300a3' : '#9c6ade')),
            borderRadius: 5,
            maxBarThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const tid = themes[elements[0].index]?.id;
          if (!tid) return;
          state.theme = state.theme === tid ? '' : tid;
          $('filter-theme').value = state.theme;
          state.page = 1;
          renderHubsTable();
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const t = themes[ctx.dataIndex];
                return ` Spinny 90d: ${t.count_90d} mentions (${t.share_90d}% of tagged) · Cars24 9m share: ${t.cars24_share_9m}%`;
              },
            },
          },
        },
        scales: {
          x: { beginAtZero: true, grid: { color: '#efeaf5' }, ticks: { font: { size: 11 } } },
          y: { grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
        },
      },
    });
  }

  function getFilteredHubs() {
    const q = state.search.trim().toLowerCase();
    return DATA.hubs.filter((h) => {
      if (state.metro && h.metro !== state.metro) return false;
      if (state.format && h.hub_format !== state.format) return false;
      if (state.direction && h.direction !== state.direction) return false;
      if (state.band === 'unanswered') {
        if (!h.unanswered_low_count || h.unanswered_low_count <= 0) return false;
      } else if (state.band && h.health_band !== state.band) {
        return false;
      }
      if (state.theme && !(h.top_theme === state.theme || (h.themes_90d && h.themes_90d[state.theme] > 0))) return false;
      if (q) {
        const hay = `${h.name} ${h.city} ${h.metro} ${h.state} ${h.locality || ''} ${h.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function sortHubs(list) {
    const dir = state.sortDir === 'asc' ? 1 : -1;
    const key = state.sortKey;
    return [...list].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  function renderHubsTable() {
    const filtered = sortHubs(getFilteredHubs());
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * state.pageSize;
    const pageRows = filtered.slice(start, start + state.pageSize);
    const tbody = $('hubs-tbody');

    if (!pageRows.length) {
      tbody.innerHTML = '<tr><td colspan="10"><div class="empty-state">No Spinny hubs match the active filters.</div></td></tr>';
    } else {
      tbody.innerHTML = pageRows
        .map(
          (h) => `
          <tr class="clickable-row" data-hub-code="${esc(h.code)}">
            <td>
              <div class="hub-name">${esc(h.name)}</div>
              <div class="hub-meta">
                <span>${esc(h.city)}, ${esc(h.state)}</span>
                ${h.is_ramp_hub ? '<span class="indicative-badge">Ramp ≤60 rev</span>' : ''}
                ${h.maps_url ? `<a class="hub-link" href="${esc(h.maps_url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Maps ↗</a>` : ''}
              </div>
            </td>
            <td>${formatPill(h.hub_format)}</td>
            <td class="num mono">${fmtNum(h.inventory_count)}</td>
            <td class="num">${bandPill(h.health_score)}</td>
            <td>${directionPill(h)}</td>
            <td class="num mono">${fmtStar(h.rating)} <span style="font-size:10.5px;color:var(--text-subtle);">(${fmtNum(h.review_count)})</span></td>
            <td class="num mono"><strong>${fmtStar(h.r90_mean)}</strong> <span style="font-size:10.5px;color:var(--text-subtle);">(n=${h.r90_count})</span></td>
            <td class="num mono ${h.low_star_share >= 15 ? 'text-danger' : ''}">${fmtPct(h.low_star_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(${h.low_star_count})</span></td>
            <td class="num mono">${h.owner_reply_rate_low == null ? '<span class="delta-flat">No 1–2★</span>' : `<span class="${h.unanswered_low_count > 0 ? 'text-danger' : 'text-strong'}">${h.owner_reply_rate_low}%</span>`}</td>
            <td>${themePill(h.top_theme)}</td>
          </tr>
        `
        )
        .join('');
    }

    $('pagination-info').textContent = total ? `Showing ${start + 1}–${Math.min(start + state.pageSize, total)} of ${total} hubs` : 'Showing 0 hubs';
    $('page-indicator').textContent = `${state.page} / ${totalPages}`;
    $('btn-prev-page').disabled = state.page <= 1;
    $('btn-next-page').disabled = state.page >= totalPages;

    document.querySelectorAll('#hubs-table th.sortable').forEach((th) => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (th.dataset.sort === state.sortKey) th.classList.add(state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
    });
  }

  function renderPeers() {
    const brands = DATA.peers.brands;
    const sp = brands.find((b) => b.brand === 'spinny') || {};
    const c24 = brands.find((b) => b.brand === 'cars24') || {};
    const mtv = brands.find((b) => b.brand === 'truevalue') || {};
    const cdk = brands.find((b) => b.brand === 'cardekho') || {};

    const h2h = DATA.peers.head_to_head_metros || [];
    const highNDeficit = h2h.find((m) => !m.is_indicative && m.gap_pp > 0);
    const worstAny = h2h[0];
    const gapVsC24 = sp.low_star_90d_share != null && c24.low_star_90d_share != null ? round1(sp.low_star_90d_share - c24.low_star_90d_share) : null;
    const gapSentence =
      gapVsC24 != null
        ? gapVsC24 > 0
          ? `Over the last 90 days (capped newest-first sample: 75/hub Spinny, 55/hub peers), Spinny’s 1–2★ share (${sp.low_star_90d_share}%, n=${fmtNum(sp.r90_reviews)}) runs <strong>+${gapVsC24}pp higher than Cars24 Retail Hubs</strong> (${c24.low_star_90d_share}%, n=${fmtNum(c24.r90_reviews)}) — driven by Mall/Urban Hubs — while Maruti True Value sits at ${mtv.low_star_90d_share}% (n=${fmtNum(mtv.r90_reviews)}).`
          : `Over the last 90 days, Spinny’s 1–2★ share (${sp.low_star_90d_share}%, n=${fmtNum(sp.r90_reviews)}) beats Cars24 Retail Hubs (${c24.low_star_90d_share}%, n=${fmtNum(c24.r90_reviews)}) by <strong>${Math.abs(gapVsC24)}pp</strong> overall.`
        : '';

    $('peer-verdict-text').innerHTML = `
      ${gapSentence}
      ${highNDeficit ? ` Largest high-volume metro deficit (n≥150 each): <strong>${esc(highNDeficit.metro)}</strong> (+${highNDeficit.gap_pp}pp, n=${highNDeficit.spinny_r90} vs n=${highNDeficit.cars24_r90}).` : ''}
      ${worstAny && worstAny.is_indicative ? ` Sharpest indicative gap (n&lt;150): <strong>${esc(worstAny.metro)}</strong> (+${worstAny.gap_pp}pp, n=${worstAny.spinny_r90} vs n=${worstAny.cars24_r90}).` : ''}
    `;

    // 1a. Same-Format Head-to-Head Table (Spinny vs Cars24)
    const sf = DATA.peers.same_format_comparison || [];
    $('peer-sameformat-tbody').innerHTML = sf
      .map(
        (r) => `
        <tr style="${r.format_label.includes('Mall') ? 'background:#fff8f9;font-weight:600;' : ''}">
          <td><strong>${esc(r.format_label)}</strong></td>
          <td class="num mono">${fmtPct(r.spinny_low_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(${r.spinny_hubs} hubs, n=${fmtNum(r.spinny_r90)})</span></td>
          <td class="num mono">${fmtPct(r.cars24_low_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(${r.cars24_hubs} hubs, n=${fmtNum(r.cars24_r90)})</span></td>
          <td class="num mono ${r.gap_pp > 0 ? 'delta-neg' : 'delta-pos'}">${r.gap_pp > 0 ? `+${r.gap_pp}pp worse` : `${r.gap_pp}pp better`}</td>
          <td class="num mono">${r.spinny_health} vs ${r.cars24_health}</td>
          <td class="num mono">${fmtNum(r.spinny_cars)} cars</td>
        </tr>
      `
      )
      .join('');

    $('peer-brands-tbody').innerHTML = brands
      .map(
        (b) => `
        <tr style="${b.brand === 'spinny' ? 'background:#faf5ff;font-weight:600;' : ''}">
          <td>
            <div><strong>${esc(b.brand_name)}</strong> ${b.is_indicative ? '<span class="indicative-badge">Indicative · low n</span>' : ''}</div>
            <div class="hub-meta">${b.metros_covered} metros · ${fmtNum(b.lifetime_reviews_total)} lifetime reviews</div>
          </td>
          <td class="num mono">${b.hub_count}</td>
          <td class="num mono">${fmtNum(b.r90_reviews)}</td>
          <td class="num mono">${fmtNum(b.total_9m_reviews)}</td>
          <td class="num mono">${b.is_indicative ? `<span class="delta-flat" title="Suppressed due to small sample (n=${b.r90_reviews})">Suppressed (n=${b.r90_reviews})</span>` : `<strong>${fmtStar(b.r90_avg_rating)}</strong>`}</td>
          <td class="num mono ${!b.is_indicative && b.low_star_90d_share >= 12 ? 'text-danger' : ''}">${b.is_indicative ? `<span class="delta-flat">Suppressed (${b.low_star_90d_count}/${b.r90_reviews})</span>` : `${fmtPct(b.low_star_90d_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(${b.low_star_90d_count})</span>`}</td>
          <td class="num mono">${b.direction_rating_delta == null ? '—' : `<span class="${b.direction_rating_delta <= -0.1 ? 'delta-neg' : b.direction_rating_delta >= 0.1 ? 'delta-pos' : 'delta-flat'}">${b.direction_rating_delta >= 0 ? '+' : ''}${b.direction_rating_delta.toFixed(2)}★</span>`}</td>
          <td class="num mono">${b.owner_reply_rate_low_90d == null ? '—' : fmtPct(b.owner_reply_rate_low_90d)}</td>
          <td class="num">${bandPill(b.median_health)}</td>
          <td class="num mono">${b.at_risk_hubs}/${b.hub_count} (${b.at_risk_share}%)</td>
        </tr>
      `
      )
      .join('');

    $('peer-cardekho-note').innerHTML = `<strong>Footnote — CarDekho excluded:</strong> ${esc(DATA.peers.excluded_peer_footnote || '')}`;

    $('peer-h2h-tbody').innerHTML = h2h
      .map(
        (m) => `
        <tr>
          <td><strong>${esc(m.metro)}</strong> ${m.is_indicative ? '<span class="indicative-badge">Indicative · n&lt;150</span>' : ''}</td>
          <td class="num mono">${fmtPct(m.spinny_low_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(n=${m.spinny_r90})</span></td>
          <td class="num mono">${fmtPct(m.cars24_low_share)} <span style="font-size:10.5px;color:var(--text-subtle);">(n=${m.cars24_r90})</span></td>
          <td class="num mono ${m.gap_pp > 0 ? 'delta-neg' : m.gap_pp < 0 ? 'delta-pos' : 'delta-flat'}">${m.gap_pp > 0 ? '+' : ''}${m.gap_pp}pp</td>
          <td class="num mono">${m.spinny_health} vs ${m.cars24_health}</td>
        </tr>
      `
      )
      .join('');

    if (typeof Chart !== 'undefined') {
      const themes = DATA.themes;
      const ctx = $('chart-peer-themes').getContext('2d');
      if (charts.peerThemes) charts.peerThemes.destroy();
      charts.peerThemes = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: themes.map((t) => t.short_label),
          datasets: [
            { label: `Spinny (n=${sp.tagged_complaints_9m})`, data: themes.map((t) => t.share_9m), backgroundColor: '#ed264f', borderRadius: 4 },
            { label: `Cars24 (n=${c24.tagged_complaints_9m})`, data: themes.map((t) => t.cars24_share_9m), backgroundColor: '#2e054e', borderRadius: 4 },
            { label: `True Value (n=${mtv.tagged_complaints_9m})`, data: themes.map((t) => t.truevalue_share_9m), backgroundColor: '#0284c7', borderRadius: 4 },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11 } } },
            tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.x}% of tagged 1–3★` } },
          },
          scales: {
            x: { beginAtZero: true, ticks: { callback: (v) => `${v}%`, font: { size: 11 } }, grid: { color: '#efeaf5' } },
            y: { grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
          },
        },
      });
    }
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function renderWatchlist() {
    // Low-Volume At-Risk Strip (n < 10 recent 90d reviews — surfaced transparently with caveat)
    const lowVol = DATA.low_volume_at_risk || [];
    if (lowVol.length) {
      $('lowvol-strip-card').style.display = 'block';
      const lvCars = lowVol.reduce((a, h) => a + h.inventory_count, 0);
      $('lowvol-strip-title').textContent = `Low-Volume At-Risk Hubs (${lowVol.length} Hubs with n < 10 Recent Reviews · ${fmtNum(lvCars)} Cars — Indicative Only)`;
      $('lowvol-grid').innerHTML = lowVol
        .map(
          (h) => `
          <div class="lowvol-card" data-open-hub="${esc(h.code)}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
              ${bandPill(h.health_score)}
              <span class="mono" style="font-size:10.5px;color:#92400e;">n=${h.r90_count}</span>
            </div>
            <div class="lowvol-card-name">${esc(h.name)}</div>
            <div class="lowvol-card-meta mono">90d ${fmtStar(h.r90_mean)} · ${fmtPct(h.low_star_share)} 1–2★ (${h.low_star_count}/${h.r90_count}) · ${h.inventory_count} cars</div>
          </div>
        `
        )
        .join('');
    }

    // Most Improved Strip
    const imp = DATA.most_improved || [];
    if (imp.length) {
      $('improved-strip-card').style.display = 'block';
      $('improved-grid').innerHTML = imp
        .map(
          (h) => `
          <div class="improved-card" data-open-hub="${esc(h.code)}">
            <div class="improved-card-name">${esc(h.name)}</div>
            <div class="improved-card-meta mono">↑ +${h.dir_delta.toFixed(2)}★ · 90d ${fmtStar(h.r90_mean)} (n=${h.r90_count}) · ${h.low_star_share}% 1–2★</div>
          </div>
        `
        )
        .join('');
    }

    const q = state.watchSearch.trim().toLowerCase();
    const list = DATA.priority_watchlist.filter((h) => {
      if (state.watchFormat && h.hub_format !== state.watchFormat) return false;
      if (state.watchTheme && h.top_theme !== state.watchTheme) return false;
      if (q && !`${h.name} ${h.city} ${h.metro} ${h.state}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const grid = $('watchlist-grid');
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No Priority Watchlist hubs match the active filter.</div>';
      return;
    }

    grid.innerHTML = list
      .map(
        (h, idx) => `
        <article class="falling-card">
          <div class="falling-head">
            <div class="falling-title-wrap">
              <span class="falling-rank mono">#${idx + 1}</span>
              <div>
                <h3 class="falling-title">${esc(h.name)}</h3>
                <div class="falling-loc">${esc(h.city)}, ${esc(h.state)} · ${formatPill(h.hub_format)} · ${directionPill(h)}</div>
              </div>
            </div>
            <div>${bandPill(h.health_score)}</div>
          </div>

          <div class="falling-metrics">
            <span><strong>Live Stock:</strong> <span class="mono">${fmtNum(h.inventory_count)} cars</span></span>
            <span><strong>90d ★:</strong> <span class="mono text-danger">${fmtStar(h.r90_mean)} (n=${h.r90_count})</span></span>
            <span><strong>90d 1–2★:</strong> <span class="mono text-danger">${h.low_star_share}% (${h.low_star_count}/${h.r90_count})</span></span>
            <span><strong>Reply:</strong> <span class="mono">${h.owner_reply_rate_low != null ? h.owner_reply_rate_low + '%' : '—'}</span></span>
            <span>${themePill(h.top_theme)}</span>
            ${h.maps_url ? `<a class="hub-link" style="margin-left:auto;" href="${esc(h.maps_url)}" target="_blank" rel="noopener noreferrer">Maps ↗</a>` : ''}
          </div>

          <div class="score-math-grid">
            <div class="score-math-cell"><div class="score-math-lbl">90d 1–2★ (35)</div><div class="score-math-val">${h.score_breakdown.low_star_pts}</div></div>
            <div class="score-math-cell"><div class="score-math-lbl">Direction (35)</div><div class="score-math-val">${h.score_breakdown.trend_pts}</div></div>
            <div class="score-math-cell"><div class="score-math-lbl">Lifetime (20)</div><div class="score-math-val">${h.score_breakdown.rating_pts}</div></div>
            <div class="score-math-cell"><div class="score-math-lbl">Depth (10)</div><div class="score-math-val">${h.score_breakdown.volume_pts}</div></div>
          </div>

          ${
            h.recommended_action
              ? `<div class="playbook-box"><strong>Recommended CX Fix Playbook</strong>${esc(h.recommended_action)}</div>`
              : ''
          }

          <div class="quotes-list">
            ${(h.quotes || [])
              .map(
                (qt) => `
              <div class="quote-box">
                <div class="quote-meta">
                  <span><strong class="text-danger">${qt.rating}★</strong> · ${roleBadge(qt.role)} · <span class="mono">${esc(qt.date || '')}</span></span>
                  <span>${qt.has_owner_response ? '<span class="reply-pill-yes">Replied</span>' : '<span class="reply-pill-no">Unanswered</span>'}</span>
                </div>
                <p class="quote-text">“${esc(qt.text)}”</p>
              </div>
            `
              )
              .join('')}
          </div>
        </article>
      `
      )
      .join('');
  }

  function renderFormatsAndMetros() {
    $('format-cards-grid').innerHTML = DATA.format_breakdown
      .map(
        (f) => `
        <article class="format-card" data-jump-format="${esc(f.format)}">
          <div class="format-card-head">
            <h3 class="format-card-title">${esc(f.format)}</h3>
            <span class="chip mono">${f.hub_count} hubs · ${fmtNum(f.inventory_count)} cars</span>
          </div>
          <div class="format-stats-row">
            <div class="format-stat">
              <span class="format-stat-label">90d 1–2★ (n=${fmtNum(f.r90_reviews)})</span>
              <span class="format-stat-val mono ${f.low_star_share >= 12 ? 'text-danger' : 'text-strong'}">${fmtPct(f.low_star_share)}</span>
            </div>
            <div class="format-stat">
              <span class="format-stat-label">Med Health</span>
              <span class="format-stat-val mono">${f.median_health}</span>
            </div>
            <div class="format-stat">
              <span class="format-stat-label">90d Avg ★</span>
              <span class="format-stat-val mono">${fmtStar(f.avg_90d_rating)}</span>
            </div>
          </div>
          ${distBarHtml(f.buckets)}
          <div class="dist-legend">
            <span>Critical: <strong>${f.buckets.critical}</strong></span>
            <span>Watch: <strong>${f.buckets.watch}</strong></span>
            <span>Healthy: <strong>${f.buckets.healthy}</strong></span>
            <span>Strong: <strong>${f.buckets.strong}</strong></span>
            <span>· Sliding: <strong>${f.directions.sliding}↓</strong></span>
          </div>
          <div style="margin-top:10px;font-size:12px;color:var(--text-subtle);display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>Top Theme: ${themePill(f.top_theme)}</span>
            <span class="hub-link">View hubs →</span>
          </div>
        </article>
      `
      )
      .join('');

    const jCov = DATA.journey_coverage || {};
    const buyerJ = (DATA.journey_split || []).find((j) => j.role === 'buyer') || {};
    const sellerJ = (DATA.journey_split || []).find((j) => j.role === 'seller') || {};
    const genJ = (DATA.journey_split || []).find((j) => j.role === 'general') || {};

    $('journey-lead-callout').innerHTML = `
      <strong>Sharpest Finding on the Page (Coverage Caveat: ${jCov.classified_n} of ${fmtNum(jCov.total_90d_n)} reviews = ${jCov.classified_share}% matched; ${jCov.unspecified_share}% General/Unspecified):</strong>
      Explicit <strong>Car Buyers are only ${buyerJ.share_of_reviews}%</strong> of 90d reviews (n=${buyerJ.total_reviews}), yet <strong>${buyerJ.low_star_share}% (${buyerJ.low_star_count}/${buyerJ.total_reviews}) are 1–2★</strong> — nearly <strong>4× the ${genJ.low_star_share}% rate</strong> (${genJ.low_star_count}/${fmtNum(genJ.total_reviews)}) of unspecified reviews.
      Sellers are only n=${sellerJ.total_reviews} (${sellerJ.low_star_count} low-star), so the seller rate is suppressed as low-n.
    `;

    $('journey-cards').innerHTML = DATA.journey_split
      .map(
        (j) => `
        <div class="journey-row">
          <div class="journey-row-top">
            <span class="journey-title">${esc(j.label)} ${j.is_indicative ? '<span class="indicative-badge">Rate suppressed · n &lt; 30</span>' : ''}</span>
            <span class="chip mono">${j.share_of_all_low_star}% of all 1–2★ (n=${j.complaint_low_n})</span>
          </div>
          <div class="journey-metrics">
            <span>Explicit Keyword Cohort: <strong class="mono">n = ${fmtNum(j.total_reviews)}</strong> (${j.share_of_reviews}% of 90d)</span>
            <span>Cohort 1–2★: ${j.is_indicative ? `<span class="delta-flat mono">Suppressed (n=${j.total_reviews} &lt; 30)</span>` : `<strong class="mono ${j.low_star_share >= 15 ? 'text-danger' : 'text-strong'}">${fmtPct(j.low_star_share)}</strong> (${j.low_star_count}/${j.total_reviews})`}</span>
            <span>#1 Driver: ${themePill(j.top_theme)}</span>
          </div>
        </div>
      `
      )
      .join('');

    if (typeof Chart !== 'undefined') {
      const topMetros = DATA.metros.slice(0, 9);
      const ctx = $('chart-metro-bands').getContext('2d');
      if (charts.metros) charts.metros.destroy();
      charts.metros = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: topMetros.map((m) => m.metro),
          datasets: [
            { label: 'Critical (<55)', data: topMetros.map((m) => m.buckets.critical), backgroundColor: '#dc2626', borderRadius: 3 },
            { label: 'Watch (55–74)', data: topMetros.map((m) => m.buckets.watch), backgroundColor: '#f59e0b', borderRadius: 3 },
            { label: 'Healthy (75–87)', data: topMetros.map((m) => m.buckets.healthy), backgroundColor: '#0284c7', borderRadius: 3 },
            { label: 'Strong (88+)', data: topMetros.map((m) => m.buckets.strong), backgroundColor: '#059669', borderRadius: 3 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11 } } } },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { font: { size: 10.5 } } },
            y: { stacked: true, beginAtZero: true, ticks: { stepSize: 2, font: { size: 11 } }, grid: { color: '#efeaf5' } },
          },
        },
      });
    }

    renderMetrosTable();
  }

  function renderMetrosTable() {
    const q = state.metroSearch.trim().toLowerCase();
    const list = DATA.metros.filter((m) => !q || `${m.metro} ${m.state}`.toLowerCase().includes(q));
    $('metros-tbody').innerHTML = list
      .map(
        (m) => `
        <tr class="clickable-row" data-jump-metro="${esc(m.metro)}">
          <td><strong>${esc(m.metro)}</strong> ${m.is_indicative ? '<span class="indicative-badge">Indicative · n&lt;150</span>' : ''}</td>
          <td>${esc(m.state)}</td>
          <td class="num mono">${m.hub_count}</td>
          <td class="num mono">${fmtNum(m.inventory_count)}</td>
          <td class="num mono">${fmtNum(m.r90_reviews)}</td>
          <td class="num mono">${fmtStar(m.avg_90d_rating)}</td>
          <td class="num mono ${m.low_star_share >= 15 ? 'text-danger' : ''}">${fmtPct(m.low_star_share)} (${m.low_star_count})</td>
          <td class="num">${bandPill(m.median_health)}</td>
          <td>${distBarHtml(m.buckets)}</td>
          <td>${themePill(m.top_theme)}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderMethodology() {
    const m = DATA.meta;
    const f = DATA.formula;
    $('method-scope-list').innerHTML = `
      <li><strong>Official Spinny Directory:</strong> <strong>${m.official_hubs_listed}</strong> active hubs across <strong>${m.distinct_cities}</strong> cities (<strong>${m.distinct_metros}</strong> metros, <strong>${m.distinct_states}</strong> states). <strong>${m.scored_hubs} scored hubs hold ${fmtNum(m.total_live_inventory)} live cars</strong> (+${m.excluded_inventory} cars at ${m.excluded_zero_review_hubs} unreviewed Indore hub = ${fmtNum(m.total_listed_inventory)} listed).</li>
      <li><strong>Spinny 9-Month Capped Newest-First Sample:</strong> <strong>${fmtNum(m.total_9m_reviews)}</strong> chronological newest-first reviews (<code>${m.cutoff_date} → ${m.snapshot_date}</code>), <strong>capped at ${m.max_reviews_per_hub_cap} reviews/hub</strong> (<strong>${m.hubs_at_review_cap} of ${m.scored_hubs}</strong> hubs hit the 75-review cap over 9 months; ${m.hubs_at_review_cap_90d} hit cap inside 90d, so high-volume hubs are under-weighted relative to an uncapped pull). Split into <strong>${fmtNum(m.total_90d_reviews)}</strong> Last-90d reviews and <strong>${fmtNum(m.total_prior_6m_reviews)}</strong> Prior-6m reviews.</li>
      <li><strong>Peer Benchmark Pull (Same Window, 55/hub cap):</strong> <strong>${fmtNum(m.total_peer_9m_reviews)}</strong> chronological newest-first reviews across 25 Cars24 Retail Hubs (${m.cars24_hubs_at_cap}/25 hit 55 cap) and 15 Maruti True Value showrooms. <em>${esc(DATA.peers.excluded_peer_footnote)}</em></li>
      <li><strong>LLM Classification Coverage:</strong> <strong>${fmtNum(m.llm_classified_reviews)}</strong> 1–3★ text reviews classified via <code>${esc(m.llm_model)}</code> + deterministic keyword rules.</li>
    `;

    $('method-formula-list').innerHTML = [
      ...f.weights.map((w) => `<li><strong>${esc(w.label)} (${w.max} pts):</strong> ${esc(w.rule)}</li>`),
      `<li><strong>Why 75 Is the Cutoff Line:</strong> ${esc(f.why_75)}</li>`,
      `<li><strong>Bands:</strong> <span class="pill pill-critical">Critical &lt;55</span> <span class="pill pill-watch">Watch 55–74</span> <span class="pill pill-healthy">Healthy 75–87</span> <span class="pill pill-strong">Strong 88+</span></li>`,
    ].join('');

    if (DATA.excluded_hubs && DATA.excluded_hubs.length > 0) {
      $('excluded-hubs-card').style.display = 'block';
      $('excluded-hubs-list').innerHTML = DATA.excluded_hubs
        .map((e) => `<li><strong>${esc(e.name)}</strong> (${esc(e.city)}, ${esc(e.state)} · ${esc(e.hub_format)} · ${fmtNum(e.inventory_count)} live cars) — ${esc(e.reason)}</li>`)
        .join('');
    }
  }

  function openHubDrawer(hubCode) {
    const h = DATA.hubs.find((x) => x.code === hubCode);
    if (!h) return;

    $('drawer-badges').innerHTML = `${bandPill(h.health_score)} ${formatPill(h.hub_format)} ${directionPill(h)}`;
    $('drawer-title').textContent = h.name;
    $('drawer-sub').textContent = `${h.city}, ${h.state} · ${h.address || ''}`;

    const themeEntries = Object.entries(h.themes_90d || {}).sort((a, b) => b[1] - a[1]);
    const b = h.score_breakdown;

    $('drawer-body').innerHTML = `
      <div class="drawer-kpis">
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">True 90d Rating</div>
          <div class="drawer-kpi-val mono">${fmtStar(h.r90_mean)} <span style="font-size:12px;font-weight:500;color:var(--text-subtle);">(n=${h.r90_count})</span></div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Prior 6m vs Lifetime</div>
          <div class="drawer-kpi-val mono">${h.prior_6m_count >= 5 ? `${fmtStar(h.prior_6m_mean)} <span style="font-size:11.5px;font-weight:500;color:var(--text-subtle);">(n=${h.prior_6m_count})</span>` : `${fmtStar(h.rating)} <span style="font-size:11.5px;font-weight:500;color:var(--text-subtle);">(lifetime)</span>`}</div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">90d 1–2★ Share &amp; Reply</div>
          <div class="drawer-kpi-val mono ${h.low_star_share >= 15 ? 'text-danger' : ''}">${fmtPct(h.low_star_share)} <span style="font-size:11.5px;font-weight:500;color:var(--text-subtle);">(${h.low_star_count}/${h.r90_count} · reply ${h.owner_reply_rate_low != null ? h.owner_reply_rate_low + '%' : '—'})</span></div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Live Hub Inventory</div>
          <div class="drawer-kpi-val mono text-plum">${fmtNum(h.inventory_count)} cars <span style="font-size:11.5px;font-weight:500;color:var(--text-subtle);">(${fmtNum(h.review_count)} life rev)</span></div>
        </div>
      </div>

      <div>
        <h3 class="drawer-section-title">90d-Weighted Health Score Breakdown (${h.health_score} / 100 · 70% Current / 30% History)</h3>
        <div class="score-math-grid">
          <div class="score-math-cell"><div class="score-math-lbl">90d 1–2★ /35</div><div class="score-math-val">${b.low_star_pts}</div></div>
          <div class="score-math-cell"><div class="score-math-lbl">Direction /35</div><div class="score-math-val">${b.trend_pts}</div></div>
          <div class="score-math-cell"><div class="score-math-lbl">Lifetime /20</div><div class="score-math-val">${b.rating_pts}</div></div>
          <div class="score-math-cell"><div class="score-math-lbl">Volume /10</div><div class="score-math-val">${b.volume_pts}</div></div>
        </div>
      </div>

      ${
        h.recommended_action
          ? `<div class="playbook-box"><strong>Recommended Operational Intervention</strong>${esc(h.recommended_action)}</div>`
          : `<div class="playbook-box" style="background:#ecfdf5;border-color:#a7f3d0;border-left-color:#059669;color:#065f46;"><strong style="color:#047857;">CX Benchmark Hub</strong>Zero 1–2★ complaints in the last 90 days (n=${h.r90_count}). Use this hub’s RM &amp; handover SOPs as an internal benchmark inside ${esc(h.metro)}.</div>`
      }

      <div>
        <h3 class="drawer-section-title">90-Day Tagged Complaint Themes (${themeEntries.length})</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${
            themeEntries.length
              ? themeEntries.map(([tid, cnt]) => `<span class="theme-pill">${esc(themeLabel(tid))} (n=${cnt})</span>`).join('')
              : '<span class="card-sub">No 1–3★ complaint themes detected in the last 90 days.</span>'
          }
        </div>
      </div>

      <div>
        <h3 class="drawer-section-title">Anonymized 1–3★ Verbatim Quotes (${(h.quotes || []).length})</h3>
        <div class="quotes-list">
          ${
            (h.quotes || []).length
              ? h.quotes
                  .map(
                    (q) => `
                  <div class="quote-box">
                    <div class="quote-meta">
                      <span><strong class="text-danger">${q.rating}★</strong> · ${roleBadge(q.role)} · <span class="mono">${esc(q.date || '')}</span></span>
                      <span>${q.has_owner_response ? '<span class="reply-pill-yes">Spinny Replied</span>' : '<span class="reply-pill-no">Unanswered</span>'}</span>
                    </div>
                    <p class="quote-text">“${esc(q.text)}”</p>
                  </div>
                `
                  )
                  .join('')
              : '<div class="empty-state" style="padding:18px;">Zero 1–3★ complaint quotes posted in this period.</div>'
          }
        </div>
      </div>

      <div class="drawer-actions">
        ${h.maps_url ? `<a class="btn btn-primary" href="${esc(h.maps_url)}" target="_blank" rel="noopener noreferrer">Open Google Maps ↗</a>` : ''}
        ${h.spinny_url ? `<a class="btn btn-ghost" href="${esc(h.spinny_url)}" target="_blank" rel="noopener noreferrer">Spinny Hub Page ↗</a>` : ''}
      </div>
    `;

    $('hub-drawer').classList.add('open');
    $('hub-drawer-backdrop').classList.add('open');
    $('hub-drawer').setAttribute('aria-hidden', 'false');
  }

  function closeHubDrawer() {
    $('hub-drawer').classList.remove('open');
    $('hub-drawer-backdrop').classList.remove('open');
    $('hub-drawer').setAttribute('aria-hidden', 'true');
  }

  function switchTab(tabId) {
    state.tab = tabId;
    document.querySelectorAll('.nav-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabId));
    document.querySelectorAll('.tab-panel').forEach((sec) => sec.classList.toggle('active', sec.id === `tab-${tabId}`));
    if (tabId === 'peers') renderPeers();
    if (tabId === 'formats') renderFormatsAndMetros();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exportFilteredCsv() {
    const rows = sortHubs(getFilteredHubs());
    const headers = ['Hub Code', 'Hub Name', 'Format', 'City', 'Metro', 'State', 'Live Inventory', 'Health Score', 'Band', 'Direction', 'Direction Delta', 'Lifetime Rating', 'Lifetime Reviews', '90d Rating', '90d Reviews (n)', '90d 1-2 Star %', '1-2 Star Reply %', 'Primary Theme', 'Google Maps URL'];
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(csvCell).join(','),
      ...rows.map((h) =>
        [
          h.code, h.name, h.hub_format, h.city, h.metro, h.state, h.inventory_count,
          h.health_score, h.health_band, h.direction, h.dir_delta ?? '',
          h.rating, h.review_count, h.r90_mean ?? '', h.r90_count,
          h.low_star_share, h.owner_reply_rate_low ?? '', themeLabel(h.top_theme) || '', h.maps_url || '',
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spinny-hub-health-radar-${DATA.meta.snapshot_date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

    const openUnansweredFilter = () => {
      state.band = 'unanswered';
      state.sortKey = 'unanswered_low_count';
      state.sortDir = 'desc';
      $('filter-band').value = 'unanswered';
      state.page = 1;
      switchTab('hubs');
      renderHubsTable();
      $('hubs-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $('kpi-card-unanswered')?.addEventListener('click', openUnansweredFilter);
    $('kpi-card-unanswered')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openUnansweredFilter(); }
    });
    $('btn-open-peers-tab')?.addEventListener('click', () => switchTab('peers'));

    $('filter-search').addEventListener('input', (e) => { state.search = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-metro').addEventListener('change', (e) => { state.metro = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-format').addEventListener('change', (e) => { state.format = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-direction').addEventListener('change', (e) => { state.direction = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-theme').addEventListener('change', (e) => { state.theme = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-band').addEventListener('change', (e) => { state.band = e.target.value; state.page = 1; renderHubsTable(); });

    $('btn-reset-filters').addEventListener('click', () => {
      state.search = ''; state.metro = ''; state.format = ''; state.direction = ''; state.theme = ''; state.band = ''; state.page = 1;
      $('filter-search').value = ''; $('filter-metro').value = ''; $('filter-format').value = '';
      $('filter-direction').value = ''; $('filter-theme').value = ''; $('filter-band').value = '';
      renderHubsTable();
    });

    $('btn-export-csv').addEventListener('click', exportFilteredCsv);
    $('btn-prev-page').addEventListener('click', () => { if (state.page > 1) { state.page--; renderHubsTable(); } });
    $('btn-next-page').addEventListener('click', () => { state.page++; renderHubsTable(); });

    document.querySelectorAll('#hubs-table th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = key;
          state.sortDir = key === 'name' || key === 'hub_format' || key === 'health_score' || key === 'dir_delta' ? 'asc' : 'desc';
        }
        state.page = 1;
        renderHubsTable();
      });
    });

    document.body.addEventListener('click', (e) => {
      const hubRow = e.target.closest('tr[data-hub-code]');
      if (hubRow && !e.target.closest('a')) {
        openHubDrawer(hubRow.dataset.hubCode);
        return;
      }
      const impCard = e.target.closest('[data-open-hub]');
      if (impCard) {
        openHubDrawer(impCard.dataset.openHub);
        return;
      }
      const fmtCard = e.target.closest('[data-jump-format]');
      if (fmtCard) {
        state.format = fmtCard.dataset.jumpFormat; state.metro = '';
        $('filter-format').value = state.format; $('filter-metro').value = '';
        state.page = 1; switchTab('hubs'); renderHubsTable();
        return;
      }
      const metroRow = e.target.closest('tr[data-jump-metro]');
      if (metroRow) {
        state.metro = metroRow.dataset.jumpMetro; state.format = '';
        $('filter-metro').value = state.metro; $('filter-format').value = '';
        state.page = 1; switchTab('hubs'); renderHubsTable();
      }
    });

    $('watch-format-filter').addEventListener('change', (e) => { state.watchFormat = e.target.value; renderWatchlist(); });
    $('watch-theme-filter').addEventListener('change', (e) => { state.watchTheme = e.target.value; renderWatchlist(); });
    $('watch-search').addEventListener('input', (e) => { state.watchSearch = e.target.value; renderWatchlist(); });
    $('metro-search').addEventListener('input', (e) => { state.metroSearch = e.target.value; renderMetrosTable(); });

    $('drawer-close').addEventListener('click', closeHubDrawer);
    $('hub-drawer-backdrop').addEventListener('click', closeHubDrawer);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHubDrawer(); });
  }

  async function init() {
    try {
      const res = await fetch('data/dashboard-data.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      DATA = await res.json();
      THEME_MAP = new Map(DATA.themes.map((t) => [t.id, t]));

      renderHeaderAndKpis();
      populateFilterSelects();
      renderPrimaryCharts();
      renderHubsTable();
      renderPeers();
      renderWatchlist();
      renderFormatsAndMetros();
      renderMethodology();
      bindEvents();
    } catch (err) {
      console.error('Failed to load Spinny Hub Health Radar data:', err);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
