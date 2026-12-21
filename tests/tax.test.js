import { describe, it, expect } from 'vitest';
import { loadMM, tx, payload } from './load.js';

const MM = loadMM();
const run = (transactions, year, extra = {}) => MM.tax.compute(Object.assign(payload({ transactions }), extra), { year });
const near = (a, b) => expect(a).toBeCloseTo(b, 2);

describe('PIT-38 (FIFO, PLN)', () => {
  it('FIFO: sprzedaż zdejmuje najstarsze partie, koszt i przychód po kursach z dni transakcji', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4.0 }),
      tx('2025-02-03', 'BUY', 'AAA', 10, 200, { fxPln: 4.2 }),
      tx('2025-06-02', 'SELL', 'AAA', 15, 300, { fxPln: 3.8 })
    ], 2025);
    const s = r.stocks.rows[0];
    near(s.proceeds, 15 * 300 * 3.8);                          // 17 100
    near(s.costs, 10 * 100 * 4.0 + 5 * 200 * 4.2);             // 4 000 + 4 200
    near(r.stocks.income, 17100 - 8200);
    expect(s.lots.map(l => l.qty)).toEqual([10, 5]);
    expect(r.stocks.base).toBe(Math.round(8900));
    expect(r.stocks.tax).toBe(Math.round(8900 * 0.19));
  });

  it('kolejna sprzedaż zaczyna od reszty partii; opłaty wchodzą do kosztów', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4, fee: 5 }),
      tx('2025-03-02', 'SELL', 'AAA', 4, 150, { fxPln: 4, fee: 2 }),
      tx('2025-04-02', 'SELL', 'AAA', 6, 150, { fxPln: 4, fee: 2 })
    ], 2025);
    near(r.stocks.costs, (1000 + 5) * 4 + 2 * 4 * 2);        // koszt zakupu z opłatą + 2 opłaty za sprzedaż
    near(r.stocks.income, 10 * 150 * 4 - r.stocks.costs);
  });

  it('podział (split) zachowuje koszt, zmienia ilość; sprzedaż po splicie', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4 }),
      tx('2025-02-02', 'SPLIT', 'AAA', 2, 0, { fxPln: 4 }),
      tx('2025-03-02', 'SELL', 'AAA', 20, 60, { fxPln: 4 })
    ], 2025);
    near(r.stocks.costs, 4000);
    near(r.stocks.proceeds, 20 * 60 * 4);
    expect(r.warnings.some(w => w.code === 'TAX_SALE_NO_LOTS')).toBe(false);
  });

  it('rok podatkowy wg daty sprzedaży; partie z poprzednich lat schodzą FIFO', () => {
    const t = [
      tx('2024-05-02', 'BUY', 'AAA', 10, 100, { fxPln: 4 }),
      tx('2024-06-02', 'SELL', 'AAA', 5, 120, { fxPln: 4 }),
      tx('2025-06-02', 'SELL', 'AAA', 5, 130, { fxPln: 4 })
    ];
    expect(run(t, 2024).years).toEqual([2025, 2024]);
    near(run(t, 2024).stocks.income, 5 * 120 * 4 - 5 * 100 * 4);
    near(run(t, 2025).stocks.income, 5 * 130 * 4 - 5 * 100 * 4);
  });

  it('strata: podatek 0, wynik ujemny; kryptowaluty w osobnej sekcji', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 1, 100, { fxPln: 4 }), tx('2025-02-02', 'SELL', 'AAA', 1, 50, { fxPln: 4 }),
      tx('2025-01-02', 'BUY', 'BTC', 1, 100, { fxPln: 4, assetClass: 'CRYPTO' }), tx('2025-02-02', 'SELL', 'BTC', 1, 200, { fxPln: 4, assetClass: 'CRYPTO' })
    ], 2025);
    near(r.stocks.income, -200);
    expect(r.stocks.tax).toBe(0);
    near(r.crypto.income, 400);
    expect(r.crypto.tax).toBe(76);
  });

  it('opłata w BTC przy zakupie zmniejsza ilość partii (koszt zostaje cały)', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'BTC', 1, 100, { fxPln: 4, assetClass: 'CRYPTO', feeBtc: 0.1 }),
      tx('2025-02-02', 'SELL', 'BTC', 0.9, 200, { fxPln: 4, assetClass: 'CRYPTO' })
    ], 2025);
    near(r.crypto.costs, 400);                 // cały koszt partii (0.9 użyteczne, zdjęte w całości)
    expect(r.warnings.some(w => w.code === 'TAX_SALE_NO_LOTS')).toBe(false);
  });

  it('dywidendy: brutto, podatek u źródła, szacunek różnicy do 19% (zaliczenie do 15%)', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4 }),
      tx('2025-03-02', 'DIVIDEND', 'AAA', 10, 1, { fxPln: 4, fee: 1.5 })
    ], 2025);
    near(r.dividends.gross, 40);
    near(r.dividends.foreignTax, 6);
    expect(r.dividends.due).toBe(Math.round(40 * 0.19 - 6));     // 15% zaliczone → ok. 2 zł
  });

  it('sprzedaż ponad stan → ostrzeżenie; brak kursu → najbliższy znany + ostrzeżenie; transakcje w PLN bez przeliczenia', () => {
    const r = run([
      tx('2025-01-02', 'BUY', 'AAA', 1, 100, { fxPln: 4 }),
      tx('2025-02-02', 'SELL', 'AAA', 2, 100, { fxPln: null }),
      tx('2025-03-02', 'BUY', 'BBB', 1, 360, { currency: 'PLN', fxPln: 3.6 }),
      tx('2025-04-02', 'SELL', 'BBB', 1, 400, { currency: 'PLN', fxPln: 3.6 })
    ], 2025);
    expect(r.warnings.map(w => w.code)).toEqual(expect.arrayContaining(['TAX_SALE_NO_LOTS', 'TAX_FX_APPROX']));
    const b = r.stocks.rows.find(x => x.ticker === 'BBB');
    near(b.income, 40);
  });

  it('CSV zawiera nagłówek i wiersze sprzedaży z przecinkiem dziesiętnym', () => {
    const r = run([tx('2025-01-02', 'BUY', 'AAA', 1, 100, { fxPln: 4 }), tx('2025-02-02', 'SELL', 'AAA', 1, 150, { fxPln: 4 })], 2025);
    const csv = MM.tax.toCsv(r);
    expect(csv).toContain('Sekcja;Data;Ticker');
    expect(csv).toContain('Akcje/ETF;2025-02-02;AAA;1,00000000;150,0000;USD;4,0000;600,00;400,00;200,00');
  });
});
