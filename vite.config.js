import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Aplikacja jest serwowana z podkatalogu (GitHub Pages: /myMarket/), więc ścieżki są względne.
export default defineConfig({
  root: 'web',
  base: './',
  publicDir: 'public',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: '../dist', emptyOutDir: true, sourcemap: false },
  plugins: [
    VitePWA({
      registerType: 'prompt',          // nowa wersja czeka na zgodę użytkownika (komunikat „Refresh”)
      injectRegister: false,           // rejestrację robi js/main.js
      manifest: false,                 // używamy web/public/manifest.webmanifest
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true
        // Brak runtimeCaching: zapytania do API (Apps Script) zawsze idą do sieci,
        // a ostatnie dane zapamiętuje aplikacja w localStorage.
      }
    })
  ]
});
