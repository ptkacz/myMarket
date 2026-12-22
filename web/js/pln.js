/* myMarket — widok w PLN (moduł opcjonalny; usunięcie pliku + haków oznaczonych [PLN-VIEW] całkowicie go wycofuje).
 *
 * Zasada: zamiast liczyć drugi raz cały silnik, przeliczamy DANE WEJŚCIOWE na PLN i puszczamy je
 * przez ten sam engine.compute (baseCurrency = 'PLN'):
 *  - transakcje USD: cena i opłata × kurs NBP USD/PLN z dnia transakcji (kolumna „FX PLN (auto)”, D-1),
 *  - transakcje już w PLN zostają bez zmian,
 *  - notowania, cele z Watchlisty i gotówka × dzisiejszy kurs NBP.
 * Dzięki temu koszt (średnia ważona) i wynik w PLN zawierają też efekt zmiany kursu waluty. */
(function (MM) {
  'use strict';
  const isNum = n => typeof n === 'number' && isFinite(n);

  /** Dzisiejszy kurs USD/PLN: z backendu (payload.usdPln) albo ostatni znany kurs z transakcji. */
  function todayRate(payload) {
    if (payload.usdPln && payload.usdPln.rate > 0) return { rate: payload.usdPln.rate, date: payload.usdPln.date || null, fallback: false };
    let best = null;
    (payload.transactions || []).forEach(t => {
      if (t.fxPln > 0 && t.tradeDate && (!best || t.tradeDate >= best.date)) best = { rate: t.fxPln, date: t.tradeDate, fallback: true };
    });
    return best;
  }

  function available(payload) {
    return !!(payload && payload.portfolio && (payload.portfolio.baseCurrency || 'USD') === 'USD' && todayRate(payload));
  }

  function convert(payload) {
    const today = todayRate(payload);
    const warnings = (payload.warnings || []).slice();
    if (!today) return { payload, ok: false };
    const R = today.rate;

    // znane kursy z dni transakcji (do uzupełnienia brakujących: najbliższy w czasie)
    const known = [];
    (payload.transactions || []).forEach(t => { if (t.fxPln > 0 && t.tradeDate) known.push({ d: t.tradeDate, r: t.fxPln }); });
    const nearest = date => {
      if (!known.length || !date) return null;
      let best = known[0], bd = Infinity;
      const ts = Date.parse(date);
      known.forEach(k => { const dist = Math.abs(Date.parse(k.d) - ts); if (dist < bd) { bd = dist; best = k; } });
      return best.r;
    };

    let approx = 0;
    const transactions = (payload.transactions || []).map(t => {
      const cur = (t.currency || 'USD').toUpperCase();
      if (cur === 'PLN') return Object.assign({}, t, { currency: 'PLN' });     // już w PLN
      if (cur !== 'USD') return t;                                              // inne waluty: silnik zgłosi brak przeliczenia
      let fx = t.fxPln > 0 ? t.fxPln : null;
      if (fx === null) { fx = nearest(t.tradeDate) || R; approx++; }
      return Object.assign({}, t, { currency: 'PLN', price: t.price * fx, fee: (t.fee || 0) * fx });
    });
    if (approx > 0) warnings.push({ level: 'warn', code: 'PLN_FX_APPROX', where: 'FX PLN (auto)', params: { n: approx } });

    const scale = v => (isNum(v) ? v * R : v);
    const quotes = {};
    Object.keys(payload.quotes || {}).forEach(k => {
      const q = payload.quotes[k];
      const c = q.currency || 'USD';
      // współczynnik na PLN: USD × dzisiejszy kurs; PLN bez zmian; inna waluta przez USD (cashRates); nieznana — bez zmian (silnik ostrzeże)
      let m = null;
      if (c === 'USD') m = R;
      else if (c === 'PLN') m = 1;
      else if (/^[A-Z]{3}$/.test(c) && payload.cashRates && payload.cashRates[c] > 0) m = payload.cashRates[c] * R;
      if (m === null) { quotes[k] = q; return; }
      const s = v => (isNum(v) ? v * m : v);
      quotes[k] = Object.assign({}, q, { currency: 'PLN', regular: s(q.regular), previousClose: s(q.previousClose), pre: s(q.pre), post: s(q.post) });
    });

    const cash = (payload.cash || []).map(c => {
      const cur = (c.currency || 'USD').toUpperCase();
      if (cur === 'PLN') return c;
      const toUsd = cur === 'USD' ? 1 : (payload.cashRates && payload.cashRates[cur]);
      if (!(toUsd > 0)) return c;                                               // silnik pominie z informacją
      return Object.assign({}, c, { currency: 'PLN', amount: c.amount * toUsd * R });
    });

    const watchlist = (payload.watchlist || []).map(w => Object.assign({}, w, { buyTarget: scale(w.buyTarget), sellTarget: scale(w.sellTarget) }));

    const out = Object.assign({}, payload, {
      portfolio: Object.assign({}, payload.portfolio, { baseCurrency: 'PLN' }),
      transactions, quotes, cash, watchlist, warnings
    });
    return { payload: out, ok: true, rate: R, rateDate: today.date, fallback: today.fallback };
  }

  MM.pln = { available, convert, todayRate };
})(window.MM = window.MM || {});
