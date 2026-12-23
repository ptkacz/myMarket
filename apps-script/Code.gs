/**
 * myMarket — backend (Google Apps Script)
 * ---------------------------------------------------------------------------
 * Setup: Google Sheets → Extensions → Apps Script → paste this ENTIRE file
 * into Code.gs → Save → reload Sheet → menu "myMarket" → "1. Setup sheet".
 * Details: docs/SETUP.md
 *
 * Principle: backend returns RAW sheet data + quotes + earnings.
 * All calculations (positions, averages, P/L, shares) run on the frontend.
 */

const API_VERSION = 1;
const APP_VERSION = '1.20.1';

const SHEETS = {
  START: 'Start',
  STOCKS: 'Stocks',
  CRYPTO: 'Crypto',
  WATCHLIST: 'Watchlist',
  INSTRUMENTS: 'Instruments',
  CATEGORIES: 'Categories',
  CASH: 'Cash',
  SETTINGS: 'Settings',
  QUOTES: '_Quotes'
};

const LEGACY_SHEETS = {
  Stocks: 'Akcje',
  Crypto: 'Krypto',
  Instruments: 'Instrumenty',
  Categories: 'Kategorie',
  Cash: 'Gotówka',
  Settings: 'Ustawienia',
  _Quotes: '_Kursy'
};

