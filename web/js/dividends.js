/* myMarket — podsumowanie dywidend (lekka, zwijana linia pod listą pozycji). [DIVIDENDS]
 * Moduł samodzielny: usunięcie pliku, importu w main.js, kontenera #div-section w index.html i wywołania w app.js go wycofuje. */
(function (MM) {
  'use strict';
  const T = (k, v) => MM.i18n.t(k, v);

  /** Sumy netto: bieżący rok, ostatnie 12 miesięcy, łącznie oraz rozbicie na spółki. today = 'YYYY-MM-DD'. */
  function summary(events, today) {
    const ytdFrom = today.slice(0, 4) + '-01-01';
    const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 365);
    const ttmFrom = d.toISOString().slice(0, 10);
    const out = { ytd: 0, ttm: 0, total: 0, count: events.length, byTicker: [] };
    const by = new Map();
    events.forEach(e => {
      out.total += e.net;
      if (e.date >= ytdFrom && e.date <= today) out.ytd += e.net;
      if (e.date > ttmFrom && e.date <= today) out.ttm += e.net;
      const b = by.get(e.ticker) || { ticker: e.ticker, net: 0, n: 0, last: '' };
      b.net += e.net; b.n++; if (e.date > b.last) b.last = e.date;
      by.set(e.ticker, b);
    });
    out.byTicker = Array.from(by.values()).sort((a, b) => b.net - a.net);
    return out;
  }

  function render(container, result, st, cur) {
    if (!container) return;
    const f = MM.fmt;
    const events = (result.dividendEvents || []).filter(e => st.includeCrypto || !e.isCrypto);
    if (!events.length) { container.classList.add('hidden'); container.innerHTML = ''; return; }
    const wasOpen = !!container.querySelector('details[open]');
    const today = new Date().toISOString().slice(0, 10);
    const s = summary(events, today);
    const row = (label, v) => `<div class="flex justify-between gap-3 py-0.5"><span class="text-slate-500">${f.esc(label)}</span><span class="font-semibold tabular-nums text-emerald-700">${f.money(v, cur)}</span></div>`;
    container.innerHTML = `
      <details ${wasOpen ? 'open' : ''} class="rounded-2xl border border-slate-200/80 bg-white">
        <summary class="flex items-center justify-between gap-2 cursor-pointer select-none px-4 py-3.5 list-none">
          <span class="min-w-0 text-sm font-bold uppercase tracking-wider text-slate-500">${f.esc(T('divTitle'))}</span>
          <span class="flex items-center gap-2.5 shrink-0">
            <span class="text-sm font-semibold tabular-nums text-slate-700">${f.money(s.total, cur)}</span>
            <span class="chev" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7.5l5 5 5-5"/></svg></span>
          </span>
        </summary>
        <div class="px-4 pb-3 text-sm">
          ${row(T('divYtd'), s.ytd)}${row(T('divTtm'), s.ttm)}${row(T('divTotal'), s.total)}
          <div class="mt-2 pt-2 border-t border-slate-100 text-xs space-y-0.5">
            ${s.byTicker.map(b => `<div class="flex justify-between gap-3 tabular-nums"><span class="text-slate-600"><strong class="font-semibold">${f.esc(b.ticker)}</strong> <span class="text-slate-400">${f.esc(T('divPayments', { n: b.n }))} · ${f.esc(f.shortDate(b.last))}</span></span><span class="font-semibold text-slate-700">${f.money(b.net, cur)}</span></div>`).join('')}
          </div>
          <div class="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">${f.esc(T('divNote'))}<button type="button" class="info-btn" data-tip="div" aria-label="${f.esc(T('histInfoLabel'))}">i</button></div>
          <div class="info-bubble hidden" data-tip-body="div"><ul class="list-disc pl-4 space-y-0.5">${T('divTip').split('\n').map(l => `<li>${f.esc(l)}</li>`).join('')}</ul></div>
        </div>
      </details>`;
    container.classList.remove('hidden');
  }

  MM.dividends = { summary, render };
})(window.MM = window.MM || {});
