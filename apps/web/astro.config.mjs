import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';

const API_ORIGIN = new URL(process.env.PUBLIC_API_URL ?? 'http://localhost:8787').origin;

// The public address of the web, for the sitemap and the canonical and alternate links (T115). A
// Pages build without it would tell search engines that the site is localhost, so it fails instead.
const SITE = process.env.PUBLIC_SITE_URL;
if (!SITE && process.env.CF_PAGES)
  throw new Error('PUBLIC_SITE_URL is required to publish the web');

export default defineConfig({
  site: SITE ?? 'http://localhost:4321',
  output: 'static',
  integrations: [vue()],
  i18n: {
    locales: ['es', 'en', 'de'],
    defaultLocale: 'es',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false },
  },
  build: { inlineStylesheets: 'auto' },
  // Strict CSP with hashes for every inline script and style Astro emits (Principio V).
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        `connect-src 'self' ${API_ORIGIN}`,
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
  vite: {
    resolve: {
      // The pre-minified build of tldts packs the Public Suffix List trie far better than
      // bundling its ES sources (≈ 49 KB vs 114 KB gzipped): it keeps pages under 150 KB.
      alias: [{ find: /^tldts$/, replacement: 'tldts/dist/index.esm.min.js' }],
    },
  },
});