const TX_HEADERS = ['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'FX PLN (auto)', 'Note'];
const CRYPTO_TX_HEADERS = ['Trade Date', 'Settle Date', 'Type', 'Ticker', 'Quantity', 'Price', 'Currency', 'Fee', 'Fee BTC', 'FX PLN (auto)', 'Note'];
const TX_FIELDS = {
  tradedate: 'tradeDate', datatransakcji: 'tradeDate',
  settledate: 'settleDate', datarozliczenia: 'settleDate',
  type: 'type', typ: 'type',
  ticker: 'ticker',
  quantity: 'quantity', ilosc: 'quantity',
  price: 'price', cena: 'price',
  currency: 'currency', waluta: 'currency',
  fee: 'fee', prowizja: 'fee',
  feebtc: 'feeBtc', btcfee: 'feeBtc', prowizjabtc: 'feeBtc', feeasset: 'feeBtc', feecrypto: 'feeBtc',
  fxplnauto: 'fxPln', fxpln: 'fxPln', kursplnauto: 'fxPln', kurspln: 'fxPln',
  note: 'note', notatka: 'note'
};
const TX_CANONICAL = {
  tradeDate: 'Trade Date', settleDate: 'Settle Date', type: 'Type', ticker: 'Ticker',
  quantity: 'Quantity', price: 'Price', currency: 'Currency', fee: 'Fee', feeBtc: 'Fee BTC', fxPln: 'FX PLN (auto)', note: 'Note'
};

const INSTR_HEADERS = ['Ticker', 'Name', 'Category', 'Asset Class', 'Quote Symbol', 'Currency', 'Color'];
const INSTR_FIELDS = {
  ticker: 'ticker',
  name: 'name', nazwa: 'name',
  category: 'category', kategoria: 'category',
  assetclass: 'assetClass', klasaaktywa: 'assetClass',
  quotesymbol: 'symbol', symbolnotowan: 'symbol',
  currency: 'currency', waluta: 'currency',
  color: 'color', kolor: 'color',
  max: 'maxPct', maxpct: 'maxPct', limit: 'maxPct', limitpct: 'maxPct', maxposition: 'maxPct', maxudzial: 'maxPct'
};
const INSTR_CANONICAL = {
  ticker: 'Ticker', name: 'Name', category: 'Category', assetClass: 'Asset Class',
  symbol: 'Quote Symbol', currency: 'Currency', color: 'Color', maxPct: 'Max %'
};

const CAT_HEADERS = ['Category', 'Color'];
const CAT_FIELDS = { category: 'name', kategoria: 'name', color: 'color', kolor: 'color', max: 'maxPct', maxpct: 'maxPct', limit: 'maxPct', limitpct: 'maxPct', maxudzial: 'maxPct' };
const CAT_CANONICAL = { name: 'Category', color: 'Color', maxPct: 'Max %' };

const CASH_HEADERS = ['Currency', 'Balance', 'Description'];
const CASH_FIELDS = { currency: 'currency', waluta: 'currency', balance: 'amount', saldo: 'amount', description: 'label', opis: 'label' };
const CASH_CANONICAL = { currency: 'Currency', amount: 'Balance', label: 'Description' };

const WATCH_HEADERS = ['Ticker', 'Buy ≤', 'Sell ≥', 'Note'];
const WATCH_FIELDS = {
  ticker: 'ticker',
  buy: 'buyTarget', kup: 'buyTarget', kupno: 'buyTarget', cenadocelowa: 'buyTarget',
  sell: 'sellTarget', sprzedaj: 'sellTarget', sprzedaz: 'sellTarget',
  note: 'note', notatka: 'note'
};
const WATCH_CANONICAL = { ticker: 'Ticker', buyTarget: 'Buy ≤', sellTarget: 'Sell ≥', note: 'Note' };

const SETTINGS_HEADERS = ['Setting', 'Value', 'Description'];
const SETTINGS_FIELDS = { setting: 'key', ustawienie: 'key', value: 'val', wartosc: 'val', description: 'desc', opis: 'desc' };
const SETTINGS_CANONICAL = { key: 'Setting', val: 'Value', desc: 'Description' };

const SETTING_KEYS = {
  NAME: 'Portfolio Name',
  BASE: 'Base Currency',
  FRONTEND: 'App URL (Frontend)',
  API: 'API URL (Web App)'
};

const LEGACY_SETTING_KEYS = {
  'Nazwa portfela': SETTING_KEYS.NAME,
  'Waluta bazowa': SETTING_KEYS.BASE,
  'Adres aplikacji (frontend)': SETTING_KEYS.FRONTEND,
  'Adres API (Web App)': SETTING_KEYS.API
};

const PROP_TOKEN = 'API_TOKEN';

// Legenda kolorów w zakładkach Instruments i Categories (do skopiowania w kolumnę Color).
// Kolory nie są przydzielane automatycznie — wpisuje je użytkownik.
const LEGEND_TITLE = 'Color legend';
const COLOR_LEGEND = [
  ['#2563EB', 'Blue'], ['#10B981', 'Green'], ['#E11D48', 'Red'], ['#F97316', 'Orange'],
  ['#7C3AED', 'Purple'], ['#06B6D4', 'Cyan'], ['#EAB308', 'Yellow'], ['#DB2777', 'Pink'],
  ['#0D9488', 'Teal'], ['#64748B', 'Gray'],
  ['#4F46E5', 'Indigo'], ['#84CC16', 'Lime'], ['#0EA5E9', 'Sky blue'], ['#92400E', 'Brown'],
  ['#C026D3', 'Magenta'], ['#166534', 'Dark green'], ['#FB7185', 'Coral'], ['#CA8A04', 'Gold'],
  ['#1E3A8A', 'Navy'], ['#0F172A', 'Black']
];

// ===========================================================================
// 1. API (Web App)
// ===========================================================================

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (!checkToken_(p.token)) {
      return json_({ error: 'UNAUTHORIZED', message: 'Invalid or missing token. Generate a link in menu myMarket → 2. Connect app.' });
    }
    const action = p.action || 'portfolio';
    if (action === 'ping') return json_({ ok: true, apiVersion: API_VERSION, appVersion: APP_VERSION });
    if (action === 'portfolio') return json_(buildPortfolio_({ fresh: p.fresh === '1' }));
    if (action === 'history') return json_(getHistory_(String(p.symbols || '').split(',').filter(Boolean), String(p.from || ''), p.fresh === '1'));
    return json_({ error: 'UNKNOWN_ACTION', message: 'Unknown action: ' + action });
  } catch (err) {
    return json_({ error: 'SERVER_ERROR', message: String((err && err.message) || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkToken_(token) {
  const expected = PropertiesService.getScriptProperties().getProperty(PROP_TOKEN);
  return !!expected && !!token && String(token) === expected;
}

function getSheetAny_(ss, name) {
  return ss.getSheetByName(name) || (LEGACY_SHEETS[name] ? ss.getSheetByName(LEGACY_SHEETS[name]) : null);
}

/** Ostrzeżenie z kodem i parametrami (frontend tłumaczy je na wybrany język; `message` to angielski zapas). */
function warn_(warnings, level, code, where, params, message) {
  warnings.push({ level: level, code: code, where: where, params: params || {}, message: message });
}

/**
 * JEDEN wybór symbolu notowań dla tickera (frontend dostaje gotową mapę `symbols`):
 * 1) Quote Symbol z Instruments, 2) ticker z myślnikiem spoza Instruments (np. BTC-USD) bez zmian,
 * 3) krypto → TICKER-USD, 4) sam ticker.
 */
function resolveSymbol_(ticker, instr, isCrypto) {
  if (instr && instr.symbol) return instr.symbol;
  if (!instr && ticker.indexOf('-') !== -1) return ticker;
  return isCrypto ? ticker + '-USD' : ticker;
}

// Waluty, których para z USD notowana jest jako XXXUSD=X (USD za 1 jednostkę); pozostałe jako USDXXX=X
const CASH_MAJORS = { EUR: 1, GBP: 1, AUD: 1, NZD: 1 };

function cashPairSymbol_(cur) {
  return CASH_MAJORS[cur] ? cur + 'USD=X' : 'USD' + cur + '=X';
}

/** Ile USD kosztuje 1 jednostka waluty `cur` (null gdy brak kursu). */
function cashRateToUsd_(cur, q) {
  if (!q || !(q.regular > 0)) return null;
  return CASH_MAJORS[cur] ? q.regular : 1 / q.regular;
}

function buildPortfolio_(opts) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  const warnings = [];
  const fresh = !!(opts && opts.fresh);

  const settings = readSettings_(ss);
  const base = String(settings[SETTING_KEYS.BASE] || 'USD').toUpperCase();
  const instruments = readInstruments_(ss, warnings);
  const transactions = readTransactions_(ss, SHEETS.STOCKS, 'STOCK', tz, warnings)
    .concat(readTransactions_(ss, SHEETS.CRYPTO, 'CRYPTO', tz, warnings));
  resolveMissingFx_(ss, transactions, warnings);
  const cash = readCash_(ss, warnings);
  const categories = readCategories_(ss);
  const watchlist = readWatchlist_(ss);

  const instrByTicker = {};
  instruments.forEach(function (i) { instrByTicker[i.ticker] = i; });
  const cryptoTickers = {};
  transactions.forEach(function (t) { if (t.assetClass === 'CRYPTO') cryptoTickers[t.ticker] = true; });
  const isCryptoTicker = function (ticker) {
    const i = instrByTicker[ticker];
    return i ? i.assetClass === 'CRYPTO' : (!!cryptoTickers[ticker] || ticker.indexOf('-USD') !== -1);
  };
  const stockLike = function (ticker) {
    const i = instrByTicker[ticker];
    return i ? i.assetClass === 'STOCK' : !isCryptoTicker(ticker);
  };

  // Net quantity per ticker → open positions
  const net = {};
  // (chronologicznie, bo split mnoży ilość posiadaną w danym dniu)
  transactions.slice().sort(function (a, b) {
    return String(a.tradeDate || '').localeCompare(String(b.tradeDate || '')) || (a.row - b.row);
  }).forEach(function (t) {
    if (t.type === 'DIVIDEND') return;                       // dywidenda nie zmienia ilości
    if (t.type === 'SPLIT') { net[t.ticker] = (net[t.ticker] || 0) * t.quantity; return; }
    const feeBtc = t.feeBtc || 0;
    const delta = t.type === 'BUY' ? Math.max(0, t.quantity - feeBtc) : -(t.quantity + feeBtc);
    net[t.ticker] = (net[t.ticker] || 0) + delta;
  });

  // Tickery z transakcjami z ostatnich 7 dni — kurs potrzebny do zmiany dziennej także
  // dla pozycji zamkniętych dzisiaj
  const recentIso = Utilities.formatDate(new Date(Date.now() - 7 * 86400000), tz, 'yyyy-MM-dd');
  const recent = {};
  transactions.forEach(function (t) { if (t.tradeDate && t.tradeDate >= recentIso) recent[t.ticker] = true; });

  // Symbole do notowań: otwarte (i niedawno zamknięte) pozycje + Watchlist (bez duplikatów)
  const symbolsMap = {};
  const symbols = [];
  const stockSymbols = [];
  const register = function (ticker) {
    const sym = resolveSymbol_(ticker, instrByTicker[ticker], isCryptoTicker(ticker));
    symbolsMap[ticker] = sym;
    if (symbols.indexOf(sym) === -1) symbols.push(sym);
    return sym;
  };
  Object.keys(net).forEach(function (ticker) {
    const isOpen = net[ticker] > 1e-9;
    if (!isOpen && !recent[ticker]) return;
    const sym = register(ticker);
    if (isOpen && stockLike(ticker) && stockSymbols.indexOf(sym) === -1) stockSymbols.push(sym);
  });
  watchlist.forEach(function (w) {
    const sym = register(w.ticker);
    if (stockLike(w.ticker) && stockSymbols.indexOf(sym) === -1) stockSymbols.push(sym);
  });

  // Gotówka w innych walutach → kursy walut do USD (tylko dla waluty bazowej USD)
  const cashPairs = {};
  if (base === 'USD') {
    cash.forEach(function (c) {
      if (c.currency && c.currency !== 'USD' && !cashPairs[c.currency]) {
        const sym = cashPairSymbol_(c.currency);
        cashPairs[c.currency] = sym;
        if (symbols.indexOf(sym) === -1) symbols.push(sym);
      }
    });
  }

  const quotes = symbols.length ? getQuotes_(symbols, fresh) : {};

  // Notowania w innej walucie niż USD (np. spółki z GPW w PLN) → kurs waluty do USD (te same pary co dla gotówki).
  // Waluty z częściami ułamkowymi (np. „GBp” — pensy) nie są obsługiwane: silnik pokaże ostrzeżenie.
  const cashCurrencies = {};
  Object.keys(cashPairs).forEach(function (c) { cashCurrencies[c] = true; });
  if (base === 'USD') {
    const need = {};
    Object.keys(quotes).forEach(function (s) {
      const c = quotes[s] && quotes[s].currency;
      if (c && c !== 'USD' && /^[A-Z]{3}$/.test(c) && !cashPairs[c]) need[c] = true;
    });
    instruments.forEach(function (i) {
      const c = i.currency;
      if (c && c !== 'USD' && /^[A-Z]{3}$/.test(c) && !cashPairs[c]) need[c] = true;
    });
    const extra = [];
    Object.keys(need).forEach(function (c) {
      const sym = cashPairSymbol_(c);
      cashPairs[c] = sym;
      extra.push(sym);
    });
    if (extra.length) {
      const eq = getQuotes_(extra, fresh);
      extra.forEach(function (s) { if (eq[s]) quotes[s] = eq[s]; });
    }
  }
  const cashSymbolSet = {};
  Object.keys(cashPairs).forEach(function (c) { cashSymbolSet[cashPairs[c]] = true; });

  const cashRates = {};
  Object.keys(cashPairs).forEach(function (c) {
    const rate = cashRateToUsd_(c, quotes[cashPairs[c]]);
    if (rate !== null) cashRates[c] = round_(rate, 6);
    else if (cashCurrencies[c]) warn_(warnings, 'warn', 'NO_CASH_RATE', SHEETS.CASH, { currency: c }, 'No exchange rate for cash in ' + c + ' — balance skipped.');
  });
  // Pary walutowe służą tylko do przeliczeń gotówki — nie wysyłamy ich jako notowań
  Object.keys(cashSymbolSet).forEach(function (sym) { delete quotes[sym]; });

  symbols.forEach(function (s) {
    if (cashSymbolSet[s]) return;
    if (!quotes[s]) warn_(warnings, 'warn', 'NO_QUOTE', SHEETS.INSTRUMENTS, { symbol: s }, 'No quote found for symbol ' + s + ' — check Quote Symbol or ticker.');
  });

  const earnings = stockSymbols.length ? getEarnings_(stockSymbols, fresh) : {};

  return {
    apiVersion: API_VERSION,
    appVersion: APP_VERSION,
    generatedAt: new Date().toISOString(),
    portfolio: {
      name: settings[SETTING_KEYS.NAME] || 'My Portfolio',
      baseCurrency: base
    },
    instruments: instruments,
    transactions: transactions,
    cash: cash,
    cashRates: cashRates,
    categories: categories,
    watchlist: watchlist,
    symbols: symbolsMap,
    quotes: quotes,
    earnings: earnings,
    usdPln: todayUsdPln_(),
    warnings: warnings
  };
}

// ===========================================================================
// 2. READING SHEET DATA
// ===========================================================================

function normKey_(s) {
  return String(s || '').toLowerCase().replace(/ł/g, 'l')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function readTable_(ss, name, fieldMap) {
  const sh = getSheetAny_(ss, name);
  if (!sh) return null;
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const header = values[0].map(function (h) { return fieldMap[normKey_(h)] || null; });
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (row.every(function (v) { return v === '' || v === null; })) continue;
    const obj = { _row: r + 1 };
    header.forEach(function (f, i) { if (f && obj[f] === undefined) obj[f] = row[i]; });
    rows.push(obj);
  }
  return rows;
}

/**
 * Liczba z komórki: obsługuje liczby oraz tekst, np. „1 234,56”, „1,234.56”, „1.234,56”, „1.234.567”.
 * Gdy są oba separatory, dziesiętnym jest ten OSTATNI; pojedynczy przecinek traktujemy jako dziesiętny.
 */
function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (v === null || v === undefined || v === '') return null;
  let s = String(v).replace(/[\s\u00A0\u202F]/g, '').replace(/[^0-9.,\-+]/g, '');
  if (!/\d/.test(s)) return null;
  const neg = s.charAt(0) === '-';
  s = s.replace(/[+\-]/g, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    const dec = lastComma > lastDot ? ',' : '.';
    const thousands = dec === ',' ? '.' : ',';
    s = s.split(thousands).join('').replace(dec, '.');
  } else if (lastComma > -1) {
    s = (s.split(',').length > 2) ? s.split(',').join('') : s.replace(',', '.');
  } else if (lastDot > -1 && s.split('.').length > 2) {
    s = s.split('.').join('');
  }
  const n = parseFloat(s);
  return isFinite(n) ? (neg ? -n : n) : null;
}

function isoFromParts_(y, m, d) {
  if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

/**
 * Data z komórki → { iso, empty, invalid }. Rozpoznaje daty arkusza, numer seryjny oraz tekst:
 * 2026-01-15, 15.01.2026, 15/01/2026, 15-01-2026 (kolejność dzień-miesiąc-rok).
 */
function parseDate_(v, tz) {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return { iso: null, empty: false, invalid: true };
    return { iso: Utilities.formatDate(v, tz, 'yyyy-MM-dd'), empty: false, invalid: false };
  }
  if (v === null || v === undefined || String(v).trim() === '') return { iso: null, empty: true, invalid: false };
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) {  // numer seryjny arkusza (dni od 1899-12-30)
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return { iso: dt.toISOString().slice(0, 10), empty: false, invalid: false };
    }
    return { iso: null, empty: false, invalid: true };
  }
  const t = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(t);
  let iso = null;
  if (m) iso = isoFromParts_(+m[1], +m[2], +m[3]);
  else if ((m = /^(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4}|\d{2})\.?$/.exec(t))) {
    const y = m[3].length === 2 ? 2000 + (+m[3]) : +m[3];
    iso = isoFromParts_(y, +m[2], +m[1]);
  }
  return iso ? { iso: iso, empty: false, invalid: false } : { iso: null, empty: false, invalid: true };
}

function date_(v, tz) {
  return parseDate_(v, tz).iso;
}

function txType_(v) {
  const k = normKey_(v);
  if (['buy', 'kupno', 'kup', 'k', 'b'].indexOf(k) !== -1) return 'BUY';
  if (['sell', 'sprzedaz', 'sprzedam', 's'].indexOf(k) !== -1) return 'SELL';
  if (['dividend', 'dividends', 'dywidenda', 'div'].indexOf(k) !== -1) return 'DIVIDEND';
  if (['split', 'podzial', 'splitakcji'].indexOf(k) !== -1) return 'SPLIT';
  return null;
}

function assetClass_(v) {
  const k = normKey_(v);
  if (k === 'etf') return 'ETF';
  if (k === 'crypto' || k === 'krypto' || k === 'kryptowaluta') return 'CRYPTO';
  return 'STOCK';
}

