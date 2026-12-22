import { describe, it, expect } from 'vitest';
import { loadMM, tx, quote, payload } from './load.js';

const MM = loadMM();
const compute = (p, opts) => MM.engine.compute(payload(p), opts);
const viewOf = (r, st = {}) => MM.engine.view(r, { mode: 'stocks', scope: 'open', includeCash: false, includeCrypto: true, sort: 'value', ...st });

describe('cykle pozycji', () => {
  it('częściowa sprzedaż nie zamyka pozycji, a jej wynik zostaje w otwartej pozycji', () => {
    const r = compute({
      transactions: [tx('2026-01-02', 'BUY', 'AAA', 10, 100), tx('2026-02-02', 'SELL', 'AAA', 4, 150)],
      quotes: { AAA: quote(120, 120) }
    });
    expect(r.closed).toHaveLength(0);
    const p = r.positions[0];
    expect(p.quantity).toBe(6);
    expect(p.avgCost).toBeCloseTo(100);
    expect(p.realized).toBeCloseTo(200);        // 4 × (150 − 100)
    expect(p.unrealizedPnl).toBeCloseTo(120);   // 6 × (120 − 100)
    expect(p.pnl).toBeCloseTo(320);
    expect(p.pnlPct).toBeCloseTo(32);           // 320 / 1000
    expect(p.priorCycles.count).toBe(0);
  });

  it('pełne zamknięcie i ponowny zakup tworzą osobne cykle', () => {
    const r = compute({
      transactions: [
        tx('2025-01-02', 'BUY', 'AAA', 10, 100),
        tx('2025-02-03', 'SELL', 'AAA', 10, 200),
        tx('2026-01-05', 'BUY', 'AAA', 10, 100)
      ],
      quotes: { AAA: quote(100, 100) }
    });
    expect(r.closed).toHaveLength(1);
    expect(r.closed[0]).toMatchObject({ ticker: 'AAA', cycle: 1, firstDate: '2025-01-02', lastDate: '2025-02-03' });
    expect(r.closed[0].pnl).toBeCloseTo(1000);
    expect(r.closed[0].pnlPct).toBeCloseTo(100);

    const p = r.positions[0];
    expect(p.pnl).toBeCloseTo(0);
    expect(p.pnlPct).toBeCloseTo(0);
    expect(p.firstDate).toBe('2026-01-05');
    expect(p.priorCycles).toEqual({ count: 1, pnl: 1000 });
    expect(r.totals.closedPnl).toBeCloseTo(1000);
    expect(r.totals.openPnl).toBeCloseTo(0);
  });

  it('dwa zamknięte cykle tej samej spółki mają unikalne identyfikatory i okresy', () => {
    const r = compute({
      transactions: [
        tx('2025-01-02', 'BUY', 'AAA', 1, 100), tx('2025-02-03', 'SELL', 'AAA', 1, 110),
        tx('2025-06-02', 'BUY', 'AAA', 1, 100), tx('2025-07-03', 'SELL', 'AAA', 1, 90)
      ]
    });
    expect(r.closed.map(c => c.pnl)).toEqual([-10, 10]); // najnowszy pierwszy
    const v = viewOf(r, { scope: 'closed' });
    const ids = v.closedItems.map(i => i.id);
    expect(new Set(ids).size).toBe(2);
    expect(v.closedItems.map(i => i.subtitle)).toEqual(['Jan–Feb 2025 · AAA', 'Jun–Jul 2025 · AAA']); // sort wg wyniku
    expect(v.summary.closedPnl).toBeCloseTo(0);
  });

  it('okres cyklu przez przełom roku pokazuje oba lata', () => {
    const r = compute({ transactions: [tx('2025-11-03', 'BUY', 'AAA', 1, 100), tx('2026-02-02', 'SELL', 'AAA', 1, 110)] });
    expect(MM.engine.periodLabel(r.closed[0])).toBe('Nov 2025 – Feb 2026');
  });

  it('sprzedaż bez otwartej pozycji jest ignorowana z ostrzeżeniem', () => {
    const r = compute({ transactions: [tx('2025-01-02', 'SELL', 'AAA', 1, 100)] });
    expect(r.closed).toHaveLength(0);
    expect(r.positions).toHaveLength(0);
    expect(r.warnings.some(w => w.code === 'SALE_NO_POSITION')).toBe(true);
  });

  it('sprzedaż większa niż stan jest przycinana do posiadanej ilości', () => {
    const r = compute({ transactions: [tx('2025-01-02', 'BUY', 'AAA', 5, 100), tx('2025-01-03', 'SELL', 'AAA', 8, 120)] });
    expect(r.closed).toHaveLength(1);
    expect(r.closed[0].pnl).toBeCloseTo(100); // 5 × (120 − 100)
  });
});

