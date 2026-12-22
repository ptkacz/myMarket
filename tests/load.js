// Ładuje moduły frontendu (skrypty IIFE na window.MM) do izolowanego kontekstu Node.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const WEB = fileURLToPath(new URL('../web/js/', import.meta.url));

export function loadMM(lang = 'en') {
  const window = {};
  const context = vm.createContext({ window, document: { documentElement: {} }, Intl, Date, Math, console });
  for (const f of ['i18n.js', 'format.js', 'engine.js', 'pln.js', 'history.js', 'dividends.js']) {
    vm.runInContext(readFileSync(WEB + f, 'utf8'), context, { filename: f });
  }
  window.MM.i18n.setLang(lang);
  return window.MM;
}

let row = 1;
/** Transakcja w formacie odpowiedzi API */
export function tx(tradeDate, type, ticker, quantity, price, extra = {}) {
  return {
    source: extra.assetClass === 'CRYPTO' ? 'Crypto' : 'Stocks', row: row++,
    assetClass: 'STOCK', tradeDate, settleDate: tradeDate, type, ticker, quantity, price,
    currency: 'USD', fee: 0, feeBtc: 0, fxPln: null, note: '', ...extra
  };
}

/** Kurs w formacie odpowiedzi API; sessionDate = dzień sesji */
export function quote(regular, previousClose, extra = {}) {
  return {
    symbol: null, currency: 'USD', regular, regularTime: 1766000000, previousClose,
    pre: null, preTime: null, post: null, postTime: null,
    marketState: 'REGULAR', source: 'yahoo', fetchedAt: 1766000000,
    sessionDate: '2026-12-18', ...extra
  };
}

export function payload({ transactions = [], quotes = {}, instruments = [], categories = [], cash = [] }) {
  return { portfolio: { name: 'Test', baseCurrency: 'USD' }, instruments, categories, cash, transactions, quotes, watchlist: [], warnings: [] };
}