function readTransactions_(ss, sheetName, assetClass, tz, warnings) {
  const rows = readTable_(ss, sheetName, TX_FIELDS);
  if (rows === null) return [];
  const out = [];
  rows.forEach(function (r) {
    const ticker = String(r.ticker || '').trim().toUpperCase();
    const type = txType_(r.type);
    let quantity = num_(r.quantity);
    const price = num_(r.price);
    let fee = num_(r.fee) || 0;
    if (type === 'DIVIDEND') {
      // Bez ilości: Price = łączna dywidenda brutto (jak na wyciągu z maklera), czyli 1 × kwota.
      // Wiersze z ilością (starszy zapis) liczymy jak dotąd: Quantity × Price na akcję.
      if (quantity === 0 || String(r.quantity === null || r.quantity === undefined ? '' : r.quantity).trim() === '') quantity = 1;
      fee = Math.abs(fee);   // makler pokazuje podatek często z minusem
    }
    const trade = parseDate_(r.tradeDate, tz);
    const settle = parseDate_(r.settleDate, tz);
    const missing = [];
    if (!ticker) missing.push('Ticker');
    if (!type) missing.push('Type (BUY/SELL/DIVIDEND/SPLIT)');
    if (!(quantity > 0)) missing.push('Quantity');
    // Split nie ma ceny (Quantity = współczynnik); pozostałe typy wymagają Price
    if (type !== 'SPLIT' && (price === null || price < 0)) missing.push('Price');
    if (trade.invalid) missing.push('Trade Date (use e.g. 2026-01-15 or 15.01.2026)');
    if (missing.length) {
      warn_(warnings, 'warn', 'SKIPPED_ROW', sheetName + ' — row ' + r._row, { fields: missing.join(', ') },
        'Skipped row, missing/invalid: ' + missing.join(', '));
      return;
    }
    if (trade.empty) {
      warn_(warnings, 'warn', 'NO_TRADE_DATE', sheetName + ' — row ' + r._row, {}, 'Trade Date is empty — the order of transactions may be wrong.');
    }
    out.push({
      source: sheetName,
      row: r._row,
      assetClass: assetClass,
      tradeDate: trade.iso,
      settleDate: settle.invalid ? null : settle.iso,
      type: type,
      ticker: ticker,
      quantity: quantity,
      price: price === null ? 0 : price,
      currency: String(r.currency || '').trim().toUpperCase() || null,
      fee: fee,
      feeBtc: num_(r.feeBtc) || 0,
      fxPln: num_(r.fxPln),
      note: r.note ? String(r.note) : ''
    });
  });
  return out;
}

function readInstruments_(ss, warnings) {
  const rows = readTable_(ss, SHEETS.INSTRUMENTS, INSTR_FIELDS) || [];
  const seen = {};
  const out = [];
  rows.forEach(function (r) {
    const ticker = String(r.ticker || '').trim().toUpperCase();
    if (!ticker) return;
    if (seen[ticker]) {
      warn_(warnings, 'info', 'DUPLICATE_TICKER', SHEETS.INSTRUMENTS + ' — row ' + r._row, { ticker: ticker }, 'Duplicate ticker ' + ticker + ' — first entry used.');
      return;
    }
    seen[ticker] = true;
    out.push({
      row: r._row,
      ticker: ticker,
      name: String(r.name || '').trim() || ticker,
      category: String(r.category || '').trim() || null,
      assetClass: assetClass_(r.assetClass),
      symbol: String(r.symbol || '').trim().toUpperCase() || null,
      currency: String(r.currency || '').trim().toUpperCase() || null,
      color: normColor_(r.color),
      maxPct: maxPct_(r.maxPct),
      active: true
    });
  });
  return out;
}

/** Limit udziału pozycji w portfelu (% — „25” albo „25%”; komórka z formatem procentowym daje 0,25 → 25). */
function maxPct_(v) {
  const n = num_(v);
  if (n === null || n <= 0) return null;
  const pct = n <= 1 ? n * 100 : n;
  return pct > 100 ? null : round_(pct, 2);
}

function readCategories_(ss) {
  const rows = readTable_(ss, SHEETS.CATEGORIES, CAT_FIELDS) || [];
  return rows
    .filter(function (r) { return String(r.name || '').trim(); })
    .map(function (r) { return { row: r._row, name: String(r.name).trim(), color: normColor_(r.color), maxPct: maxPct_(r.maxPct) }; });
}

function readCash_(ss, warnings) {
  const rows = readTable_(ss, SHEETS.CASH, CASH_FIELDS) || [];
  const out = [];
  rows.forEach(function (r) {
    const amount = num_(r.amount);
    if (amount === null) return;
    out.push({
      currency: String(r.currency || 'USD').trim().toUpperCase(),
      amount: amount,
      label: String(r.label || '').trim()
    });
  });
  return out;
}

function readWatchlist_(ss) {
  const rows = readTable_(ss, SHEETS.WATCHLIST, WATCH_FIELDS);
  if (!rows) return [];
  const seen = {};
  const out = [];
  rows.forEach(function (r) {
    const ticker = String(r.ticker || '').trim().toUpperCase();
    if (!ticker || seen[ticker]) return;
    seen[ticker] = true;
    const buyTarget = num_(r.buyTarget);
    const sellTarget = num_(r.sellTarget);
    out.push({
      row: r._row,
      ticker: ticker,
      buyTarget: buyTarget !== null && buyTarget > 0 ? buyTarget : null,
      sellTarget: sellTarget !== null && sellTarget > 0 ? sellTarget : null,
      note: String(r.note || '').trim()
    });
  });
  return out;
}

function readSettings_(ss) {
  const sh = getSheetAny_(ss, SHEETS.SETTINGS);
  const out = {};
  if (!sh) return out;
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    const rawKey = String(values[r][0] || '').trim();
    if (!rawKey) continue;
    const key = LEGACY_SETTING_KEYS[rawKey] || rawKey;
    out[key] = values[r][1];
  }
  return out;
}

function normColor_(v) {
  const s = String(v || '').trim();
  if (/^#?[0-9a-fA-F]{6}$/.test(s)) return (s[0] === '#' ? s : '#' + s).toUpperCase();
  return null;
}

// ===========================================================================
// 3. QUOTES (Yahoo Finance → fallback GOOGLEFINANCE) + cache
// ===========================================================================

const QUOTE_PREFIX = 'q2_';

function nowSec_() {
  return Math.floor(Date.now() / 1000);
}

function round_(v, d) {
  if (typeof v !== 'number' || !isFinite(v)) return null;
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

function first_() {
  for (let i = 0; i < arguments.length; i++) {
    if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
  }
  return null;
}

/**
 * Status rynku LICZONY przy każdym zapytaniu z zapamiętanych godzin sesji (nie jest zamrażany w cache).
 */
function marketStateOf_(q, now) {
  if (!q) return null;
  if (q.source === 'googlefinance') return 'UNKNOWN';
  if (q.isCrypto) return 'OPEN_24H';
  const p = q.periods;
  if (p && p.pre && p.regular && p.post) {
    if (now >= p.pre[0] && now < p.pre[1]) return 'PRE';
    if (now >= p.regular[0] && now < p.regular[1]) return 'REGULAR';
    if (now >= p.post[0] && now < p.post[1]) return 'POST';
  }
  return 'CLOSED';
}

/**
 * Czas życia kursu w cache: 60 s gdy rynek aktywny (także krypto 24/7); gdy zamknięty — do 15 min,
 * ale krócej, jeśli pre-market otwiera się wcześniej (żeby po otwarciu nie pokazywać starego kursu).
 */
function quoteTtl_(q, now) {
  const st = marketStateOf_(q, now);
  if (st !== 'CLOSED' && st !== 'UNKNOWN') return 60;
  const p = q.periods;
  if (p && p.pre && now < p.pre[0]) return Math.max(60, Math.min(900, p.pre[0] - now));
  return 900;
}

function getQuotes_(symbols, fresh) {
  const cache = CacheService.getScriptCache();
  const result = {};
  let missing = [];

  if (!fresh) {
    const cached = cache.getAll(symbols.map(function (s) { return QUOTE_PREFIX + s; }));
    symbols.forEach(function (s) {
      const c = cached[QUOTE_PREFIX + s];
      let parsed = null;
      if (c) { try { parsed = JSON.parse(c); } catch (e) { parsed = null; } }
      if (parsed) result[s] = parsed; else missing.push(s);
    });
  } else {
    missing = symbols.slice();
  }

  if (missing.length) {
    const fetched = fetchYahoo_(missing);
    const now = nowSec_();
    const byTtl = {};
    missing.forEach(function (s) {
      const q = fetched[s];
      if (!q) return;
      result[s] = q;
      const ttl = quoteTtl_(q, now);
      if (!byTtl[ttl]) byTtl[ttl] = {};
      byTtl[ttl][QUOTE_PREFIX + s] = JSON.stringify(q);
    });
    Object.keys(byTtl).forEach(function (ttl) {
      try { cache.putAll(byTtl[ttl], Number(ttl)); } catch (e) { /* cache write never blocks */ }
    });

    const still = missing.filter(function (s) { return !result[s]; });
    if (still.length) {
      const gf = getGoogleFinanceQuotes_(still, symbols);
      still.forEach(function (s) { if (gf[s]) result[s] = gf[s]; });
    }
  }

  // Formuły GOOGLEFINANCE dla wszystkich symboli są trzymane „na zapas” (gdy Yahoo przestanie działać,
  // wartości są już policzone). Synchronizacja dzieje się tylko przy zmianie listy symboli.
  try { syncQuotesSheet_(symbols); } catch (e) { /* zapas nie może blokować odpowiedzi */ }

  const now2 = nowSec_();
  Object.keys(result).forEach(function (s) { result[s].marketState = marketStateOf_(result[s], now2); });
  return result;
}

function fetchYahoo_(symbols) {
  const out = {};
  const reqs = symbols.map(function (s) {
    return {
      url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) +
        '?range=2d&interval=5m&includePrePost=true',
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (myMarket portfolio dashboard)' }
    };
  });
  let responses;
  try {
    responses = UrlFetchApp.fetchAll(reqs);
  } catch (e) {
    return out;
  }
  responses.forEach(function (res, i) {
    try {
      if (res.getResponseCode() !== 200) return;
      const data = JSON.parse(res.getContentText());
      const r = data && data.chart && data.chart.result && data.chart.result[0];
      if (r && r.meta && typeof r.meta.regularMarketPrice === 'number') out[symbols[i]] = parseYahooChart_(r);
    } catch (e) { /* skip single symbol */ }
  });
  return out;
}

/**
 * Historia dziennych cen (do wykresu wartości portfela i porównania z indeksem).
 * Zwraca dla każdego symbolu: d = dni od 1970-01-01, c = zamknięcie (korygowane o splity),
 * a = zamknięcie korygowane o splity i dywidendy (total return — używane dla S&P 500).
 * Cache 1 h na symbol (kurs „dzisiaj” frontend bierze z bieżących notowań).
 */
function getHistory_(symbols, fromIso, fresh) {
  const out = { apiVersion: API_VERSION, series: {}, missing: [] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso)) return { error: 'BAD_REQUEST', message: 'Parameter from must be YYYY-MM-DD.' };
  symbols = symbols.slice(0, 40).map(function (x) { return String(x).trim(); }).filter(Boolean);
  const cache = CacheService.getScriptCache();
  const keyOf = function (sym) { return 'h2_' + sym + '_' + fromIso.slice(0, 7); };
  const hit = fresh ? {} : cache.getAll(symbols.map(keyOf));
  const todo = [];
  symbols.forEach(function (sym) {
    const raw = hit[keyOf(sym)];
    if (raw) { try { out.series[sym] = JSON.parse(raw); return; } catch (e) { /* refetch */ } }
    todo.push(sym);
  });
  if (!todo.length) return out;
  const p1 = Math.floor(Date.parse(fromIso + 'T00:00:00Z') / 1000) - 7 * 86400;
  const p2 = nowSec_() + 86400;
  let responses = [];
  try {
    responses = UrlFetchApp.fetchAll(todo.map(function (sym) {
      return {
        url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) +
          '?period1=' + p1 + '&period2=' + p2 + '&interval=1d',
        muteHttpExceptions: true,
        headers: { 'User-Agent': 'Mozilla/5.0 (myMarket portfolio dashboard)' }
      };
    }));
  } catch (e) { responses = []; }
  todo.forEach(function (sym, i) {
    const res = responses[i];
    try {
      if (!res || res.getResponseCode() !== 200) throw new Error('http');
      const r = JSON.parse(res.getContentText()).chart.result[0];
      const ts = r.timestamp || [];
      const q = (r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
      const ac = (r.indicators.adjclose && r.indicators.adjclose[0] && r.indicators.adjclose[0].adjclose) || [];
      const d = [], c = [], a = [];
      for (let k = 0; k < ts.length; k++) {
        if (typeof q[k] !== 'number') continue;
        d.push(Math.floor(ts[k] / 86400));
        c.push(round_(q[k], 4));
        a.push(round_(typeof ac[k] === 'number' ? ac[k] : q[k], 4));
      }
      if (!d.length) throw new Error('empty');
      out.series[sym] = { d: d, c: c, a: a };
      try { cache.put(keyOf(sym), JSON.stringify(out.series[sym]), 3600); } catch (e) { /* za duże dla cache — pomijamy */ }
    } catch (e) {
      out.missing.push(sym);
    }
  });
  return out;
}