describe('zmiana dzienna', () => {
  it('pozycja trzymana od wczoraj: ilość × (kurs − wczorajsze zamknięcie)', () => {
    const r = compute({ transactions: [tx('2026-12-01', 'BUY', 'X', 10, 90)], quotes: { X: quote(110, 100) } });
    expect(r.positions[0].daily).toBeCloseTo(100);
    expect(r.positions[0].dailyPct).toBeCloseTo(10);
  });

  it('zakup dzisiaj: zysk liczony od ceny zakupu, nie od wczorajszego zamknięcia', () => {
    const r = compute({ transactions: [tx('2026-12-18', 'BUY', 'X', 10, 110)], quotes: { X: quote(110, 100) } });
    expect(r.positions[0].daily).toBeCloseTo(0);
    expect(r.positions[0].dailyPct).toBeCloseTo(10); // ruch samego kursu bez zmian
  });

  it('częściowa sprzedaż dzisiaj: sprzedane po cenie sprzedaży, reszta po kursie', () => {
    const r = compute({
      transactions: [tx('2026-11-02', 'BUY', 'X', 10, 80), tx('2026-12-18', 'SELL', 'X', 5, 105)],
      quotes: { X: quote(103, 100) }
    });
    expect(r.positions[0].daily).toBeCloseTo(40); // 5 × 5 + 5 × 3
    const v = viewOf(r);
    expect(v.summary.daily).toBeCloseTo(40);
    expect(v.summary.dailyPct).toBeCloseTo(4); // 40 / 1000
  });

  it('pozycja zamknięta dzisiaj nadal liczy się do „Dziś”', () => {
    const r = compute({
      transactions: [
        tx('2026-11-02', 'BUY', 'X', 10, 80), tx('2026-12-18', 'SELL', 'X', 10, 95),
        tx('2026-11-02', 'BUY', 'Y', 1, 50)
      ],
      quotes: { X: quote(97, 100), Y: quote(55, 50) }
    });
    expect(r.positions.map(p => p.ticker)).toEqual(['Y']);
    expect(r.closed[0].daily).toBeCloseTo(-50); // 10 × (95 − 100)
    const v = viewOf(r);
    expect(v.summary.daily).toBeCloseTo(-45);  // −50 + 5
    expect(r.totals.daily).toBeCloseTo(-45);
  });

  it('transakcje po dniu sesji (np. weekend, pre-market) też liczą się jako dzisiejsze', () => {
    const r = compute({ transactions: [tx('2026-12-19', 'BUY', 'X', 10, 101)], quotes: { X: quote(101, 100) } });
    expect(r.positions[0].daily).toBeCloseTo(0);
  });

  it('brak daty sesji w kursie — wyliczana z czasu kursu w strefie Nowego Jorku', () => {
    const q = quote(110, 100, { sessionDate: undefined, regularTime: Date.UTC(2026, 11, 18, 21, 0) / 1000 });
    expect(MM.engine.sessionDateOf(q, false)).toBe('2026-12-18');
    const r = compute({ transactions: [tx('2026-12-18', 'BUY', 'X', 10, 110)], quotes: { X: q } });
    expect(r.positions[0].daily).toBeCloseTo(0);
  });

  it('kategoria: procent dzienny liczony od kapitału na początku dnia + dzisiejszych zakupów', () => {
    const r = compute({
      transactions: [tx('2026-11-02', 'BUY', 'A', 10, 100), tx('2026-12-18', 'BUY', 'B', 10, 50)],
      quotes: { A: quote(110, 100), B: quote(55, 52) },
      instruments: [
        { ticker: 'A', name: 'A', category: 'Tech', assetClass: 'STOCK', color: '#111111' },
        { ticker: 'B', name: 'B', category: 'Tech', assetClass: 'STOCK', color: '#222222' }
      ]
    });
    const cat = viewOf(r, { mode: 'categories' }).items[0];
    expect(cat.daily).toBeCloseTo(150);           // 100 + 10 × (55 − 50)
    expect(cat.dailyPct).toBeCloseTo(10);         // 150 / (1000 + 500)
  });
});

