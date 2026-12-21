/* myMarket — punkt wejścia (Vite). Moduły są klasycznymi skryptami na window.MM; kolejność importów = kolejność ładowania. */
import '../css/app.css';

import './i18n.js';
import './format.js';
import './demo.js';
import './api.js';
import './engine.js';
import './pln.js';          // [PLN-VIEW]
import './history.js';
import './chart.js';
import './ai-export.js';
import './history-ui.js';
import './tax.js';         // [TAX-VIEW]
import './tax-ui.js';      // [TAX-VIEW]
import './app.js';

import { registerSW } from 'virtual:pwa-register';

// Service worker: aplikacja otwiera się z pamięci urządzenia (także offline).
// Nowa wersja nie podmienia się sama w trakcie pracy — pokazujemy komunikat „Refresh”.
if ('serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (window.MM && window.MM.ui && window.MM.ui.showUpdate) {
        window.MM.ui.showUpdate(() => updateSW(true));
      }
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // iOS rzadko sam sprawdza aktualizacje — robimy to przy każdym powrocie do aplikacji i co godzinę.
      const check = () => registration.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 60 * 60 * 1000);
    }
  });
}
