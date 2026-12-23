// Uruchamia apps-script/Code.gs w izolowanym kontekście Node z atrapami usług Google
// (SpreadsheetApp, CacheService, UrlFetchApp, Utilities…), żeby testować backend bez Google.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const CODE = fileURLToPath(new URL('../apps-script/Code.gs', import.meta.url));

/** Arkusz w pamięci: tablica wierszy (wiersz 1 = nagłówki). */
export class FakeSheet {
  constructor(name, rows = []) { this.name = name; this.rows = rows.map(r => r.slice()); this.hidden = false; this.formulas = {}; }
  getName() { return this.name; }
  hideSheet() { this.hidden = true; return this; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  getMaxColumns() { return Math.max(26, this.getLastColumn()); }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.rows.length), Math.max(1, this.getLastColumn())); }
  deleteRow(n) { this.rows.splice(n - 1, 1); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    const cell = (i, j) => (sh.rows[r - 1 + i] || [])[c - 1 + j];
    const range = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = cell(i, j); return v === undefined ? '' : v; })),
      getValue: () => { const v = cell(0, 0); return v === undefined ? '' : v; },
      setValue: v => { sh._set(r - 1, c - 1, v); return range; },
      setValues: vals => { vals.forEach((row, i) => row.forEach((v, j) => sh._set(r - 1 + i, c - 1 + j, v))); return range; },
      setFormulas: f => { f.forEach((row, i) => row.forEach((v, j) => { sh.formulas[`${r + i},${c + j}`] = v; sh._set(r - 1 + i, c - 1 + j, ''); })); return range; },
      setFontWeight() { return range; }, setNumberFormat() { return range; }, setBackground() { return range; }, setFontColor() { return range; }
    };
    return range;
  }
  _set(i, j, v) { while (this.rows.length <= i) this.rows.push([]); const row = this.rows[i]; while (row.length <= j) row.push(''); row[j] = v; }
}

/** @param opts { now: unix seconds, sheets: FakeSheet[], fetch: (url, params) => {code, body, headers} } */
export function loadGas(opts = {}) {
  const state = { now: opts.now || 1766000000, cache: new Map(), fetchLog: [], sheets: opts.sheets || [], sleeps: 0 };
  const nowMs = () => state.now * 1000;
  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(nowMs()); else super(...a); }
    static now() { return nowMs(); }
    static [Symbol.hasInstance](x) { return x instanceof Date; }
  }
  const fmtDate = (d, tz, pattern) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    if (pattern !== 'yyyy-MM-dd') throw new Error('unsupported pattern ' + pattern);
    return parts;
  };
  const response = r => ({
    getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)),
    getAllHeaders: () => r.headers || {}
  });
  const fetchOne = (url, params) => {
    state.fetchLog.push(url);
    const r = opts.fetch ? opts.fetch(url, params, state) : { code: 404, body: '' };
    return response(r || { code: 404, body: '' });
  };
  const ss = {
    getSpreadsheetTimeZone: () => 'Europe/Warsaw',
    getSheetByName: n => state.sheets.find(s => s.name === n) || null,
    insertSheet: n => { const s = new FakeSheet(n); state.sheets.push(s); return s; },
    getSheets: () => state.sheets
  };
  const context = {
    Date: FakeDate, Intl, Math, JSON, console, parseFloat, isFinite, isNaN, Object, Array, String, Number, RegExp,
    Utilities: {
      formatDate: fmtDate, sleep: () => { state.sleeps++; }, getUuid: () => '00000000-0000-0000-0000-000000000000'
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => { const e = state.cache.get(k); return e && e.exp > state.now ? e.v : null; },
        getAll: ks => { const o = {}; ks.forEach(k => { const e = state.cache.get(k); if (e && e.exp > state.now) o[k] = e.v; }); return o; },
        put: (k, v, ttl = 600) => { state.cache.set(k, { v, exp: state.now + ttl, ttl }); },
        putAll: (obj, ttl = 600) => { Object.keys(obj).forEach(k => state.cache.set(k, { v: obj[k], exp: state.now + ttl, ttl })); },
        remove: k => { state.cache.delete(k); }
      })
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'tok', setProperty() {}, deleteProperty() {} }) },
    UrlFetchApp: { fetch: fetchOne, fetchAll: reqs => reqs.map(r => fetchOne(r.url, r)) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, newDataValidation() { throw new Error('not stubbed'); } },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } }
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(CODE, 'utf8'), context, { filename: 'Code.gs' });
  // `const` z Code.gs nie trafiają na obiekt kontekstu — udostępniamy potrzebne funkcje przez eval
  const get = name => vm.runInContext(name, context);
  return { state, ss, get, fn: new Proxy({}, { get: (_, n) => get(n) }) };
}

// --- Pomocnicze generatory odpowiedzi Yahoo --------------------------------------------------------
export function yahooChart({ symbol, price, prev, chartPrev = prev * 0.9, crypto = false, now, closes = null, periods = null, regularTime = null, tz = 'America/New_York', extra = {} }) {
  const regTime = regularTime || now - 600;
  const ts = [], cl = [];
  if (closes) closes.forEach(([t, c]) => { ts.push(t); cl.push(c); });
  return {
    code: 200,
    body: {
      chart: {
        result: [{
          meta: {
            symbol, regularMarketPrice: price, regularMarketTime: regTime, previousClose: prev,
            // jak w prawdziwej odpowiedzi range=2d: zamknięcie sprzed początku wykresu, czyli o sesję starsze niż previousClose
            chartPreviousClose: chartPrev,
            instrumentType: crypto ? 'CRYPTOCURRENCY' : 'EQUITY', exchangeTimezoneName: tz, gmtoffset: -18000,
            currentTradingPeriod: periods ? { pre: { start: periods[0], end: periods[1] }, regular: { start: periods[1], end: periods[2] }, post: { start: periods[2], end: periods[3] } } : undefined,
            ...extra
          },
          timestamp: ts, indicators: { quote: [{ close: cl }] }
        }]
      }
    }
  };
}