describe('Fee BTC i PLN', () => {
  it('Fee BTC przy zakupie zmniejsza ilość, ale nie koszt', () => {
    const r = compute({
      transactions: [tx('2026-01-02', 'BUY', 'BTC', 0.01, 100000, { assetClass: 'CRYPTO', feeBtc: 0.0001 })],
      quotes: { 'BTC-USD': quote(100000, 100000, { sessionDate: '2026-12-18' }) }
    });
    const p = r.positions[0];
    expect(p.quantity).toBeCloseTo(0.0099);
    expect(p.cost).toBeCloseTo(1000);
    expect(p.avgCost).toBeCloseTo(1000 / 0.0099);
  });

  it('transakcja w PLN przeliczana kursem FX PLN', () => {
    const r = compute({
      transactions: [tx('2026-01-02', 'BUY', 'BTC', 0.01, 400000, { assetClass: 'CRYPTO', currency: 'PLN', fxPln: 4 })],
      quotes: { 'BTC-USD': quote(100000, 100000) }
    });
    expect(r.positions[0].cost).toBeCloseTo(1000);
  });
});

describe('kolory', () => {
  const mk = (pa, pb) => compute({
    transactions: [tx('2025-01-02', 'BUY', 'A', 1, 100), tx('2025-01-02', 'BUY', 'B', 1, 100)],
    quotes: { A: quote(pa, pa), B: quote(pb, pb) }
  });
  const colors = r => Object.fromEntries(r.positions.map(p => [p.ticker, p.color]));

  it('kolor nie zmienia się, gdy spółki zamieniają się miejscami', () => {
    expect(colors(mk(200, 100))).toEqual(colors(mk(100, 200)));
  });

  it('kolor z arkusza zawsze wygrywa, a dobrany kolor go nie dubluje', () => {
    const base = mk(100, 100);
    const taken = colors(base).A;
    const r = compute({
      transactions: [tx('2025-01-02', 'BUY', 'A', 1, 100), tx('2025-01-02', 'BUY', 'B', 1, 100)],
      quotes: { A: quote(100, 100), B: quote(100, 100) },
      instruments: [{ ticker: 'B', name: 'B', category: null, assetClass: 'STOCK', color: taken }]
    });
    expect(colors(r).B).toBe(taken);
    expect(colors(r).A).not.toBe(taken);
  });

  it('zamknięty cykl ma ten sam kolor co spółka', () => {
    const r = compute({
      transactions: [tx('2025-01-02', 'BUY', 'A', 1, 100), tx('2025-01-03', 'SELL', 'A', 1, 100), tx('2025-02-02', 'BUY', 'A', 1, 100)],
      quotes: { A: quote(100, 100) }
    });
    expect(r.closed[0].color).toBe(r.positions[0].color);
  });

  it('kategoria bez koloru dostaje stały kolor z nazwy', () => {
    const r = mk(100, 100);
    expect(r.categoryColor('Tech')).toBe(r.categoryColor('Tech'));
    expect(MM.engine.PALETTE).toContain(r.categoryColor('Tech'));
  });
});

