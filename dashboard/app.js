// Token Radar dashboard. Reads window.RADAR (written beside the page by
// main.ts) and renders the board, the filters, the detail drawer and the
// model sandbox. No network: every number on the page comes from that data.
//
// The scoring function below is the same radar-2 model the entry program
// runs: implied value = TVL x base multiple x (1 + clamped 7-day change x
// growth weight) x maturity. The sandbox lets the reader change the two
// weights and re-sort the board live; the published weights are 0.30 / 0.60.

(function () {
  'use strict';

  var data = window.RADAR;
  var body = document.getElementById('board-body');
  if (!data || !Array.isArray(data.rows)) {
    body.innerHTML = '<tr><td colspan="7">No radar data was loaded.</td></tr>';
    return;
  }

  var BASE_DEFAULT = 0.3;
  var GROWTH_DEFAULT = 0.6;
  var MATURITY_CAP = 1095;

  var state = {
    tab: 'pre',
    query: '',
    category: '',
    chain: '',
    minTvl: 0,
    watchOnly: false,
    sortKey: 'implied_value_usd',
    sortDir: -1,
    base: BASE_DEFAULT,
    growth: GROWTH_DEFAULT,
    selected: null,
  };

  function $(id) { return document.getElementById(id); }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clamp(value, low, high) {
    return value < low ? low : value > high ? high : value;
  }

  function growthFactor(change7d, weight) {
    var pct = change7d === null || change7d === undefined ? 0 : clamp(change7d, -50, 150);
    return 1 + (pct / 100) * weight;
  }

  function maturityFactor(ageDays) {
    return 0.5 + (Math.min(ageDays, MATURITY_CAP) / MATURITY_CAP) * 0.5;
  }

  function scoreRow(row, base, growth) {
    var pct = row.change_7d === null || row.change_7d === undefined
      ? 0 : clamp(row.change_7d, -50, 150);
    var gf = 1 + (pct / 100) * growth;
    var mf = maturityFactor(row.age_days);
    return {
      value: Math.round(row.tvl_usd * base * gf * mf),
      growthPct: pct,
      growthFactor: gf,
      maturityFactor: mf,
    };
  }

  function compactUsd(value) {
    if (value === null || value === undefined) return '—';
    if (value >= 1e9) return '$' + (value / 1e9).toFixed(2) + 'B';
    if (value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
    if (value >= 1e3) return '$' + (value / 1e3).toFixed(1) + 'K';
    return '$' + value;
  }

  function fullUsd(value) {
    if (value === null || value === undefined) return '—';
    return '$' + Math.round(value).toLocaleString('en-US');
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return '—';
    if (days < 365) return days + 'd';
    return (days / 365).toFixed(1) + 'y';
  }

  function pctLabel(change) {
    if (change === null || change === undefined) return '—';
    var sign = change > 0 ? '+' : '';
    return sign + change.toFixed(2) + '%';
  }

  function pctClass(change) {
    if (change === null || change === undefined) return '';
    return change >= 0 ? 'up' : 'down';
  }

  function chainList(row) {
    return (row.chains || []).slice(0, 2).join(', ');
  }

  function subline(row) {
    var parts = [];
    if (row.category) parts.push(row.category);
    if (row.chains && row.chains.length) parts.push('on ' + chainList(row));
    if (row.watchlist) parts.push('watchlist');
    return parts.join(' · ');
  }

  // Fill the filter dropdowns from the data itself.
  function fillSelect(select, values) {
    var seen = {};
    values.forEach(function (v) { if (v) seen[v] = true; });
    Object.keys(seen).sort().forEach(function (v) {
      var opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v;
      select.appendChild(opt);
    });
  }

  fillSelect($('cat'), data.rows.map(function (r) { return r.category; }));
  var allChains = [];
  data.rows.concat(data.live || []).forEach(function (r) {
    (r.chains || []).forEach(function (c) { allChains.push(c); });
  });
  fillSelect($('chain'), allChains);

  function currentRows() {
    var list = state.tab === 'live' ? (data.live || []) : data.rows;
    var q = state.query.trim().toLowerCase();
    var out = list.filter(function (row) {
      if (state.tab === 'pre') {
        if (state.watchOnly && !row.watchlist) return false;
        if (state.minTvl && row.tvl_usd < state.minTvl) return false;
      }
      if (state.category && row.category !== state.category) return false;
      if (state.chain && !(row.chains || []).includes(state.chain)) return false;
      if (q) {
        var hay = [row.name, row.category, (row.chains || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = state.sortKey;
    var dir = state.sortDir;
    out.sort(function (a, b) {
      var av = key === 'implied_value_usd' && state.tab === 'pre'
        ? scoreRow(a, state.base, state.growth).value : a[key];
      var bv = key === 'implied_value_usd' && state.tab === 'pre'
        ? scoreRow(b, state.base, state.growth).value : b[key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'string') return dir * av.localeCompare(bv);
      return dir * (av - bv);
    });
    return out;
  }

  function render() {
    var rows = currentRows();
    var max = 0;
    rows.forEach(function (r) {
      if (state.tab === 'pre') {
        max = Math.max(max, scoreRow(r, state.base, state.growth).value);
      }
    });
    var html = '';
    rows.forEach(function (row) {
      var selected = state.selected === row.slug ? ' class="selected"' : '';
      if (state.tab === 'live') {
        html += '<tr data-slug="' + escapeHtml(row.slug) + '"' + selected + '>' +
          '<td class="rank">—</td>' +
          '<td class="name"><b>' + escapeHtml(row.name) + '</b><span>' + escapeHtml(subline(row)) + '</span></td>' +
          '<td class="num">' + compactUsd(row.tvl_usd) + '</td>' +
          '<td class="num ' + pctClass(row.change_7d) + '">' + pctLabel(row.change_7d) + '</td>' +
          '<td class="num">' + ageLabel(row.age_days) + '</td>' +
          '<td class="num">' + compactUsd(row.mcap_usd) + '</td>' +
          '<td><span class="pill">live token</span></td></tr>';
        return;
      }
      var scored = scoreRow(row, state.base, state.growth);
      var width = max > 0 ? Math.max(2, Math.round((scored.value / max) * 100)) : 0;
      html += '<tr data-slug="' + escapeHtml(row.slug) + '"' + selected + '>' +
        '<td class="rank">' + row.rank + '</td>' +
        '<td class="name"><b>' + escapeHtml(row.name) + '</b><span>' + escapeHtml(subline(row)) + '</span></td>' +
        '<td class="num">' + compactUsd(row.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(row.change_7d) + '">' + pctLabel(row.change_7d) + '</td>' +
        '<td class="num">' + ageLabel(row.age_days) + '</td>' +
        '<td class="num"><span class="bar"><i style="width:' + width + '%"></i></span>' + compactUsd(scored.value) + '</td>' +
        '<td><span class="pill">no token</span></td></tr>';
    });
    if (!rows.length) {
      html = '<tr><td colspan="7">Nothing matches these filters.</td></tr>';
    }
    body.innerHTML = html;
    var total = state.tab === 'live' ? (data.live || []).length : data.rows.length;
    $('shown-count').textContent = rows.length + ' of ' + total + ' rows shown';
  }

  function openDetail(slug) {
    var row = data.rows.find(function (r) { return r.slug === slug; });
    var live = !row && (data.live || []).find(function (r) { return r.slug === slug; });
    var drawer = $('drawer');
    if (!row && !live) return;
    state.selected = slug;
    if (live) {
      $('drawer-kicker').textContent = 'LIVE TOKEN · NOT RANKED';
      $('drawer-title').textContent = live.name;
      $('drawer-sub').textContent = subline(live);
      $('drawer-model').innerHTML =
        '<dt>TVL</dt><dd>' + fullUsd(live.tvl_usd) + '</dd>' +
        '<dt>Market cap</dt><dd>' + fullUsd(live.mcap_usd) + '</dd>' +
        '<dt>Seven-day change</dt><dd>' + pctLabel(live.change_7d) + '</dd>';
      $('drawer-note').textContent =
        'This protocol already has a token trading, so it is set aside with its market cap and never ranked. The radar only ranks protocols that record no token.';
      $('drawer-farm').innerHTML = '';
    } else {
      var scored = scoreRow(row, state.base, state.growth);
      $('drawer-kicker').textContent = 'RANK ' + row.rank + ' OF ' + data.rows.length +
        (row.watchlist ? ' · WATCHLIST' : ' · BELOW THE FLOOR');
      $('drawer-title').textContent = row.name;
      $('drawer-sub').textContent = subline(row);
      $('drawer-model').innerHTML =
        '<dt>TVL</dt><dd>' + fullUsd(row.tvl_usd) + '</dd>' +
        '<dt>Seven-day growth</dt><dd>' + pctLabel(row.change_7d) + '</dd>' +
        '<dt>Age with no token</dt><dd>' + ageLabel(row.age_days) +
        (row.age_estimated ? ' (estimated)' : '') + '</dd>' +
        '<dt>Growth multiplier</dt><dd>' + scored.growthFactor.toFixed(4) + '</dd>' +
        '<dt>Maturity multiplier</dt><dd>' + scored.maturityFactor.toFixed(4) + '</dd>' +
        '<dt>Implied value</dt><dd>' + fullUsd(scored.value) + '</dd>';
      $('drawer-note').textContent =
        'Model radar-2: the same function scores every protocol. The page recomputes this row as ' +
        fullUsd(scored.value) + ', the same number board.json carries. This is an estimate, not a price.';
      $('drawer-farm').innerHTML = (row.farm_steps || []).map(function (step) {
        return '<li>' + escapeHtml(step) + '</li>';
      }).join('');
    }
    drawer.hidden = false;
    render();
  }

  function closeDetail() {
    state.selected = null;
    $('drawer').hidden = true;
    render();
  }

  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    closeDetail();
    render();
  }

  function updateSandboxNote() {
    var custom = state.base !== BASE_DEFAULT || state.growth !== GROWTH_DEFAULT;
    $('sandbox-note').textContent = custom
      ? 'Showing custom weights: base ' + state.base.toFixed(2) + ', growth ' + state.growth.toFixed(2) +
        ' — the published radar-2 weights are 0.30 / 0.60.'
      : 'Showing the published radar-2 weights.';
  }

  // Wire up the controls.
  $('q').addEventListener('input', function (e) { state.query = e.target.value; render(); });
  $('cat').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  $('min-tvl').addEventListener('change', function (e) { state.minTvl = Number(e.target.value); render(); });
  $('watch-only').addEventListener('change', function (e) { state.watchOnly = e.target.checked; render(); });
  document.querySelectorAll('.tab').forEach(function (btn) {
    btn.addEventListener('click', function () { setTab(btn.getAttribute('data-tab')); });
  });
  document.querySelectorAll('.board thead th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sortKey === key) {
        state.sortDir = -state.sortDir;
      } else {
        state.sortKey = key;
        state.sortDir = key === 'name' ? 1 : -1;
      }
      render();
    });
  });
  body.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  $('drawer-close').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDetail();
  });
  $('w-base').addEventListener('input', function (e) {
    state.base = Number(e.target.value);
    $('w-base-val').textContent = state.base.toFixed(2);
    updateSandboxNote();
    render();
    if (state.selected) openDetail(state.selected);
  });
  $('w-growth').addEventListener('input', function (e) {
    state.growth = Number(e.target.value);
    $('w-growth-val').textContent = state.growth.toFixed(2);
    updateSandboxNote();
    render();
    if (state.selected) openDetail(state.selected);
  });
  $('w-reset').addEventListener('click', function () {
    state.base = BASE_DEFAULT;
    state.growth = GROWTH_DEFAULT;
    $('w-base').value = String(BASE_DEFAULT);
    $('w-growth').value = String(GROWTH_DEFAULT);
    $('w-base-val').textContent = BASE_DEFAULT.toFixed(2);
    $('w-growth-val').textContent = GROWTH_DEFAULT.toFixed(2);
    updateSandboxNote();
    render();
    if (state.selected) openDetail(state.selected);
  });

  // Header and stats.
  $('snap-date').textContent = data.as_of || '—';
  $('model-name').textContent = data.model || '—';
  $('watch-count').textContent = (data.watchlist || []).length;
  $('stat-watchlist').textContent = (data.watchlist || []).length + ' / ' + (data.watchlist || []).length;
  $('stat-rows').textContent = String(data.rows.length);
  $('stat-live').textContent = String((data.live || []).length);

  // Deep links for screenshots and sharing: #detail=<slug> opens a row,
  // #category=<name> presets the filter, #tab=live switches the tab.
  var hash = window.location.hash.slice(1);
  var params = {};
  hash.split('&').forEach(function (part) {
    var kv = part.split('=');
    if (kv.length === 2) params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1]);
  });
  if (params.tab === 'live') setTab('live');
  if (params.category) {
    state.category = params.category;
    $('cat').value = params.category;
  }
  render();
  if (params.detail) openDetail(params.detail);
})();