function parseYahooChart_(r) {
  const m = r.meta || {};
  const now = nowSec_();
  const isCrypto = m.instrumentType === 'CRYPTOCURRENCY';
  const ts = r.timestamp || [];
  const quote = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const closes = quote.close || [];

  const q = {
    symbol: m.symbol,
    currency: m.currency || null,
    regular: round_(m.regularMarketPrice, 6),
    regularTime: m.regularMarketTime || null,
    // Dzień sesji, do której odnosi się kurs (strefa giełdy; krypto: UTC)
    sessionDate: m.regularMarketTime
      ? Utilities.formatDate(new Date(m.regularMarketTime * 1000), isCrypto ? 'UTC' : (m.exchangeTimezoneName || 'America/New_York'), 'yyyy-MM-dd')
      : null,
    dailyFrom: null,
    // previousClose = poprzednia sesja. chartPreviousClose to zamknięcie sprzed POCZĄTKU wykresu (przy range=2d o sesję za stare) — tylko zapas.
    previousClose: round_(first_(m.previousClose, m.chartPreviousClose), 6),
    change24h: false,
    pre: null, preTime: null,
    post: null, postTime: null,
    isCrypto: isCrypto,
    periods: null,
    marketState: null,   // wyliczany przy każdym zapytaniu (marketStateOf_)
    source: 'yahoo',
    fetchedAt: now
  };

  const cp = m.currentTradingPeriod;
  if (cp && cp.pre && cp.regular && cp.post) {
    q.periods = { pre: [cp.pre.start, cp.pre.end], regular: [cp.regular.start, cp.regular.end], post: [cp.post.start, cp.post.end] };
  }

  if (isCrypto) {
    // Krypto: zmiana z ostatnich 24 godzin (cena sprzed dokładnie 24 h), nie od północy UTC
    const target = now - 86400;
    for (let j = ts.length - 1; j >= 0; j--) {
      if (ts[j] <= target && closes[j] !== null && closes[j] !== undefined) {
        q.previousClose = round_(closes[j], 6);
        q.change24h = true;
        break;
      }
    }
    q.dailyFrom = Utilities.formatDate(new Date(target * 1000), 'UTC', 'yyyy-MM-dd');
  } else {
    let i = ts.length - 1;
    while (i >= 0 && (closes[i] === null || closes[i] === undefined)) i--;
    if (i >= 0 && q.regularTime && ts[i] > q.regularTime + 60) {
      const off = m.gmtoffset || 0;
      const dayOf = function (t) { return Math.floor((t + off) / 86400); };
      if (dayOf(ts[i]) === dayOf(q.regularTime)) {
        q.post = round_(closes[i], 6); q.postTime = ts[i];
      } else {
        q.pre = round_(closes[i], 6); q.preTime = ts[i];
      }
    }
  }
  return q;
}

// --- Zapas: GOOGLEFINANCE (ukryta zakładka _Quotes z formułami na stałe) ---------------------------

function gfSymbol_(s) {
  let m = /^([A-Z]+)-([A-Z]{3})$/.exec(s);
  if (m) return 'CURRENCY:' + m[1] + m[2];
  m = /^([A-Z]{3})([A-Z]{3})=X$/.exec(s);
  return m ? 'CURRENCY:' + m[1] + m[2] : s;
}

function getQuotesSheet_(ss, create) {
  let sh = getSheetAny_(ss, SHEETS.QUOTES);
  if (!sh && create) {
    sh = ss.insertSheet(SHEETS.QUOTES);
    sh.getRange(1, 1, 1, 4).setValues([['Symbol', 'GOOGLEFINANCE Symbol', 'Price', 'Prev Close']]).setFontWeight('bold');
    sh.hideSheet();
  }
  return sh;
}

/** Dopisuje brakujące wiersze z formułami i usuwa symbole, których już nie ma w portfelu ani na Watchliście. */
function syncQuotesSheet_(symbols) {
  const cache = CacheService.getScriptCache();
  const sig = symbols.slice().sort().join(',');
  if (cache.get('gf_set') === sig) return false;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = getQuotesSheet_(ss, true);
  const data = sh.getDataRange().getValues();
  const wanted = {};
  symbols.forEach(function (s) { wanted[s] = true; });

  // sprzątanie od dołu (indeksy wierszy nie przesuwają się)
  for (let r = data.length - 1; r >= 1; r--) {
    const sym = String(data[r][0] || '');
    if (sym && !wanted[sym]) sh.deleteRow(r + 1);
  }
  const present = {};
  sh.getDataRange().getValues().forEach(function (row, i) { if (i > 0 && row[0]) present[row[0]] = true; });

  let added = false;
  symbols.forEach(function (s) {
    if (present[s]) return;
    const row = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(row, 1, 1, 2).setValues([[s, gfSymbol_(s)]]);
    sh.getRange(row, 3, 1, 2).setFormulas([[
      '=IFERROR(GOOGLEFINANCE(B' + row + ',"price"),"")',
      '=IFERROR(GOOGLEFINANCE(B' + row + ',"closeyest"),"")'
    ]]);
    added = true;
  });
  if (added) SpreadsheetApp.flush();
  cache.put('gf_set', sig, 21600);
  return added;
}

function readGoogleFinanceRows_(sh) {
  const out = {};
  const data = sh.getDataRange().getValues();
  const now = nowSec_();
  for (let r = 1; r < data.length; r++) {
    const s = data[r][0];
    const price = num_(data[r][2]);
    if (!s || price === null) continue;
    out[s] = {
      symbol: s, currency: null, regular: price, regularTime: now, sessionDate: null, dailyFrom: null,
      previousClose: num_(data[r][3]), change24h: false, pre: null, preTime: null, post: null, postTime: null,
      isCrypto: false, periods: null, marketState: 'UNKNOWN', source: 'googlefinance', fetchedAt: now
    };
  }
  return out;
}

/** Odczyt zapasu: najpierw cache (5 min), potem arkusz; czeka na przeliczenie formuł max ~6 s (co 0,5 s). */
function getGoogleFinanceQuotes_(symbols, allSymbols) {
  const cache = CacheService.getScriptCache();
  const out = {};
  const need = [];
  const cached = cache.getAll(symbols.map(function (s) { return 'g_' + s; }));
  symbols.forEach(function (s) {
    const c = cached['g_' + s];
    let parsed = null;
    if (c) { try { parsed = JSON.parse(c); } catch (e) { parsed = null; } }
    if (parsed) out[s] = parsed; else need.push(s);
  });
  if (!need.length) return out;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  syncQuotesSheet_(allSymbols || symbols);
  const sh = getQuotesSheet_(ss, true);
  let rows = readGoogleFinanceRows_(sh);
  for (let attempt = 0; attempt < 12 && need.some(function (s) { return !rows[s]; }); attempt++) {
    Utilities.sleep(500);
    SpreadsheetApp.flush();
    rows = readGoogleFinanceRows_(sh);
  }
  const toCache = {};
  need.forEach(function (s) {
    if (!rows[s]) return;
    out[s] = rows[s];
    toCache['g_' + s] = JSON.stringify(rows[s]);
  });
  if (Object.keys(toCache).length) {
    try { cache.putAll(toCache, 300); } catch (e) { /* ignore */ }
  }
  return out;
}

// ===========================================================================
// 3b. UPCOMING EARNINGS DATES (Yahoo Finance quote, 6h cache)
// ===========================================================================

const EARN_FAIL_KEY = 'e_fail';

/**
 * Daty wyników. Odpowiedź „Yahoo działa, ale spółka nie ma daty” zapamiętujemy na 6 h;
 * AWARIĘ (brak sesji, błąd HTTP) najwyżej na 15 min, żeby nie ukrywać dat na pół dnia.
 */
