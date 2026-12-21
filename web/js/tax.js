/* myMarket — pomocnik do PIT-38 (moduł opcjonalny: tax.js + tax-ui.js + haki [TAX-VIEW]).
 *
 * Metoda: FIFO (pierwsze kupione = pierwsze sprzedane), liczona osobno dla każdego waloru, na całej historii.
 * Wartości w PLN: kurs NBP USD/PLN z dnia roboczego poprzedzającego transakcję (kolumna „FX PLN (auto)”).
 *  - przychód = ilość × cena sprzedaży × kurs,
 *  - koszt = koszt zakupu zdjętych partii (cena × ilość + opłata, × kurs z dnia zakupu) + opłata za sprzedaż,
 *  - dochód = przychód − koszty; podatek 19% od dodatniej sumy (osobno akcje/ETF i krypto).
 * To narzędzie pomocnicze, nie porada podatkowa. Główne widoki aplikacji używają średniej ważonej — to inna metoda. */
(function (MM) {
  'use strict';
  const EPS = 1e-9;
  const RATE = 0.19;
  const TREATY_CAP = 0.15;     // maks. podatek u źródła zaliczany od dywidend z USA (umowa PL–USA)
  const isNum = n => typeof n === 'number' && isFinite(n);

  function emptySection() {
    return { rows: [], proceeds: 0, costs: 0, income: 0, base: 0, tax: 0 };
  }

  function compute(payload, opts = {}) {
    const instr = {};
    (payload.instruments || []).forEach(i => { instr[i.ticker] = i; });
    const warnings = [];
    const txs = (payload.transactions || []).slice().sort((a, b) =>
      String(a.tradeDate || '').localeCompare(String(b.tradeDate || '')) ||
      String(a.source).localeCompare(String(b.source)) || (a.row - b.row));

    const known = [];
    txs.forEach(t => { if (t.fxPln > 0 && t.tradeDate) known.push({ d: Date.parse(t.tradeDate), r: t.fxPln }); });
    const nearest = date => {
      if (!known.length || !date) return null;
      const ts = Date.parse(date);
      let best = known[0], bd = Infinity;
      known.forEach(k => { const dist = Math.abs(k.d - ts); if (dist < bd) { bd = dist; best = k; } });
      return best.r;
    };

    let approxCount = 0;
    const warnedCur = new Set();
    /** Kurs do PLN dla transakcji: null = nie da się przeliczyć; fx=1 dla transakcji w PLN */
    const fxOf = t => {
      const cur = (t.currency || 'USD').toUpperCase();
      if (cur === 'PLN') return { fx: 1, approx: false, rate: null };
      if (cur !== 'USD') {
        if (!warnedCur.has(t.ticker + cur)) { warnedCur.add(t.ticker + cur); warnings.push({ level: 'warn', code: 'TAX_CURRENCY', where: t.ticker, params: { ticker: t.ticker, cur } }); }
        return null;
      }
      if (t.fxPln > 0) return { fx: t.fxPln, approx: false, rate: t.fxPln };
      const n = nearest(t.tradeDate);
      if (!n) return null;
      approxCount++;
      return { fx: n, approx: true, rate: n };
    };

    const lots = new Map();       // ticker → [{ date, qty, cost }]  (cost = łączny koszt partii w PLN)
    const sells = [];             // wszystkie sprzedaże (z rokiem)
    const divs = [];

    txs.forEach(t => {
      if (!t.tradeDate) return;
      const f = fxOf(t);
      if (!f) { if (t.type !== 'SPLIT') warnings.push({ level: 'warn', code: 'TAX_TX_SKIPPED', where: `${t.source} — row ${t.row}`, params: { ticker: t.ticker, date: t.tradeDate } }); if (t.type !== 'SPLIT') return; }
      const meta = instr[t.ticker];
      const isCrypto = (meta ? meta.assetClass : t.assetClass) === 'CRYPTO';
      let L = lots.get(t.ticker);
      if (!L) { L = []; lots.set(t.ticker, L); }

      if (t.type === 'SPLIT') {
        if (t.quantity > 0) L.forEach(l => { l.qty *= t.quantity; });
        return;
      }
      if (t.type === 'DIVIDEND') {
        const gross = t.quantity * t.price * f.fx;
        divs.push({ date: t.tradeDate, year: Number(t.tradeDate.slice(0, 4)), ticker: t.ticker, gross, foreignTax: (t.fee || 0) * f.fx, rate: f.rate, approx: f.approx });
        return;
      }
      if (t.type === 'BUY') {
        const feeBtc = t.feeBtc || 0;
        const qty = Math.max(0, t.quantity - feeBtc);
        const cost = (t.quantity * t.price + (t.fee || 0)) * f.fx;
        if (qty > EPS) L.push({ date: t.tradeDate, qty, cost, rate: f.rate });
        return;
      }
      // SELL
      const feeBtc = t.feeBtc || 0;
      let need = t.quantity + feeBtc;
      const consumed = [];
      let costTaken = 0;
      while (need > EPS && L.length) {
        const l = L[0];
        const take = Math.min(l.qty, need);
        const part = l.cost * (take / l.qty);
        consumed.push({ date: l.date, qty: take, cost: part, rate: l.rate });
        costTaken += part;
        l.cost -= part; l.qty -= take; need -= take;
        if (l.qty <= EPS) L.shift();
      }
      if (need > EPS) warnings.push({ level: 'warn', code: 'TAX_SALE_NO_LOTS', where: `${t.source} — row ${t.row}`, params: { ticker: t.ticker, qty: +need.toFixed(8) } });
      const proceeds = t.quantity * t.price * f.fx;
      const saleFee = (t.fee || 0) * f.fx;
      const costs = costTaken + saleFee;
      sells.push({
        date: t.tradeDate, year: Number(t.tradeDate.slice(0, 4)), ticker: t.ticker, isCrypto,
        qty: t.quantity, price: t.price, currency: (t.currency || 'USD').toUpperCase(), rate: f.rate, approx: f.approx,
        proceeds, costs, saleFee, income: proceeds - costs, lots: consumed, short: need > EPS
      });
    });

    if (approxCount > 0) warnings.push({ level: 'warn', code: 'TAX_FX_APPROX', where: 'FX PLN (auto)', params: { n: approxCount } });

    const years = Array.from(new Set(sells.map(s => s.year).concat(divs.map(d => d.year)))).sort((a, b) => b - a);
    const year = opts.year && years.includes(opts.year) ? opts.year : (years[0] || null);

    const section = isCrypto => {
      const s = emptySection();
      sells.filter(r => r.year === year && r.isCrypto === isCrypto).forEach(r => {
        s.rows.push(r); s.proceeds += r.proceeds; s.costs += r.costs; s.income += r.income;
      });
      s.base = Math.round(Math.max(0, s.income));
      s.tax = Math.round(s.base * RATE);
      return s;
    };

    const dv = { rows: divs.filter(d => d.year === year), gross: 0, foreignTax: 0, credit: 0, due: 0 };
    dv.rows.forEach(d => { dv.gross += d.gross; dv.foreignTax += d.foreignTax; dv.credit += Math.min(d.foreignTax, d.gross * TREATY_CAP); });
    dv.due = Math.max(0, Math.round(dv.gross * RATE - dv.credit));

    return { year, years, stocks: section(false), crypto: section(true), dividends: dv, warnings, rate: RATE };
  }

  /** CSV (separator „;”, przecinek dziesiętny — otwiera się poprawnie w polskim Excelu) */
  function toCsv(res) {
    const n = (v, d = 2) => (isNum(v) ? v.toFixed(d).replace('.', ',') : '');
    const lines = [['Sekcja', 'Data', 'Ticker', 'Ilość', 'Cena', 'Waluta', 'Kurs NBP', 'Przychód PLN', 'Koszt PLN', 'Dochód PLN', 'Podatek u źródła PLN'].join(';')];
    const add = (name, sec) => sec.rows.forEach(r => lines.push([name, r.date, r.ticker, n(r.qty, 8), n(r.price, 4), r.currency, r.rate ? n(r.rate, 4) : '', n(r.proceeds), n(r.costs), n(r.income), ''].join(';')));
    add('Akcje/ETF', res.stocks);
    add('Krypto', res.crypto);
    res.dividends.rows.forEach(d => lines.push(['Dywidenda', d.date, d.ticker, '', '', '', d.rate ? n(d.rate, 4) : '', n(d.gross), '', '', n(d.foreignTax)].join(';')));
    return '\uFEFF' + lines.join('\r\n');
  }

  MM.tax = { compute, toCsv, RATE };
})(window.MM = window.MM || {});
