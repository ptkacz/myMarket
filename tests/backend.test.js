import { describe, it, expect } from 'vitest';
import { loadGas, FakeSheet, yahooChart } from './gas.js';

const NOW = 1766000000; // 2025-12-17 ~19:33 UTC

describe('liczby z komórek (num_)', () => {
  const { fn } = loadGas();
  it.each([
    [12.5, 12.5], ['12,5', 12.5], ['12.5', 12.5], ['1 234,56', 1234.56], ['1\u00A0234,56', 1234.56],
    ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1.234.567', 1234567], ['1,234,567', 1234567],
    ['-5,25', -5.25], ['$ 100', 100], ['abc', null], ['', null], [null, null]
  ])('%j → %j', (input, expected) => expect(fn.num_(input)).toBe(expected));
});

describe('daty z komórek (parseDate_)', () => {
  const { fn } = loadGas();
  const iso = v => fn.parseDate_(v, 'Europe/Warsaw');
  it('rozpoznaje popularne formaty tekstowe', () => {
    expect(iso('2026-01-15').iso).toBe('2026-01-15');
    expect(iso('2026-1-5').iso).toBe('2026-01-05');
    expect(iso('15.01.2026').iso).toBe('2026-01-15');
    expect(iso('15/01/2026').iso).toBe('2026-01-15');
    expect(iso('15-01-2026').iso).toBe('2026-01-15');
    expect(iso('5.1.26').iso).toBe('2026-01-05');
    expect(iso('2026-01-15 10:30:00').iso).toBe('2026-01-15');
  });
  it('obsługuje obiekt Date i numer seryjny arkusza', () => {
    expect(iso(new Date('2026-03-09T12:00:00Z')).iso).toBe('2026-03-09');
    expect(iso(46037).iso).toBe('2026-01-15');
  });
  it('puste → empty, nierozpoznane → invalid (nie zgadujemy)', () => {
    expect(iso('')).toMatchObject({ empty: true, invalid: false });
    expect(iso('wczoraj')).toMatchObject({ invalid: true });
    expect(iso('31.02.2026')).toMatchObject({ invalid: true });
    expect(iso('2026-13-01')).toMatchObject({ invalid: true });
  });
});

describe('jeden wybór symbolu', () => {
  const { fn } = loadGas();
  it('Quote Symbol z Instruments wygrywa, nawet gdy ticker ma myślnik', () => {
    expect(fn.resolveSymbol_('BRK-B', { symbol: 'BRK-B' }, false)).toBe('BRK-B');
    expect(fn.resolveSymbol_('BTC', { symbol: 'BTC-EUR' }, true)).toBe('BTC-EUR');
  });
  it('ticker z myślnikiem bez wpisu w Instruments zostaje bez zmian', () => {
    expect(fn.resolveSymbol_('ETH-USD', undefined, true)).toBe('ETH-USD');
  });
  it('krypto → TICKER-USD, reszta → ticker', () => {
    expect(fn.resolveSymbol_('BTC', { symbol: null }, true)).toBe('BTC-USD');
    expect(fn.resolveSymbol_('NVDA', { symbol: null }, false)).toBe('NVDA');
  });
  it('pary walutowe dla gotówki', () => {
    expect(fn.cashPairSymbol_('PLN')).toBe('USDPLN=X');
    expect(fn.cashPairSymbol_('EUR')).toBe('EURUSD=X');
    expect(fn.cashRateToUsd_('PLN', { regular: 4 })).toBeCloseTo(0.25);
    expect(fn.cashRateToUsd_('EUR', { regular: 1.1 })).toBeCloseTo(1.1);
    expect(fn.cashRateToUsd_('PLN', null)).toBe(null);
    expect(fn.gfSymbol_('USDPLN=X')).toBe('CURRENCY:USDPLN');
  });
});