function getEarnings_(symbols, fresh) {
  const result = {};
  const cache = CacheService.getScriptCache();
  try {
    let missing = [];

    if (!fresh) {
      const cached = cache.getAll(symbols.map(function (s) { return 'e_' + s; }));
      symbols.forEach(function (s) {
        const c = cached['e_' + s];
        if (c !== undefined && c !== null) {
          const parsed = JSON.parse(c);
          if (parsed) result[s] = parsed;
        } else {
          missing.push(s);
        }
      });
    } else {
      missing = symbols.slice();
    }

    if (missing.length && (fresh || !cache.get(EARN_FAIL_KEY))) {
      const r = fetchYahooEarnings_(missing);
      if (r.ok) {
        const toCache = {};
        missing.forEach(function (s) {
          const item = r.data[s] || null;
          if (item) result[s] = item;
          toCache['e_' + s] = JSON.stringify(item);
        });
        cache.putAll(toCache, 21600); // 6h (CacheService max TTL)
      } else {
        cache.put(EARN_FAIL_KEY, '1', 900);
      }
    }
  } catch (e) {
    // Missing earnings never block main API response
    try { cache.put(EARN_FAIL_KEY, '1', 900); } catch (e2) { /* ignore */ }
  }
  return result;
}

function clearYahooSession_() {
  CacheService.getScriptCache().remove('yf_session');
}

function getYahooSession_(forceNew) {
  const cache = CacheService.getScriptCache();
  if (!forceNew) {
    const cached = cache.get('yf_session');
    if (cached) {
      try { return JSON.parse(cached); } catch (e) { /* refresh */ }
    }
  }
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const r1 = UrlFetchApp.fetch('https://fc.yahoo.com', {
    muteHttpExceptions: true,
    followRedirects: false,
    headers: { 'User-Agent': ua }
  });
  const hdrs = r1.getAllHeaders();
  const rawCookies = hdrs['Set-Cookie'] || hdrs['set-cookie'];
  if (!rawCookies) return null;
  const arr = Array.isArray(rawCookies) ? rawCookies : [rawCookies];
  const cookie = arr.map(function (c) { return String(c).split(';')[0]; }).join('; ');
  if (!cookie) return null;

  const r2 = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
    muteHttpExceptions: true,
    headers: { 'User-Agent': ua, 'Cookie': cookie }
  });
  if (r2.getResponseCode() !== 200) return null;
  const crumb = r2.getContentText().trim();
  if (!crumb || crumb.length > 40) return null;

  const sess = { cookie: cookie, crumb: crumb, ua: ua };
  cache.put('yf_session', JSON.stringify(sess), 21600);
  return sess;
}

/** → { ok, data }. ok=false oznacza awarię (nie „brak daty”). Przy 401/403 jednorazowo odświeża sesję. */
function fetchYahooEarnings_(symbols) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const sess = getYahooSession_(attempt > 0);
    if (!sess) return { ok: false, data: {} };
    const url = 'https://query1.finance.yahoo.com/v7/finance/quote?symbols=' +
      encodeURIComponent(symbols.join(',')) +
      '&fields=earningsTimestamp,earningsTimestampStart,earningsTimestampEnd,isEarningsDateEstimate&crumb=' +
      encodeURIComponent(sess.crumb);
    const res = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      headers: { 'User-Agent': sess.ua, 'Cookie': sess.cookie }
    });
    const code = res.getResponseCode();
    if (code === 401 || code === 403) { clearYahooSession_(); continue; }
    if (code !== 200) return { ok: false, data: {} };

    const out = {};
    const data = JSON.parse(res.getContentText());
    const list = (data && data.quoteResponse && data.quoteResponse.result) || [];
    const cutoff = nowSec_() - 86400;
    list.forEach(function (q) {
      const candidates = [q.earningsTimestamp, q.earningsTimestampStart, q.earningsTimestampEnd]
        .filter(function (t) { return typeof t === 'number' && isFinite(t) && t >= cutoff; })
        .sort(function (a, b) { return a - b; });
      if (!candidates.length) return;
      const d = new Date(candidates[0] * 1000);
      out[q.symbol] = {
        date: Utilities.formatDate(d, 'America/New_York', 'yyyy-MM-dd'),
        estimate: !!q.isEarningsDateEstimate,
        source: 'yahoo'
      };
    });
    return { ok: true, data: out };
  }
  return { ok: false, data: {} };
}

// ===========================================================================
// 3c. HISTORICAL FX RATES (NBP Tabela A — USD/PLN, D-1 business day)
// ===========================================================================

/** Najświeższy kurs NBP USD/PLN (D-1 względem dziś) — do widoku w PLN. Zwraca null, gdy NBP nie odpowiada. */
function todayUsdPln_() {
  try {
    const iso = formatIsoDate_(new Date());
    const r = fetchNbpUsdPlnForDates_([iso]);
    return r[iso] > 0 ? { rate: r[iso], date: iso } : null;
  } catch (e) { return null; }
}

function parseIsoDate_(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const p = s.split('-');
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0));
}

function formatIsoDate_(d) {
  return Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd');
}

function addDaysIso_(iso, deltaDays) {
  const d = parseIsoDate_(iso);
  if (!d) return null;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatIsoDate_(d);
}

function daysBetweenIso_(a, b) {
  const da = parseIsoDate_(a);
  const db = parseIsoDate_(b);
  if (!da || !db) return 9999;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

function fetchNbpUsdPlnForDates_(dates) {
  const out = {};
  const unique = [];
  const seen = {};
  dates.forEach(function (d) {
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !seen[d]) {
      seen[d] = true;
      unique.push(d);
    }
  });
  if (!unique.length) return out;

  const cache = CacheService.getScriptCache();
  const cached = cache.getAll(unique.map(function (d) { return 'fx_usd_' + d; }));
  const missing = [];
  unique.forEach(function (d) {
    const c = cached['fx_usd_' + d];
    if (c) {
      const n = parseFloat(c);
      if (isFinite(n) && n > 0) { out[d] = n; return; }
    }
    missing.push(d);
  });
  if (!missing.length) return out;

  missing.sort();
  const todayIso = formatIsoDate_(new Date());

  // Group dates into clusters spanning at most 75 days (so [first-14d .. last-1d] <= 89 days < NBP 93-day limit)
  const clusters = [];
  missing.forEach(function (d) {
    const cur = clusters[clusters.length - 1];
    if (!cur || daysBetweenIso_(cur.first, d) > 75) {
      clusters.push({ first: d, last: d });
    } else {
      cur.last = d;
    }
  });

  const allRates = [];
  const BATCH = 20;
  for (let i = 0; i < clusters.length; i += BATCH) {
    const slice = clusters.slice(i, i + BATCH);
    const reqs = slice.map(function (c) {
      const start = addDaysIso_(c.first, -14);
      let end = addDaysIso_(c.last, -1);
      if (end > todayIso) end = todayIso;
      if (start > end) return null;
      return {
        url: 'https://api.nbp.pl/api/exchangerates/rates/a/usd/' + start + '/' + end + '/?format=json',
        muteHttpExceptions: true,
        headers: { 'Accept': 'application/json', 'User-Agent': 'myMarket portfolio dashboard' }
      };
    }).filter(Boolean);
    if (!reqs.length) continue;
    let responses = [];
    try {
      responses = UrlFetchApp.fetchAll(reqs);
    } catch (e) {
      continue;
    }
    responses.forEach(function (res) {
      try {
        if (res.getResponseCode() !== 200) return;
        const data = JSON.parse(res.getContentText());
        const rates = (data && data.rates) || [];
        rates.forEach(function (r) {
          if (r && r.effectiveDate && typeof r.mid === 'number' && isFinite(r.mid) && r.mid > 0) {
            allRates.push({ date: r.effectiveDate, mid: r.mid });
          }
        });
      } catch (e) { /* skip single range */ }
    });
  }

  allRates.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  const toCache = {};
  missing.forEach(function (d) {
    let best = null;
    for (let i = allRates.length - 1; i >= 0; i--) {
      if (allRates[i].date < d) {
        if (daysBetweenIso_(allRates[i].date, d) <= 21) best = allRates[i].mid;
        break;
      }
    }
    if (best !== null) {
      out[d] = round_(best, 4);
      toCache['fx_usd_' + d] = String(out[d]);
    }
  });
  if (Object.keys(toCache).length) {
    try { cache.putAll(toCache, 21600); } catch (e) { /* ignore cache write error */ }
  }
  return out;
}

function findHeaderCol_(sh, fieldMap, targetField) {
  if (!sh || sh.getLastRow() < 1) return -1;
  const row1 = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  for (let c = 0; c < row1.length; c++) {
    if (fieldMap[normKey_(row1[c])] === targetField) return c + 1;
  }
  return -1;
}

function resolveMissingFx_(ss, transactions, warnings) {
  // Kurs USD/PLN uzupełniamy dla transakcji w PLN (potrzebny do przeliczenia na USD)
  // oraz w USD (zapas pod widok w PLN i podatek). Ręcznie wpisane kursy nie są ruszane.
  const need = transactions.filter(function (t) {
    return (t.currency === 'PLN' || t.currency === 'USD' || !t.currency) && !(t.fxPln > 0) && (t.tradeDate || t.settleDate);
  });
  if (!need.length) return 0;

  const rates = fetchNbpUsdPlnForDates_(need.map(function (t) { return t.tradeDate || t.settleDate; }));
  const bySheet = {};
  let updated = 0;

  need.forEach(function (t) {
    const dt = t.tradeDate || t.settleDate;
    const rate = rates[dt];
    if (rate > 0) {
      t.fxPln = rate;
      if (!bySheet[t.source]) bySheet[t.source] = [];
      bySheet[t.source].push({ row: t.row, rate: rate });
      updated++;
    } else if (warnings && t.currency === 'PLN') {
      warn_(warnings, 'warn', 'FX_FETCH_FAILED', t.source + ' — row ' + t.row, { date: dt },
        'Could not fetch NBP USD/PLN rate for ' + dt + ' — enter FX PLN manually.');
    }
  });

  // Persist fetched NBP rates back to empty FX PLN (auto) cells so future loads are instant
  Object.keys(bySheet).forEach(function (sheetName) {
    try {
      const sh = getSheetAny_(ss, sheetName);
      const col = findHeaderCol_(sh, TX_FIELDS, 'fxPln');
      if (col === -1) return;
      bySheet[sheetName].forEach(function (item) {
        const cell = sh.getRange(item.row, col);
        const cur = cell.getValue();
        if (cur === '' || cur === null) cell.setValue(item.rate);
      });
    } catch (e) { /* never block API response if write-back fails */ }
  });

  return updated;
}

