/** The pages that are not tools: axe AA and no horizontal scroll, also at 320 px (T101a, SC-008). */
import { TERMS_EFFECTIVE } from '../../src/lib/terms.ts';
import { expect, expectAccessible, test } from './fixtures.ts';

const PAGES = [
  '/es/',
  '/en/',
  '/es/about',
  '/en/about',
  '/es/api',
  '/en/api',
  '/es/account/sign-in',
  '/en/account/sign-in',
  '/de/',
  '/de/about',
  '/de/api',
  '/de/account/sign-in',
  '/404',
  // The terms of service exist only once they are in force (009 FR-073).
  ...(TERMS_EFFECTIVE === null ? [] : ['/es/terms', '/en/terms', '/de/terms']),
];

for (const path of PAGES) {
  test(`${path} is accessible and fits the viewport`, async ({ page }) => {
    await page.goto(path);
    await expectAccessible(page);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
}

test('an unknown path gets the 404 page in three languages (T112a, 014/T036)', async ({ page }) => {
  const response = await page.goto('/no-existe/en-absoluto');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('404');
  await expect(page.getByRole('link', { name: 'Ir a la portada' })).toHaveAttribute('href', '/es/');
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute(
    'href',
    '/en/',
  );
  await expect(page.getByRole('link', { name: 'Zur Startseite' })).toHaveAttribute('href', '/de/');
  await expect(page.locator('main')).not.toContainText(/once herramientas|eleven tools/);
});

for (const lang of ['es', 'en']) {
  test(`/${lang}/api shows the API of this build, not a fixed domain (T110a)`, async ({ page }) => {
    await page.goto(`/${lang}/api`);
    const examples = page.locator('pre', { hasText: 'curl' });
    await expect(examples).toHaveCount(2);
    for (const example of await examples.all())
      await expect(example).toContainText('http://localhost:8787/v1/clean');
    await expect(page.locator('main')).toContainText('http://localhost:8787/v1/openapi.json');
    await expect(page.locator('main')).not.toContainText('urlkit.example');
  });
}

test('the terms of service and their footer link exist only once they are in force (009 FR-072, FR-073)', async ({
  page,
}) => {
  for (const lang of ['es', 'en', 'de']) {
    const response = await page.goto(`/${lang}/terms`);
    expect(response?.status(), lang).toBe(TERMS_EFFECTIVE === null ? 404 : 200);
    await page.goto(`/${lang}/`);
    const link = page.locator(`footer a[href="/${lang}/terms/"]`);
    await expect(link).toHaveCount(TERMS_EFFECTIVE === null ? 0 : 1);
  }
});
