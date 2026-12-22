/* myMarket — historia wartości portfela (czysta logika, bez DOM).
 *
 * Z transakcji i dziennych cen odtwarza dla każdego dnia: wartość rynkową, koszt nabycia,
 * indeks TWR (stopa zwrotu niezależna od terminów wpłat) i indeks S&P 500 (SPY, total return),
 * oraz zdarzenia zrealizowanego wyniku (sprzedaże + dywidendy) do wykresu słupkowego.
 *
 * Założenia:
 *  - ceny z Yahoo są korygowane o splity, więc ilości z transakcji przeliczamy na „dzisiejszą” bazę splitów
 *    (mnożymy przez splity z późniejszych dat);
 *  - przepływ zewnętrzny dnia = zakupy (z opłatami) − przychody ze sprzedaży; dzienna stopa zwrotu wg zmodyfikowanej metody Dietza;
 *  - dywidenda to zwrot (wypłacona, nie reinwestowana): zwiększa stopę zwrotu w dniu wypłaty;
 *  - gotówka (ręczna) nie wchodzi do historii; brak ceny dnia → ostatnia znana, a przed pierwszą — średnia cena zakupu.
 */
(function (MM) {
  'use strict';

  const EPS = 1e-9;
  const dayToIso = d => new Date(d * 86400000).toISOString().slice(0, 10);
  const isoToDay = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000);

  /** Odpowiedź API (d: dni od epoki) → {dates:[iso], close:[], adj:[]} */
  function normalizeSeries(raw) {
    if (!raw || !raw.d || !raw.d.length) return null;
    return { dates: raw.d.map(dayToIso), close: raw.c, adj: raw.a || raw.c };
  }

  /** Najstarsza data transakcji (do parametru from w zapytaniu o historię). */
  function firstTradeDate(payload) {
    let min = null;
    (payload.transactions || []).forEach(t => { if (t.tradeDate && (!min || t.tradeDate < min)) min = t.tradeDate; });
    return min;
  }

  /** Symbole, których ceny historyczne są potrzebne (tickery z transakcjami + SPY). */
  function symbolsNeeded(payload, includeCrypto) {
    const set = new Set();
    const instr = {};
    (payload.instruments || []).forEach(i => { instr[i.ticker] = i; });
    (payload.transactions || []).forEach(t => {
      const crypto = (instr[t.ticker] ? instr[t.ticker].assetClass : t.assetClass) === 'CRYPTO';
      if (crypto && !includeCrypto) return;
      set.add((payload.symbols && payload.symbols[t.ticker]) || (instr[t.ticker] && instr[t.ticker].symbol) || (crypto ? `${t.ticker}-USD` : t.ticker));
    });
    set.add('SPY');
    return Array.from(set);
  }

  /**
   * @param payload  odpowiedź API (transakcje, instruments, symbols)
   * @param series   { symbol: {dates, close, adj} } z normalizeSeries
   * @param opts     { includeCrypto, base, live: {symbol: cena bieżąca}, today: 'YYYY-MM-DD' }
   */
  function build(payload, series, opts = {}) {
    const base = opts.base || (payload.portfolio && payload.portfolio.baseCurrency) || 'USD';
    const includeCrypto = opts.includeCrypto !== false;
    const instr = {};
    (payload.instruments || []).forEach(i => { instr[i.ticker] = i; });
    const symOf = t => (payload.symbols && payload.symbols[t]) || (instr[t] && instr[t].symbol) || (instr[t] && instr[t].assetClass === 'CRYPTO' ? `${t}-USD` : t);
    const isCrypto = t => ((instr[t.ticker] ? instr[t.ticker].assetClass : t.assetClass) === 'CRYPTO');

    const txs = (payload.transactions || [])
      .filter(t => t.tradeDate && (includeCrypto || !isCrypto(t)))
      .slice()
      .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate) || String(a.source).localeCompare(String(b.source)) || (a.row - b.row));
    const out = { points: [], realized: [], missingFx: 0, estimatedDays: 0 };
    if (!txs.length) return out;

    // Splity: współczynnik późniejszych splitów dla każdej daty (ilości → dzisiejsza baza)
    const splits = {};
    txs.filter(t => t.type === 'SPLIT' && t.quantity > 0).forEach(t => { (splits[t.ticker] = splits[t.ticker] || []).push(t); });
    const futureFactor = t => (splits[t.ticker] || []).reduce((f, s) => (s.tradeDate > t.tradeDate ? f * s.quantity : f), 1);

    // Zdarzenia (przeliczone na walutę bazową)
    const events = [];
    txs.forEach(t => {
      if (t.type === 'SPLIT') return;
      const cur = (t.currency || base).toUpperCase();
      let price = t.price, fee = t.fee || 0;
      if (cur === 'PLN' && base === 'USD') {
        if (t.fxPln > 0) { price /= t.fxPln; fee /= t.fxPln; } else { out.missingFx++; return; }
      }
      events.push({ date: t.tradeDate, type: t.type, ticker: t.ticker, qty: t.quantity * futureFactor(t), rawQty: t.quantity, price, fee, feeBtc: t.feeBtc || 0, mult: futureFactor(t) });
    });

    // Notowania w innej walucie niż USD (np. GPW w PLN): ceny z serii przeliczane po BIEŻĄCYM kursie (przybliżenie — bez historii kursów).
    // Waluta z notowania, a gdy go nie ma (pozycja dawno zamknięta) — z kolumny Currency w Instruments.
    const qfxCache = {};
    const quoteFx = (sym, ticker) => {
      if (qfxCache[sym] !== undefined) return qfxCache[sym];
      const q = payload.quotes && payload.quotes[sym];
      const c = (q && q.currency) || (instr[ticker] && instr[ticker].currency) || null;
      const r = c && c !== 'USD' && /^[A-Z]{3}$/.test(c) && payload.cashRates ? payload.cashRates[c] : null;
      return (qfxCache[sym] = r > 0 ? r : 1);
    };

    const spy = series.SPY || null;
    const firstDate = txs[0].tradeDate;
    const today = opts.today || new Date().toISOString().slice(0, 10);

    // Oś czasu: dni notowań z dostępnych serii od pierwszej transakcji + dzisiaj
    const dateSet = new Set();
    Object.keys(series).forEach(sym => { if (series[sym]) series[sym].dates.forEach(d => { if (d >= firstDate && d <= today) dateSet.add(d); }); });
    if (!dateSet.size) return out;
    dateSet.add(today);
    const timeline = Array.from(dateSet).sort();

    // Ceny: wskaźniki do ostatniej znanej wartości (forward fill)
    const ptr = {};
    const lastPrice = {};
    const priceOn = (sym, d) => {
      const s = series[sym];
      if (!s) return null;
      let i = ptr[sym] === undefined ? -1 : ptr[sym];
      while (i + 1 < s.dates.length && s.dates[i + 1] <= d) i++;
      ptr[sym] = i;
      return i >= 0 ? s.close[i] : null;
    };
    const adjOn = (sym, d, key) => {
      const s = series[sym];
      if (!s) return null;
      let i = ptr[key] === undefined ? -1 : ptr[key];
      while (i + 1 < s.dates.length && s.dates[i + 1] <= d) i++;
      ptr[key] = i;
      return i >= 0 ? s.adj[i] : null;
    };

    const pos = {};          // ticker → { qty, cost } (w dzisiejszej bazie splitów)
    let ev = 0;
    let prevV = 0;
    let twr = 1;
    let spyBase = null;
    let started = false;

    timeline.forEach(d => {
      let flow = 0, divs = 0;
      while (ev < events.length && events[ev].date <= d) {
        const e = events[ev++];
        const p = pos[e.ticker] || (pos[e.ticker] = { qty: 0, cost: 0 });
        if (e.type === 'BUY') {
          const net = Math.max(0, e.qty - e.feeBtc * e.mult);
          const cost = e.rawQty * e.price + e.fee;
          p.qty += net; p.cost += cost; flow += cost;
        } else if (e.type === 'SELL') {
          if (p.qty <= EPS) continue;
          let outQty = e.qty + e.feeBtc * e.mult;
          let sold = e.qty;
          if (outQty > p.qty) { outQty = p.qty; sold = Math.min(sold, outQty); }
          const avg = p.cost / p.qty;
          const proceeds = e.rawQty * e.price * (sold / e.qty) - e.fee;
          out.realized.push({ date: e.date, amount: proceeds - avg * outQty, kind: 'sell' });
          p.cost -= avg * outQty; p.qty -= outQty; flow -= proceeds;
          if (p.qty < EPS) { p.qty = 0; p.cost = 0; }
        } else if (e.type === 'DIVIDEND') {
          const net = e.rawQty * e.price - e.fee;
          divs += net;
          out.realized.push({ date: e.date, amount: net, kind: 'dividend' });
        }
      }

      // wartość rynkowa dnia
      let value = 0, cost = 0, estimated = false;
      Object.keys(pos).forEach(tk => {
        const p = pos[tk];
        if (p.qty <= EPS) return;
        const sym = symOf(tk);
        let px = d === today && opts.live && opts.live[sym] != null ? opts.live[sym] : priceOn(sym, d);
        let fx = 1;
        if (px == null) { px = p.cost / p.qty; estimated = true; } else fx = quoteFx(sym, tk);   // cena zastępcza (koszt) jest już w USD
        value += p.qty * px * fx;
        cost += p.cost;
      });
      if (estimated) out.estimatedDays++;

      // TWR
      if (!started) {
        if (value > EPS) { started = true; twr = 1; }
      } else {
        // Zmodyfikowany Dietz dziennie: zakupy z tego dnia ważone połową (kupione w trakcie dnia), sprzedaże na koniec dnia.
        // Dzięki temu duży zakup przy małej wartości portfela nie zawyża stopy zwrotu.
        const denom = prevV + 0.5 * Math.max(flow, 0);
        if (denom > EPS) twr *= 1 + (value - prevV - flow + divs) / denom;
      }

      // S&P 500 (adj = total return), indeks od pierwszego dnia wykresu
      let spyIdx = null;
      if (spy) {
        const a = d === today && opts.live && opts.live.SPY != null ? null : adjOn('SPY', d, 'SPY#adj');
        if (a != null && spyBase === null && started) spyBase = a;
        if (a != null && spyBase !== null) spyIdx = a / spyBase;
        else if (d === today && spyBase !== null) {
          // dziś: ostatnia korygowana cena × zmiana kursu bieżącego względem ostatniego zamknięcia
          const lastAdj = adjOn('SPY', d, 'SPY#adj');
          const lastClose = priceOn('SPY', d);
          spyIdx = lastAdj != null && lastClose ? (lastAdj * (opts.live.SPY / lastClose)) / spyBase : null;
        }
      }

      if (started) out.points.push({ date: d, value, cost, twr, spy: spyIdx });
      prevV = value;
    });

    return out;
  }

  /** Wycina zakres (1M/3M/YTD/1Y/ALL) i przelicza indeksy na procent względem początku zakresu. */
  function slice(points, range, today) {
    if (!points.length) return [];
    const t = today || points[points.length - 1].date;
    const dt = new Date(t + 'T00:00:00Z');
    let from = null;
    if (range === '1M') { dt.setUTCMonth(dt.getUTCMonth() - 1); from = dt.toISOString().slice(0, 10); }
    else if (range === '3M') { dt.setUTCMonth(dt.getUTCMonth() - 3); from = dt.toISOString().slice(0, 10); }
    else if (range === '1Y') { dt.setUTCFullYear(dt.getUTCFullYear() - 1); from = dt.toISOString().slice(0, 10); }
    else if (range === '5Y') { dt.setUTCFullYear(dt.getUTCFullYear() - 5); from = dt.toISOString().slice(0, 10); }
    else if (range === 'YTD') from = t.slice(0, 4) + '-01-01';
    // bazą jest ostatni punkt PRZED początkiem zakresu (żeby pierwszy dzień zakresu też miał zmianę)
    let startIdx = 0;
    if (from) {
      startIdx = points.findIndex(p => p.date >= from);
      if (startIdx === -1) startIdx = points.length - 1;
      if (startIdx > 0) startIdx -= 1;
    }
    const part = points.slice(startIdx);
    const b = part[0];
    return part.map(p => ({
      date: p.date, value: p.value, cost: p.cost,
      pct: b.twr > 0 ? (p.twr / b.twr - 1) * 100 : 0,
      spyPct: p.spy != null && b.spy != null && b.spy > 0 ? (p.spy / b.spy - 1) * 100 : null
    }));
  }

  /** Zrealizowany wynik pogrupowany po miesiącu (YYYY-MM) lub roku (YYYY). */
  function realizedBars(events, by, fromIso, toIso) {
    const m = new Map();
    const keyOf = d => (by === 'year' ? d.slice(0, 4) : d.slice(0, 7));
    events.forEach(e => { const k = keyOf(e.date); m.set(k, (m.get(k) || 0) + e.amount); });
    // Puste okresy (bez sprzedaży i dywidend) pokazujemy jako zero — oś jest ciągła
    const keys = Array.from(m.keys()).concat(fromIso ? [keyOf(fromIso)] : [], toIso ? [keyOf(toIso)] : []).sort();
    if (!keys.length) return [];
    const out = [];
    let [y, mo] = keys[0].split('-').map(Number);
    const last = keys[keys.length - 1];
    for (let i = 0; i < 2000; i++) {
      const k = by === 'year' ? String(y) : `${y}-${String(mo).padStart(2, '0')}`;
      out.push({ key: k, amount: m.get(k) || 0 });
      if (k >= last) break;
      if (by === 'year') y++; else { mo++; if (mo > 12) { mo = 1; y++; } }
    }
    return out;
  }

  MM.history = { build, slice, realizedBars, normalizeSeries, firstTradeDate, symbolsNeeded, dayToIso, isoToDay };
})(window.MM = window.MM || {});