describe('status rynku i cache kursów', () => {
  // pre 09:00–14:30 UTC, regular 14:30–21:00, post 21:00–01:00 (dzień kolejny)
  const base = Math.floor(Date.UTC(2025, 11, 17, 0, 0) / 1000);
  const periods = [base + 9 * 3600, base + 14.5 * 3600, base + 21 * 3600, base + 25 * 3600];
  const q = { periods: { pre: [periods[0], periods[1]], regular: [periods[1], periods[2]], post: [periods[2], periods[3]] }, source: 'yahoo' };

  it('status liczony z godzin sesji w chwili zapytania', () => {
    const { fn } = loadGas();
    expect(fn.marketStateOf_(q, base + 8 * 3600)).toBe('CLOSED');
    expect(fn.marketStateOf_(q, base + 10 * 3600)).toBe('PRE');
    expect(fn.marketStateOf_(q, base + 15 * 3600)).toBe('REGULAR');
    expect(fn.marketStateOf_(q, base + 22 * 3600)).toBe('POST');
    expect(fn.marketStateOf_({ isCrypto: true }, base)).toBe('OPEN_24H');
    expect(fn.marketStateOf_({ source: 'googlefinance' }, base)).toBe('UNKNOWN');
  });

  it('TTL: 60 s gdy rynek aktywny, krótszy gdy pre-market zaraz się otworzy, inaczej 15 min', () => {
    const { fn } = loadGas();
    expect(fn.quoteTtl_(q, base + 15 * 3600)).toBe(60);
    expect(fn.quoteTtl_({ isCrypto: true }, base)).toBe(60);
    expect(fn.quoteTtl_(q, base + 8 * 3600 + 3000)).toBe(600);   // 10 min do pre-marketu
    expect(fn.quoteTtl_(q, base + 8 * 3600 + 3570)).toBe(60);    // < 1 min → minimum 60
    expect(fn.quoteTtl_(q, base + 2 * 3600)).toBe(900);          // dużo czasu do otwarcia
    expect(fn.quoteTtl_(q, base + 26 * 3600)).toBe(900);         // po sesji
  });

  it('status z cache jest przeliczany: kurs zapisany przed otwarciem pokazuje REGULAR po otwarciu', () => {
    const t0 = base + 14.2 * 3600;
    const g = loadGas({
      now: t0,
      fetch: url => url.includes('AAPL') ? yahooChart({ symbol: 'AAPL', price: 200, prev: 198, now: t0, periods }) : null
    });
    let r = g.fn.getQuotes_(['AAPL'], false);
    expect(r.AAPL.marketState).toBe('PRE');
    g.state.now = base + 14.6 * 3600;      // po otwarciu (cache jeszcze ważny, bo TTL był krótki)
    g.state.cache.forEach(e => { e.exp = Infinity; });   // wymuszamy użycie starego wpisu
    const calls = g.state.fetchLog.length;
    r = g.fn.getQuotes_(['AAPL'], false);
    expect(g.state.fetchLog.length).toBe(calls);        // z cache
    expect(r.AAPL.marketState).toBe('REGULAR');         // ale status świeży
  });

  it('zamknięta giełda: akcje z cache, krypto pobierane co 60 s', () => {
    const t0 = base + 3 * 3600;
    const g = loadGas({
      now: t0,
      fetch: url => url.includes('BTC')
        ? yahooChart({ symbol: 'BTC-USD', price: 90000, prev: 89000, crypto: true, now: t0 })
        : yahooChart({ symbol: 'AAPL', price: 200, prev: 198, now: t0, periods })
    });
    g.fn.getQuotes_(['AAPL', 'BTC-USD'], false);
    g.state.now += 120;
    g.state.fetchLog.length = 0;
    g.fn.getQuotes_(['AAPL', 'BTC-USD'], false);
    expect(g.state.fetchLog.some(u => u.includes('BTC'))).toBe(true);
    expect(g.state.fetchLog.some(u => u.includes('AAPL'))).toBe(false);
  });
});

