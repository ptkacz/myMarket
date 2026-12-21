/* myMarket — zakładka „Podatek (PIT-38)”: pomocnik rozliczenia (FIFO, PLN, kursy NBP). Obliczenia: MM.tax. [TAX-VIEW] */
(function (MM) {
  'use strict';
  const T = (k, v) => MM.i18n.t(k, v);
  let ctx = null, el = null;
  let year = null;

  function init(c) {
    ctx = c;
    el = document.getElementById('view-tax');
    el.addEventListener('click', e => {
      const y = e.target.closest('[data-year]');
      if (y) { year = Number(y.dataset.year); update(); return; }
      if (e.target.closest('[data-csv]')) exportCsv();
    });
  }

  function result() {
    const st = ctx.getState();
    return st.payload ? MM.tax.compute(st.payload, { year }) : null;
  }

  function exportCsv() {
    const res = result();
    if (!res || !res.year) return;
    const blob = new Blob([MM.tax.toCsv(res)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `myMarket-pit38-${res.year}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const pln = n => MM.fmt.money(n, 'PLN');
  const gain = n => MM.fmt.gainClass(n);

  function row(label, value, cls = '') {
    return `<div class="flex justify-between gap-3 py-1"><span class="text-slate-500">${MM.fmt.esc(label)}</span><span class="font-semibold tabular-nums ${cls}">${value}</span></div>`;
  }

  function saleHtml(r) {
    const f = MM.fmt;
    const lots = r.lots.map(l => `<div class="flex justify-between gap-2 text-[11px] text-slate-500 tabular-nums"><span>${f.esc(f.shortDate(l.date))} · ${f.qty(l.qty)} ${l.rate ? `· ${f.num(l.rate, 4)}` : ''}</span><span>${pln(l.cost)}</span></div>`).join('');
    return `
      <details class="py-2 border-t border-slate-100 first:border-0">
        <summary class="cursor-pointer list-none flex items-center justify-between gap-2">
          <span class="text-[13px] text-slate-800"><strong class="font-semibold">${f.esc(r.ticker)}</strong> <span class="text-slate-400">${f.esc(f.shortDate(r.date))} · ${f.qty(r.qty)} × ${f.price(r.price, r.currency)}${r.approx ? ' ⚠' : ''}</span></span>
          <span class="text-[13px] font-bold tabular-nums ${gain(r.income)}">${f.signedMoney(r.income, 'PLN')}</span>
        </summary>
        <div class="mt-2 pl-1 text-xs space-y-0.5">
          ${row(T('taxProceeds'), pln(r.proceeds))}
          ${row(T('taxCostsFifo'), pln(r.costs - r.saleFee))}
          ${r.saleFee > 0 ? row(T('taxSaleFee'), pln(r.saleFee)) : ''}
          ${r.rate ? row(T('taxRate'), f.num(r.rate, 4)) : ''}
          <div class="pt-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">${f.esc(T('taxLots'))}</div>
          ${lots || `<div class="text-[11px] text-amber-700">${f.esc(T('taxNoLots'))}</div>`}
        </div>
      </details>`;
  }

  function sectionHtml(title, sec, res) {
    const f = MM.fmt;
    if (!sec.rows.length) return '';
    const loss = sec.income < 0;
    return `
      <section class="rounded-2xl border border-slate-200/80 bg-white p-4">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">${f.esc(title)}</h3>
        <div class="text-sm">
          ${row(T('taxProceeds'), pln(sec.proceeds))}
          ${row(T('taxCosts'), pln(sec.costs))}
          ${row(loss ? T('taxLoss') : T('taxIncome'), f.signedMoney(sec.income, 'PLN'), gain(sec.income))}
          ${row(T('taxBase'), pln(sec.base))}
          <div class="flex justify-between gap-3 py-1.5 mt-1 border-t border-slate-100"><span class="font-semibold text-slate-800">${f.esc(T('taxTax', { p: Math.round(res.rate * 100) }))}</span><span class="font-extrabold tabular-nums text-slate-900">${pln(sec.tax)}</span></div>
        </div>
        <details class="mt-2">
          <summary class="cursor-pointer text-xs font-semibold text-slate-500">${f.esc(T('taxSales', { n: sec.rows.length }))}</summary>
          <div class="mt-1">${sec.rows.map(saleHtml).join('')}</div>
        </details>
      </section>`;
  }

  function dividendsHtml(dv, res) {
    const f = MM.fmt;
    if (!dv.rows.length) return '';
    const rows = dv.rows.map(d => `<div class="flex justify-between gap-2 py-1 border-t border-slate-100 first:border-0 text-xs tabular-nums"><span class="text-slate-700"><strong class="font-semibold">${f.esc(d.ticker)}</strong> <span class="text-slate-400">${f.esc(f.shortDate(d.date))}${d.approx ? ' ⚠' : ''}</span></span><span>${pln(d.gross)}${d.foreignTax > 0 ? ` <span class="text-slate-400">(−${pln(d.foreignTax)})</span>` : ''}</span></div>`).join('');
    return `
      <section class="rounded-2xl border border-slate-200/80 bg-white p-4">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">${f.esc(T('taxDividends'))}</h3>
        <div class="text-sm">
          ${row(T('taxGross'), pln(dv.gross))}
          ${row(T('taxForeign'), pln(dv.foreignTax))}
          <div class="flex justify-between gap-3 py-1.5 mt-1 border-t border-slate-100"><span class="font-semibold text-slate-800">${f.esc(T('taxDue'))}</span><span class="font-extrabold tabular-nums text-slate-900">${pln(dv.due)}</span></div>
        </div>
        <p class="text-[11px] text-slate-400 mt-1">${f.esc(T('taxDivNote'))}</p>
        <details class="mt-2"><summary class="cursor-pointer text-xs font-semibold text-slate-500">${f.esc(T('taxDivList', { n: dv.rows.length }))}</summary><div class="mt-1">${rows}</div></details>
      </section>`;
  }

  function update() {
    if (!el) return;
    const st = ctx.getState();
    if (st.view !== 'tax') return;
    const f = MM.fmt;
    const res = result();
    if (!res) { el.innerHTML = ''; return; }
    const warn = res.warnings.map(w => {
      const k = 'w_' + w.code;
      return `<li>${f.esc(MM.i18n.has(k) ? T(k, w.params || {}) : w.code)}${w.where ? ` <span class="text-amber-700/70">(${f.esc(w.where)})</span>` : ''}</li>`;
    }).join('');
    const head = `
      <div class="px-4 sm:px-7 py-3.5 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          ${res.years.map(y => `<button type="button" data-year="${y}" class="chip" aria-pressed="${y === res.year}">${y}</button>`).join('')}
        </div>
        ${res.year ? `<button type="button" data-csv class="chip" aria-pressed="false">⬇ CSV</button>` : ''}
      </div>`;
    const body = !res.year
      ? `<p class="p-6 text-sm text-slate-400">${f.esc(T('taxEmpty'))}</p>`
      : `<div class="p-4 sm:p-8 space-y-4 max-w-2xl">
          <p class="text-[11.5px] leading-snug text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2">${f.esc(T('taxDisclaimer'))}</p>
          ${sectionHtml(T('taxStocks'), res.stocks, res)}
          ${sectionHtml(T('taxCrypto'), res.crypto, res)}
          ${dividendsHtml(res.dividends, res)}
          ${!res.stocks.rows.length && !res.crypto.rows.length && !res.dividends.rows.length ? `<p class="text-sm text-slate-400">${f.esc(T('taxEmptyYear'))}</p>` : ''}
          ${warn ? `<ul class="list-disc pl-5 text-xs text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl py-2 pr-3 space-y-0.5">${warn}</ul>` : ''}
          <p class="text-[11px] text-slate-400 leading-snug">${f.esc(T('taxFootnote'))}</p>
        </div>`;
    el.innerHTML = head + body;
  }

  MM.taxUi = { init, update };
})(window.MM = window.MM || {});