describe('etap 3a: symbole, gotówka, ostrzeżenia', () => {
  const MM = loadMM('en');
  const base = { portfolio: { baseCurrency: 'USD' }, instruments: [], categories: [], watchlist: [], earnings: {} };

  it('używa mapy symbols z backendu', () => {
    const r = MM.engine.compute({
      ...base, symbols: { BRK: 'BRK-B' },
      transactions: [tx('2025-01-02', 'BUY', 'BRK', 1, 400)],
      quotes: { 'BRK-B': quote(450, 440) }
    });
    expect(r.positions[0].price).toBe(450);
  });

  it('gotówka w PLN jest przeliczana kursem z backendu, a brak kursu daje ostrzeżenie', () => {
    const r = MM.engine.compute({ ...base, transactions: [], quotes: {}, cash: [{ currency: 'USD', amount: 100 }, { currency: 'PLN', amount: 400 }], cashRates: { PLN: 0.25 } });
    expect(r.cash.value).toBeCloseTo(200);
    const r2 = MM.engine.compute({ ...base, transactions: [], quotes: {}, cash: [{ currency: 'PLN', amount: 400 }], cashRates: {} });
    expect(r2.cash.value).toBe(0);
    expect(r2.warnings.find(w => w.code === 'CASH_SKIPPED').params.cur).toBe('PLN');
  });

  it('ostrzeżenia silnika mają kod i parametry (tłumaczone w UI)', () => {
    const r = MM.engine.compute({ ...base, transactions: [tx('2025-01-02', 'SELL', 'AAA', 1, 10)], quotes: {} });
    expect(r.warnings.find(w => w.code === 'SALE_NO_POSITION').params.ticker).toBe('AAA');
    expect(MM.i18n.has('w_SALE_NO_POSITION')).toBe(true);
  });

  it('dailyFrom ma pierwszeństwo przy ustalaniu początku okresu zmiany', () => {
    expect(MM.engine.sessionDateOf({ dailyFrom: '2025-03-04', sessionDate: '2025-03-05' }, true)).toBe('2025-03-04');
  });
});

describe('etap 3b: procent od szczytowego kapitału i XIRR', () => {
  const MM = loadMM('en');
  const base = { portfolio: { baseCurrency: 'USD' }, instruments: [], categories: [], watchlist: [], earnings: {}, cash: [] };

  it('po sprzedaży połowy procent liczony od największego zainwestowanego kapitału', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 100, 100), tx('2025-03-01', 'SELL', 'AAA', 50, 120)],
      quotes: { AAA: quote(100, 100) } });
    const p = r.positions[0];
    expect(p.peakCost).toBe(10000);
    expect(p.pnl).toBeCloseTo(1000);          // zrealizowane 1000, niezrealizowane 0
    expect(p.pnlPct).toBeCloseTo(10);         // 1000 / 10 000, a nie / 5 000
  });

  it('peak to maksimum kosztu w cyklu przy kilku zakupach i sprzedażach', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 100), tx('2025-02-01', 'SELL', 'AAA', 5, 100), tx('2025-03-01', 'BUY', 'AAA', 2, 100)],
      quotes: { AAA: quote(100, 100) } });
    expect(r.positions[0].peakCost).toBe(1000);   // 1000 → 500 → 700
  });

  it('zamknięty cykl: procent od szczytu, XIRR obliczony', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2024-01-01', 'BUY', 'AAA', 10, 100), tx('2025-01-01', 'SELL', 'AAA', 10, 120)], quotes: {} });
    const c = r.closed[0];
    expect(c.pnlPct).toBeCloseTo(20);
    expect(c.xirr).toBeGreaterThan(19); expect(c.xirr).toBeLessThan(21);
  });

  it('xirr: 1000 → 1210 po dwóch latach ≈ 10% rocznie; brak przepływów → null', () => {
    expect(MM.engine.xirr([{ date: '2023-01-01', amount: -1000 }, { date: '2025-01-01', amount: 1210 }])).toBeGreaterThan(9.8);
    expect(MM.engine.xirr([{ date: '2023-01-01', amount: -1000 }])).toBe(null);
    expect(MM.engine.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-01-03', amount: 1100 }])).toBe(null);
    // poniżej roku: kreska, żeby nie wprowadzać w błąd; od roku — wynik
    expect(MM.engine.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-11-01', amount: 1100 }])).toBe(null);
    expect(MM.engine.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-02', amount: 1100 }])).toBeGreaterThan(9);
  });

  it('widok All: łączny procent od sumy szczytów', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 100), tx('2025-02-01', 'SELL', 'AAA', 10, 120),
                     tx('2025-01-02', 'BUY', 'BBB', 10, 100)],
      quotes: { BBB: quote(110, 110) } });
    const v = MM.engine.view(r, { mode: 'stocks', scope: 'all', sort: 'value', includeCash: false, includeCrypto: true });
    expect(v.summary.allPeak).toBe(2000);
    expect(v.summary.allPnlPct).toBeCloseTo(15);   // (200 + 100) / 2000
  });
});

