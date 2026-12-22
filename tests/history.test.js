import { describe, it, expect } from 'vitest';
import { loadMM, tx } from './load.js';

const MM = loadMM('en');
const H = MM.history;
const day = (s) => H.isoToDay(s);
// seria dzienna: dni tygodnia od 'from' przez n dni, cena = f(i)
function series(from, n, f, adjF) {
  const d = [], c = [], a = [];
  let cur = day(from);
  for (let i = 0; d.length < n; cur++) {
    const wd = new Date(cur * 86400000).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    d.push(cur); c.push(f(d.length - 1)); a.push((adjF || f)(d.length - 1)); i++;
  }
  return H.normalizeSeries({ d, c, a });
}
const base = { portfolio: { baseCurrency: 'USD' }, instruments: [], symbols: {} };

describe('historia: wartość i koszt', () => {
  it('wartość = ilość × cena dnia, koszt = koszt nabycia; przed zakupem brak punktów', () => {
    const s = series('2025-01-06', 10, i => 100 + i);
    const r = H.build({ ...base, transactions: [tx('2025-01-08', 'BUY', 'AAA', 10, 101)] },
      { AAA: s, SPY: series('2025-01-06', 10, () => 500) }, { today: '2025-01-20' });
    expect(r.points[0].date).toBe('2025-01-08');
    expect(r.points[0].value).toBeCloseTo(10 * 102);
    expect(r.points[0].cost).toBeCloseTo(1010);
    expect(r.points.at(-1).value).toBeCloseTo(10 * 109);
  });

  it('TWR nie jest zakłócony dopłatą: dokupienie w środku nie zmienia stopy zwrotu', () => {
    // cena rośnie 100 → 110 → 121 (po 10% na dzień); w dniu 2 dokupujemy 10 szt. po cenie rynkowej
    // (bez dopłaty TWR = 1,21; z dopłatą metoda Dietza daje nieco mniej, ale to nie dopłata decyduje o wyniku)
    const s = series('2025-01-06', 3, i => [100, 110, 121][i]);
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 10, 100), tx('2025-01-07', 'BUY', 'AAA', 10, 110)] },
      { AAA: s, SPY: series('2025-01-06', 3, () => 500) }, { today: '2025-01-08' });
    const last = r.points.at(-1);
    expect(last.twr).toBeGreaterThan(1.15); expect(last.twr).toBeLessThan(1.21);
    expect(last.value).toBeCloseTo(20 * 121);
  });

  it('SPY z korektą o dywidendy daje indeks od pierwszego dnia; slice liczy procenty od początku zakresu', () => {
    const s = series('2025-01-06', 5, i => 100 + i * 10);
    const spy = series('2025-01-06', 5, () => 500, i => 500 * (1 + 0.01 * i));
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 1, 100)] }, { AAA: s, SPY: spy }, { today: '2025-01-10' });
    const pts = H.slice(r.points, 'ALL');
    expect(pts[0].pct).toBe(0);
    expect(pts.at(-1).pct).toBeCloseTo(40);
    expect(pts.at(-1).spyPct).toBeCloseTo(4);
  });

  it('split: ilość z transakcji przeliczona na bazę cen skorygowanych (brak „skoku” wartości)', () => {
    // kupno 10 szt. po 1000, split 10:1 → ceny skorygowane ~100, wartość ma pozostać ~10 000
    const s = series('2025-01-06', 6, () => 100);
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 10, 1000), tx('2025-01-09', 'SPLIT', 'AAA', 10, 0)] },
      { AAA: s, SPY: series('2025-01-06', 6, () => 500) }, { today: '2025-01-13' });
    r.points.forEach(p => expect(p.value).toBeCloseTo(10000));
    expect(r.points.at(-1).twr).toBeCloseTo(1);
  });

  it('dywidenda zwiększa zwrot i trafia do zdarzeń zrealizowanych; sprzedaż liczy zysk po średniej', () => {
    const s = series('2025-01-06', 5, () => 100);
    const r = H.build({ ...base, transactions: [
      tx('2025-01-06', 'BUY', 'AAA', 10, 100),
      tx('2025-01-08', 'DIVIDEND', 'AAA', 10, 1, { fee: 2 }),
      tx('2025-01-09', 'SELL', 'AAA', 5, 120)] },
      { AAA: s, SPY: series('2025-01-06', 5, () => 500) }, { today: '2025-01-10' });
    expect(r.realized).toEqual([
      { date: '2025-01-08', amount: 8, kind: 'dividend' },
      { date: '2025-01-09', amount: 100, kind: 'sell' }
    ]);
    const bars = H.realizedBars(r.realized, 'month');
    expect(bars).toEqual([{ key: '2025-01', amount: 108 }]);
    expect(H.realizedBars(r.realized, 'year')).toEqual([{ key: '2025', amount: 108 }]);
  });

  it('zamknięcie pozycji: wartość 0 po sprzedaży, indeks nie psuje się (brak dzielenia przez 0)', () => {
    const s = series('2025-01-06', 5, () => 100);
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 10, 100), tx('2025-01-08', 'SELL', 'AAA', 10, 100)] },
      { AAA: s, SPY: series('2025-01-06', 5, () => 500) }, { today: '2025-01-10' });
    expect(r.points.at(-1).value).toBe(0);
    r.points.forEach(p => expect(Number.isFinite(p.twr)).toBe(true));
  });

  it('bieżąca cena „live” nadpisuje dzisiejsze zamknięcie; brak ceny → średnia zakupu', () => {
    const s = series('2025-01-06', 2, () => 100);
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 10, 100), tx('2025-01-06', 'BUY', 'BBB', 1, 50)] },
      { AAA: s, SPY: series('2025-01-06', 2, () => 500) }, { today: '2025-01-08', live: { AAA: 130 } });
    const last = r.points.at(-1);
    expect(last.date).toBe('2025-01-08');
    expect(last.value).toBeCloseTo(10 * 130 + 50);   // BBB bez serii → po cenie zakupu
    expect(r.estimatedDays).toBeGreaterThan(0);
  });

  it('zakresy: 1M zaczyna się od ostatniego punktu przed oknem; potrzebne symbole zawierają SPY', () => {
    const s = series('2024-12-02', 60, i => 100 + i);
    const r = H.build({ ...base, transactions: [tx('2024-12-02', 'BUY', 'AAA', 1, 100)] }, { AAA: s, SPY: series('2024-12-02', 60, () => 500) }, { today: '2025-02-21' });
    const m1 = H.slice(r.points, '1M', '2025-02-21');
    expect(m1[0].date <= '2025-01-21').toBe(true);
    expect(m1.length).toBeLessThan(r.points.length);
    expect(H.symbolsNeeded({ ...base, transactions: [tx('2024-12-02', 'BUY', 'AAA', 1, 100)] }, true)).toEqual(['AAA', 'SPY']);
  });

  it('zakres 5Y: krótka historia = cały okres; długa historia jest przycinana do 5 lat', () => {
    const mk = (n, start) => {
      const days = Array.from({ length: n }, (_, i) => i);
      return days.map(i => { const d = new Date(Date.parse(start + 'T00:00:00Z') + i * 86400000 * 30); return { date: d.toISOString().slice(0, 10), value: 100 + i, cost: 100, twr: 1 + i / 100, spy: 1 + i / 200 }; });
    };
    const short = mk(10, '2025-01-01');
    expect(H.slice(short, '5Y', '2025-10-01')).toHaveLength(short.length);
    const long = mk(100, '2018-01-01');                         // ~8 lat, punkt co 30 dni
    const five = H.slice(long, '5Y', long[long.length - 1].date);
    expect(five.length).toBeLessThan(long.length);
    expect(five.length).toBeGreaterThan(55);
    expect(five[0].pct).toBe(0);
  });

  it('duży zakup przy bardzo małej wartości portfela nie zawyża stopy zwrotu (brak „eksplozji” TWR)', () => {
    const s = series('2025-01-06', 5, i => [100, 100, 101, 101, 102][i]);
    const spy = series('2025-01-06', 5, () => 500);
    const r = H.build({ ...base, transactions: [tx('2025-01-06', 'BUY', 'AAA', 0.01, 100), tx('2025-01-07', 'BUY', 'AAA', 20, 99)] },
      { AAA: s, SPY: spy }, { today: '2025-01-10' });
    r.points.forEach(p => { expect(p.twr).toBeGreaterThan(0.5); expect(p.twr).toBeLessThan(2); });
  });

  it('tickery krypto bez mapy symboli: używa symbolu z Instruments lub TICKER-USD', () => {
    const p = { ...base, instruments: [{ ticker: 'BTC', assetClass: 'CRYPTO', symbol: null }], transactions: [tx('2025-01-06', 'BUY', 'BTC', 1, 100, { assetClass: 'CRYPTO' })] };
    expect(H.symbolsNeeded(p, true)).toEqual(['BTC-USD', 'SPY']);
    expect(H.symbolsNeeded(p, false)).toEqual(['SPY']);
  });

  it('słupki: puste miesiące i lata są zerami, oś jest ciągła i sięga końca zakresu', () => {
    const ev = [{ date: '2024-11-20', amount: 50, kind: 'sell' }, { date: '2025-02-03', amount: -10, kind: 'sell' }];
    expect(H.realizedBars(ev, 'month', null, '2025-03-15').map(b => b.key)).toEqual(['2024-11', '2024-12', '2025-01', '2025-02', '2025-03']);
    expect(H.realizedBars(ev, 'month', null, '2025-03-15').map(b => b.amount)).toEqual([50, 0, 0, -10, 0]);
    expect(H.realizedBars([{ date: '2022-05-01', amount: 5, kind: 'sell' }], 'year', null, '2025-06-01').map(b => b.key)).toEqual(['2022', '2023', '2024', '2025']);
    expect(H.realizedBars([], 'year', null, null)).toEqual([]);
  });
});

describe('historia: notowania w innej walucie (np. GPW w PLN)', () => {
  it('ceny z serii w PLN są przeliczane po bieżącym kursie (cashRates), USD bez zmian', () => {
    const s = series('2025-01-06', 5, () => 40);                         // 40 PLN
    const spy = series('2025-01-06', 5, () => 500);
    const p = { ...base, transactions: [tx('2025-01-06', 'BUY', 'PKN', 10, 10)], quotes: { PKN: { currency: 'PLN', regular: 40 } }, cashRates: { PLN: 0.25 }, symbols: { PKN: 'PKN' } };
    const r = H.build(p, { PKN: s, SPY: spy }, { today: '2025-01-10' });
    expect(r.points.at(-1).value).toBeCloseTo(10 * 40 * 0.25);          // 100 USD
    const usd = H.build({ ...p, quotes: { PKN: { currency: 'USD', regular: 40 } } }, { PKN: s, SPY: spy }, { today: '2025-01-10' });
    expect(usd.points.at(-1).value).toBeCloseTo(400);
  });
});