describe('kursy z Yahoo (parseYahooChart_)', () => {
  it('krypto: zmiana z 24 godzin zamiast „od północy”', () => {
    const closes = [[NOW - 90000, 80000], [NOW - 86500, 81000], [NOW - 86300, 82000], [NOW - 3000, 89000]];
    const { fn } = loadGas();
    const q = fn.parseYahooChart_(yahooChart({ symbol: 'BTC-USD', price: 90000, prev: 70000, crypto: true, now: NOW, closes }).body.chart.result[0]);
    expect(q.change24h).toBe(true);
    expect(q.previousClose).toBe(81000);               // ostatnia świeca nie młodsza niż 24 h wstecz
    expect(q.dailyFrom).toBe('2025-12-16');
    expect(q.isCrypto).toBe(true);
  });

  it('akcje: data sesji z kursu i rozpoznanie after-hours', () => {
    const reg = NOW - 7200;
    const closes = [[reg - 300, 200], [reg + 1800, 201.5]];
    const { fn } = loadGas();
    const q = fn.parseYahooChart_(yahooChart({ symbol: 'AAPL', price: 200, prev: 198, now: NOW, regularTime: reg, closes }).body.chart.result[0]);
    expect(q.sessionDate).toBe('2025-12-17');
    expect(q.post).toBe(201.5);
    expect(q.change24h).toBe(false);
    expect(q.previousClose).toBe(198);
  });
});

describe('zmiana dzienna: właściwe poprzednie zamknięcie', () => {
  // Prawdziwy przypadek META z 22.12.2026: pt 712,46 · pn 722,49 · wt 732,04 (range=2d → chartPreviousClose = piątek)
  const META = { symbol: 'META', price: 732.04, prev: 722.49, chartPrev: 712.46, now: NOW };
  const parse = o => loadGas({ now: NOW }).fn.parseYahooChart_(yahooChart(o).body.chart.result[0]);

  it('akcje: poprzednia sesja (previousClose), a nie zamknięcie sprzed początku wykresu', () => {
    const q = parse(META);
    expect(q.previousClose).toBe(722.49);
    expect((q.regular / q.previousClose - 1) * 100).toBeCloseTo(1.32, 2);
  });
  it('akcje: bez pola previousClose używany jest zapas chartPreviousClose', () => {
    expect(parse({ ...META, extra: { previousClose: undefined } }).previousClose).toBe(712.46);
  });
  it('krypto: cena sprzed 24 h niezależnie od obu pól zamknięcia', () => {
    const q = parse({ symbol: 'BTC-USD', price: 47000, prev: 1, chartPrev: 2, crypto: true, now: NOW, closes: [[NOW - 86400, 45000], [NOW - 600, 46900]] });
    expect(q.previousClose).toBe(45000);
    expect(q.change24h).toBe(true);
  });
  it('zapytanie o akcje i krypto nadal obejmuje 2 dni (potrzebne do 24 h)', () => {
    const g = loadGas({ now: NOW, fetch: () => yahooChart({ symbol: 'BTC-USD', price: 1, prev: 1, crypto: true, now: NOW }) });
    g.fn.fetchYahoo_(['BTC-USD']);
    expect(g.state.fetchLog[0]).toContain('range=2d');
  });
});

