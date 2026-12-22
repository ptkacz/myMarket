/* myMarket — pull-to-refresh (przeciągnięcie strony w dół na samej górze odświeża dane).
 * Włączone tylko w aplikacji z ekranu głównego (standalone): w zwykłej Safari działa własny gest przeglądarki.
 * Moduł jest samodzielny: usunięcie pliku, importu w main.js i wywołania MM.ptr.init w app.js całkowicie go wycofuje. */
(function (MM) {
  'use strict';
  const THRESHOLD = 90;        // px przeciągnięcia, po którym puszczenie palca odświeża
  const MAX_PULL = 130;
  // Elementy, na których przeciąganie ma inne znaczenie (wysuwana karta, okna, wykres, pola formularzy)
  const IGNORE = '#detail-banner, #watch-detail, dialog, input, select, textarea, #history-body svg, .touch-none';

  function isStandalone() {
    return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  function init(onRefresh, opts = {}) {
    if (!opts.force && !isStandalone()) return;
    const ind = document.createElement('div');
    ind.setAttribute('aria-hidden', 'true');
    ind.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 6px);z-index:40;width:2.25rem;height:2.25rem;margin-left:-1.125rem;border-radius:9999px;background:#fff;box-shadow:0 2px 10px rgba(15,23,42,.18);display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transform:translateY(-60px);';
    ind.innerHTML = '<span class="ptr-ico" style="font-size:1.1rem;line-height:1;color:#0f172a;transition:transform .15s">↓</span><span class="spinner ptr-spin" style="display:none"></span>';
    document.body.appendChild(ind);
    const ico = ind.querySelector('.ptr-ico'), spin = ind.querySelector('.ptr-spin');

    let startY = null, pull = 0, busy = false;
    const show = (y, ready) => {
      ind.style.transition = '';
      ind.style.opacity = String(Math.min(1, y / 50));
      ind.style.transform = `translateY(${Math.min(y, MAX_PULL) * 0.6 - 60}px)`;
      ico.style.transform = ready ? 'rotate(180deg)' : 'rotate(0)';
    };
    const hide = () => {
      ind.style.transition = 'opacity .2s, transform .2s';
      ind.style.opacity = '0';
      ind.style.transform = 'translateY(-60px)';
    };

    document.addEventListener('touchstart', e => {
      startY = null; pull = 0;
      if (busy || e.touches.length !== 1 || window.scrollY > 0) return;
      if (e.target.closest && e.target.closest(IGNORE)) return;
      startY = e.touches[0].clientY;
    }, { passive: true });

    document.addEventListener('touchmove', e => {
      if (startY === null) return;
      if (window.scrollY > 0) { startY = null; hide(); return; }
      pull = e.touches[0].clientY - startY;
      if (pull > 8) show(pull, pull >= THRESHOLD);
      else if (pull <= 0) hide();
    }, { passive: true });

    document.addEventListener('touchend', async () => {
      if (startY === null) return;
      const go = pull >= THRESHOLD;
      startY = null; pull = 0;
      if (!go) { hide(); return; }
      busy = true;
      ico.style.display = 'none'; spin.style.display = '';
      ind.style.opacity = '1'; ind.style.transform = 'translateY(24px)';
      try { await onRefresh(); } catch (e) { /* błąd pokaże standardowy komunikat aplikacji */ }
      busy = false;
      spin.style.display = 'none'; ico.style.display = '';
      hide();
    });
    document.addEventListener('touchcancel', () => { startY = null; pull = 0; hide(); }, { passive: true });
  }

  MM.ptr = { init, isStandalone };
})(window.MM = window.MM || {});
