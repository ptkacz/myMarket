import { describe, it, expect } from 'vitest';
import { loadMM, tx, quote, payload } from './load.js';

const MM = loadMM();
const withFx = (p, extra = {}) => Object.assign(payload(p), { usdPln: { rate: 4, date: '2026-12-18' } }, extra);
const run = p => { const c = MM.pln.convert(p); return { c, r: MM.engine.compute(c.payload, {}) }; };

describe('widok PLN', () => {
  it('koszt wg kursu z dnia zakupu, wartość wg dzisiejszego kursu, wynik zawiera efekt walutowy', () => {
    const p = withFx({
      transactions: [tx('2026-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 3.5 })],
      quotes: { AAA: quote(120, 120) }
    });
    const { r } = run(p);
    expect(r.base).toBe('PLN');
    const a = r.positions[0];
    expect(a.cost).toBeCloseTo(10 * 100 * 3.5);       // 3500 zł
    expect(a.value).toBeCloseTo(10 * 120 * 4);        // 4800 zł
    expect(a.pnl).toBeCloseTo(1300);                  // zysk w USD to 200 $ (=800 zł), reszta to kurs
    expect(a.avgCost).toBeCloseTo(350);
  });

  it('sprzedaż: wynik zrealizowany liczony po kursach z dni transakcji', () => {
    const p = withFx({
      transactions: [tx('2026-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4 }), tx('2026-06-02', 'SELL', 'AAA', 10, 150, { fxPln: 3.6 })],
      quotes: { AAA: quote(150, 150) }
    });
    const { r } = run(p);
    expect(r.closed[0].cost).toBeCloseTo(4000);
    expect(r.closed[0].proceeds).toBeCloseTo(5400);
    expect(r.closed[0].pnl).toBeCloseTo(1400);
  });

  it('transakcje wprowadzone w PLN zostają bez zmian; brakujący kurs → najbliższy znany + ostrzeżenie', () => {
    const p = withFx({
      transactions: [
        tx('2026-01-02', 'BUY', 'AAA', 1, 100, { fxPln: 3 }),
        tx('2026-01-05', 'BUY', 'BBB', 1, 360, { currency: 'PLN', fxPln: 3.6 }),
        tx('2026-01-06', 'BUY', 'CCC', 1, 100, { fxPln: null })
      ],
      quotes: { AAA: quote(100, 100), BBB: quote(100, 100), CCC: quote(100, 100) }
    });
    const { r } = run(p);
    const by = t => r.positions.find(x => x.ticker === t);
    expect(by('BBB').cost).toBeCloseTo(360);
    expect(by('CCC').cost).toBeCloseTo(360);          // najbliższy w czasie kurs: 3.6 z 2026-01-05 (1 dzień) zamiast 3.0 z 01-02 (4 dni)
    expect(r.warnings.some(w => w.code === 'PLN_FX_APPROX')).toBe(true);
  });

  it('dywidenda i podatek u źródła są przeliczane po kursie z dnia', () => {
    const p = withFx({
      transactions: [tx('2026-01-02', 'BUY', 'AAA', 10, 100, { fxPln: 4 }), tx('2026-03-02', 'DIVIDEND', 'AAA', 10, 1, { fxPln: 4, fee: 1.5 })],
      quotes: { AAA: quote(100, 100) }
    });
    const { r } = run(p);
    expect(r.positions[0].dividends).toBeCloseTo((10 - 1.5) * 4);
  });

  it('gotówka i cele z watchlisty są przeliczane; widok niedostępny bez żadnego kursu', () => {
    const p = withFx({ cash: [{ currency: 'USD', amount: 100 }], transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10, { fxPln: 4 })], quotes: { AAA: quote(10, 10) } });
    const { r } = run(p);
    expect(r.cash.value).toBeCloseTo(400);
    const bare = payload({ transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10)], quotes: { AAA: quote(10, 10) } });
    expect(MM.pln.available(bare)).toBe(false);
    expect(MM.pln.available(p)).toBe(true);
  });

  it('bez usdPln z backendu używa ostatniego kursu z transakcji', () => {
    const p = payload({ transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10, { fxPln: 3.9 })], quotes: { AAA: quote(10, 10) } });
    expect(MM.pln.todayRate(p)).toMatchObject({ rate: 3.9, fallback: true });
  });

  it('nie zmienia danych wejściowych', () => {
    const p = withFx({ transactions: [tx('2026-01-02', 'BUY', 'AAA', 1, 10, { fxPln: 4 })], quotes: { AAA: quote(10, 10) } });
    const snap = JSON.stringify(p);
    MM.pln.convert(p);
    expect(JSON.stringify(p)).toBe(snap);
  });
});

describe('widok PLN: notowania w PLN (GPW)', () => {
  it('cena w PLN zostaje bez przeliczenia, cena w USD × kurs; koszt transakcji w PLN bez zmian', () => {
    const p = payload({
      transactions: [tx('2026-01-02', 'BUY', 'PKN', 10, 60, { currency: 'PLN', fxPln: 4 }), tx('2026-01-02', 'BUY', 'AAA', 1, 100, { fxPln: 4 })],
      quotes: { PKN: quote(80, 78, { currency: 'PLN' }), AAA: quote(120, 120) }
    });
    Object.assign(p, { usdPln: { rate: 4, date: '2026-12-18' }, cashRates: { PLN: 0.25 } });
    const r = MM.engine.compute(MM.pln.convert(p).payload, {});
    const by = t => r.positions.find(x => x.ticker === t);
    expect(by('PKN').value).toBeCloseTo(800);
    expect(by('PKN').cost).toBeCloseTo(600);
    expect(by('AAA').value).toBeCloseTo(480);
  });
});