describe('daty wyników (earnings)', () => {
  const okSession = url => {
    if (url.includes('fc.yahoo.com')) return { code: 200, body: '', headers: { 'Set-Cookie': 'A3=abc; Path=/' } };
    if (url.includes('getcrumb')) return { code: 200, body: 'crumb123' };
    return null;
  };
  const quoteBody = { quoteResponse: { result: [{ symbol: 'NVDA', earningsTimestamp: NOW + 5 * 86400, isEarningsDateEstimate: false }] } };

  it('sukces: daty i brak daty zapamiętane na 6 h', () => {
    const g = loadGas({ fetch: url => okSession(url) || { code: 200, body: quoteBody } });
    const r = g.fn.getEarnings_(['NVDA', 'XYZ'], false);
    expect(r.NVDA.date).toBe('2025-12-22');
    expect(r.XYZ).toBeUndefined();
    expect(g.state.cache.get('e_NVDA').ttl).toBe(21600);
    expect(g.state.cache.get('e_XYZ').ttl).toBe(21600);     // „brak daty” to prawdziwa odpowiedź
    expect(g.state.cache.has('e_fail')).toBe(false);
  });

  it('awaria Yahoo: krótki znacznik (15 min) zamiast „brak daty” na 6 h', () => {
    const g = loadGas({ fetch: () => ({ code: 500, body: '' }) });
    expect(g.fn.getEarnings_(['NVDA'], false)).toEqual({});
    expect(g.state.cache.has('e_NVDA')).toBe(false);
    expect(g.state.cache.get('e_fail').ttl).toBe(900);
    // w czasie przerwy nie bombardujemy Yahoo
    const calls = g.state.fetchLog.length;
    g.fn.getEarnings_(['NVDA'], false);
    expect(g.state.fetchLog.length).toBe(calls);
    // po 15 minutach próbujemy ponownie
    g.state.now += 901;
    g.fn.getEarnings_(['NVDA'], false);
    expect(g.state.fetchLog.length).toBeGreaterThan(calls);
  });

  it('401: sesja Yahoo jest odświeżana i zapytanie ponawiane raz', () => {
    let quoteCalls = 0;
    const g = loadGas({
      fetch: url => {
        const s = okSession(url); if (s) return s;
        quoteCalls++;
        return quoteCalls === 1 ? { code: 401, body: '' } : { code: 200, body: quoteBody };
      }
    });
    g.fn.getYahooSession_(false);
    const r = g.fn.getEarnings_(['NVDA'], false);
    expect(quoteCalls).toBe(2);
    expect(r.NVDA.date).toBe('2025-12-22');
    expect(g.state.fetchLog.filter(u => u.includes('getcrumb')).length).toBe(2);   // sesja pobrana ponownie
  });
});