function updateFxRates() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  const ui = SpreadsheetApp.getUi();
  const warnings = [];
  const txs = readTransactions_(ss, SHEETS.STOCKS, 'STOCK', tz, warnings)
    .concat(readTransactions_(ss, SHEETS.CRYPTO, 'CRYPTO', tz, warnings));
  const count = resolveMissingFx_(ss, txs, warnings);
  const fxWarns = warnings.filter(function (w) { return w.message.indexOf('NBP') !== -1; });
  const msg = count > 0
    ? 'Updated ' + count + ' empty FX PLN (auto) cell' + (count === 1 ? '' : 's') + ' from NBP Tabela A (D-1 business day).'
    : 'All transactions already have an FX PLN rate.';
  ui.alert('Update FX rates (NBP)', msg + (fxWarns.length ? '\n\n' + fxWarns.map(function (w) { return '⚠ ' + w.where + ': ' + w.message; }).join('\n') : ''), ui.ButtonSet.OK);
}

// ===========================================================================
// 4. MENU & SELECTIVE SHEET MIGRATION / SETUP
// ===========================================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('myMarket')
    .addItem('1. Setup sheet', 'setupSpreadsheet')
    .addItem('2. Connect app (link + QR)', 'showAppLink')
    .addSeparator()
    .addItem('Update FX rates (NBP)', 'updateFxRates')
    .addItem('Test quotes', 'testQuotes')
    .addItem('Regenerate token (invalidates old links)', 'regenerateToken')
    .addToUi();
}

function ensureToken_() {
  const props = PropertiesService.getScriptProperties();
  let t = props.getProperty(PROP_TOKEN);
  if (!t) {
    t = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    props.setProperty(PROP_TOKEN, t);
  }
  return t;
}

function regenerateToken() {
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('myMarket', 'Generating a new token will invalidate all existing app links. Continue?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  PropertiesService.getScriptProperties().deleteProperty(PROP_TOKEN);
  ensureToken_();
  ui.alert('New token generated. Use "2. Connect app" to get the new link.');
}

function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const hasExisting = !!(getSheetAny_(ss, SHEETS.STOCKS) || getSheetAny_(ss, SHEETS.INSTRUMENTS));
  let sample = false;
  if (!hasExisting) {
    const addSample = ui.alert('myMarket — Sheet Setup',
      'I will create the sheets (Stocks, Crypto, Watchlist, Instruments, Categories, Cash, Settings).\n\nAdd sample data? (You can edit or delete it later.)',
      ui.ButtonSet.YES_NO_CANCEL);
    if (addSample === ui.Button.CANCEL || addSample === ui.Button.CLOSE) return;
    sample = addSample === ui.Button.YES;
  }

  const changes = [];
  // 1. Rename legacy Polish tabs to English (100% non-destructive)
  Object.keys(LEGACY_SHEETS).forEach(function (enName) {
    renameLegacySheet_(ss, LEGACY_SHEETS[enName], enName, changes);
  });

  setupStartSheet_(ss);

  // 2. Ensure tabs exist, translate legacy headers, append/insert missing columns
  const stocks = ensureSheet_(ss, SHEETS.STOCKS, TX_HEADERS, '#2563EB', changes, TX_FIELDS, TX_CANONICAL);
  const existingCrypto = ss.getSheetByName(SHEETS.CRYPTO);
  if (existingCrypto && existingCrypto.getLastRow() > 0 && findHeaderCol_(existingCrypto, TX_FIELDS, 'feeBtc') === -1) {
    const feeCol = findHeaderCol_(existingCrypto, TX_FIELDS, 'fee');
    if (feeCol !== -1) {
      existingCrypto.insertColumnAfter(feeCol);
      existingCrypto.getRange(1, feeCol + 1).setValue('Fee BTC');
      changes.push(SHEETS.CRYPTO + ' — added column: Fee BTC');
    }
  }
  const crypto = ensureSheet_(ss, SHEETS.CRYPTO, CRYPTO_TX_HEADERS, '#F7931A', changes, TX_FIELDS, TX_CANONICAL);
  const watch = ensureSheet_(ss, SHEETS.WATCHLIST, WATCH_HEADERS, '#0EA5E9', changes, WATCH_FIELDS, WATCH_CANONICAL);
  const instr = ensureSheet_(ss, SHEETS.INSTRUMENTS, INSTR_HEADERS, '#10B981', changes, INSTR_FIELDS, INSTR_CANONICAL);
  const cats = ensureSheet_(ss, SHEETS.CATEGORIES, CAT_HEADERS, '#7C3AED', changes, CAT_FIELDS, CAT_CANONICAL);
  const cash = ensureSheet_(ss, SHEETS.CASH, CASH_HEADERS, '#64748B', changes, CASH_FIELDS, CASH_CANONICAL);
  const settings = ensureSheet_(ss, SHEETS.SETTINGS, SETTINGS_HEADERS, '#0F172A', changes, SETTINGS_FIELDS, SETTINGS_CANONICAL);

  // 3. Report obsolete columns (never deleted)
  reportUnusedColumns_(watch, ['nazwa', 'name', 'kategoria', 'category'], changes);
  reportUnusedColumns_(instr, ['aktywny', 'active'], changes);

  // 4. Migrate legacy Polish enum values in data rows (non-destructive)
  migrateColumnValues_(stocks, TX_FIELDS, 'type', { kupno: 'BUY', sprzedaz: 'SELL' }, changes);
  migrateColumnValues_(crypto, TX_FIELDS, 'type', { kupno: 'BUY', sprzedaz: 'SELL' }, changes);
  migrateColumnValues_(instr, INSTR_FIELDS, 'assetClass', { akcja: 'Stock', krypto: 'Crypto' }, changes);
  migrateSettingsKeys_(settings, changes);

  // 5. Apply formatting and dropdown validations
  [stocks, crypto].forEach(formatTxSheet_);
  formatWatchlistSheet_(watch);
  ensureCategoriesMaxColumn_(cats, changes);
  formatCategoriesSheet_(cats);
  ensureInstrumentsMaxColumn_(instr, changes);
  formatInstrumentsSheet_(instr);
  writeColorLegend_(instr, INSTR_HEADERS.length + 2, changes);
  writeColorLegend_(cats, CAT_HEADERS.length + 2, changes);
  const cashAmt = dataColRange_(cash, CASH_FIELDS, 'amount');
  if (cashAmt) cashAmt.setNumberFormat('#,##0.00');

  if (settings.getLastRow() < 2) {
    settings.getRange(2, 1, 4, 3).setValues([
      [SETTING_KEYS.NAME, 'My Portfolio', 'Displayed in exports and browser title'],
      [SETTING_KEYS.BASE, 'USD', 'Base valuation currency (v1: USD)'],
      [SETTING_KEYS.FRONTEND, '', 'e.g. https://your-login.github.io/myMarket/'],
      [SETTING_KEYS.API, '', 'Paste deployed Web App URL ending in /exec']
    ]);
    settings.setColumnWidth(1, 200); settings.setColumnWidth(2, 380); settings.setColumnWidth(3, 420);
  }

  if (sample) insertSampleData_(stocks, crypto, instr, cats, cash);

  // Remove default empty sheet if present
  ['Arkusz1', 'Sheet1'].forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  ensureToken_();
  if (!hasExisting) {
    ss.setActiveSheet(ss.getSheetByName(SHEETS.START));
    ui.alert('Done!', 'Your sheet is ready. Next step: deploy Apps Script as a Web App (see "Start" tab), then run myMarket → "2. Connect app".', ui.ButtonSet.OK);
  } else {
    const msg = changes.length
      ? 'Sheet updated selectively (all your data stayed intact):\n• ' + changes.join('\n• ')
      : 'Sheet is already up to date — all tabs, headers, and dropdowns are ready.';
    ui.alert('Done!', msg, ui.ButtonSet.OK);
  }
}

function renameLegacySheet_(ss, legacyName, newName, changes) {
  const oldSh = ss.getSheetByName(legacyName);
  if (oldSh && !ss.getSheetByName(newName)) {
    oldSh.setName(newName);
    if (changes) changes.push('Renamed tab: ' + legacyName + ' → ' + newName);
  }
}

function ensureSheet_(ss, name, headers, tabColor, changes, fieldMap, canonicalMap) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (changes) changes.push('Added tab: ' + name);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    const lastCol = sh.getLastColumn();
    const row1 = sh.getRange(1, 1, 1, lastCol).getValues()[0];
    let translated = false;
    if (fieldMap && canonicalMap) {
      const updated = row1.map(function (h) {
        const field = fieldMap[normKey_(h)];
        const canon = field && canonicalMap[field];
        if (canon && String(h).trim() !== canon) {
          translated = true;
          return canon;
        }
        return h;
      });
      if (translated) {
        sh.getRange(1, 1, 1, lastCol).setValues([updated]);
        if (changes) changes.push(name + ' — updated headers to English');
      }
    }
    const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(normKey_);
    const missing = headers.filter(function (h) { return existing.indexOf(normKey_(h)) === -1; });
    if (missing.length) {
      sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
      if (changes) changes.push(name + ' — added columns: ' + missing.join(', '));
    }
  }
  sh.getRange(1, 1, 1, sh.getLastColumn() || headers.length)
    .setFontWeight('bold').setBackground('#F1F5F9').setFontColor('#0F172A');
  sh.setFrozenRows(1);
  if (tabColor) sh.setTabColor(tabColor);
  return sh;
}

/** Wycofane kolumny NIE są usuwane (to dane użytkownika) — Setup tylko o nich informuje. */
function reportUnusedColumns_(sh, obsoleteKeys, changes) {
  if (sh.getLastRow() === 0 || sh.getLastColumn() === 0) return;
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  headers.forEach(function (h) {
    if (obsoleteKeys.indexOf(normKey_(h)) !== -1 && changes) {
      changes.push(sh.getName() + ' — column "' + h + '" is no longer used; you can delete it manually');
    }
  });
}

function migrateColumnValues_(sh, fieldMap, field, mapByNorm, changes) {
  const colIndex = findHeaderCol_(sh, fieldMap, field);
  const lastRow = sh.getLastRow();
  if (colIndex === -1 || lastRow < 2) return;
  const rng = sh.getRange(2, colIndex, lastRow - 1, 1);
  const vals = rng.getValues();
  let count = 0;
  for (let i = 0; i < vals.length; i++) {
    const k = normKey_(vals[i][0]);
    if (mapByNorm[k]) {
      vals[i][0] = mapByNorm[k];
      count++;
    }
  }
  if (count > 0) {
    // Clear old validation temporarily so new English values write cleanly
    rng.clearDataValidations();
    rng.setValues(vals);
    if (changes) changes.push(sh.getName() + ' — migrated ' + count + ' values to English');
  }
}

