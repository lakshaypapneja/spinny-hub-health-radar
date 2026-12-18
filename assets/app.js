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

  function deltaBadge(d) {
    if (d == null) return '<span class="delta-flat">—</span>';
    if (d < -0.05) return `<span class="delta-neg mono">${d.toFixed(2)}★</span>`;
    if (d > 0.05) return `<span class="delta-pos mono">+${d.toFixed(2)}★</span>`;
    return `<span class="delta-flat mono">${d >= 0 ? '+' : ''}${d.toFixed(2)}★</span>`;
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

  function renderHeaderAndKpis() {
    const { meta, kpis, format_breakdown, expansion_90d_audit } = DATA;

    $('pull-date').textContent = meta.snapshot_date;
    $('meta-hubs').textContent = `${meta.scored_hubs} / ${meta.official_hubs_listed}`;
    $('meta-inventory').textContent = `${fmtNum(meta.total_live_inventory)} cars`;

    $('count-hubs').textContent = meta.scored_hubs;
    $('count-watchlist').textContent = kpis.priority_watchlist_count;
    $('count-metros').textContent = `${meta.distinct_metros} Metros`;
    $('count-audit90').textContent = `${expansion_90d_audit.meta.total_reviews} Rev`;

    const park = format_breakdown.find((f) => f.format === 'Spinny Park') || {};
    const hub = format_breakdown.find((f) => f.format === 'Car Hub') || {};
    const mini = format_breakdown.find((f) => f.format === 'Mini Park / Hub') || {};
    const gapRatio = park.low_star_share > 0 ? (hub.low_star_share / park.low_star_share).toFixed(1) : '—';

    $('kpi-lifetime').textContent = `${kpis.median_lifetime_rating.toFixed(1)}★`;
    $('kpi-lifetime-sub').textContent = `Across ${fmtNum(meta.total_lifetime_reviews)} lifetime Google reviews`;

    $('kpi-format-gap').textContent = `${gapRatio}×`;
    $('kpi-format-gap-sub').textContent = `Car Hubs ${hub.low_star_share}% vs. Spinny Parks ${park.low_star_share}% (1–2★)`;

    $('kpi-lowstar').textContent = fmtPct(kpis.sampled_low_star_share);
    $('kpi-lowstar-sub').textContent = `${kpis.sampled_low_star_count}/${meta.total_sampled_reviews} sampled · vs. ${expansion_90d_audit.meta.low_star_share}% unbiased 90d (16 hubs)`;

    $('kpi-atrisk').textContent = `${kpis.at_risk_hubs_count} / ${meta.scored_hubs}`;
    $('kpi-atrisk-sub').textContent = `${kpis.critical_hubs} Critical (<55) · ${kpis.watch_hubs} Watch (55–74)`;

    $('kpi-inv-risk').textContent = `${fmtNum(kpis.inventory_at_risk)} cars`;
    $('kpi-inv-risk-sub').textContent = `${kpis.inventory_at_risk_share}% of ${fmtNum(meta.total_live_inventory)} live retail cars`;

    const top1 = DATA.themes[0];
    const top2 = DATA.themes[1];
    $('kpi-insight-note').innerHTML = `
      <strong>Core Finding:</strong> Spinny’s national lifetime median looks strong at <strong>${kpis.median_lifetime_rating.toFixed(1)}★</strong>,
      but mall/urban <strong>Car Hubs (${hub.hub_count})</strong> suffer <strong>${gapRatio}×</strong> the 1–2★ complaint rate of multi-acre
      <strong>Spinny Parks (${park.hub_count})</strong> (<strong>${hub.low_star_share}%</strong> vs. <strong>${park.low_star_share}%</strong>; Mini Parks <strong>${mini.low_star_share}%</strong>).
      <strong>${fmtNum(kpis.inventory_at_risk)} live cars (${kpis.inventory_at_risk_share}%)</strong> currently sit inside ${kpis.at_risk_hubs_count} At-Risk hubs — led by
      <strong>${esc(top1?.label)}</strong> (${top1?.share_of_tagged}% of tagged complaints) and <strong>${esc(top2?.label)}</strong> (${top2?.share_of_tagged}%).
    `;

    $('llm-badge').textContent = `Keywords + ${meta.llm_model}`;
    $('method-llm-model').textContent = meta.llm_model;
    $('footer-snapshot').textContent = `Snapshot ${meta.snapshot_date} · ${meta.scored_hubs} hubs · ${fmtNum(meta.total_live_inventory)} live cars`;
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
      o1.textContent = `${t.label} (${t.count})`;
      themeSel1.appendChild(o1);

      const o2 = document.createElement('option');
      o2.value = t.id;
      o2.textContent = `${t.label} (${t.count})`;
      themeSel2.appendChild(o2);
    });
  }

  function renderPrimaryCharts() {
    if (typeof Chart === 'undefined') return;

    // 1. Format Friction Gap Chart
    const fmts = DATA.format_breakdown;
    const ctxFmt = $('chart-format-gap').getContext('2d');
    if (charts.format) charts.format.destroy();
    charts.format = new Chart(ctxFmt, {
      type: 'bar',
      data: {
        labels: fmts.map((f) => `${f.format}\n(${f.hub_count} hubs · ${fmtNum(f.inventory_count)} cars)`),
        datasets: [
          {
            label: 'Sampled 1–2★ Share (%)',
            data: fmts.map((f) => f.low_star_share),
            backgroundColor: fmts.map((f) => (f.format === 'Car Hub' ? '#ed264f' : '#9b5de5')),
            borderRadius: 6,
            yAxisID: 'y',
            maxBarThickness: 46,
          },
          {
            label: 'Median Health Score (0–100)',
            data: fmts.map((f) => f.median_health),
            backgroundColor: '#2e054e',
            borderRadius: 6,
            yAxisID: 'y1',
            maxBarThickness: 46,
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
              label: (ctx) =>
                ctx.datasetIndex === 0
                  ? ` 1–2★ Share: ${ctx.parsed.y}%`
                  : ` Median Health: ${ctx.parsed.y} / 100`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: { size: 11 },
              callback: function (val) {
                return this.getLabelForValue(val).split('\n');
              },
            },
          },
          y: {
            position: 'left',
            beginAtZero: true,
            max: 35,
            title: { display: true, text: '1–2★ Share (%)', font: { size: 11 } },
            ticks: { callback: (v) => `${v}%`, font: { size: 11 } },
            grid: { color: '#efeaf5' },
          },
          y1: {
            position: 'right',
            beginAtZero: true,
            max: 100,
            title: { display: true, text: 'Health Score', font: { size: 11 } },
            grid: { drawOnChartArea: false },
            ticks: { font: { size: 11 } },
          },
        },
      },
    });

    // 2. Themes Horizontal Bar Chart (clickable to filter)
    const themes = DATA.themes;
    const ctxThemes = $('chart-themes').getContext('2d');
    if (charts.themes) charts.themes.destroy();
    charts.themes = new Chart(ctxThemes, {
      type: 'bar',
      data: {
        labels: themes.map((t) => t.short_label),
        datasets: [
          {
            label: '1–3★ Complaint Mentions',
            data: themes.map((t) => t.count),
            backgroundColor: themes.map((t, i) => (i === 0 ? '#ed264f' : i === 1 ? '#6300a3' : '#9c6ade')),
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
          const idx = elements[0].index;
          const tid = themes[idx]?.id;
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
                return ` ${t.count} mentions (${t.share_of_tagged}% of tagged 1–3★ complaints)`;
              },
            },
          },
        },
        scales: {
          x: { beginAtZero: true, grid: { color: '#efeaf5' }, ticks: { font: { size: 11 } } },
          y: { grid: { display: false }, ticks: { font: { size: 11.5, weight: '600' } } },
        },
      },
    });
  }

  function getFilteredHubs() {
    const q = state.search.trim().toLowerCase();
    return DATA.hubs.filter((h) => {
      if (state.metro && h.metro !== state.metro) return false;
      if (state.format && h.hub_format !== state.format) return false;
      if (state.band && h.health_band !== state.band) return false;
      if (state.theme && !(h.top_theme === state.theme || (h.themes && h.themes[state.theme] > 0))) return false;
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
      tbody.innerHTML = '<tr><td colspan="9"><div class="empty-state">No Spinny hubs match the active filters.</div></td></tr>';
    } else {
      tbody.innerHTML = pageRows
        .map(
          (h) => `
          <tr class="clickable-row" data-hub-code="${esc(h.code)}">
            <td>
              <div class="hub-name">${esc(h.name)}</div>
              <div class="hub-meta">
                <span>${esc(h.city)}, ${esc(h.state)}</span>
                ${h.is_ramp_hub ? '<span class="pill pill-neutral" style="padding:0 6px;font-size:10px;">Ramp Hub</span>' : ''}
                ${h.maps_url ? `<a class="hub-link" href="${esc(h.maps_url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Maps ↗</a>` : ''}
              </div>
            </td>
            <td>${formatPill(h.hub_format)}</td>
            <td class="num mono">${fmtNum(h.inventory_count)}</td>
            <td class="num">${bandPill(h.health_score)}</td>
            <td class="num mono"><strong>${fmtStar(h.rating)}</strong></td>
            <td class="num mono">${fmtStar(h.sample_mean)}</td>
            <td class="num mono ${h.low_star_share >= 40 ? 'text-danger' : ''}">${fmtPct(h.low_star_share)}</td>
            <td>${themePill(h.top_theme)}</td>
            <td class="num mono">${fmtNum(h.review_count)}</td>
          </tr>
        `
        )
        .join('');
    }

    $('pagination-info').textContent = total
      ? `Showing ${start + 1}–${Math.min(start + state.pageSize, total)} of ${total} hubs`
      : 'Showing 0 hubs';
    $('page-indicator').textContent = `${state.page} / ${totalPages}`;
    $('btn-prev-page').disabled = state.page <= 1;
    $('btn-next-page').disabled = state.page >= totalPages;

    // Update sort indicators
    document.querySelectorAll('#hubs-table th.sortable').forEach((th) => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (th.dataset.sort === state.sortKey) {
        th.classList.add(state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      }
    });
  }

  function renderWatchlist() {
    const q = state.watchSearch.trim().toLowerCase();
    const list = DATA.priority_watchlist.filter((h) => {
      if (state.watchFormat && h.hub_format !== state.watchFormat) return false;
      if (state.watchTheme && h.top_theme !== state.watchTheme) return false;
      if (q && !`${h.name} ${h.city} ${h.metro} ${h.state}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const grid = $('watchlist-grid');
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No Priority Watchlist hubs match the current filter.</div>';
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
                <div class="falling-loc">${esc(h.city)}, ${esc(h.state)} · ${formatPill(h.hub_format)}</div>
              </div>
            </div>
            <div>${bandPill(h.health_score)}</div>
          </div>

          <div class="falling-metrics">
            <span><strong>Live Stock:</strong> <span class="mono">${fmtNum(h.inventory_count)} cars</span></span>
            <span><strong>Lifetime:</strong> <span class="mono">${fmtStar(h.rating)} (${fmtNum(h.review_count)})</span></span>
            <span><strong>Sample:</strong> <span class="mono text-danger">${fmtStar(h.sample_mean)} (${h.low_star_share}% 1–2★)</span></span>
            <span>${themePill(h.top_theme)}</span>
            ${h.maps_url ? `<a class="hub-link" style="margin-left:auto;" href="${esc(h.maps_url)}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>` : ''}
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
                  <span><strong class="text-danger">${qt.rating}★</strong> · ${roleBadge(qt.role)} · <span class="mono">${esc(qt.date || 'Recent')}</span></span>
                  <span>${(qt.themes || []).slice(0, 2).map((tid) => esc(themeLabel(tid, true))).join(' · ')}</span>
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
    // 1. Format Cards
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
              <span class="format-stat-label">1–2★ Share</span>
              <span class="format-stat-val mono ${f.low_star_share >= 20 ? 'text-danger' : 'text-strong'}">${fmtPct(f.low_star_share)}</span>
            </div>
            <div class="format-stat">
              <span class="format-stat-label">Med Health</span>
              <span class="format-stat-val mono">${f.median_health}</span>
            </div>
            <div class="format-stat">
              <span class="format-stat-label">Lifetime ★</span>
              <span class="format-stat-val mono">${f.median_lifetime_rating.toFixed(1)}★</span>
            </div>
          </div>
          ${distBarHtml(f.buckets)}
          <div class="dist-legend">
            <span>Critical: <strong>${f.buckets.critical}</strong></span>
            <span>Watch: <strong>${f.buckets.watch}</strong></span>
            <span>Healthy: <strong>${f.buckets.healthy}</strong></span>
            <span>Strong: <strong>${f.buckets.strong}</strong></span>
          </div>
          <div style="margin-top:10px;font-size:12px;color:var(--text-subtle);display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>Top Theme: ${themePill(f.top_theme)}</span>
            <span class="hub-link">View hubs →</span>
          </div>
        </article>
      `
      )
      .join('');

    // 2. Journey Split Cards
    $('journey-cards').innerHTML = DATA.journey_split
      .map(
        (j) => `
        <div class="journey-row">
          <div class="journey-row-top">
            <span class="journey-title">${esc(j.label)}</span>
            <span class="chip mono">${j.total_reviews} reviews (${j.share_of_reviews}%)</span>
          </div>
          <div class="journey-metrics">
            <span>Avg Rating: <strong class="mono">${fmtStar(j.avg_rating)}</strong></span>
            <span>1–2★ Rate: <strong class="mono ${j.low_star_share >= 30 ? 'text-danger' : 'text-strong'}">${fmtPct(j.low_star_share)}</strong> (${j.low_star_count} low-star)</span>
            <span>#1 Driver: ${themePill(j.top_theme)}</span>
          </div>
        </div>
      `
      )
      .join('');

    // 3. Top Metros Stacked Chart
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
          <td><strong>${esc(m.metro)}</strong></td>
          <td>${esc(m.state)}</td>
          <td class="num mono">${m.hub_count}</td>
          <td class="num mono">${fmtNum(m.inventory_count)}</td>
          <td class="num mono">${fmtStar(m.median_lifetime_rating)}</td>
          <td class="num">${bandPill(m.median_health)}</td>
          <td class="num mono ${m.low_star_share >= 30 ? 'text-danger' : ''}">${fmtPct(m.low_star_share)}</td>
          <td>${distBarHtml(m.buckets)}</td>
          <td>${themePill(m.top_theme)}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderAudit90() {
    const audit = DATA.expansion_90d_audit;
    const am = audit.meta;
    $('audit90-window').textContent = `${am.cutoff_date} to ${DATA.meta.snapshot_date}`;

    $('audit90-stats').innerHTML = `
      <div class="mini-stat"><span class="mini-stat-label">90d Newest Rev</span><span class="mini-stat-val mono">${am.total_reviews}</span></div>
      <div class="mini-stat"><span class="mini-stat-label">True 90d ★</span><span class="mini-stat-val mono">${am.avg_90d_rating}★</span></div>
      <div class="mini-stat"><span class="mini-stat-label">True 1–2★ Share</span><span class="mini-stat-val mono text-danger">${am.low_star_share}%</span></div>
      <div class="mini-stat"><span class="mini-stat-label">1–2★ Reply Rate</span><span class="mini-stat-val mono text-strong">${am.owner_reply_rate_low}%</span></div>
    `;

    // Table
    $('audit90-tbody').innerHTML = audit.hubs
      .map(
        (h) => `
        <tr class="clickable-row" data-hub-code="${esc(h.code)}">
          <td>
            <div class="hub-name">${esc(h.name)}</div>
            <div class="hub-meta"><span>${esc(h.city)}, ${esc(h.state)}</span></div>
          </td>
          <td>${formatPill(h.hub_format)}</td>
          <td class="num mono">${fmtNum(h.inventory_count)}</td>
          <td class="num mono">${fmtStar(h.lifetime_rating)}</td>
          <td class="num mono"><strong>${fmtStar(h.r90_mean)}</strong></td>
          <td class="num">${deltaBadge(h.delta_90d)}</td>
          <td class="num mono">${h.r90_count}</td>
          <td class="num mono ${h.low_star_share >= 15 ? 'text-danger' : ''}">${fmtPct(h.low_star_share)} (${h.low_star_count})</td>
          <td class="num mono">
            ${
              h.owner_reply_rate_low == null
                ? '<span class="delta-flat">No 1–2★</span>'
                : h.unanswered_low_count > 0
                  ? `<span class="text-danger">${h.owner_reply_rate_low}% (${h.unanswered_low_count} open)</span>`
                  : `<span class="text-strong">100%</span>`
            }
          </td>
          <td>${themePill(h.top_theme)}</td>
        </tr>
      `
      )
      .join('');

    // Quote cards for audited hubs with 1-3★ quotes
    const hubsWithQuotes = audit.hubs.filter((h) => (h.quotes || []).length > 0);
    $('audit90-quotes-grid').innerHTML = hubsWithQuotes
      .map(
        (h) => `
        <article class="falling-card falling-card-plum">
          <div class="falling-head">
            <div>
              <h3 class="falling-title">${esc(h.name)}</h3>
              <div class="falling-loc">${esc(h.city)}, ${esc(h.state)} · ${formatPill(h.hub_format)} · <span class="mono">${fmtNum(h.inventory_count)} cars</span></div>
            </div>
            <span class="chip mono">${h.r90_count} newest 90d rev · ${h.low_star_share}% 1–2★</span>
          </div>
          <div class="quotes-list">
            ${h.quotes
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
              .join('')}
          </div>
        </article>
      `
      )
      .join('');

    // Charts (draw lazily when tab is active or immediately)
    if (typeof Chart !== 'undefined') {
      const wks = audit.weekly_series;
      const ctxW = $('chart-audit90-weekly').getContext('2d');
      if (charts.auditWeekly) charts.auditWeekly.destroy();
      charts.auditWeekly = new Chart(ctxW, {
        data: {
          labels: wks.map((w) => w.week.slice(5)),
          datasets: [
            {
              type: 'line',
              label: '1–2★ Share (%)',
              data: wks.map((w) => w.low_star_share),
              borderColor: '#ed264f',
              backgroundColor: 'rgba(237, 38, 79, 0.12)',
              borderWidth: 2.5,
              tension: 0.25,
              fill: true,
              yAxisID: 'y',
            },
            {
              type: 'bar',
              label: 'Weekly Reviews',
              data: wks.map((w) => w.total),
              backgroundColor: 'rgba(46, 5, 78, 0.22)',
              borderRadius: 4,
              yAxisID: 'y1',
              maxBarThickness: 28,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 11 } } },
            y: { beginAtZero: true, title: { display: true, text: '1–2★ Share (%)', font: { size: 11 } }, ticks: { callback: (v) => `${v}%` }, grid: { color: '#efeaf5' } },
            y1: { position: 'right', beginAtZero: true, title: { display: true, text: 'Reviews', font: { size: 11 } }, grid: { drawOnChartArea: false } },
          },
        },
      });

      const aThemes = [...DATA.themes].sort((a, b) => b.apify_90d_count - a.apify_90d_count);
      const ctxT = $('chart-audit90-themes').getContext('2d');
      if (charts.auditThemes) charts.auditThemes.destroy();
      charts.auditThemes = new Chart(ctxT, {
        type: 'bar',
        data: {
          labels: aThemes.map((t) => t.short_label),
          datasets: [
            {
              label: '90d 1–3★ Mentions',
              data: aThemes.map((t) => t.apify_90d_count),
              backgroundColor: '#6300a3',
              borderRadius: 5,
              maxBarThickness: 22,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { beginAtZero: true, ticks: { stepSize: 2 }, grid: { color: '#efeaf5' } },
            y: { grid: { display: false }, ticks: { font: { size: 11.5, weight: '600' } } },
          },
        },
      });
    }
  }

  function renderMethodology() {
    const m = DATA.meta;
    const am = DATA.expansion_90d_audit.meta;
    $('method-scope-list').innerHTML = `
      <li><strong>Official Spinny Directory:</strong> <strong>${m.official_hubs_listed}</strong> active hubs across <strong>${m.distinct_cities}</strong> cities (<strong>${m.distinct_metros}</strong> metros, <strong>${m.distinct_states}</strong> states), holding <strong>${fmtNum(m.total_live_inventory)}</strong> live cars (plus 33 cars at 1 brand-new 0-review Indore hub).</li>
      <li><strong>Google Places Matching:</strong> <strong>68/68 (100%)</strong> matched within 3 km of Spinny’s official hub coordinates (0 duplicate Place IDs, <strong>${fmtNum(m.total_lifetime_reviews)}</strong> combined lifetime Google reviews).</li>
      <li><strong>Layer 1 Sample Size:</strong> <strong>${m.total_sampled_reviews}</strong> live Google Places reviews across all <strong>${m.scored_hubs}</strong> reviewed hubs (<strong>${m.sampled_within_90d}</strong> posted within the last 90 days).</li>
      <li><strong>Layer 2 Unbiased 90d Audit:</strong> <strong>${am.total_reviews}</strong> consecutive newest-first reviews across <strong>${am.hubs_covered}</strong> expansion &amp; Tier-2 hubs (<strong>${am.cutoff_date} → ${m.snapshot_date}</strong>, 0 hubs capped).</li>
      <li><strong>LLM Tagging Coverage:</strong> <strong>${m.llm_classified_reviews}</strong> 1–3★ text reviews classified via <code>${esc(m.llm_model)}</code> + deterministic keyword rules.</li>
    `;

    if (DATA.excluded_hubs && DATA.excluded_hubs.length > 0) {
      $('excluded-hubs-card').style.display = 'block';
      $('excluded-hubs-list').innerHTML = DATA.excluded_hubs
        .map(
          (e) =>
            `<li><strong>${esc(e.name)}</strong> (${esc(e.city)}, ${esc(e.state)} · ${esc(e.hub_format)} · ${fmtNum(e.inventory_count)} live cars) — ${esc(e.reason)}</li>`
        )
        .join('');
    }
  }

  function openHubDrawer(hubCode) {
    const h = DATA.hubs.find((x) => x.code === hubCode);
    if (!h) return;

    $('drawer-badges').innerHTML = `${bandPill(h.health_score)} ${formatPill(h.hub_format)} ${h.is_ramp_hub ? '<span class="pill pill-neutral">Ramp-Up Hub (≤60 rev)</span>' : ''}`;
    $('drawer-title').textContent = h.name;
    $('drawer-sub').textContent = `${h.city}, ${h.state} · ${h.address || ''}`;

    const themeEntries = Object.entries(h.themes || {}).sort((a, b) => b[1] - a[1]);
    const apifyMatch = DATA.expansion_90d_audit.hubs.find((x) => x.code === h.code);

    $('drawer-body').innerHTML = `
      <div class="drawer-kpis">
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Lifetime Google Rating</div>
          <div class="drawer-kpi-val mono">${fmtStar(h.rating)} <span style="font-size:12px;font-weight:500;color:var(--text-subtle);">(${fmtNum(h.review_count)} rev)</span></div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Live Hub Inventory</div>
          <div class="drawer-kpi-val mono text-plum">${fmtNum(h.inventory_count)} cars</div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Places Sample Rating</div>
          <div class="drawer-kpi-val mono">${fmtStar(h.sample_mean)} <span style="font-size:12px;font-weight:500;">(${h.sampled_reviews} rev)</span></div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">Sampled 1–2★ Share</div>
          <div class="drawer-kpi-val mono ${h.low_star_share >= 40 ? 'text-danger' : ''}">${fmtPct(h.low_star_share)} <span style="font-size:12px;font-weight:500;">(${h.low_star_count}/${h.sampled_reviews})</span></div>
        </div>
      </div>

      ${
        apifyMatch
          ? `<div class="sample-notice" style="margin:0;">
              <strong>Included in 16-Hub Unbiased 90d Audit:</strong>
              True 90-day rating <strong class="mono">${fmtStar(apifyMatch.r90_mean)}</strong> across <strong class="mono">${apifyMatch.r90_count}</strong> consecutive newest reviews
              (<strong>${apifyMatch.low_star_share}%</strong> 1–2★; Spinny reply rate: <strong>${apifyMatch.owner_reply_rate_low != null ? apifyMatch.owner_reply_rate_low + '%' : 'No 1–2★'}</strong>).
            </div>`
          : ''
      }

      ${
        h.recommended_action
          ? `<div class="playbook-box"><strong>Recommended Operational Intervention</strong>${esc(h.recommended_action)}</div>`
          : `<div class="playbook-box" style="background:#ecfdf5;border-color:#a7f3d0;border-left-color:#059669;color:#065f46;"><strong style="color:#047857;">CX Benchmark Hub</strong>Zero 1–2★ friction in the current Places sample. Use this hub’s delivery &amp; RM SOPs as a peer benchmark within ${esc(h.metro)}.</div>`
      }

      <div>
        <h3 class="drawer-section-title">Tagged Complaint Themes (${themeEntries.length})</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${
            themeEntries.length
              ? themeEntries.map(([tid, cnt]) => `<span class="theme-pill">${esc(themeLabel(tid))} (${cnt})</span>`).join('')
              : '<span class="card-sub">No 1–3★ complaint themes detected in current sample.</span>'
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
                      <span><strong class="text-danger">${q.rating}★</strong> · ${roleBadge(q.role)} · <span class="mono">${esc(q.date || 'Recent')}</span></span>
                      <span>${(q.themes || []).map((tid) => esc(themeLabel(tid, true))).join(' · ')}</span>
                    </div>
                    <p class="quote-text">“${esc(q.text)}”</p>
                  </div>
                `
                  )
                  .join('')
              : '<div class="empty-state" style="padding:18px;">No 1–3★ complaint quotes in the current uniform Places sample.</div>'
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
    if (tabId === 'formats') renderFormatsAndMetros();
    if (tabId === 'audit90') renderAudit90();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exportFilteredCsv() {
    const rows = sortHubs(getFilteredHubs());
    const headers = ['Hub Code', 'Hub Name', 'Format', 'City', 'Metro', 'State', 'Live Inventory', 'Health Score', 'Band', 'Lifetime Rating', 'Total Reviews', 'Sample Rating', 'Sampled 1-2 Star %', 'Top Theme', 'Google Maps URL'];
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(csvCell).join(','),
      ...rows.map((h) =>
        [
          h.code,
          h.name,
          h.hub_format,
          h.city,
          h.metro,
          h.state,
          h.inventory_count,
          h.health_score,
          h.health_band,
          h.rating,
          h.review_count,
          h.sample_mean,
          h.low_star_share,
          themeLabel(h.top_theme) || '',
          h.maps_url || '',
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
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Hubs table filters
    $('filter-search').addEventListener('input', (e) => { state.search = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-metro').addEventListener('change', (e) => { state.metro = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-format').addEventListener('change', (e) => { state.format = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-theme').addEventListener('change', (e) => { state.theme = e.target.value; state.page = 1; renderHubsTable(); });
    $('filter-band').addEventListener('change', (e) => { state.band = e.target.value; state.page = 1; renderHubsTable(); });

    $('btn-reset-filters').addEventListener('click', () => {
      state.search = '';
      state.metro = '';
      state.format = '';
      state.theme = '';
      state.band = '';
      state.page = 1;
      $('filter-search').value = '';
      $('filter-metro').value = '';
      $('filter-format').value = '';
      $('filter-theme').value = '';
      $('filter-band').value = '';
      renderHubsTable();
    });

    $('btn-export-csv').addEventListener('click', exportFilteredCsv);
    $('btn-prev-page').addEventListener('click', () => { if (state.page > 1) { state.page--; renderHubsTable(); } });
    $('btn-next-page').addEventListener('click', () => { state.page++; renderHubsTable(); });

    // Sortable headers
    document.querySelectorAll('#hubs-table th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = key;
          state.sortDir = key === 'name' || key === 'hub_format' || key === 'health_score' ? 'asc' : 'desc';
        }
        state.page = 1;
        renderHubsTable();
      });
    });

    // Click row to open drawer (both All-India table and Audit90 table)
    document.body.addEventListener('click', (e) => {
      const hubRow = e.target.closest('tr[data-hub-code]');
      if (hubRow && !e.target.closest('a')) {
        openHubDrawer(hubRow.dataset.hubCode);
        return;
      }
      const fmtCard = e.target.closest('[data-jump-format]');
      if (fmtCard) {
        state.format = fmtCard.dataset.jumpFormat;
        state.metro = '';
        $('filter-format').value = state.format;
        $('filter-metro').value = '';
        state.page = 1;
        switchTab('hubs');
        renderHubsTable();
        return;
      }
      const metroRow = e.target.closest('tr[data-jump-metro]');
      if (metroRow) {
        state.metro = metroRow.dataset.jumpMetro;
        state.format = '';
        $('filter-metro').value = state.metro;
        $('filter-format').value = '';
        state.page = 1;
        switchTab('hubs');
        renderHubsTable();
      }
    });

    // Watchlist filters
    $('watch-format-filter').addEventListener('change', (e) => { state.watchFormat = e.target.value; renderWatchlist(); });
    $('watch-theme-filter').addEventListener('change', (e) => { state.watchTheme = e.target.value; renderWatchlist(); });
    $('watch-search').addEventListener('input', (e) => { state.watchSearch = e.target.value; renderWatchlist(); });

    // Metro search
    $('metro-search').addEventListener('input', (e) => { state.metroSearch = e.target.value; renderMetrosTable(); });

    // Drawer close
    $('drawer-close').addEventListener('click', closeHubDrawer);
    $('hub-drawer-backdrop').addEventListener('click', closeHubDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeHubDrawer();
    });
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
      renderWatchlist();
      renderFormatsAndMetros();
      renderAudit90();
      renderMethodology();
      bindEvents();
    } catch (err) {
      console.error('Failed to load Spinny Hub Health Radar data:', err);
      $('kpi-insight-note').innerHTML = `<strong>Error loading dashboard data:</strong> ${esc(err.message)}`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
