/* myMarket — sekcja „Wynik w czasie”: wykres wartości / stopy zwrotu (TWR vs S&P 500) i słupki zrealizowanego wyniku.
 * Dane ładowane leniwie (dopiero po rozwinięciu karty); obliczenia w MM.history. */
(function (MM) {
  'use strict';

  const T = (k, v) => MM.i18n.t(k, v);
  const RANGES = ['1M', '3M', 'YTD', '1Y', '5Y', 'ALL'];
  const cache = new Map();           // klucz → { ts, series }
  const CACHE_MS = 30 * 60 * 1000;
  let ctx = null;                    // { getState: () => state, F: () => format }
  let ui = { info: null, barSel: null, range: '1Y', mode: 'pct', bars: 'off', loading: false, error: null, key: null, series: null, built: null };
  let elBody, elDetails;

  function init(c) {
    ctx = c;
    elBody = document.getElementById('history-body');
    elDetails = document.getElementById('history-details');
    elDetails.addEventListener('toggle', () => { if (elDetails.open) load(); });
    // Dymek zamyka się dotknięciem w dowolne miejsce (także w sam dymek) oraz klawiszem Esc
    document.addEventListener('click', e => {
      if (!ui.info || e.target.closest('.info-btn')) return;
      ui.info = null; draw();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.info) { ui.info = null; draw(); } });
    elBody.addEventListener('click', e => {
      const b = e.target.closest('[data-h]');
      if (!b) return;
      const [k, v] = b.dataset.h.split(':');
      if (k === 'range') { ui.range = v; ui.barSel = null; }
      if (k === 'mode') ui.mode = v;
      if (k === 'bars') { ui.bars = ui.bars === v ? 'off' : v; ui.barSel = null; }
      if (k === 'bar') ui.barSel = ui.barSel === v ? null : v;
      if (k === 'info') ui.info = ui.info === v ? null : v;
      draw();
    });
  }

  function keyFor(st) {
    const p = st.payload;
    return [MM.history.firstTradeDate(p), MM.history.symbolsNeeded(p, st.includeCrypto).join(','), st.isDemo ? 'demo' : 'live'].join('|');
  }

  async function load() {
    const st = ctx.getState();
    if (!st.payload || !st.computed) return;
    const from = MM.history.firstTradeDate(st.payload);
    if (!from) { ui.built = null; ui.error = null; draw(); return; }
    const symbols = MM.history.symbolsNeeded(st.payload, st.includeCrypto);
    const key = keyFor(st);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.ts < CACHE_MS) { ui.series = hit.series; ui.key = key; ui.error = null; rebuild(); draw(); return; }
    ui.loading = true; ui.error = null; draw();
    try {
      let data;
      if (st.isDemo) {
        const ends = {};
        // koniec „spaceru losowego”: cena bieżąca, a dla pozycji zamkniętych — ostatnia cena z transakcji
        (st.payload.transactions || []).forEach(t => { if (t.type === 'BUY' || t.type === 'SELL') ends[(st.payload.symbols && st.payload.symbols[t.ticker]) || (t.assetClass === 'CRYPTO' ? t.ticker + '-USD' : t.ticker)] = t.price; });
        symbols.forEach(s => { const q = st.payload.quotes && st.payload.quotes[s]; if (q) ends[s] = q.regular; });
        const anchors = {};
        (st.payload.transactions || []).forEach(t => { if (t.type !== 'BUY' && t.type !== 'SELL') return; const k = (st.payload.symbols && st.payload.symbols[t.ticker]) || (t.assetClass === 'CRYPTO' ? t.ticker + '-USD' : t.ticker); (anchors[k] = anchors[k] || []).push([t.tradeDate, t.price]); });
        const todayIso = new Date().toISOString().slice(0, 10);
        Object.keys(ends).forEach(k => { if (anchors[k] && st.payload.quotes && st.payload.quotes[k]) anchors[k].push([todayIso, ends[k]]); });
        data = MM.demo.history(symbols, from, ends, anchors);
      } else {
        const cfg = MM.api.getConfig();
        data = await MM.api.fetchHistory(cfg, symbols, from);
      }
      const series = {};
      Object.keys(data.series || {}).forEach(s => { series[s] = MM.history.normalizeSeries(data.series[s]); });
      cache.set(key, { ts: Date.now(), series });
      ui.series = series; ui.key = key; ui.missing = data.missing || [];
    } catch (e) {
      ui.error = e.message || String(e);
    }
    ui.loading = false;
    rebuild(); draw();
  }

  function rebuild() {
    const st = ctx.getState();
    if (!ui.series || !st.payload) { ui.built = null; return; }
    const live = {};
    const quotes = st.payload.quotes || {};
    Object.keys(quotes).forEach(s => { const q = quotes[s]; if (q && typeof q.regular === 'number') live[s] = q.regular; });
    ui.built = MM.history.build(st.payload, ui.series, { includeCrypto: st.includeCrypto, base: (st.payload.portfolio && st.payload.portfolio.baseCurrency) || 'USD', live });   // historia zawsze w walucie bazowej danych (USD), także gdy widok jest w PLN
  }

  /** Wywoływane po każdym przeliczeniu danych w aplikacji. */
  function update() {
    if (!ctx || !elDetails || !elDetails.open) return;
    const st = ctx.getState();
    if (!st.payload) return;
    if (ui.key !== keyFor(st)) load(); else { rebuild(); draw(); }
  }

  // ---------------------------------------------------------------- rysowanie
  const W = 640, H = 230, PL = 46, PR = 10, PT = 10, PB = 24;

  function scale(vals) {
    let min = Math.min(...vals), max = Math.max(...vals);
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.08;
    // wartości nieujemne (np. wartość portfela) nie dostają ujemnej osi
    return [min >= 0 ? Math.max(0, min - pad) : min - pad, max + pad];
  }

  function niceTicks(min, max, n) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(min + (max - min) * i / n);
    return out;
  }

  let plot = null;   // skala i serie ostatnio narysowanego wykresu (do kropek pod palcem)

  function lineChart(pts, series, fmtY) {
    plot = null;
    const all = series.flatMap(s => pts.map(p => s.get(p)).filter(v => v !== null && v !== undefined));
    if (!all.length) return '';
    const [min, max] = scale(all);
    const x = i => PL + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - PL - PR));
    const y = v => PT + (1 - (v - min) / (max - min)) * (H - PT - PB);
    plot = { x, y, series };
    const grid = niceTicks(min, max, 4).map(v =>
      `<line x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e8f0" stroke-width="1"/>` +
      `<text x="${PL - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" fill="#94a3b8">${fmtY(v)}</text>`).join('');
    const xl = [0, 0.33, 0.66, 1].map(f => {
      const i = Math.round((pts.length - 1) * f);
      return `<text x="${x(i)}" y="${H - 6}" text-anchor="${f === 0 ? 'start' : (f === 1 ? 'end' : 'middle')}" font-size="10" fill="#94a3b8">${pts[i].date}</text>`;
    }).join('');
    const zero = min < 0 && max > 0 && series[0].zero
      ? `<line x1="${PL}" x2="${W - PR}" y1="${y(0)}" y2="${y(0)}" stroke="#94a3b8" stroke-dasharray="3 3"/>` : '';
    const paths = series.map(s => {
      let d = '', pen = false;
      pts.forEach((p, i) => {
        const v = s.get(p);
        if (v === null || v === undefined) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true;
      });
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2}" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    }).join('');
    return `<svg id="h-svg" viewBox="0 0 ${W} ${H}" class="w-full h-auto touch-none select-none" role="img" aria-label="${MM.fmt.esc(T('histTitle'))}">
      ${grid}${zero}${xl}${paths}<g id="h-cross" class="hidden"><line y1="${PT}" y2="${H - PB}" stroke="#64748b" stroke-width="1"/>${series.map(s => `<circle r="6" fill="${s.color}" stroke="#fff" stroke-width="2"/>`).join('')}</g></svg>`;
  }

  function barChart(bars, fmtY) {
    if (!bars.length || bars.every(b => b.amount === 0)) return `<p class="text-xs text-slate-400 py-6 text-center">${MM.fmt.esc(T('histNoRealized'))}</p>`;
    const vals = bars.map(b => b.amount).concat([0]);
    const [min, max] = scale(vals);
    const bw = (W - PL - PR) / bars.length;
    const y = v => PT + (1 - (v - min) / (max - min)) * (H - PT - PB);
    const grid = niceTicks(min, max, 3).map(v =>
      `<line x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e8f0"/><text x="${PL - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" fill="#94a3b8">${fmtY(v)}</text>`).join('');
    const every = Math.ceil(bars.length / 8);
    const rects = bars.map((b, i) => {
      const x0 = PL + i * bw + bw * 0.12, w = bw * 0.76;
      const sel = ui.barSel === b.key;
      const y1 = y(Math.max(b.amount, 0)), y2 = y(Math.min(b.amount, 0));
      const lbl = i % every === 0 ? `<text x="${x0 + w / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">${b.key}</text>` : '';
      const hit = `<rect data-h="bar:${b.key}" x="${(PL + i * bw).toFixed(1)}" y="${PT}" width="${bw.toFixed(1)}" height="${H - PT - PB}" fill="transparent" style="cursor:pointer"/>`;
      return `<rect x="${x0.toFixed(1)}" y="${y1.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y2 - y1).toFixed(1)}" rx="2" fill="${b.amount >= 0 ? '#10b981' : '#f43f5e'}" ${ui.barSel && !sel ? 'opacity="0.35"' : ''}/>${lbl}${hit}`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img">${grid}<line x1="${PL}" x2="${W - PR}" y1="${y(0)}" y2="${y(0)}" stroke="#94a3b8"/>${rects}</svg>`;
  }

  /** Dymek z listą punktów (tekst rozdzielony znakami nowej linii). */
  function bubble(key) {
    const items = T(key).split('\n').map(x => `<li>${MM.fmt.esc(x)}</li>`).join('');
    return `<div class="info-bubble"><ul class="list-disc pl-4 space-y-0.5">${items}</ul></div>`;
  }

  function infoBtn(key) {
    return `<button type="button" data-h="info:${key}" class="info-btn" aria-label="${MM.fmt.esc(T('histInfoLabel'))}" aria-expanded="${ui.info === key}">i</button>`;
  }

  function seg(group, items, current) {
    return `<div role="tablist" class="inline-flex bg-slate-200/70 p-1 rounded-xl">${items.map(([v, label]) =>
      `<button type="button" role="tab" data-h="${group}:${v}" class="seg-btn !px-3" aria-selected="${current === v}">${MM.fmt.esc(label)}</button>`).join('')}</div>`;
  }

  function downsample(pts, max = 360) {
    if (pts.length <= max) return pts;
    const step = Math.ceil(pts.length / max);
    return pts.filter((p, i) => i % step === 0 || i === pts.length - 1);
  }

  function draw() {
    if (!elBody) return;
    const f = MM.fmt;
    const st = ctx.getState();
    const cur = (st.payload && st.payload.portfolio && st.payload.portfolio.baseCurrency) || 'USD';   // historia zawsze w walucie bazowej (USD), także gdy widok jest w PLN
    if (ui.loading) { elBody.innerHTML = `<div class="flex items-center justify-center gap-3 h-[230px] text-sm text-slate-400"><span class="spinner" aria-hidden="true"></span>${f.esc(T('histLoading'))}</div>`; return; }
    if (ui.error) { elBody.innerHTML = `<p class="text-sm text-rose-600 py-4">${f.esc(ui.error)}</p>`; return; }
    if (!ui.built || !ui.built.points.length) { elBody.innerHTML = `<p class="text-sm text-slate-400 py-4">${f.esc(T('histEmpty'))}</p>`; return; }

    const b = ui.built;
    const pts = MM.history.slice(b.points, ui.range);
    const first = pts[0], last = pts.at(-1);
    const shown = downsample(pts);
    const fmtMoney = v => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1) + 'k' : v.toFixed(0));
    const fmtPct = v => v.toFixed(Math.abs(v) < 10 ? 1 : 0) + '%';

    let chart, summary;
    if (ui.mode === 'val') {
      chart = lineChart(shown, [
        { get: p => p.value, color: '#0f172a', w: 2.2 },
        { get: p => p.cost, color: '#94a3b8', w: 1.6, dash: true }
      ], fmtMoney);
      summary = `<span><span class="inline-block w-3 h-0.5 bg-slate-900 align-middle mr-1"></span><span class="text-slate-500">${f.esc(T('histValue'))}</span> <strong class="tabular-nums">${f.money(last.value, cur)}</strong></span>
                 <span><span class="inline-block w-3 align-middle mr-1 border-t-2 border-dashed border-slate-400"></span><span class="text-slate-500">${f.esc(T('histCost'))}</span> <strong class="tabular-nums text-slate-500">${f.money(last.cost, cur)}</strong></span>`;
    } else {
      const hasSpy = shown.some(p => p.spyPct !== null);
      chart = lineChart(shown, [
        { get: p => p.pct, color: '#0f172a', w: 2.2, zero: true },
        hasSpy ? { get: p => p.spyPct, color: '#f59e0b', w: 1.8 } : null
      ].filter(Boolean), fmtPct);
      summary = `<span><span class="inline-block w-2.5 h-0.5 bg-slate-900 align-middle mr-1"></span>${f.esc(T('histPortfolio'))} <strong class="tabular-nums ${f.gainClass(last.pct)}">${f.signedPct(last.pct)}</strong></span>
                 ${last.spyPct !== null ? `<span><span class="inline-block w-2.5 h-0.5 bg-amber-500 align-middle mr-1"></span>S&amp;P 500 <strong class="tabular-nums ${f.gainClass(last.spyPct)}">${f.signedPct(last.spyPct)}</strong></span>` : ''}`;
    }

    // słupki podążają za wybranym zakresem (zdarzenia po dniu bazowym zakresu)
    const barEvents = ui.range === 'ALL' ? b.realized : b.realized.filter(e => e.date > first.date);
    const barData = ui.bars === 'off' ? [] : MM.history.realizedBars(barEvents, ui.bars, first.date, last.date);
    const selBar = barData.find(x => x.key === ui.barSel);
    const barInfo = `<div class="text-xs h-5 mb-1 tabular-nums">${selBar
      ? `<span class="text-slate-500">${f.esc(selBar.key)}:</span> <strong class="${f.gainClass(selBar.amount)}">${f.signedMoney(selBar.amount, cur)}</strong>`
      : `<span class="text-slate-400">${f.esc(T('histBarTap'))}</span>`}</div>`;
    const barsHtml = ui.bars === 'off' ? '' : `
      <div class="mt-4 pt-3 border-t border-slate-100">
        <div class="flex items-center justify-between gap-2 mb-1">
          <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">${f.esc(T('histRealizedTitle', { by: T(ui.bars === 'year' ? 'histYearly' : 'histMonthly') }))}</div>
          ${infoBtn('bars')}
        </div>
        ${ui.info === 'bars' ? bubble('histRealizedHint') : ''}
        ${barInfo}
        ${barChart(barData, fmtMoney)}
      </div>`;

    const notes = [];
    if (b.missingFx) notes.push(T('histMissingFx', { n: b.missingFx }));
    if (ui.missing && ui.missing.length) notes.push(T('histMissingSeries', { list: ui.missing.join(', ') }));
    if (b.estimatedDays) notes.push(T('histEstimated'));

    elBody.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div class="flex items-center gap-2">${seg('mode', [['pct', '%'], ['val', '$']], ui.mode)}${infoBtn('chart')}</div>
        ${seg('range', RANGES.map(r => [r, r === 'ALL' ? T('histAll') : r]), ui.range)}
      </div>
      ${ui.info === 'chart' ? bubble(ui.mode === 'pct' ? 'histInfoPct' : 'histInfoVal') : ''}
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs mb-1">${summary}
        <span class="text-slate-400 tabular-nums">${first.date} → ${last.date}</span></div>
      <div class="relative" id="h-wrap">
        ${chart}
        <div id="h-tip" class="hidden absolute left-0 bottom-full z-10 w-max max-w-full pointer-events-none bg-slate-900 text-white rounded-xl px-3 py-1.5 text-xs leading-snug tabular-nums shadow-lg"></div>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" data-h="bars:month" class="chip" aria-pressed="${ui.bars === 'month'}"><span class="chip-ico" aria-hidden="true">▮</span>${f.esc(T('histMonthly'))}</button>
        <button type="button" data-h="bars:year" class="chip" aria-pressed="${ui.bars === 'year'}"><span class="chip-ico" aria-hidden="true">▮</span>${f.esc(T('histYearly'))}</button>
      </div>
      ${barsHtml}
      ${notes.length ? `<p class="text-[11px] text-amber-700 mt-3">${notes.map(n => f.esc(n)).join(' ')}</p>` : ''}`;

    bindCrosshair(shown, cur);
  }

  function bindCrosshair(pts, cur) {
    const svg = document.getElementById('h-svg');
    if (!svg || !plot) return;
    const f = MM.fmt;
    const tip = document.getElementById('h-tip');
    const cross = document.getElementById('h-cross');
    const wrap = document.getElementById('h-wrap');
    const move = e => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round(((px - PL) / (W - PL - PR)) * (pts.length - 1))));
      const p = pts[i];
      const cx = plot.x(i);
      cross.classList.remove('hidden');
      cross.firstElementChild.setAttribute('x1', cx); cross.firstElementChild.setAttribute('x2', cx);
      cross.querySelectorAll('circle').forEach((c, k) => {
        const v = plot.series[k].get(p);
        const has = v !== null && v !== undefined;
        c.style.display = has ? '' : 'none';
        if (has) { c.setAttribute('cx', cx); c.setAttribute('cy', plot.y(v)); }
      });
      tip.innerHTML = ui.mode === 'val'
        ? `<span class="text-slate-400">${f.shortDate(p.date)}</span><br><strong class="mr-1.5">${f.money(p.value, cur)}</strong> <span class="text-slate-400 whitespace-nowrap">${f.esc(T('histCost'))} ${f.money(p.cost, cur)}</span>`
        : `<span class="text-slate-400">${f.shortDate(p.date)}</span><br><strong>${f.signedPct(p.pct)}</strong>${p.spyPct !== null ? ` <span class="text-amber-300 ml-1.5">S&amp;P ${f.signedPct(p.spyPct)}</span>` : ''}`;
      tip.classList.remove('hidden');
      // Dymek stoi NAD wykresem (palec i dymek nie zasłaniają linii), wyśrodkowany nad kreską i dosunięty do krawędzi
      const left = (cx / W) * r.width - tip.offsetWidth / 2;
      tip.style.left = Math.max(0, Math.min(left, wrap.clientWidth - tip.offsetWidth)) + 'px';
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', () => { cross.classList.add('hidden'); tip.classList.add('hidden'); });
  }

  MM.historyUi = { init, update };
})(window.MM = window.MM || {});
