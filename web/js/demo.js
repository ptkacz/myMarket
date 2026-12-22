/* myMarket — dane demonstracyjne (ten sam format co odpowiedź API v1) */
(function (MM) {
  'use strict';

  function payload() {
    const now = Math.floor(Date.now() / 1000);
    const closeTs = now - 3600 * 20;
    const q = (regular, previousClose, post) => ({
      symbol: null, currency: 'USD', regular, regularTime: closeTs, previousClose,
      pre: null, preTime: null, post: post ?? null, postTime: post ? closeTs + 3 * 3600 : null,
      marketState: 'CLOSED', source: 'demo', fetchedAt: now
    });

    // przykładowy, deterministyczny kurs USD/PLN zależny od daty (tylko demo)
    const demoFx = iso => +(3.7 + 0.25 * Math.sin(Date.parse(iso) / 86400000 / 55)).toFixed(4);
    const tx = (source, row, assetClass, tradeDate, type, ticker, quantity, price, note = '', fee = 0) => ({
      source, row, assetClass, tradeDate, settleDate: tradeDate, type, ticker, quantity, price,
      currency: 'USD', fee, fxPln: demoFx(tradeDate), note
    });

    const addDays = n => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    return {
      apiVersion: 1,
      appVersion: 'demo',
      generatedAt: new Date().toISOString(),
      portfolio: { name: (MM.i18n && MM.i18n.t('demoPortfolioName')) || 'Demo portfolio', baseCurrency: 'USD' },
      instruments: [
        { ticker: 'META', name: 'Meta Platforms, Inc.', category: 'Platformy / Reklama AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#2563EB', active: true },
        { ticker: 'NVDA', name: 'NVIDIA Corporation', category: 'Półprzewodniki i sprzęt AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#10B981', maxPct: 15, active: true },
        { ticker: 'AVGO', name: 'Broadcom Inc.', category: 'Półprzewodniki i sprzęt AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#E11D48', active: true },
        { ticker: 'ORCL', name: 'Oracle Corporation', category: 'Chmura / Infrastruktura AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#F97316', active: true },
        { ticker: 'MKSI', name: 'MKS Inc.', category: 'Półprzewodniki i sprzęt AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#7C3AED', active: true },
        { ticker: 'NOW', name: 'ServiceNow, Inc.', category: 'Oprogramowanie / SaaS AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#06B6D4', active: true },
        { ticker: 'BTC', name: 'Bitcoin', category: 'Kryptowaluty', assetClass: 'CRYPTO', symbol: 'BTC-USD', currency: 'USD', color: '#F7931A', active: true },
        { ticker: 'AAPL', name: 'Apple Inc.', category: 'Platformy / Reklama AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#4F46E5', active: true },
        { ticker: 'INTC', name: 'Intel Corporation', category: 'Półprzewodniki i sprzęt AI', assetClass: 'STOCK', symbol: null, currency: 'USD', color: '#0EA5E9', active: true }
      ],
      transactions: [
        tx('Akcje', 14, 'STOCK', '2025-05-12', 'BUY', 'META', 4, 590.00),
        tx('Akcje', 15, 'STOCK', '2025-08-04', 'SELL', 'META', 4, 690.00, 'zamknięcie pierwszego cyklu'),
        tx('Akcje', 2, 'STOCK', '2026-02-10', 'BUY', 'META', 7, 549.95),
        tx('Akcje', 3, 'STOCK', '2026-09-12', 'SELL', 'META', 2, 590.00, 'częściowa realizacja zysku'),
        tx('Akcje', 16, 'STOCK', '2026-06-26', 'DIVIDEND', 'META', 7, 0.525, 'dywidenda, 15% podatku u źródła', 0.55),
        tx('Akcje', 4, 'STOCK', '2026-03-04', 'BUY', 'NVDA', 10, 180.10),
        tx('Akcje', 5, 'STOCK', '2026-05-20', 'BUY', 'NVDA', 5, 189.55),
        tx('Akcje', 6, 'STOCK', '2026-04-15', 'BUY', 'AVGO', 6, 324.47),
        tx('Akcje', 7, 'STOCK', '2026-06-02', 'BUY', 'ORCL', 15, 127.44),
        tx('Akcje', 8, 'STOCK', '2026-07-08', 'BUY', 'MKSI', 5, 212.00),
        tx('Akcje', 9, 'STOCK', '2026-08-19', 'BUY', 'NOW', 10, 92.60, 'po splicie'),
        tx('Akcje', 10, 'STOCK', '2026-01-20', 'BUY', 'AAPL', 10, 210.00),
        tx('Akcje', 11, 'STOCK', '2026-07-15', 'SELL', 'AAPL', 10, 248.50, 'zamknięcie pozycji'),
        tx('Akcje', 12, 'STOCK', '2026-02-05', 'BUY', 'INTC', 30, 26.00),
        tx('Akcje', 13, 'STOCK', '2026-06-18', 'SELL', 'INTC', 30, 22.50, 'stop loss'),
        tx('Krypto', 2, 'CRYPTO', '2026-01-15', 'BUY', 'BTC', 0.01, 95000)
      ],
      usdPln: { rate: 3.68, date: addDays(0) },
      cash: [{ currency: 'USD', amount: 1180, label: 'Wolne środki u brokera' }],
      categories: [
        { name: 'Półprzewodniki i sprzęt AI', color: '#10B981', maxPct: 40 },
        { name: 'Platformy / Reklama AI', color: '#2563EB' },
        { name: 'Chmura / Infrastruktura AI', color: '#F97316' },
        { name: 'Oprogramowanie / SaaS AI', color: '#06B6D4' },
        { name: 'Kryptowaluty', color: '#F7931A' }
      ],
      quotes: {
        META: q(596.22, 589.40, 598.10),
        NVDA: q(145.98, 148.20, 145.10),
        AVGO: q(346.65, 341.00, 347.90),
        ORCL: q(110.57, 112.30),
        MKSI: q(205.08, 203.90),
        NOW: q(88.87, 89.50, 89.20),
        'BTC-USD': Object.assign(q(91250, 89900), { marketState: 'OPEN_24H', regularTime: now - 120 })
      },
      earnings: {
        META: { date: addDays(66), estimate: true, source: 'demo' },
        NVDA: { date: addDays(95), estimate: true, source: 'demo' },
        AVGO: { date: addDays(11), estimate: false, source: 'demo' },
        ORCL: { date: addDays(16), estimate: false, source: 'demo' },
        NOW: { date: addDays(64), estimate: true, source: 'demo' }
      },
      warnings: []
    };
  }

  /** Sztuczna historia cen do trybu demo: deterministyczny „spacer losowy” liczony wstecz od ceny bieżącej. */
  function history(symbols, from, endPrices, anchors) {
    const series = {};
    const today = Math.floor(Date.now() / 86400000);
    const start = Math.floor(Date.parse(from + 'T00:00:00Z') / 86400000) - 7;
    symbols.forEach(sym => {
      let seed = 0;
      for (let i = 0; i < sym.length; i++) seed = (seed * 31 + sym.charCodeAt(i)) >>> 0;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const days = [];
      for (let d = today; d >= start; d--) {
        const wd = new Date(d * 86400000).getUTCDay();
        if (sym.endsWith('-USD') || (wd !== 0 && wd !== 6)) days.push(d);
      }
      const drift = sym === 'SPY' ? 0.0004 : 0.0003;
      const vol = sym === 'SPY' ? 0.006 : (sym.endsWith('-USD') ? 0.014 : 0.008);
      let price = endPrices[sym] || (sym === 'SPY' ? 620 : 100);
      const c = [], dd = [];
      const an = anchors && anchors[sym] && anchors[sym].length
        ? anchors[sym].map(([iso, px]) => [Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000), px]).sort((x, y) => x[0] - y[0]) : null;
      days.forEach(d => {
        if (an) {
          // pozycje z transakcjami: cena „przechodzi” przez ceny transakcji (interpolacja + drobny szum)
          let px;
          if (d <= an[0][0]) px = an[0][1];
          else if (d >= an[an.length - 1][0]) px = an[an.length - 1][1];
          else { let i = 0; while (an[i + 1][0] < d) i++; const [d0, p0] = an[i], [d1, p1] = an[i + 1]; px = p0 + (p1 - p0) * (d - d0) / (d1 - d0); }
          c.push(+(px * (1 + (rnd() - 0.5) * 0.012)).toFixed(2)); dd.push(d);
        } else { c.push(+price.toFixed(2)); dd.push(d); price = price / (1 + drift + (rnd() - 0.5) * 2 * vol); }
      });
      series[sym] = { d: dd.reverse(), c: c.reverse(), a: c.slice() };
    });
    return { series, missing: [] };
  }

  MM.demo = { payload, history };
})(window.MM = window.MM || {});