describe('etap 4a: dywidendy i splity', () => {
  const MM = loadMM('en');
  const base = { portfolio: { baseCurrency: 'USD' }, instruments: [], categories: [], watchlist: [], earnings: {}, cash: [] };

  it('dywidenda netto (brutto − podatek) wlicza się do wyniku i nie zmienia ilości ani kosztu', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 100), tx('2025-06-01', 'DIVIDEND', 'AAA', 10, 2, { fee: 3 })],
      quotes: { AAA: quote(100, 100) } });
    const p = r.positions[0];
    expect(p.dividends).toBeCloseTo(17);          // 10 × 2 − 3
    expect(p.dividendsTax).toBeCloseTo(3);
    expect(p.quantity).toBe(10);
    expect(p.cost).toBe(1000);
    expect(p.pnl).toBeCloseTo(17);
    expect(p.pnlPct).toBeCloseTo(1.7);
    expect(p.realized).toBe(0);                   // „realized” to nadal tylko sprzedaże
  });

  it('dywidenda po zamknięciu cyklu trafia do tego cyklu; bez pozycji → ostrzeżenie', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 100), tx('2025-03-01', 'SELL', 'AAA', 10, 110), tx('2025-04-01', 'DIVIDEND', 'AAA', 10, 1),
                     tx('2025-04-01', 'DIVIDEND', 'ZZZ', 5, 1)],
      quotes: {} });
    expect(r.closed[0].pnl).toBeCloseTo(110);     // 100 ze sprzedaży + 10 dywidendy
    expect(r.warnings.some(w => w.code === 'DIVIDEND_NO_POSITION' && w.params.ticker === 'ZZZ')).toBe(true);
  });

  it('split 10:1 zwiększa ilość, obniża średnią cenę, koszt i wynik bez zmian', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 5, 1000), tx('2025-03-01', 'SPLIT', 'AAA', 10, 0)],
      quotes: { AAA: quote(120, 120) } });
    const p = r.positions[0];
    expect(p.quantity).toBe(50);
    expect(p.avgCost).toBeCloseTo(100);
    expect(p.cost).toBe(5000);
    expect(p.pnl).toBeCloseTo(1000);              // 50 × 120 − 5000
  });

  it('split odwrotny (0.5) i sprzedaż po splicie liczone na nowej ilości', () => {
    const r = MM.engine.compute({ ...base,
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 10), tx('2025-03-01', 'SPLIT', 'AAA', 0.5, 0), tx('2025-04-01', 'SELL', 'AAA', 5, 30)],
      quotes: {} });
    expect(r.closed).toHaveLength(1);
    expect(r.closed[0].pnl).toBeCloseTo(50);      // 5 szt. po 30 = 150, koszt 5 × 20 = 100
    expect(r.closed[0].totalBoughtQty).toBe(5);
  });

  it('split bez pozycji jest ignorowany z ostrzeżeniem', () => {
    const r = MM.engine.compute({ ...base, transactions: [tx('2025-03-01', 'SPLIT', 'AAA', 2, 0)], quotes: {} });
    expect(r.warnings.some(w => w.code === 'SPLIT_NO_POSITION')).toBe(true);
  });
});

