/**
 * What search engines read (001/T115): sitemap, robots, canonical and alternate links, all with the
 * address the hosting serves. It answers `/es/clean` with a 308 to `/es/clean/`, so a link without
 * the final slash costs one more request.
 */
import { LANGS } from '@urlkit/i18n';
import { PUBLISHED_TOOLS } from '../../src/lib/tools.ts';
import { TERMS_EFFECTIVE } from '../../src/lib/terms.ts';
import { expect, test } from './fixtures.ts';

/** PUBLIC_SITE_URL of the test build (playwright.config.ts). */
const SITE = 'https://web.example';
const PAGES = [
  '',
  ...PUBLISHED_TOOLS.map((id) => `${id}/`),
  'about/',
  'api/',
  ...(TERMS_EFFECTIVE === null ? [] : ['terms/']),
];
const EXPECTED = LANGS.flatMap((lang) => PAGES.map((page) => `/${lang}/${page}`));

test('the sitemap lists every public page once, and not the account', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const locs = [...(await response.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  expect(locs.sort()).toEqual(EXPECTED.map((path) => SITE + path).sort());
});

test('robots.txt allows everything and names the sitemap', async ({ request }) => {
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
});

test('each public page declares itself, its three languages and the default', async ({ page }) => {
  for (const path of EXPECTED) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', SITE + path);
    const rest = path.slice(4);
    const alternates = await page
      .locator('link[rel="alternate"]')
      .evaluateAll((els) => els.map((e) => [e.getAttribute('hreflang'), e.getAttribute('href')]));
    expect(alternates.sort(), path).toEqual([
      ['de-CH', `${SITE}/de/${rest}`],
      ['en', `${SITE}/en/${rest}`],
      ['es', `${SITE}/es/${rest}`],
      ['x-default', `${SITE}/en/${rest}`],
    ]);
  }
});

test('no internal link needs a redirect', async ({ page }) => {
  for (const path of [...EXPECTED, '/es/account/sign-in/']) {
    await page.goto(path);
    const hrefs = await page
      .locator('a[href^="/"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
    expect(hrefs.length, path).toBeGreaterThan(0);
    for (const href of hrefs) expect(href.split(/[?#]/)[0], `${path} → ${href}`).toMatch(/\/$/);
  }
});
