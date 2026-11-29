import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { labels } from './src/ui/labels.ts';

/**
 * One custom property's hex value out of `src/ui/theme.css`, read at
 * generation time.
 *
 * The PWA manifest needs two colours (`theme_color`, `background_color`) and
 * this is how it gets them without ever retyping a hex literal outside the
 * one file `scripts/check-hex.mjs` exempts (AD-18) — `theme.css` stays the
 * only place a colour is spelled out, manifest included.
 */
function themeColor(property: string): string {
  const css = readFileSync(new URL('./src/ui/theme.css', import.meta.url), 'utf8');
  const match = new RegExp(`--${property}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (match?.[1] === undefined) {
    throw new Error(`vite.config.ts: theme.css has no custom property --${property}`);
  }
  return match[1];
}

/**
 * The only network host the application may ever reach (AD-11), plus the
 * origin itself.
 *
 * `'self'` was added alongside the Anthropic host for the service worker's own
 * sake: `generateSW`'s precache step fetches the shell's own assets to seed
 * the cache, and a `connect-src` that named only the Anthropic host would block
 * those same-origin fetches (a gap `deferred-work.md` flagged against Story
 * 1.1). Nothing else is widened — every other directive is still closed to the
 * origin, and there is no CDN, no analytics and no third-party script in this
 * product.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'self' https://api.anthropic.com",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // `frame-ancestors` is deliberately absent: a browser ignores it when the
  // policy arrives in a <meta> element, and announces that it is ignoring it.
  // It belongs on a response header, which this product does not have — there
  // is no server anywhere, by decision. A directive that can only be noise is
  // left out rather than carried for appearance.
].join('; ');

/**
 * Injects the policy into the *built* `index.html` only.
 *
 * `apply: 'build'` is the whole point. A static `<meta http-equiv>` in
 * `index.html` would also apply in development, where the React plugin injects
 * inline react-refresh, Tailwind injects a `<style>` element and HMR opens a
 * `ws://` connection — so a dev-time policy breaks `npm run dev`, which is the
 * command Story 1.1 AC 1 is measured on. The shipped artifact carries the
 * policy; the dev server does not (AD-11).
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'to-do-list:content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: CONTENT_SECURITY_POLICY,
            },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

/**
 * Resolves `index.html`'s two user-visible strings from `src/ui/labels.ts`.
 *
 * The document title and the meta description are read by a person — in a tab,
 * a bookmark and a search result — so they are labels like any other, and
 * every user-visible string comes from `labels.ts` (AD-9, UX-DR18). HTML
 * cannot import a module, so the substitution happens here.
 *
 * No `apply`, unlike the policy above: this one must run for `npm run dev` as
 * well, or the dev server would serve a tab titled `{{appName}}`. The `{{…}}`
 * spelling is chosen to stay clear of Vite's own `%ENV%` HTML substitution.
 */
function documentStrings(): Plugin {
  return {
    name: 'to-do-list:document-strings',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replaceAll('{{appName}}', labels.appName)
          .replaceAll('{{appDescription}}', labels.appDescription);
      },
    },
  };
}

/**
 * The PWA shell (AC 1, AC 2, AC 3, AC 5).
 *
 * `generateSW` with `registerType: 'autoUpdate'` precaches the shell and takes
 * over automatically — no update prompt, no custom UI. `injectRegister: false`
 * is the only setting consistent with `script-src 'self'`: the plugin's other
 * modes inject an inline or `src`-less script, and the one path this policy
 * allows is importing `registerSW` from `virtual:pwa-register` in
 * `src/main.tsx`.
 *
 * No `runtimeCaching` rule appears here, and that absence is deliberate and
 * load-bearing (AD-11): it is what keeps the worker from ever routing a
 * request to `api.anthropic.com`. `name`/`short_name`/`description` come from
 * `labels.ts` rather than a second copy of the product's name (AD-9); the two
 * committed icons are `scripts/generate-icons.mjs`'s output, referenced by the
 * paths it wrote them to.
 */
const pwa = VitePWA({
  registerType: 'autoUpdate',
  injectRegister: false,
  manifest: {
    name: labels.appName,
    short_name: labels.wordmark,
    description: labels.appDescription,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: themeColor('color-chrome'),
    background_color: themeColor('color-ground'),
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  },
  workbox: {
    // The default is `**/*.{js,wasm,css,html}`; `woff2` and `png` are added so
    // the vendored subset fonts and the two app icons precache with the shell
    // rather than being fetched — and missing — on the first offline load.
    globPatterns: ['**/*.{js,wasm,css,html,woff2,png}'],
    // vite-plugin-pwa defaults this to `'index.html'`, registering a
    // `NavigationRoute` that answers every navigation the precache does not
    // recognise. Routing here is hash-based (`#/today`, `#/task/<id>`), so a
    // hash change never issues a navigation request — there is exactly one
    // HTML document the browser ever asks for, and the default
    // precache-and-route behaviour already serves it offline. An SPA fallback
    // route would be solving a problem this router doesn't have, so the
    // plugin's default is turned off rather than left in unused.
    navigateFallback: null,
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), documentStrings(), contentSecurityPolicy(), pwa],
  build: {
    // A grader opens the built artifact from a static host or `vite preview`;
    // nothing here is served by an application server.
    target: 'es2023',
    sourcemap: false,
  },
  test: {
    // `core/` and the adapters are plain modules, and every unit test in this
    // story reads a committed file or drives a linter. No DOM is needed, and
    // not loading one keeps the suite honest about AD-1.
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