const SETTING_DESCRIPTIONS = {};
SETTING_DESCRIPTIONS[SETTING_KEYS.NAME] = 'Displayed in exports and browser title';
SETTING_DESCRIPTIONS[SETTING_KEYS.BASE] = 'Base valuation currency (v1: USD)';
SETTING_DESCRIPTIONS[SETTING_KEYS.FRONTEND] = 'e.g. https://your-login.github.io/myMarket/';
SETTING_DESCRIPTIONS[SETTING_KEYS.API] = 'Paste deployed Web App URL ending in /exec';

function migrateSettingsKeys_(sh, changes) {
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  const keyRng = sh.getRange(2, 1, lastRow - 1, 1);
  const descRng = sh.getRange(2, 3, lastRow - 1, 1);
  const keys = keyRng.getValues();
  const descs = descRng.getValues();
  let keyCount = 0;
  let descCount = 0;
  for (let i = 0; i < keys.length; i++) {
    const raw = String(keys[i][0] || '').trim();
    const mapped = LEGACY_SETTING_KEYS[raw] || raw;
    if (LEGACY_SETTING_KEYS[raw]) {
      keys[i][0] = mapped;
      keyCount++;
    }
    if (SETTING_DESCRIPTIONS[mapped] && String(descs[i][0] || '').trim() === '') {
      descs[i][0] = SETTING_DESCRIPTIONS[mapped];
      descCount++;
    }
  }
  if (keyCount > 0) keyRng.setValues(keys);
  if (descCount > 0) descRng.setValues(descs);
  if ((keyCount > 0 || descCount > 0) && changes) {
    changes.push(sh.getName() + ' — updated setting labels to English / filled empty descriptions');
  }
}

function formatTxSheet_(sh) {
  const lastCol = sh.getLastColumn();
  if (lastCol < 1) return;
  const row1 = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const cols = {};
  row1.forEach(function (h, i) {
    const f = TX_FIELDS[normKey_(h)];
    if (f && !cols[f]) cols[f] = i + 1;
  });
  const colRange = function (c) { return sh.getRange(2, c, Math.max(1, sh.getMaxRows() - 1), 1); };
  const dateRule = SpreadsheetApp.newDataValidation().requireDate().build();

  // Notatki przy nagłówkach (najechanie / stuknięcie w komórkę): jak wpisywać dywidendy i splity
  const note = function (field, text) { if (cols[field]) sh.getRange(1, cols[field]).setNote(text); };
  note('type', 'BUY — purchase\nSELL — sale\nDIVIDEND — dividend received: total in Price, tax in Fee, Quantity empty\nSPLIT — stock split (see Quantity)');
  note('quantity', 'BUY / SELL: number of shares.\nDIVIDEND: leave empty.\nSPLIT: split ratio — 10 for a 10:1 split, 0.5 for a 1:2 reverse split.');
  note('price', 'BUY / SELL: price per share.\nDIVIDEND: TOTAL gross dividend (before tax), as shown by your broker.\n(If Quantity is filled in, Price means the dividend per share.)\nSPLIT: leave empty.');
  note('fee', 'BUY / SELL: broker fee.\nDIVIDEND: TOTAL tax withheld at source, as shown by your broker.\nExample: dividend 5.00, tax 0.75 -> Price = 5.00, Fee = 0.75, Quantity empty.');

  if (cols.tradeDate) {
    colRange(cols.tradeDate).setNumberFormat('yyyy-mm-dd').setDataValidation(dateRule);
    sh.setColumnWidth(cols.tradeDate, 110);
  }
  if (cols.settleDate) {
    colRange(cols.settleDate).setNumberFormat('yyyy-mm-dd').setDataValidation(dateRule);
    sh.setColumnWidth(cols.settleDate, 110);
  }
  if (cols.type) {
    colRange(cols.type).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['BUY', 'SELL', 'DIVIDEND', 'SPLIT'], true).setAllowInvalid(false).build());
    sh.setColumnWidth(cols.type, 85);
  }
  if (cols.ticker) {
    const list = tickerListRange_(sh.getParent());
    if (list) {
      colRange(cols.ticker).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInRange(list, true).setAllowInvalid(true).build());
    }
    sh.setColumnWidth(cols.ticker, 90);
  }
  if (cols.quantity) {
    colRange(cols.quantity).setNumberFormat('General');
    sh.setColumnWidth(cols.quantity, 105);
  }
  if (cols.price) {
    colRange(cols.price).setNumberFormat('#,##0.00');
    sh.setColumnWidth(cols.price, 105);
  }
  if (cols.currency) {
    colRange(cols.currency).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['USD', 'PLN', 'EUR'], true).build());
    sh.setColumnWidth(cols.currency, 80);
  }
  if (cols.fee) {
    colRange(cols.fee).setNumberFormat('#,##0.00');
    sh.setColumnWidth(cols.fee, 85);
  }
  if (cols.feeBtc) {
    colRange(cols.feeBtc).setNumberFormat('General');
    sh.setColumnWidth(cols.feeBtc, 100);
  }
  if (cols.fxPln) {
    colRange(cols.fxPln).setNumberFormat('0.0000').setBackground('#F8FAFC');
    sh.setColumnWidth(cols.fxPln, 115);
  }
  if (cols.note) {
    sh.setColumnWidth(cols.note, 260);
  }
}

/** Zakres danych kolumny (od wiersza 2) wskazanej nagłówkiem; null gdy brak takiej kolumny. */
function dataColRange_(sh, fieldMap, field) {
  const col = findHeaderCol_(sh, fieldMap, field);
  return col === -1 ? null : sh.getRange(2, col, Math.max(1, sh.getMaxRows() - 1), 1);
}

/** Lista tickerów ze słownika Instruments (kolumna znaleziona po nagłówku). */
function tickerListRange_(ss) {
  const instr = ss.getSheetByName(SHEETS.INSTRUMENTS);
  return instr ? dataColRange_(instr, INSTR_FIELDS, 'ticker') : null;
}

function setColWidths_(sh, fieldMap, widths) {
  Object.keys(widths).forEach(function (field) {
    const col = findHeaderCol_(sh, fieldMap, field);
    if (col !== -1) sh.setColumnWidth(col, widths[field]);
  });
}

function setTickerValidation_(sh, fieldMap, field, listRange) {
  const rng = dataColRange_(sh, fieldMap, field);
  if (rng && listRange) {
    rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(listRange, true).setAllowInvalid(true).build());
  }
}

function formatWatchlistSheet_(sh) {
  ['buyTarget', 'sellTarget'].forEach(function (f) {
    const rng = dataColRange_(sh, WATCH_FIELDS, f);
    if (rng) rng.setNumberFormat('#,##0.00');
  });
  setTickerValidation_(sh, WATCH_FIELDS, 'ticker', tickerListRange_(sh.getParent()));
  setColWidths_(sh, WATCH_FIELDS, { ticker: 100, buyTarget: 105, sellTarget: 110, note: 360 });
}

/**
 * Wstawia legendę kolorów obok danych (kolumny: próbka, kod, nazwa).
 * Zapisuje tylko w pustym obszarze albo tam, gdzie już jest nasza legenda — nigdy nie nadpisuje danych.
 */
function writeColorLegend_(sh, startCol, changes) {
  const rows = COLOR_LEGEND.length + 1;
  const needCols = startCol + 2;
  if (sh.getMaxColumns() < needCols) sh.insertColumnsAfter(sh.getMaxColumns(), needCols - sh.getMaxColumns());
  const rng = sh.getRange(1, startCol, rows, 3);
  const vals = rng.getValues();
  const ours = String(vals[0][0]).trim() === LEGEND_TITLE;
  const empty = vals.every(function (r) { return r.every(function (v) { return v === '' || v === null; }); });
  if (!ours && !empty) {
    if (changes) changes.push(sh.getName() + ' — color legend skipped (columns next to the data are not empty)');
    return;
  }
  const out = [[LEGEND_TITLE, 'Copy code', '']];
  COLOR_LEGEND.forEach(function (c) { out.push(['', c[0], c[1]]); });
  rng.setValues(out);
  sh.getRange(1, startCol, 1, 3).setFontWeight('bold').setFontColor('#64748B');
  COLOR_LEGEND.forEach(function (c, i) { sh.getRange(i + 2, startCol).setBackground(c[0]); });
  sh.setColumnWidth(startCol, 90);
  sh.setColumnWidth(startCol + 1, 90);
  sh.setColumnWidth(startCol + 2, 80);
  if (!ours && changes) changes.push(sh.getName() + ' — added color legend');
}

function formatCategoriesSheet_(sh) {
  setColWidths_(sh, CAT_FIELDS, { name: 240, color: 110, maxPct: 80 });
  const mx = dataColRange_(sh, CAT_FIELDS, 'maxPct');
  if (mx) mx.setNumberFormat('0.##"%"');
  const mxCol = findHeaderCol_(sh, CAT_FIELDS, 'maxPct');
  if (mxCol !== -1) {
    sh.getRange(1, mxCol).setNote('Optional limit: the maximum share of the portfolio this whole category should have, in percent (e.g. 40). ' +
      'Leave empty for no limit. Share = sum of the shares of the category positions.');
  }
}

/** Kolumna „Max %” (limit udziału w portfelu): trafia do pierwszej pustej komórki nagłówka przed legendą kolorów (kolumna H). */
function ensureInstrumentsMaxColumn_(sh, changes) {
  ensureMaxColumn_(sh, INSTR_FIELDS, INSTR_HEADERS.length, changes);
}

/** Kolumna „Max %” w Categories (opcjonalny limit udziału całej kategorii) — w kolumnie C, przed legendą kolorów. */
function ensureCategoriesMaxColumn_(sh, changes) {
  ensureMaxColumn_(sh, CAT_FIELDS, CAT_HEADERS.length, changes);
}

function ensureMaxColumn_(sh, fields, headersLen, changes) {
  if (findHeaderCol_(sh, fields, 'maxPct') !== -1) return;
  const legendCol = headersLen + 2;
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const row1 = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  let col = -1;
  for (let c = headersLen + 1; c < legendCol; c++) {
    if (String(row1[c - 1] || '').trim() === '') { col = c; break; }
  }
  if (col === -1) col = lastCol + 1;
  sh.getRange(1, col).setValue('Max %').setFontWeight('bold').setBackground('#F1F5F9').setFontColor('#0F172A');
  if (changes) changes.push(sh.getName() + ' — added column: Max %');
}