describe('etap 4c: historia transakcji, notatka, limit udziału', () => {
  const MM = loadMM('en');
  const base = { portfolio: { baseCurrency: 'USD' }, categories: [], watchlist: [], earnings: {}, cash: [] };

  it('pozycja ma listę transakcji bieżącego cyklu, zamknięty cykl — własną; notatka to ostatnia niepusta', () => {
    const r = MM.engine.compute({ ...base, instruments: [],
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 10, 100, { note: 'pierwszy zakup' }), tx('2025-02-01', 'SELL', 'AAA', 10, 110),
                     tx('2025-03-01', 'BUY', 'AAA', 5, 105, { note: 'drugi cykl' }), tx('2025-04-01', 'BUY', 'AAA', 5, 106),
                     tx('2025-05-01', 'DIVIDEND', 'AAA', 10, 0.5)],
      quotes: { AAA: quote(110, 110) } });
    expect(r.closed[0].txs.map(t => t.type)).toEqual(['BUY', 'SELL']);
    const p = r.positions[0];
    expect(p.txs.map(t => t.type)).toEqual(['BUY', 'BUY', 'DIVIDEND']);
    expect(p.note).toBe('drugi cykl');
  });

  it('limit Max %: udział liczony od wartości otwartych pozycji; przekroczenie daje flagę i ostrzeżenie', () => {
    const r = MM.engine.compute({ ...base,
      instruments: [{ ticker: 'AAA', name: 'A', assetClass: 'STOCK', maxPct: 25 }, { ticker: 'BBB', name: 'B', assetClass: 'STOCK', maxPct: 80 }, { ticker: 'CCC', name: 'C', assetClass: 'STOCK' }],
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 30, 10), tx('2025-01-02', 'BUY', 'BBB', 60, 10), tx('2025-01-02', 'BUY', 'CCC', 10, 10)],
      quotes: { AAA: quote(10, 10), BBB: quote(10, 10), CCC: quote(10, 10) } });
    const by = t => r.positions.find(p => p.ticker === t);
    expect(by('AAA').share).toBeCloseTo(30);
    expect(by('AAA').overMax).toBe(true);
    expect(by('BBB').overMax).toBe(false);
    expect(by('CCC').maxPct).toBe(null);
    expect(by('CCC').overMax).toBe(false);
    expect(r.warnings.some(w => w.code === 'OVER_MAX')).toBe(false);
  });
});

describe('limit udziału: podstawa dla akcji i krypto', () => {
  const MM = loadMM('en');
  const base = { portfolio: { baseCurrency: 'USD' }, categories: [], watchlist: [], earnings: {}, cash: [] };
  it('akcje liczone względem akcji (bez krypto), krypto względem całości', () => {
    const r = MM.engine.compute({ ...base,
      instruments: [{ ticker: 'AAA', name: 'A', assetClass: 'STOCK', maxPct: 40 }, { ticker: 'BBB', name: 'B', assetClass: 'STOCK' }, { ticker: 'BTC', name: 'Bitcoin', assetClass: 'CRYPTO', symbol: 'BTC-USD', maxPct: 50 }],
      transactions: [tx('2025-01-02', 'BUY', 'AAA', 30, 10), tx('2025-01-02', 'BUY', 'BBB', 70, 10), tx('2025-01-02', 'BUY', 'BTC', 100, 10, { assetClass: 'CRYPTO' })],
      quotes: { AAA: quote(10, 10), BBB: quote(10, 10), 'BTC-USD': quote(10, 10) } });
    const by = t => r.positions.find(p => p.ticker === t);
    expect(by('AAA').share).toBeCloseTo(30);        // 300 / 1000 akcji
    expect(by('AAA').shareAll).toBeCloseTo(300 / 2000 * 100);
    expect(by('AAA').shareBasis).toBe('stocks');
    expect(by('AAA').overMax).toBe(false);          // 30 < 40
    expect(by('BTC').share).toBeCloseTo(50);        // 1000 / 2000 całości
    expect(by('BTC').shareBasis).toBe('all');
    expect(by('BTC').overMax).toBe(false);          // 50 nie przekracza 50
  });
});