// --- test integracyjny całego portfela na atrapach arkuszy ------------------------------------------
describe('buildPortfolio_ (integracja na atrapach)', () => {
  const sheets = () => [
    new FakeSheet('Instruments', [
      ['Ticker', 'Name', 'Category', 'Asset Class', 'Quote Symbol', 'Currency', 'Color'],
      ['NVDA', 'NVIDIA', 'Chips', 'Stock', '', 'USD', '#10B981'],
      ['BTC', 'Bitcoin', 'Crypto', 'Crypto', '', 'USD', ''],
      ['BRK-B', 'Berkshire', 'Value', 'Stock', 'BRK-B', 'USD', '']
    ]),
    new FakeSheet('Stocks', [
      ['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'FX PLN (auto)', 'Note'],
      ['2025-12-01', '', 'BUY', 'NVDA', 10, 100, 'USD', 0, '', ''],
      ['15.12.2025', '', 'BUY', 'BRK-B', 1, '450,50', 'USD', 0, '', ''],
      ['wczoraj', '', 'BUY', 'NVDA', 1, 100, 'USD', 0, '', 'zła data']
    ]),
    new FakeSheet('Crypto', [['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'Fee BTC', 'FX PLN (auto)', 'Note'], ['2025-11-01', '', 'BUY', 'BTC', 0.01, 400000, 'PLN', 0, 0, '', '']]),
    new FakeSheet('Watchlist', [['Ticker', 'Buy ≤', 'Sell ≥', 'Note'], ['ETH-USD', 2000, 5000, '']]),
    new FakeSheet('Categories', [['Category', 'Color'], ['Chips', '']]),
    new FakeSheet('Cash', [['Currency', 'Balance', 'Description'], ['USD', 100, 'broker'], ['PLN', 4000, 'bank']]),
    new FakeSheet('Settings', [['Setting', 'Value', 'Description'], ['Portfolio Name', 'Test', ''], ['Base Currency', 'USD', '']])
  ];
  const base = Math.floor(Date.UTC(2025, 11, 17, 0, 0) / 1000);
  const periods = [base + 9 * 3600, base + 14.5 * 3600, base + 21 * 3600, base + 25 * 3600];
  const fetcher = url => {
    const m = /chart\/([^?]+)\?/.exec(url);
    if (m) {
      const sym = decodeURIComponent(m[1]);
      const crypto = sym.endsWith('-USD') && sym !== 'BRK-B';
      const price = { NVDA: 150, 'BRK-B': 460, 'BTC-USD': 90000, 'ETH-USD': 3000, 'USDPLN=X': 4 }[sym];
      return price ? yahooChart({ symbol: sym, price, prev: price * 0.99, crypto, now: NOW, periods: crypto ? null : periods }) : { code: 404, body: '' };
    }
    if (url.includes('api.nbp.pl')) {
      return { code: 200, body: { rates: [{ effectiveDate: '2025-10-30', mid: 3.65 }, { effectiveDate: '2025-11-28', mid: 3.7 }, { effectiveDate: '2025-12-12', mid: 3.6 }] } };
    }
    return null;
  };

  it('buduje payload: mapa symboli, kursy gotówki, daty tekstowe, kursy NBP także dla USD', () => {
    const g = loadGas({ sheets: sheets(), fetch: fetcher });
    const p = g.fn.buildPortfolio_({ fresh: true });

    // symbole — jedna mapa (Quote Symbol z Instruments wygrywa, krypto → -USD, ticker z myślnikiem z Watchlisty bez zmian)
    expect(p.symbols).toMatchObject({ NVDA: 'NVDA', 'BRK-B': 'BRK-B', BTC: 'BTC-USD', 'ETH-USD': 'ETH-USD' });

    // gotówka w PLN przeliczana, para walutowa nie trafia do notowań
    expect(p.cashRates.PLN).toBeCloseTo(0.25);
    expect(p.quotes['USDPLN=X']).toBeUndefined();
    expect(Object.keys(p.quotes).sort()).toEqual(['BRK-B', 'BTC-USD', 'ETH-USD', 'NVDA']);

    // data tekstowa „15.12.2025” rozpoznana, cena „450,50” → 450.5, wiersz ze złą datą pominięty z ostrzeżeniem
    const brk = p.transactions.find(t => t.ticker === 'BRK-B');
    expect(brk).toMatchObject({ tradeDate: '2025-12-15', price: 450.5 });
    expect(p.transactions.filter(t => t.ticker === 'NVDA')).toHaveLength(1);
    const skipped = p.warnings.find(w => w.code === 'SKIPPED_ROW');
    expect(skipped.params.fields).toMatch(/Trade Date/);
    expect(skipped.where).toBe('Stocks — row 4');

    // status rynku liczony w chwili zapytania (po sesji → POST/CLOSED, krypto 24h)
    expect(p.quotes['BTC-USD'].marketState).toBe('OPEN_24H');
    expect(['REGULAR', 'POST', 'CLOSED', 'PRE']).toContain(p.quotes.NVDA.marketState);

    // kurs NBP uzupełniony dla transakcji w PLN i w USD oraz zapisany do arkusza
    const stocks = g.state.sheets.find(s => s.name === 'Stocks');
    expect(stocks.rows[1][8]).toBeGreaterThan(3);     // NVDA 2025-12-01, USD
    const crypto = g.state.sheets.find(s => s.name === 'Crypto');
    expect(crypto.rows[1][9]).toBe(3.65);             // BTC 2025-11-01, PLN
    expect(p.transactions.find(t => t.ticker === 'BTC').fxPln).toBe(3.65);
  });

  it('kolory NIE są wpisywane do arkusza', () => {
    const g = loadGas({ sheets: sheets(), fetch: fetcher });
    g.fn.buildPortfolio_({ fresh: true });
    const instr = g.state.sheets.find(s => s.name === 'Instruments');
    expect(instr.rows[2][6]).toBe('');
    expect(g.state.sheets.find(s => s.name === 'Categories').rows[1][1]).toBe('');
  });

  it('ręcznie wpisany kurs FX nie jest nadpisywany', () => {
    const sh = sheets();
    sh[1].rows[1][8] = 3.5;
    const g = loadGas({ sheets: sh, fetch: fetcher });
    const p = g.fn.buildPortfolio_({ fresh: true });
    expect(g.state.sheets.find(s => s.name === 'Stocks').rows[1][8]).toBe(3.5);
    expect(p.transactions.find(t => t.ticker === 'NVDA').fxPln).toBe(3.5);
  });

  it('zapas GOOGLEFINANCE: formuły dla wszystkich symboli i odczyt gdy Yahoo nie działa', () => {
    const g = loadGas({ sheets: sheets(), fetch: () => null });
    // po „przeliczeniu” formuł arkusz ma wartości — symulujemy po pierwszej synchronizacji
    const orig = g.fn.syncQuotesSheet_;
    const sh = g.state.sheets;
    g.fn.syncQuotesSheet_(['NVDA', 'BTC-USD']);
    const q = sh.find(s => s.name === '_Quotes');
    expect(q.hidden).toBe(true);
    expect(q.rows.slice(1).map(r => [r[0], r[1]])).toEqual([['NVDA', 'NVDA'], ['BTC-USD', 'CURRENCY:BTCUSD']]);
    q.rows[1][2] = 150; q.rows[1][3] = 148;     // „GOOGLEFINANCE policzył”
    const r = g.fn.getGoogleFinanceQuotes_(['NVDA'], ['NVDA', 'BTC-USD']);
    expect(r.NVDA).toMatchObject({ regular: 150, previousClose: 148, source: 'googlefinance' });
    expect(g.state.cache.get('g_NVDA').ttl).toBe(300);
    // symbol, którego już nie ma w portfelu, jest sprzątany
    g.state.cache.delete('gf_set');
    g.fn.syncQuotesSheet_(['NVDA']);
    expect(q.rows.slice(1).map(r => r[0])).toEqual(['NVDA']);
    expect(orig).toBeTypeOf('function');
  });
});

describe('typy transakcji: DIVIDEND i SPLIT', () => {
  const mk = rows => new FakeSheet('Stocks', [['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'FX PLN (auto)', 'Note'], ...rows]);
  it('rozpoznaje aliasy, split bez ceny jest poprawny, dywidenda bez ceny nie', () => {
    const g = loadGas({ sheets: [mk([
      ['2025-01-02', '', 'kupno', 'AAA', 10, 100, 'USD', 0, '', ''],
      ['2025-06-01', '', 'Dywidenda', 'AAA', 10, 0.5, 'USD', 0.75, '', ''],
      ['2025-07-01', '', 'split', 'AAA', 2, '', '', '', '', ''],
      ['2025-08-01', '', 'DIVIDEND', 'AAA', 20, '', 'USD', 0, '', '']
    ])] });
    const warnings = [];
    const tx = g.fn.readTransactions_(g.ss, 'Stocks', 'STOCK', 'Europe/Warsaw', warnings);
    expect(tx.map(t => t.type)).toEqual(['BUY', 'DIVIDEND', 'SPLIT']);
    expect(tx[2]).toMatchObject({ quantity: 2, price: 0 });
    expect(tx[1].fee).toBe(0.75);
    expect(warnings.find(w => w.code === 'SKIPPED_ROW').params.fields).toMatch(/Price/);
  });
});

describe('dywidenda jako łączna kwota (bez ilości)', () => {
  const read = rows => {
    const g = loadGas({ sheets: [new FakeSheet('Stocks', [['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'FX PLN (auto)', 'Note'], ...rows])] });
    const warnings = [];
    return { tx: g.fn.readTransactions_(g.ss, 'Stocks', 'STOCK', 'Europe/Warsaw', warnings), warnings };
  };
  it('pusta ilość (lub 0): Price = kwota brutto, Fee = podatek, także wpisany z minusem', () => {
    const { tx, warnings } = read([
      ['2025-06-01', '', 'DIVIDEND', 'AAA', '', 5, 'USD', 0.75, '', ''],
      ['2025-06-02', '', 'DIVIDEND', 'AAA', 0, 5, 'USD', -0.75, '', '']
    ]);
    expect(warnings).toEqual([]);
    tx.forEach(t => expect(t.quantity * t.price - t.fee).toBeCloseTo(4.25));
  });
  it('starszy zapis z ilością i dywidendą na akcję daje ten sam wynik', () => {
    const { tx } = read([['2025-06-01', '', 'DIVIDEND', 'AAA', 10, 0.5, 'USD', 0.75, '', '']]);
    expect(tx[0].quantity * tx[0].price - tx[0].fee).toBeCloseTo(4.25);
  });
  it('BUY i SELL nadal wymagają ilości, dywidenda z nieczytelną ilością też jest zgłaszana', () => {
    const { tx, warnings } = read([
      ['2025-06-01', '', 'BUY', 'AAA', '', 5, 'USD', 0, '', ''],
      ['2025-06-01', '', 'SELL', 'AAA', '', 5, 'USD', 0, '', ''],
      ['2025-06-01', '', 'DIVIDEND', 'AAA', 'abc', 5, 'USD', 0, '', '']
    ]);
    expect(tx).toEqual([]);
    expect(warnings.map(w => w.params.fields)).toEqual(['Quantity', 'Quantity', 'Quantity']);
  });
});

describe('getHistory_ (dzienne ceny do wykresu)', () => {
  const day = 20000;
  const histBody = { chart: { result: [{ timestamp: [day * 86400 + 50000, (day + 1) * 86400 + 50000, (day + 2) * 86400 + 50000],
    indicators: { quote: [{ close: [10, null, 12.34567] }], adjclose: [{ adjclose: [9.5, 9.6, 11.9] }] } }] } };
  it('zwraca dni, zamknięcia i korygowane zamknięcia; pomija puste świece; cache 1 h', () => {
    const g = loadGas({ fetch: url => url.includes('SPY') ? { code: 200, body: histBody } : { code: 404, body: '' } });
    const r = g.fn.getHistory_(['SPY', 'NOPE'], '2025-01-01', false);
    expect(r.series.SPY).toEqual({ d: [day, day + 2], c: [10, 12.3457], a: [9.5, 11.9] });
    expect(r.missing).toEqual(['NOPE']);
    expect([...g.state.cache.keys()].some(k => k.startsWith('h2_SPY_2025-01'))).toBe(true);
    const calls = g.state.fetchLog.length;
    g.fn.getHistory_(['SPY'], '2025-01-01', false);
    expect(g.state.fetchLog.length).toBe(calls);           // z cache
  });
  it('odrzuca zły parametr from', () => {
    const g = loadGas();
    expect(g.fn.getHistory_(['SPY'], 'wczoraj', false).error).toBe('BAD_REQUEST');
  });
});

describe('limit udziału (Max %) w Instruments', () => {
  it('maxPct_: liczba, tekst z %, ułamek z formatu procentowego, nieprawidłowe → null', () => {
    const { fn } = loadGas();
    expect(fn.maxPct_(25)).toBe(25);
    expect(fn.maxPct_('25%')).toBe(25);
    expect(fn.maxPct_(0.25)).toBe(25);
    expect(fn.maxPct_('12,5')).toBe(12.5);
    expect(fn.maxPct_('')).toBe(null);
    expect(fn.maxPct_(0)).toBe(null);
    expect(fn.maxPct_(250)).toBe(null);
  });
  it('readInstruments_ czyta kolumnę „Max %”', () => {
    const g = loadGas({ sheets: [new FakeSheet('Instruments', [['Ticker', 'Name', 'Category', 'Asset Class', 'Quote Symbol', 'Currency', 'Color', 'Max %'], ['NVDA', 'NVIDIA', 'Chips', 'Stock', '', 'USD', '', 25], ['AAA', 'A', '', 'Stock', '', '', '', '']])] });
    const r = g.fn.readInstruments_(g.ss, []);
    expect(r.map(i => i.maxPct)).toEqual([25, null]);
  });
});

describe('limit udziału (Max %) w Categories', () => {
  it('readCategories_ czyta kolumnę „Max %” (opcjonalną)', () => {
    const g = loadGas({ sheets: [new FakeSheet('Categories', [['Category', 'Color', 'Max %'], ['Chipy', '', 40], ['Inne', '', '']])] });
    expect(g.fn.readCategories_(g.ss).map(c => c.maxPct)).toEqual([40, null]);
  });
  it('arkusz bez tej kolumny działa jak dotąd (maxPct = null)', () => {
    const g = loadGas({ sheets: [new FakeSheet('Categories', [['Category', 'Color'], ['Chipy', '']])] });
    expect(g.fn.readCategories_(g.ss)[0].maxPct).toBe(null);
  });
  it('ensureCategoriesMaxColumn_ dodaje nagłówek w kolumnie C, przed legendą kolorów, i nie dubluje', () => {
    const g = loadGas({ sheets: [new FakeSheet('Categories', [['Category', 'Color', '', 'Color legend'], ['Chipy', '', '', '']])] });
    const sh = g.state.sheets.find(s => s.name === 'Categories');
    const changes = [];
    g.fn.ensureCategoriesMaxColumn_(g.ss.getSheetByName('Categories'), changes);
    expect(sh.rows[0][2]).toBe('Max %');
    expect(sh.rows[0][3]).toBe('Color legend');
    g.fn.ensureCategoriesMaxColumn_(g.ss.getSheetByName('Categories'), changes);
    expect(changes).toHaveLength(1);
  });
});

describe('notowania w innej walucie (kurs do USD także bez gotówki w tej walucie)', () => {
  it('dla spółki z GPW (waluta notowania PLN) payload ma cashRates.PLN, a para walutowa nie trafia do notowań', () => {
    const sh = [
      new FakeSheet('Instruments', [['Ticker', 'Name', 'Category', 'Asset Class', 'Quote Symbol', 'Currency', 'Color'], ['PKN', 'Orlen', 'Paliwa', 'Stock', 'PKN.WA', 'PLN', '']]),
      new FakeSheet('Stocks', [['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'FX PLN (auto)', 'Note'], ['2025-12-01', '', 'BUY', 'PKN', 10, 60, 'PLN', 0, 3.6, '']]),
      new FakeSheet('Crypto', [['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'Fee BTC', 'FX PLN (auto)', 'Note']]),
      new FakeSheet('Settings', [['Setting', 'Value', 'Description'], ['Base Currency', 'USD', '']])
    ];
    const fetcher = url => {
      const m = /chart\/([^?]+)\?/.exec(url);
      if (!m) return null;
      const sym = decodeURIComponent(m[1]);
      if (sym === 'PKN.WA') return yahooChart({ symbol: sym, price: 80, prev: 78, now: NOW, tz: 'Europe/Warsaw', extra: { currency: 'PLN' } });
      if (sym === 'USDPLN=X') return yahooChart({ symbol: sym, price: 4, prev: 4, now: NOW, extra: { currency: 'PLN' } });
      return { code: 404, body: '' };
    };
    const g = loadGas({ sheets: sh, fetch: fetcher });
    const p = g.fn.buildPortfolio_({ fresh: true });
    expect(p.quotes['PKN.WA'].currency).toBe('PLN');
    expect(p.cashRates.PLN).toBeCloseTo(0.25);
    expect(p.quotes['USDPLN=X']).toBeUndefined();
    expect(p.warnings.some(w => w.code === 'NO_CASH_RATE')).toBe(false);
  });
});