function formatInstrumentsSheet_(sh) {
  const ss = sh.getParent();
  const cats = ss.getSheetByName(SHEETS.CATEGORIES);
  const catList = cats ? dataColRange_(cats, CAT_FIELDS, 'name') : null;
  setTickerValidation_(sh, INSTR_FIELDS, 'category', catList);

  const cls = dataColRange_(sh, INSTR_FIELDS, 'assetClass');
  if (cls) cls.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Stock', 'ETF', 'Crypto'], true).build());
  const cur = dataColRange_(sh, INSTR_FIELDS, 'currency');
  if (cur) cur.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['USD', 'PLN', 'EUR'], true).build());
  setColWidths_(sh, INSTR_FIELDS, { ticker: 90, name: 220, category: 220, assetClass: 105, symbol: 125, currency: 80, color: 100, maxPct: 80 });
  const mx = dataColRange_(sh, INSTR_FIELDS, 'maxPct');
  if (mx) mx.setNumberFormat('0.##"%"');
  const mxCol = findHeaderCol_(sh, INSTR_FIELDS, 'maxPct');
  if (mxCol !== -1) {
    sh.getRange(1, mxCol).setNote('Optional limit: the maximum share of the portfolio this position should have, in percent (e.g. 25). ' +
      'When the position exceeds it, the app shows a warning. Share = position value / value of all open positions (cash excluded).');
  }

  // Refresh ticker dropdowns in Stocks, Crypto, and Watchlist
  const list = tickerListRange_(ss);
  [SHEETS.STOCKS, SHEETS.CRYPTO].forEach(function (n) {
    const t = ss.getSheetByName(n);
    if (t) setTickerValidation_(t, TX_FIELDS, 'ticker', list);
  });
  const watch = ss.getSheetByName(SHEETS.WATCHLIST);
  if (watch) setTickerValidation_(watch, WATCH_FIELDS, 'ticker', list);
}

function setupStartSheet_(ss) {
  let sh = ss.getSheetByName(SHEETS.START);
  if (!sh) sh = ss.insertSheet(SHEETS.START, 0);
  sh.clear();
  const lines = [
    ['myMarket — Quick Guide'],
    [''],
    ['TABS'],
    ['• Stocks — stock & ETF trades (BUY / SELL). One trade = one row.'],
    ['   DIVIDEND: Price = total gross dividend, Fee = total tax withheld, Quantity = leave empty (amounts as shown by your broker).'],
    ['   SPLIT: Quantity = ratio (10 for a 10:1 split, 0.5 for a 1:2 reverse split); Price can stay empty.'],
    ['• Crypto — crypto trades (e.g. BTC). Supports PLN/USD (auto NBP FX), fractional quantities, and optional Fee BTC.'],
    ['• Watchlist — watched tickers (dropdown from Instruments) with Buy ≤ / Sell ≥ price targets and notes.'],
    ['• Instruments — dictionary: Name, Category (dropdown from Categories), Asset Class, optional Quote Symbol & #HEX Color.'],
    ['• Categories — category names and optional #HEX colors for the "By category" view.'],
    ['• Cash — manual cash reserve balance.'],
    ['• Settings — portfolio name, base currency, frontend URL, Web App API URL.'],
    [''],
    ['DEPLOYMENT (one-time)'],
    ['1. Extensions → Apps Script → Deploy → New deployment.'],
    ['2. Type: Web app. Execute as: Me. Who has access: Anyone. → Deploy → authorize access.'],
    ['3. Copy the Web app URL (ending in /exec) and paste it into Settings → API URL (Web App).'],
    ['4. Enter your frontend URL in Settings → App URL (Frontend).'],
    ['5. Menu myMarket → 2. Connect app → scan QR on iPhone or copy link into Settings inside the PWA icon.'],
    [''],
    ['SECURITY: data access requires the secret token in your link. Never share the link. To revoke: myMarket → Regenerate token.'],
    ['After updating Code.gs: Deploy → Manage deployments → edit → Version: New version → Deploy (URL stays the same).']
  ];
  sh.getRange(1, 1, lines.length, 1).setValues(lines);
  sh.getRange('A1').setFontSize(16).setFontWeight('bold');
  ['A3', 'A14'].forEach(function (a) { sh.getRange(a).setFontWeight('bold').setFontColor('#2563EB'); });
  sh.setColumnWidth(1, 900);
  sh.setTabColor('#94A3B8');
}

function insertSampleData_(stocks, crypto, instr, cats, cash) {
  if (cats.getLastRow() < 2) {
    cats.getRange(2, 1, 5, 2).setValues([
      ['Semiconductors & AI Hardware', '#10B981'],
      ['Platforms / AI Ads', '#2563EB'],
      ['Cloud / AI Infrastructure', '#F97316'],
      ['Software / AI SaaS', '#06B6D4'],
      ['Crypto', '#F7931A']
    ]);
  }
  if (instr.getLastRow() < 2) {
    instr.getRange(2, 1, 7, 7).setValues([
      ['META', 'Meta Platforms, Inc.', 'Platforms / AI Ads', 'Stock', '', 'USD', '#2563EB'],
      ['NVDA', 'NVIDIA Corporation', 'Semiconductors & AI Hardware', 'Stock', '', 'USD', '#10B981'],
      ['AVGO', 'Broadcom Inc.', 'Semiconductors & AI Hardware', 'Stock', '', 'USD', '#E11D48'],
      ['ORCL', 'Oracle Corporation', 'Cloud / AI Infrastructure', 'Stock', '', 'USD', '#F97316'],
      ['MKSI', 'MKS Inc.', 'Semiconductors & AI Hardware', 'Stock', '', 'USD', '#7C3AED'],
      ['NOW', 'ServiceNow, Inc.', 'Software / AI SaaS', 'Stock', '', 'USD', '#06B6D4'],
      ['BTC', 'Bitcoin', 'Crypto', 'Crypto', 'BTC-USD', 'USD', '#F7931A']
    ]);
  }
  if (stocks.getLastRow() < 2) {
    const d = function (s) { return new Date(s + 'T12:00:00'); };
    stocks.getRange(2, 1, 7, 10).setValues([
      [d('2026-02-10'), d('2026-02-11'), 'BUY', 'META', 5, 549.95, 'USD', 0, '', ''],
      [d('2026-03-04'), d('2026-03-05'), 'BUY', 'NVDA', 10, 180.10, 'USD', 0, '', ''],
      [d('2026-05-20'), d('2026-05-21'), 'BUY', 'NVDA', 5, 189.55, 'USD', 0, '', ''],
      [d('2026-04-15'), d('2026-04-16'), 'BUY', 'AVGO', 6, 324.47, 'USD', 0, '', ''],
      [d('2026-06-02'), d('2026-06-03'), 'BUY', 'ORCL', 15, 127.44, 'USD', 0, '', ''],
      [d('2026-07-08'), d('2026-07-09'), 'BUY', 'MKSI', 5, 212.00, 'USD', 0, '', ''],
      [d('2026-08-19'), d('2026-08-20'), 'BUY', 'NOW', 10, 92.60, 'USD', 0, '', 'post-split']
    ]);
  }
  if (crypto.getLastRow() < 2) {
    crypto.getRange(2, 1, 1, 11).setValues([[new Date('2026-01-15T12:00:00'), new Date('2026-01-15T12:00:00'), 'BUY', 'BTC', 0.01, 95000, 'USD', 0, '', '', 'sample']]);
  }
  if (cash.getLastRow() < 2) {
    cash.getRange(2, 1, 1, 3).setValues([['USD', 1180, 'Broker cash reserve']]);
  }
}

function getApiUrl_() {
  const s = readSettings_(SpreadsheetApp.getActiveSpreadsheet());
  const fromSettings = String(s[SETTING_KEYS.API] || '').trim();
  if (fromSettings) return fromSettings;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function showAppLink() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const s = readSettings_(ss);
  const api = getApiUrl_();
  if (!api || !/\/exec$/.test(api)) {
    ui.alert('Missing API URL',
      'First deploy the script as a Web App (Deploy → New deployment → Web app, access: Anyone), ' +
      'then paste the /exec URL into Settings → "' + SETTING_KEYS.API + '".', ui.ButtonSet.OK);
    return;
  }
  let front = String(s[SETTING_KEYS.FRONTEND] || '').trim();
  if (!front) {
    ui.alert('Missing App URL', 'Fill in Settings → "' + SETTING_KEYS.FRONTEND + '" (e.g. https://your-login.github.io/myMarket/).', ui.ButtonSet.OK);
    return;
  }
  const token = ensureToken_();
  const link = front.replace(/#.*$/, '') + '#connect?api=' + encodeURIComponent(api) + '&token=' + encodeURIComponent(token);

  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:Inter,Arial,sans-serif;font-size:13px;color:#0f172a">' +
    '<p style="margin:0 0 8px">Scan the QR code with your iPhone or copy the link. <b>Do not share it</b> — it contains your secret token.</p>' +
    '<div id="qr" style="display:flex;justify-content:center;margin:12px 0"></div>' +
    '<textarea id="l" readonly style="width:100%;height:70px;font-size:11px">' + link.replace(/</g, '&lt;') + '</textarea>' +
    '<div style="display:flex;gap:8px;margin-top:8px">' +
    '<button onclick="var t=document.getElementById(\'l\');t.select();document.execCommand(\'copy\');this.textContent=\'Copied ✓\'">Copy link</button>' +
    '<a href="' + link.replace(/"/g, '&quot;') + '" target="_blank"><button>Open</button></a></div>' +
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>' +
    '<script>new QRCode(document.getElementById("qr"),{text:document.getElementById("l").value,width:220,height:220,correctLevel:QRCode.CorrectLevel.L});</script>' +
    '</div>'
  ).setWidth(420).setHeight(470);
  ui.showModalDialog(html, 'Connect myMarket app');
}

function testQuotes() {
  const data = buildPortfolio_({ fresh: true });
  const lines = Object.keys(data.quotes).map(function (s) {
    const q = data.quotes[s];
    const e = data.earnings && data.earnings[s];
    let ext = '';
    if (q.pre !== null) ext = ' | pre: ' + q.pre;
    if (q.post !== null) ext = ' | post: ' + q.post;
    const earn = e ? ' | earnings: ' + e.date + (e.estimate ? ' (est.)' : '') : '';
    return s + ': ' + q.regular + ' ' + (q.currency || '') + ext + earn + ' [' + q.source + ', ' + q.marketState + ']';
  });
  const warn = data.warnings.map(function (w) { return '⚠ ' + w.where + ': ' + w.message; });
  SpreadsheetApp.getUi().alert('Test quotes', (lines.join('\n') || 'No open positions or watchlist items.') + (warn.length ? '\n\n' + warn.join('\n') : ''), SpreadsheetApp.getUi().ButtonSet.OK);
}