describe('limit udziału kategorii (Max % w Categories)', () => {
  const base = () => ({
    transactions: [tx('2025-01-02', 'BUY', 'AAA', 30, 10), tx('2025-01-02', 'BUY', 'BBB', 30, 10), tx('2025-01-02', 'BUY', 'CCC', 40, 10)],
    quotes: { AAA: quote(10, 10), BBB: quote(10, 10), CCC: quote(10, 10) },
    instruments: ['AAA', 'BBB', 'CCC'].map(t => ({ ticker: t, name: t, category: t === 'CCC' ? 'Inne' : 'Chipy', assetClass: 'STOCK' }))
  });
  it('udział kategorii = suma udziałów pozycji; przekroczenie oznaczone, bez ostrzeżenia w „Uwagach”', () => {
    const r = compute({ ...base(), categories: [{ name: 'Chipy', maxPct: 50 }, { name: 'Inne', maxPct: 60 }] });
    const v = viewOf(r, { mode: 'categories' });
    const by = l => v.items.find(i => i.label === l);
    expect(by('Chipy').share).toBeCloseTo(60);
    expect(by('Chipy').overMax).toBe(true);
    expect(by('Inne').share).toBeCloseTo(40);
    expect(by('Inne').overMax).toBe(false);
    expect(r.warnings.some(w => w.code === 'OVER_MAX')).toBe(false);
  });
  it('kategoria bez limitu nie ma udziału ani oznaczenia', () => {
    const r = compute({ ...base(), categories: [{ name: 'Chipy' }] });
    const c = viewOf(r, { mode: 'categories' }).items.find(i => i.label === 'Chipy');
    expect(c.maxPct).toBe(null);
    expect(c.overMax).toBe(false);
  });
});

describe('podsumowanie dywidend', () => {
  const evs = () => compute({
    transactions: [
      tx('2025-01-02', 'BUY', 'AAA', 10, 100),
      tx('2025-06-01', 'DIVIDEND', 'AAA', 10, 1, { fee: 1.5 }),
      tx('2026-03-01', 'DIVIDEND', 'AAA', 10, 2),
      tx('2026-05-01', 'BUY', 'BBB', 5, 50), tx('2026-06-01', 'DIVIDEND', 'BBB', 5, 1)
    ],
    quotes: { AAA: quote(100, 100), BBB: quote(50, 50) }
  }).dividendEvents;
  it('silnik zbiera zdarzenia dywidend (netto po podatku u źródła)', () => {
    const e = evs();
    expect(e).toHaveLength(3);
    expect(e[0]).toMatchObject({ ticker: 'AAA', date: '2025-06-01' });
    expect(e[0].net).toBeCloseTo(8.5);
  });
  it('sumy: rok, 12 miesięcy, łącznie i rozbicie na spółki', () => {
    const s = MM.dividends.summary(evs(), '2026-12-22');
    expect(s.ytd).toBeCloseTo(25);          // 20 + 5
    expect(s.ttm).toBeCloseTo(25);          // czerwiec 2025 jest starszy niż 365 dni
    expect(s.total).toBeCloseTo(33.5);
    expect(s.byTicker.map(b => b.ticker)).toEqual(['AAA', 'BBB']);
    expect(s.byTicker[0]).toMatchObject({ n: 2 });
  });
});

