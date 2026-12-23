/* myMarket — silnik obliczeń portfela (czyste funkcje, bez DOM)
 *
 * compute(payload, opts) → pozycje otwarte, zamknięte, gotówka, sumy, ostrzeżenia
 * view(result, state)    → elementy wykresu/listy wg aktualnych przełączników
 *
 * Metoda kosztu (v1): średnia ważona. Prowizja kupna zwiększa koszt,
 * prowizja sprzedaży zmniejsza wynik zrealizowany.
 * Otwarte pozycje z częściową sprzedażą uwzględniają w wyniku łącznym (pnl)
 * także wynik zrealizowany na tym tickerze (procent liczony od całego kosztu zakupów).
 */
(function (MM) {
  'use strict';

  const PALETTE = ['#2563EB', '#10B981', '#E11D48', '#F97316', '#7C3AED', '#06B6D4',
    '#EAB308', '#DB2777', '#0D9488', '#4F46E5', '#84CC16', '#9333EA', '#0EA5E9', '#B45309'];
  const CASH_COLOR = '#64748B';
  const EPS = 1e-9;

  /** Data sesji (YYYY-MM-DD), z której pochodzi kurs: z backendu albo wyliczona z czasu kursu
   *  (akcje — strefa giełdy w Nowym Jorku, krypto — UTC). */
  function sessionDateOf(q, isCrypto) {
    if (!q) return null;
    if (typeof q.dailyFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.dailyFrom)) return q.dailyFrom;
    if (typeof q.sessionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.sessionDate)) return q.sessionDate;
    if (!q.regularTime) return null;
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: isCrypto ? 'UTC' : 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date(q.regularTime * 1000));
    } catch (e) { return null; }
  }

  /** XIRR (roczna stopa zwrotu z datami przepływów) — metoda Newtona z awaryjną bisekcją.
   *  Zwraca null przy historii krótszej niż rok.
   *  flows: [{date:'YYYY-MM-DD', amount}], ujemne = wpłata, dodatnie = wypłata/wartość końcowa. */
  function xirr(flows) {
    const fl = (flows || []).filter(f => f.date && MM.fmt.isNum(f.amount) && f.amount !== 0);
    if (fl.length < 2 || !fl.some(f => f.amount < 0) || !fl.some(f => f.amount > 0)) return null;
    const t0 = Date.parse(fl[0].date + 'T00:00:00Z');
    const yrs = fl.map(f => (Date.parse(f.date + 'T00:00:00Z') - t0) / (365 * 86400000));
    if (yrs[yrs.length - 1] < 1) return null;   // poniżej roku historii roczna stopa to tylko ekstrapolacja — pokazujemy „—”
    const npv = r => fl.reduce((s, f, i) => s + f.amount / Math.pow(1 + r, yrs[i]), 0);
    let lo = -0.9999, hi = 1000;
    if (npv(lo) * npv(hi) > 0) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
    }
    const r = (lo + hi) / 2;
    return isFinite(r) ? r * 100 : null;
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  /** Stałe kolory: kolor z arkusza wygrywa; brakujące dobierane z nazwy (hash),
   *  z pominięciem kolorów już użytych w arkuszu. Wynik nie zależy od wartości ani kolejności pozycji. */
  function assignColors(keys, sheetColorOf, takenColors) {
    const used = new Set((takenColors || []).filter(Boolean));
    const out = {};
    const missing = [];
    keys.forEach(k => { const c = sheetColorOf(k); if (c) out[k] = c; else missing.push(k); });
    missing.sort().forEach(k => {
      const start = hashStr(k) % PALETTE.length;
      let pick = PALETTE[start];
      for (let i = 0; i < PALETTE.length; i++) {
        const c = PALETTE[(start + i) % PALETTE.length];
        if (!used.has(c)) { pick = c; break; }
      }
      used.add(pick);
      out[k] = pick;
    });
    return out;
  }

  /** Notowanie poza sesją regularną (pre/post). W trakcie sesji regularnej nie ma sensu (kurs „post” z wczoraj byłby mylący);
   *  w pre-markecie ważniejszy jest dzisiejszy pre niż wczorajszy post. */
  function extendedOf(q) {
    if (!q || q.marketState === 'REGULAR') return null;
    if (q.marketState === 'PRE' && MM.fmt.isNum(q.pre)) return { type: 'pre', price: q.pre, time: q.preTime };
    if (MM.fmt.isNum(q.post)) return { type: 'post', price: q.post, time: q.postTime };
    if (MM.fmt.isNum(q.pre)) return { type: 'pre', price: q.pre, time: q.preTime };
    return null;
  }

  function compute(payload, opts = {}) {
    const usePrePost = !!opts.usePrePost;
    const base = (payload.portfolio && payload.portfolio.baseCurrency) || 'USD';
    const warnings = (payload.warnings || []).slice();

    const instr = {};
    (payload.instruments || []).forEach(i => { instr[i.ticker] = i; });
    const catColors = {};
    const catMax = {};
    (payload.categories || []).forEach(c => { if (c.color) catColors[c.name] = c.color; if (MM.fmt.isNum(c.maxPct)) catMax[c.name] = c.maxPct; });

    // Symbol notowań i data sesji, do której odnosi się kurs (potrzebne do zmiany dziennej)
    // Notowania w walucie innej niż bazowa (np. GPW w PLN) przeliczamy po bieżącym kursie (payload.cashRates: waluta → USD).
    // Bez kursu (lub dla walut z częściami ułamkowymi, np. „GBp”) cena zostaje bez zmian i pokazujemy ostrzeżenie.
    const quotes = {};
    const quoteCurWarned = new Set();
    Object.keys(payload.quotes || {}).forEach(k => {
      const q = payload.quotes[k];
      const c = q && q.currency;
      if (!q || !c || c === base) { quotes[k] = q; return; }
      const rate = base === 'USD' && /^[A-Z]{3}$/.test(c) && payload.cashRates ? payload.cashRates[c] : null;
      if (rate > 0) {
        const s = v => (MM.fmt.isNum(v) ? v * rate : v);
        quotes[k] = Object.assign({}, q, { regular: s(q.regular), previousClose: s(q.previousClose), pre: s(q.pre), post: s(q.post), currency: base, originalCurrency: c, nativeRegular: q.regular });
      } else {
        quotes[k] = q;
        if (!quoteCurWarned.has(c)) { quoteCurWarned.add(c); warnings.push({ level: 'warn', code: 'QUOTE_CURRENCY_NOT_CONVERTED', where: k, params: { symbol: k, cur: c, base } }); }
      }
    });
    const symbolFor = (ticker, assetClass) => {
      if (payload.symbols && payload.symbols[ticker]) return payload.symbols[ticker];   // jedno źródło prawdy: backend
      const meta = instr[ticker];
      const isCrypto = (meta ? meta.assetClass : assetClass) === 'CRYPTO';
      return (meta && meta.symbol) || (isCrypto ? `${ticker}-USD` : ticker);
    };

    // --- 1. Agregacja transakcji w cykle ---
    // Cykl = okres od pierwszego zakupu do zejścia ilości do zera. Pełne zamknięcie
    // kończy cykl (trafia do „zamkniętych”), kolejny zakup otwiera nowy cykl.
    // Częściowa sprzedaż nie zamyka cyklu — jej wynik zostaje w otwartej pozycji.
    const txs = (payload.transactions || []).slice().sort((a, b) =>
      String(a.tradeDate || '').localeCompare(String(b.tradeDate || '')) ||
      String(a.source).localeCompare(String(b.source)) || (a.row - b.row));

    const newCycle = () => ({
      qty: 0, cost: 0, realized: 0, fees: 0, feesBtc: 0,
      totalBoughtQty: 0, totalBoughtCost: 0,
      totalSoldQty: 0, totalSoldProceeds: 0,
      buys: 0, sells: 0,
      firstDate: null, lastDate: null,
      peakCost: 0, flows: [], dividends: 0, dividendsGross: 0, dividendsTax: 0, txs: []
    });

    const map = new Map();
    const currencyWarned = new Set();
    let realizedTotal = 0;
    const dividendEvents = [];   // do podsumowania dywidend: { date, ticker, net, gross, tax, isCrypto }

    txs.forEach(t => {
      let p = map.get(t.ticker);
      if (!p) {
        const isCryptoTx = (instr[t.ticker] ? instr[t.ticker].assetClass : t.assetClass) === 'CRYPTO';
        const q = quotes[symbolFor(t.ticker, t.assetClass)] || null;
        p = {
          ticker: t.ticker, txAssetClass: t.assetClass,
          cur: newCycle(), cycles: [],
          sessionDate: sessionDateOf(q, isCryptoTx),
          startQty: null, dayBuyCost: 0, daySellProceeds: 0, dayTrades: 0
        };
        map.set(t.ticker, p);
      }

      const cur = (t.currency || base).toUpperCase();
      let priceBase = t.price;
      let feeBase = t.fee || 0;
      const feeBtc = t.feeBtc || 0;

      if (cur === 'PLN' && base === 'USD') {
        if (t.fxPln && t.fxPln > 0) {
          priceBase = t.price / t.fxPln;
          feeBase = feeBase / t.fxPln;
        } else {
          warnings.push({ level: 'warn', code: 'NO_FX_PLN', where: `${t.source} — row ${t.row}`, params: { ticker: t.ticker, date: t.tradeDate || '—' } });
        }
      } else if (cur !== base && !currencyWarned.has(t.ticker + ':' + cur)) {
        currencyWarned.add(t.ticker + ':' + cur);
        warnings.push({ level: 'warn', code: 'CURRENCY_NOT_CONVERTED', where: `${t.source} — ${t.ticker}`, params: { cur, base } });
      }

      // Transakcje z dnia sesji (lub późniejsze) liczą się do zmiany dziennej
      const isToday = !!(p.sessionDate && t.tradeDate && t.tradeDate >= p.sessionDate);
      if (isToday && p.startQty === null) p.startQty = p.cur.qty;

      let c = p.cur;
      if (t.type === 'SPLIT') {
        // Split zmienia ilość i średnią cenę, ale nie koszt ani wynik
        const ratio = t.quantity;
        if (c.qty <= EPS || !(ratio > 0)) {
          warnings.push({ level: 'warn', code: 'SPLIT_NO_POSITION', where: `${t.source} — row ${t.row}`, params: { ticker: t.ticker } });
          return;
        }
        c.txs.push(t);
        c.qty *= ratio;
        c.totalBoughtQty *= ratio;
        c.totalSoldQty *= ratio;
        if (p.startQty !== null) p.startQty *= ratio;
        return;
      }
      if (t.type === 'DIVIDEND') {
        // Dywidenda: Quantity × Price (brutto) − Fee (podatek u źródła) = netto, wliczane do wyniku.
        // Wpis z samą kwotą łączną przychodzi z backendu jako quantity = 1.
        const target = c.qty > EPS ? c : p.cycles[p.cycles.length - 1];
        if (!target) {
          warnings.push({ level: 'warn', code: 'DIVIDEND_NO_POSITION', where: `${t.source} — row ${t.row}`, params: { ticker: t.ticker } });
          return;
        }
        const gross = t.quantity * priceBase;
        const net = gross - feeBase;
        target.txs.push(t);
        if (t.tradeDate) dividendEvents.push({ date: t.tradeDate, ticker: t.ticker, net, gross, tax: feeBase, isCrypto: (instr[t.ticker] ? instr[t.ticker].assetClass : t.assetClass) === 'CRYPTO' });
        target.dividends += net;
        target.dividendsGross += gross;
        target.dividendsTax += feeBase;
        if (t.tradeDate) target.flows.push({ date: t.tradeDate, amount: net });
        return;
      }
      if (t.type === 'BUY') {
        const buyCost = t.quantity * priceBase + feeBase;
        let netQty = t.quantity - feeBtc;
        if (netQty < -EPS) {
          warnings.push({ level: 'warn', code: 'FEE_EXCEEDS_QTY', where: `${t.source} — row ${t.row}`, params: { fee: feeBtc, qty: t.quantity, ticker: t.ticker } });
          netQty = 0;
        }
        if (!c.firstDate) c.firstDate = t.tradeDate || null;
        c.lastDate = t.tradeDate || c.lastDate;
        c.fees += feeBase;
        c.feesBtc += feeBtc;
        c.qty += netQty;
        c.cost += buyCost;
        c.totalBoughtQty += netQty;
        c.totalBoughtCost += buyCost;
        c.buys++;
        c.txs.push(t);
        if (c.cost > c.peakCost) c.peakCost = c.cost;
        if (t.tradeDate) c.flows.push({ date: t.tradeDate, amount: -(t.quantity * priceBase + feeBase) });
        if (isToday) { p.dayBuyCost += t.quantity * priceBase; p.dayTrades++; }
      } else {
        if (c.qty <= EPS) {
          warnings.push({ level: 'warn', code: 'SALE_NO_POSITION', where: `${t.source} — row ${t.row}`, params: { qty: t.quantity, ticker: t.ticker } });
          return;
        }
        let outQty = t.quantity + feeBtc;
        let soldQty = t.quantity;
        if (outQty > c.qty + EPS) {
          warnings.push({ level: 'warn', code: 'SALE_EXCEEDS_QTY', where: `${t.source} — row ${t.row}`, params: { qty: +outQty.toFixed(8), ticker: t.ticker, held: +c.qty.toFixed(8) } });
          outQty = c.qty;
          soldQty = Math.min(t.quantity, outQty);
        }
        const avg = c.cost / c.qty;
        const proceeds = soldQty * priceBase - feeBase;
        const r = proceeds - avg * outQty;
        c.lastDate = t.tradeDate || c.lastDate;
        c.fees += feeBase;
        c.feesBtc += feeBtc;
        c.realized += r;
        c.totalSoldQty += outQty;
        c.totalSoldProceeds += proceeds;
        c.cost -= avg * outQty;
        c.qty -= outQty;
        c.sells++;
        c.txs.push(t);
        if (t.tradeDate) c.flows.push({ date: t.tradeDate, amount: proceeds });
        realizedTotal += r;
        if (isToday) { p.daySellProceeds += soldQty * priceBase; p.dayTrades++; }

        if (c.qty < EPS) {
          // Pełne zamknięcie — koniec cyklu
          c.qty = 0; c.cost = 0;
          p.cycles.push(c);
          p.cur = newCycle();
        }
      }
    });

    // --- 2. Wycena otwartych i budowa zamkniętych cykli ---
    const earningsMap = payload.earnings || {};
    const todayMid = new Date();
    todayMid.setHours(0, 0, 0, 0);
    const parseEarnings = raw => {
      if (!raw || !raw.date || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
      const [y, m, d] = raw.date.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const daysUntil = Math.round((dt.getTime() - todayMid.getTime()) / 86400000);
      if (daysUntil < 0) return null;
      return { date: raw.date, estimate: !!raw.estimate, daysUntil, source: raw.source || null };
    };

    // Kolory: kolor z arkusza zawsze wygrywa; brakujące dobierane deterministycznie
    // z tickera (stałe niezależnie od kolejności i wartości pozycji).
    const tickerColors = assignColors(Array.from(map.keys()), t => instr[t] && instr[t].color, Object.values(instr).map(i => i.color));

    // Zmiana dzienna całego tickera (wszystkie cykle):
    // wartość teraz − wartość na wczorajszym zamknięciu − dzisiejsze zakupy + dzisiejsze sprzedaże
    const dailyOf = (p, q, price, priceSource) => {
      const prevClose = q && MM.fmt.isNum(q.previousClose) ? q.previousClose : null;
      if (prevClose === null || priceSource === 'none' || !MM.fmt.isNum(price)) return { daily: null, dailyBase: null };
      const startQty = p.startQty === null ? p.cur.qty : p.startQty;
      const startValue = startQty * prevClose;
      const daily = p.cur.qty * price - startValue - p.dayBuyCost + p.daySellProceeds;
      return { daily, dailyBase: startValue + p.dayBuyCost };
    };

    const positions = [];
    const closed = [];

    map.forEach(p => {
      const meta = instr[p.ticker];
      const assetClass = meta ? meta.assetClass : (p.txAssetClass || 'STOCK');
      const isCrypto = assetClass === 'CRYPTO';
      const T = (k, v) => (MM.i18n ? MM.i18n.t(k, v) : k);
      const category = (meta && meta.category) || (isCrypto ? T('cryptoCategory') : T('uncategorized'));
      const name = meta ? meta.name : p.ticker;
      const color = tickerColors[p.ticker];
      const symbol = symbolFor(p.ticker, p.txAssetClass);
      const q = quotes[symbol] || null;

      p.cycles.forEach((c, idx) => {
        closed.push({
          ticker: p.ticker,
          cycle: idx + 1,
          cycleCount: p.cycles.length,
          name, category, assetClass, isCrypto, color,
          cost: c.totalBoughtCost,
          proceeds: c.totalSoldProceeds,
          pnl: c.realized + c.dividends,
          realized: c.realized,
          dividends: c.dividends, dividendsTax: c.dividendsTax,
          txs: c.txs,
          pnlPct: c.peakCost > 0 ? ((c.realized + c.dividends) / c.peakCost) * 100 : null,
          peakCost: c.peakCost,
          xirr: xirr(c.flows),
          totalBoughtQty: c.totalBoughtQty,
          totalSoldQty: c.totalSoldQty,
          avgBuyPrice: c.totalBoughtQty > 0 ? c.totalBoughtCost / c.totalBoughtQty : null,
          avgSellPrice: c.totalSoldQty > 0 ? c.totalSoldProceeds / c.totalSoldQty : null,
          buys: c.buys, sells: c.sells,
          fees: c.fees, feesBtc: c.feesBtc,
          firstDate: c.firstDate, lastDate: c.lastDate,
          daily: null, dailyBase: null
        });
      });

      const c = p.cur;
      if (c.qty <= EPS) {
        // Ticker całkowicie zamknięty — jeśli zamknięto go dziś, dzisiejszy wynik
        // przypisujemy ostatniemu cyklowi (żeby nie zniknął z „Dziś”).
        if (p.dayTrades > 0 && q) {
          const price = MM.fmt.isNum(q.regular) ? q.regular : null;
          const d = dailyOf(p, q, price, price === null ? 'none' : 'regular');
          const last = closed[closed.length - 1];
          if (last && last.ticker === p.ticker) { last.daily = d.daily; last.dailyBase = d.dailyBase; }
        }
        return;
      }

      if (!meta) {
        warnings.push({ level: 'info', code: 'NO_INSTRUMENT', where: 'Instruments', params: { ticker: p.ticker } });
      }
      const avgCost = c.cost / c.qty;

      let price = null, priceSource = 'none', priceTime = null;
      if (q && MM.fmt.isNum(q.regular)) {
        price = q.regular;
        priceSource = q.source === 'googlefinance' ? 'delayed' : 'regular';
        priceTime = q.regularTime;
      }
      const ext = extendedOf(q);
      if (ext && MM.fmt.isNum(q.regular)) ext.changePct = (ext.price / q.regular - 1) * 100;
      if (usePrePost && ext) { price = ext.price; priceSource = ext.type; priceTime = ext.time; }

      if (price === null) {
        price = avgCost;
        priceSource = 'none';
        warnings.push({ level: 'warn', code: 'NO_QUOTE_AVG', where: p.ticker, params: { symbol } });
      }

      // Nieaktualny kurs: data pokazywana, gdy kurs jest wyraźnie starszy niż zwykła przerwa giełdy
      let staleDate = null;
      if (priceTime && priceSource !== 'none') {
        const ageH = (Date.now() / 1000 - priceTime) / 3600;
        if (ageH > (isCrypto ? 6 : 96)) staleDate = new Date(priceTime * 1000).toISOString().slice(0, 10);
      }

      const value = c.qty * price;
      const unrealizedPnl = value - c.cost;
      const unrealizedPct = c.cost > 0 ? (unrealizedPnl / c.cost) * 100 : null;
      const hasPartialSales = c.sells > 0 && c.totalSoldQty > EPS;
      const totalPnl = unrealizedPnl + c.realized + c.dividends;
      const totalCost = c.totalBoughtCost > 0 ? c.totalBoughtCost : c.cost;
      const peakCost = c.peakCost > 0 ? c.peakCost : c.cost;
      const totalPnlPct = peakCost > 0 ? (totalPnl / peakCost) * 100 : null;
      const todayIso = new Date().toISOString().slice(0, 10);
      const xirrPct = xirr(c.flows.concat([{ date: todayIso, amount: value }]));

      const prevClose = q && MM.fmt.isNum(q.previousClose) ? q.previousClose : null;
      const { daily, dailyBase } = dailyOf(p, q, price, priceSource);
      // Procent dzienny = ruch samego kursu (niezależny od Twoich transakcji)
      const dailyPct = prevClose && priceSource !== 'none' ? (price / prevClose - 1) * 100 : null;

      positions.push({
        ticker: p.ticker,
        name, category, assetClass, isCrypto, symbol, color,
        quantity: c.qty,
        avgCost,
        cost: c.cost,
        totalCost,
        price, priceSource, priceTime, staleDate,
        regularPrice: q ? q.regular : null,
        native: q && q.originalCurrency && MM.fmt.isNum(q.nativeRegular) ? { cur: q.originalCurrency, price: q.nativeRegular } : null,   // cena w walucie notowania (np. PLN)
        previousClose: prevClose,
        extended: ext,
        earnings: parseEarnings(earningsMap[symbol] || earningsMap[p.ticker]),
        marketState: q ? q.marketState : null,
        change24h: !!(q && q.change24h),
        value,
        unrealizedPnl, unrealizedPct,
        realized: c.realized,
        dividends: c.dividends, dividendsTax: c.dividendsTax,
        txs: c.txs,
        note: (c.txs.slice().reverse().find(x => x.note && String(x.note).trim()) || {}).note || null,
        maxPct: meta && MM.fmt.isNum(meta.maxPct) ? meta.maxPct : null,
        hasPartialSales,
        totalSoldQty: c.totalSoldQty,
        totalSoldProceeds: c.totalSoldProceeds,
        peakCost, xirr: xirrPct,
        pnl: totalPnl,
        pnlPct: totalPnlPct,
        daily, dailyBase, dailyPct,
        buys: c.buys, sells: c.sells,
        fees: c.fees, feesBtc: c.feesBtc,
        firstDate: c.firstDate, lastDate: c.lastDate,
        priorCycles: {
          count: p.cycles.length,
          pnl: p.cycles.reduce((s, x) => s + x.realized + x.dividends, 0)
        }
      });
    });

    // Udział pozycji w portfelu (otwarte pozycje, bez gotówki) i przekroczenie limitu „Max %”
    // Akcje i ETF są liczone względem innych akcji/ETF (bez krypto), krypto — względem wszystkich pozycji.
    const posTotal = positions.reduce((s, p) => s + p.value, 0);
    const stockTotal = positions.reduce((s, p) => s + (p.isCrypto ? 0 : p.value), 0);
    positions.forEach(p => {
      const basis = p.isCrypto ? posTotal : stockTotal;
      p.share = basis > 0 ? (p.value / basis) * 100 : null;
      p.shareBasis = p.isCrypto ? 'all' : 'stocks';
      p.shareAll = posTotal > 0 ? (p.value / posTotal) * 100 : null;
      p.hasCryptoInPortfolio = posTotal - stockTotal > 0;
      p.overMax = p.maxPct !== null && p.share !== null && p.share > p.maxPct + 1e-9;
    });
    positions.sort((a, b) => b.value - a.value);
    closed.sort((a, b) => String(b.lastDate || '').localeCompare(String(a.lastDate || '')) || b.pnl - a.pnl);

    // --- 3. Gotówka ---
    const cashEntries = [];
    let cashValue = 0;
    (payload.cash || []).forEach(c => {
      const cur = (c.currency || base).toUpperCase();
      let amount = c.amount;
      if (cur !== base) {
        // Kurs z backendu: ile USD za 1 jednostkę waluty (waluta bazowa to USD)
        const rate = base === 'USD' && payload.cashRates ? payload.cashRates[cur] : null;
        if (!MM.fmt.isNum(rate) || rate <= 0) {
          warnings.push({ level: 'info', code: 'CASH_SKIPPED', where: 'Cash', params: { cur, base } });
          return;
        }
        amount = c.amount * rate;
      }
      cashEntries.push(amount === c.amount ? c : Object.assign({}, c, { amount, originalAmount: c.amount, originalCurrency: cur }));
      cashValue += amount;
    });

    // --- 4. Watchlist ---
    const openTickers = new Set(positions.map(p => p.ticker));
    const watchlist = (payload.watchlist || []).map(w => {
      const meta = instr[w.ticker] || null;
      const isCrypto = w.ticker.includes('-USD') || (meta ? meta.assetClass === 'CRYPTO' : false);
      const symbol = (payload.symbols && payload.symbols[w.ticker]) || (w.ticker.includes('-') ? w.ticker : ((meta && meta.symbol) || (isCrypto ? `${w.ticker}-USD` : w.ticker)));
      const q = quotes[symbol] || quotes[w.ticker] || null;

      let price = null, priceSource = 'none';
      if (q && MM.fmt.isNum(q.regular)) {
        price = q.regular;
        priceSource = q.source === 'googlefinance' ? 'delayed' : 'regular';
      }
      const ext = extendedOf(q);
      if (ext && MM.fmt.isNum(q.regular)) ext.changePct = (ext.price / q.regular - 1) * 100;
      if (usePrePost && ext) { price = ext.price; priceSource = ext.type; }

      const prevClose = q && MM.fmt.isNum(q.previousClose) ? q.previousClose : null;
      const dailyPct = price !== null && prevClose ? (price / prevClose - 1) * 100 : null;

      const buyTarget = MM.fmt.isNum(w.buyTarget) ? w.buyTarget : null;
      const sellTarget = MM.fmt.isNum(w.sellTarget) ? w.sellTarget : null;
      const buyHit = price !== null && buyTarget !== null && price <= buyTarget;
      const sellHit = price !== null && sellTarget !== null && price >= sellTarget;
      const buyDistUsd = price !== null && buyTarget !== null ? buyTarget - price : null;
      const buyDistPct = price !== null && buyTarget !== null && price > 0 ? ((buyTarget - price) / price) * 100 : null;
      const sellDistUsd = price !== null && sellTarget !== null ? sellTarget - price : null;
      const sellDistPct = price !== null && sellTarget !== null && price > 0 ? ((sellTarget - price) / price) * 100 : null;

      // Aktywny najbliższy cel (do sortowania i wyświetlania dystansu)
      let primarySide = null, primaryTarget = null, primaryDistPct = null, primaryDistUsd = null;
      if (buyHit) {
        primarySide = 'buy'; primaryTarget = buyTarget; primaryDistPct = buyDistPct; primaryDistUsd = buyDistUsd;
      } else if (sellHit) {
        primarySide = 'sell'; primaryTarget = sellTarget; primaryDistPct = sellDistPct; primaryDistUsd = sellDistUsd;
      } else if (buyTarget !== null && sellTarget !== null && buyDistPct !== null && sellDistPct !== null) {
        if (Math.abs(buyDistPct) <= Math.abs(sellDistPct)) {
          primarySide = 'buy'; primaryTarget = buyTarget; primaryDistPct = buyDistPct; primaryDistUsd = buyDistUsd;
        } else {
          primarySide = 'sell'; primaryTarget = sellTarget; primaryDistPct = sellDistPct; primaryDistUsd = sellDistUsd;
        }
      } else if (buyTarget !== null) {
        primarySide = 'buy'; primaryTarget = buyTarget; primaryDistPct = buyDistPct; primaryDistUsd = buyDistUsd;
      } else if (sellTarget !== null) {
        primarySide = 'sell'; primaryTarget = sellTarget; primaryDistPct = sellDistPct; primaryDistUsd = sellDistUsd;
      }

      let status = 'watching'; // 'buy-hit' | 'sell-hit' | 'near' | 'watching'
      let rank = 2;
      if (buyHit) { status = 'buy-hit'; rank = 0; }
      else if (sellHit) { status = 'sell-hit'; rank = 0; }
      else if (primaryDistPct !== null && Math.abs(primaryDistPct) <= 5) { status = 'near'; rank = 1; }

      const T = (k, v) => (MM.i18n ? MM.i18n.t(k, v) : k);
      return {
        id: 'WATCH:' + w.ticker,
        ticker: w.ticker,
        name: w.name || (meta && meta.name) || w.ticker,
        category: w.category || (meta && meta.category) || (isCrypto ? T('cryptoCategory') : null),
        isCrypto, symbol,
        inPortfolio: openTickers.has(w.ticker),
        price, priceSource,
        regularPrice: q ? q.regular : null,
        previousClose: prevClose,
        extended: ext,
        dailyPct,
        buyTarget, sellTarget, buyHit, sellHit,
        buyDistUsd, buyDistPct, sellDistUsd, sellDistPct,
        primarySide, primaryTarget, primaryDistPct, primaryDistUsd,
        status, rank,
        note: w.note || '',
        earnings: !isCrypto ? parseEarnings(earningsMap[symbol] || earningsMap[w.ticker]) : null
      };
    });
    const watchlistHits = watchlist.filter(w => w.rank === 0).length;
    const watchlistAnyExtended = watchlist.some(w => w.extended);

    // --- 5. Sumy ---
    const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
    const stocks = positions.filter(p => !p.isCrypto);
    const crypto = positions.filter(p => p.isCrypto);
    const closedCrypto = closed.filter(c => c.isCrypto);

    // --- 6. Stan rynku / czas kursów ---
    const stockQuotes = stocks.map(p => quotes[p.symbol]).filter(Boolean);
    const allQuotes = Object.values(quotes);
    const fetchedAt = allQuotes.reduce((m, q) => Math.max(m, q.fetchedAt || 0), 0) || null;
    const marketState = stockQuotes.length ? stockQuotes[0].marketState : (allQuotes[0] ? allQuotes[0].marketState : null);
    const anyExtended = positions.some(p => p.extended);

    return {
      base,
      portfolioName: (payload.portfolio && payload.portfolio.name) || MM.i18n.t('myPortfolio'),
      positions, closed, watchlist, watchlistHits, watchlistAnyExtended,
      cash: { value: cashValue, entries: cashEntries, color: CASH_COLOR },
      catColors, catMax, dividendEvents,
      categoryColor: name => catColors[name] || PALETTE[hashStr(String(name)) % PALETTE.length],
      totals: {
        stocksValue: sum(stocks, p => p.value),
        cryptoValue: sum(crypto, p => p.value),
        cashValue,
        investedCost: sum(positions, p => p.cost),
        openTotalCost: sum(positions, p => p.totalCost),
        openPnl: sum(positions, p => p.pnl),
        openUnrealizedPnl: sum(positions, p => p.unrealizedPnl),
        openPartialRealized: sum(positions, p => p.realized),
        closedCost: sum(closed, c => c.cost),
        closedProceeds: sum(closed, c => c.proceeds),
        closedPnl: sum(closed, c => c.pnl),
        realized: realizedTotal,
        daily: positions.some(p => p.daily !== null) || closed.some(c => c.daily !== null)
          ? sum(positions, p => p.daily) + sum(closed, c => c.daily)
          : null
      },
      hasCrypto: crypto.length > 0 || closedCrypto.length > 0,
      hasStocks: stocks.length > 0,
      hasClosed: closed.length > 0,
      anyExtended,
      market: { state: marketState, fetchedAt, source: allQuotes[0] ? allQuotes[0].source : null },
      warnings,
      generatedAt: payload.generatedAt
    };
  }

  function sortItems(items, sort) {
    const loc = (MM.i18n && MM.i18n.getLang()) || 'en';
    const by = {
      value: (a, b) => b.value - a.value,
      pnlPct: (a, b) => (b.pnlPct ?? -Infinity) - (a.pnlPct ?? -Infinity),
      dailyPct: (a, b) => (b.dailyPct ?? -Infinity) - (a.dailyPct ?? -Infinity),
      name: (a, b) => a.label.localeCompare(b.label, loc)
    }[sort] || ((a, b) => b.value - a.value);
    return items.sort(by);
  }

  function sortClosedItems(items, sort) {
    const loc = (MM.i18n && MM.i18n.getLang()) || 'en';
    const by = {
      pnlPct: (a, b) => (b.pnlPct ?? -Infinity) - (a.pnlPct ?? -Infinity),
      name: (a, b) => a.label.localeCompare(b.label, loc),
      value: (a, b) => (b.pnl - a.pnl) || (b.cost - a.cost),
      dailyPct: (a, b) => (b.pnl - a.pnl) || (b.cost - a.cost)
    }[sort] || ((a, b) => b.pnl - a.pnl);
    return items.sort(by);
  }

  /** Krótki okres cyklu, np. „Jan–Feb 2025” albo „Nov 2025 – Feb 2026” */
  function periodLabel(c) {
    const f = MM.fmt;
    const a = c.firstDate && f.monthYear ? f.monthYear(c.firstDate) : null;
    const b = c.lastDate && f.monthYear ? f.monthYear(c.lastDate) : null;
    if (!a && !b) return '';
    if (!a || !b || a === b) return a || b;
    if (c.firstDate.slice(0, 4) === c.lastDate.slice(0, 4)) {
      return `${f.monthShort(c.firstDate)}–${f.monthShort(c.lastDate)} ${c.lastDate.slice(0, 4)}`;
    }
    return `${a} – ${b}`;
  }

  function view(result, st) {
    const scope = st.scope || 'open'; // 'open' | 'all' | 'closed'
    const pos = result.positions.filter(p => st.includeCrypto || !p.isCrypto);
    const closedPos = result.closed.filter(c => st.includeCrypto || !c.isCrypto);

    // --- Otwarte elementy (wykres + lista otwartych) ---
    let items;
    if (st.mode === 'stocks') {
      items = pos.map(p => ({
        kind: 'position', id: p.ticker, label: p.ticker, subtitle: p.name, color: p.color,
        value: p.value, cost: p.cost, totalCost: p.totalCost, peakCost: p.peakCost,
        unrealizedPnl: p.unrealizedPnl, realized: p.realized, hasPartialSales: p.hasPartialSales,
        pnl: p.pnl, pnlPct: p.pnlPct, daily: p.daily, dailyPct: p.dailyPct,
        position: p
      }));
    } else {
      const groups = new Map();
      pos.forEach(p => {
        let g = groups.get(p.category);
        if (!g) {
          g = {
            kind: 'category', id: 'CAT:' + p.category, label: p.category,
            color: result.categoryColor(p.category),
            value: 0, cost: 0, totalCost: 0, peakCost: 0, unrealizedPnl: 0, realized: 0, dividends: 0,
            hasPartialSales: false, pnl: 0, daily: 0, dailyBase: 0, hasDaily: false, positions: []
          };
          groups.set(p.category, g);
        }
        g.value += p.value; g.cost += p.cost; g.totalCost += p.totalCost; g.peakCost += p.peakCost;
        g.unrealizedPnl += p.unrealizedPnl; g.realized += p.realized; g.dividends += p.dividends;
        if (p.hasPartialSales) g.hasPartialSales = true;
        g.pnl += p.pnl;
        if (p.daily !== null) { g.daily += p.daily; g.dailyBase += p.dailyBase || 0; g.hasDaily = true; }
        g.positions.push(p);
      });
      items = Array.from(groups.values()).map(g => {
        // Limit „Max %” kategorii (opcjonalny): udział = suma udziałów wszystkich otwartych pozycji kategorii
        const maxPct = MM.fmt.isNum((result.catMax || {})[g.label]) ? result.catMax[g.label] : null;
        const share = maxPct === null ? null : result.positions.filter(p => p.category === g.label).reduce((s, p) => s + (p.share || 0), 0);
        return { ...g, maxPct, share, overMax: maxPct !== null && share > maxPct + 1e-9 };
      }).map(g => ({
        ...g,
        subtitle: g.positions.map(p => p.ticker).join(', '),
        pnlPct: g.peakCost > 0 ? (g.pnl / g.peakCost) * 100 : null,
        daily: g.hasDaily ? g.daily : null,
        dailyPct: g.hasDaily && g.dailyBase > 0 ? (g.daily / g.dailyBase) * 100 : null
      }));
    }

    sortItems(items, st.sort);

    const T = (k, v) => (MM.i18n ? MM.i18n.t(k, v) : k);

    if (st.includeCash && result.cash.value > 0) {
      items.push({
        kind: 'cash', id: 'CASH', label: T('cashLabel'), color: result.cash.color,
        subtitle: result.cash.entries.map(e => e.label).filter(Boolean).join(', ') || T('cashDefaultSubtitle'),
        value: result.cash.value, cost: null, totalCost: null,
        pnl: null, pnlPct: null, daily: null, dailyPct: null,
        entries: result.cash.entries
      });
    }

    const total = items.reduce((s, i) => s + i.value, 0);
    items.forEach(i => { i.sharePct = total > 0 ? (i.value / total) * 100 : 0; });

    // --- Całkowicie zamknięte elementy ---
    let closedItems;
    if (st.mode === 'stocks') {
      closedItems = closedPos.map(c => ({
        kind: 'closed-position', id: `CLOSED:${c.ticker}:${c.cycle}`, label: c.ticker,
        subtitle: periodLabel(c) ? `${periodLabel(c)} · ${c.name}` : c.name, color: c.color,
        value: null, sharePct: null,
        cost: c.cost, peakCost: c.peakCost, proceeds: c.proceeds, pnl: c.pnl, pnlPct: c.pnlPct,
        daily: null, dailyPct: null,
        closed: c
      }));
    } else {
      const cGroups = new Map();
      closedPos.forEach(c => {
        let g = cGroups.get(c.category);
        if (!g) {
          g = {
            kind: 'closed-category', id: 'CLOSED_CAT:' + c.category, label: c.category,
            color: result.categoryColor(c.category),
            value: null, sharePct: null,
            cost: 0, peakCost: 0, proceeds: 0, pnl: 0, daily: null, dailyPct: null,
            positions: []
          };
          cGroups.set(c.category, g);
        }
        g.cost += c.cost; g.peakCost += c.peakCost; g.proceeds += c.proceeds; g.pnl += c.pnl;
        g.positions.push(c);
      });
      closedItems = Array.from(cGroups.values()).map(g => ({
        ...g,
        subtitle: g.positions.map(c => c.ticker).join(', '),
        pnlPct: g.peakCost > 0 ? (g.pnl / g.peakCost) * 100 : null
      }));
    }
    sortClosedItems(closedItems, st.sort);

    // --- Podsumowania ---
    const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
    const openValue = sum(pos, p => p.value);
    const openCost = sum(pos, p => p.cost);
    const openTotalCost = sum(pos, p => p.totalCost);
    const openUnrealizedPnl = sum(pos, p => p.unrealizedPnl);
    const openPartialRealized = sum(pos, p => p.realized);
    const openDividends = sum(pos, p => p.dividends);
    const openPnl = openUnrealizedPnl + openPartialRealized + openDividends;
    const openPeak = sum(pos, p => p.peakCost);
    const openPnlPct = openPeak > 0 ? (openPnl / openPeak) * 100 : null;

    const closedCost = sum(closedPos, c => c.cost);
    const closedProceeds = sum(closedPos, c => c.proceeds);
    const closedPnl = sum(closedPos, c => c.pnl);
    const closedPeak = sum(closedPos, c => c.peakCost);
    const closedPnlPct = closedPeak > 0 ? (closedPnl / closedPeak) * 100 : null;
    const closedWins = closedPos.filter(c => c.pnl > 0.005).length;
    const closedLosses = closedPos.filter(c => c.pnl < -0.005).length;

    const allCost = openTotalCost + closedCost;
    const allPnl = openPnl + closedPnl;
    const allPeak = openPeak + closedPeak;
    const allPnlPct = allPeak > 0 ? (allPnl / allPeak) * 100 : null;

    // Dziś: otwarte pozycje + pozycje zamknięte dzisiaj
    const dailyItems = pos.filter(p => p.daily !== null).concat(closedPos.filter(c => c.daily !== null));
    const daily = dailyItems.length ? sum(dailyItems, x => x.daily) : null;
    const dailyBase = sum(dailyItems, x => x.dailyBase);
    const dailyPct = daily !== null && dailyBase > 0 ? (daily / dailyBase) * 100 : null;

    let eyebrow = result.hasStocks ? T('eyebrowStocks') : T('eyebrowAssets');
    if (st.includeCrypto && pos.some(p => p.isCrypto) && pos.some(p => !p.isCrypto)) eyebrow = T('eyebrowStocksCrypto');
    if (st.includeCash && result.cash.value > 0) eyebrow = T('eyebrowFull');
    if (scope === 'all') eyebrow = st.includeCash && result.cash.value > 0 ? T('eyebrowFullAll') : T('eyebrowPortfolioAll');

    const selectableItems = scope === 'closed'
      ? closedItems
      : (scope === 'all' ? items.concat(closedItems) : items);

    return {
      scope, items, closedItems, selectableItems, total, eyebrow,
      summary: {
        value: openValue,
        cost: openCost,
        openTotalCost,
        openUnrealizedPnl,
        openPartialRealized, openDividends,
        hasPartialSales: pos.some(p => p.hasPartialSales),
        pnl: openPnl,
        pnlPct: openPnlPct,
        closedCost, closedProceeds, closedPnl, closedPnlPct,
        closedCount: closedPos.length, closedWins, closedLosses,
        allCost, allPeak, allPnl, allPnlPct,
        daily, dailyPct
      }
    };
  }

  function sortWatchlist(list, sort) {
    const loc = (MM.i18n && MM.i18n.getLang()) || 'en';
    const dist = w => (w.rank === 0 ? -1000 : (w.primaryDistPct !== null ? Math.abs(w.primaryDistPct) : 1e9));
    const by = {
      status: (a, b) => (a.rank - b.rank) || (dist(a) - dist(b)) || a.ticker.localeCompare(b.ticker, loc),
      distance: (a, b) => (dist(a) - dist(b)) || a.ticker.localeCompare(b.ticker, loc),
      dailyPct: (a, b) => (b.dailyPct ?? -Infinity) - (a.dailyPct ?? -Infinity),
      name: (a, b) => a.ticker.localeCompare(b.ticker, loc)
    }[sort] || ((a, b) => (a.rank - b.rank) || (dist(a) - dist(b)));
    return list.slice().sort(by);
  }

  MM.engine = { xirr, compute, view, sortWatchlist, periodLabel, sessionDateOf, assignColors, PALETTE };
})(window.MM = window.MM || {});
