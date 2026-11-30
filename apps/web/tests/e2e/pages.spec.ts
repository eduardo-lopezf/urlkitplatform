/** The pages that are not tools: axe AA and no horizontal scroll, also at 320 px (T101a, SC-008). */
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