describe('notowania w innej walucie (np. GPW w PLN)', () => {
  const plnQuote = (reg, prev) => quote(reg, prev, { currency: 'PLN' });
  it('cena w PLN jest przeliczana na USD po kursie z cashRates; transakcja w PLN po kursie z dnia zakupu', () => {
    const p = payload({
      transactions: [tx('2026-01-02', 'BUY', 'PKN', 10, 60, { currency: 'PLN', fxPln: 4 })],   // 600 PLN = 150 USD
      quotes: { PKN: plnQuote(80, 78) }
    });
    p.cashRates = { PLN: 0.25 };
    const r = MM.engine.compute(p, {});
    const a = r.positions[0];
    expect(a.cost).toBeCloseTo(150);
    expect(a.price).toBeCloseTo(20);          // 80 PLN × 0.25
    expect(a.value).toBeCloseTo(200);
    expect(a.pnl).toBeCloseTo(50);
    expect(r.warnings.some(w => w.code === 'QUOTE_CURRENCY_NOT_CONVERTED')).toBe(false);
  });
  it('brak kursu albo waluta „GBp” → cena bez zmian i ostrzeżenie (jedno na walutę)', () => {
    const p = payload({
      transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10), tx('2026-01-02', 'BUY', 'BBB', 1, 10)],
      quotes: { AAA: quote(12, 12, { currency: 'GBp' }), BBB: quote(12, 12, { currency: 'GBp' }) }
    });
    p.cashRates = { GBp: 0.0125 };
    const r = MM.engine.compute(p, {});
    expect(r.warnings.filter(w => w.code === 'QUOTE_CURRENCY_NOT_CONVERTED')).toHaveLength(1);
    expect(r.positions[0].price).toBeCloseTo(12);
  });
  it('waluta USD i brak waluty — bez zmian (brak regresji)', () => {
    const p = payload({ transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10)], quotes: { AAA: quote(12, 12) } });
    p.cashRates = { PLN: 0.25 };
    expect(MM.engine.compute(p, {}).positions[0].price).toBeCloseTo(12);
  });
});

describe('cena w walucie notowania', () => {
  it('pozycja z notowaniem w PLN pokazuje też cenę natywną', () => {
    const p = payload({ transactions: [tx('2026-01-02', 'BUY', 'PKN', 1, 60, { currency: 'PLN', fxPln: 4 })], quotes: { PKN: quote(80, 78, { currency: 'PLN' }) } });
    p.cashRates = { PLN: 0.25 };
    expect(MM.engine.compute(p, {}).positions[0].native).toEqual({ cur: 'PLN', price: 80 });
  });
});

describe('pre/post tylko poza sesją regularną', () => {
  const run = (state, extra = {}, opts = {}) => MM.engine.compute(payload({
    transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10)],
    quotes: { AAA: quote(12, 11, { marketState: state, post: 13, postTime: 1, pre: 11.5, preTime: 2, ...extra }) }
  }), opts);
  it('w trakcie sesji (REGULAR) wczorajszy „post” jest ignorowany: brak chipa i cena nie podmieniana', () => {
    const r = run('REGULAR', {}, { usePrePost: true });
    expect(r.anyExtended).toBe(false);
    expect(r.positions[0].extended).toBe(null);
    expect(r.positions[0].price).toBeCloseTo(12);
  });
  it('po sesji (POST/CLOSED) post jest dostępny i można go użyć jako ceny', () => {
    const r = run('POST', {}, { usePrePost: true });
    expect(r.anyExtended).toBe(true);
    expect(r.positions[0].price).toBeCloseTo(13);
    expect(run('CLOSED').anyExtended).toBe(true);
  });
  it('w pre-markecie ważniejszy jest dzisiejszy pre niż wczorajszy post', () => {
    expect(run('PRE').positions[0].extended).toMatchObject({ type: 'pre', price: 11.5 });
  });
});
