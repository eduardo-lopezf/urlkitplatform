/**
 * The language of the interface (014): the flag selector, in every language that exists.
 * Driven by LANGS, so each new language is covered without changing the test.
 */
import { FLAG_ORDER, LANG_NAMES, LANGS, type Lang } from '@urlkit/i18n/runtime';
import { catalogFor } from '@urlkit/i18n';
import de from '../../../../packages/i18n/src/de.json' with { type: 'json' };
import en from '../../../../packages/i18n/src/en.json' with { type: 'json' };
import es from '../../../../packages/i18n/src/es.json' with { type: 'json' };
import { expect, test } from './fixtures.ts';

const INPUT = 'https://a.example/?utm_source=x';
const selector = (page: import('@playwright/test').Page, lang: Lang) =>
  page.getByRole('navigation', { name: catalogFor(lang)['ui.lang.label'] ?? '' });

test.describe('selector (US2)', () => {
  for (const from of LANGS) {
    test(`on /${from}/ the flags are in their fixed order and mark the current one`, async ({
      page,
    }) => {
      await page.goto(`/${from}/clean`);
      const links = selector(page, from).getByRole('link');
      const expected = FLAG_ORDER.filter((l) => (LANGS as readonly string[]).includes(l));
      await expect(links).toHaveCount(expected.length);
      for (const [i, lang] of expected.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAccessibleName(LANG_NAMES[lang as Lang]);
        await expect(link).toHaveAttribute('title', LANG_NAMES[lang as Lang]);
        if (lang === from) await expect(link).toHaveAttribute('aria-current', 'page');
        else await expect(link).not.toHaveAttribute('aria-current');
      }
    });

    for (const to of LANGS.filter((l) => l !== from)) {
      test(`the ${to} flag on /${from}/clean keeps the input`, async ({ page }) => {
        await page.goto(`/${from}/clean#u=${encodeURIComponent(INPUT)}`);
        await expect(page.getByLabel('URL').first()).toHaveValue(INPUT);
        await selector(page, from).getByRole('link', { name: LANG_NAMES[to] }).click();
        await expect(page).toHaveURL(new RegExp(`/${to}/clean#u=`));
        await expect(page.getByLabel('URL').first()).toHaveValue(INPUT);
      });
    }
  }
});

/** Every page of /de/ (014/T025, SC-001): the twelve tools, home, about, api and the account. */
const DE_PAGES = [
  '',
  'check',
  'clean',
  'parse',
  'inspect',
  'diff',
  'explain',
  'headers',
  'metadata',
  'tls',
  'dns',
  'security',
  'reputation',
  'about',
  'api',
  'account',
  'account/sign-in',
  'account/history',
];

/** Texts of es and en of 12 characters or more that German does not share (names are the same). */
const FOREIGN = (() => {
  const german = de as Record<string, string>;
  const out = new Set<string>();
  for (const catalog of [en, es] as Record<string, string>[]) {
    for (const [key, text] of Object.entries(catalog)) {
      const plain = text.replace(/\{\w+\}.*$/s, '').trim();
      if (plain.length >= 12 && !german[key]?.includes(plain)) out.add(plain);
    }
  }
  return [...out];
})();

test.describe('no foreign text on /de/ (US1)', () => {
  for (const path of DE_PAGES) {
    test(`/de/${path} is German`, async ({ page }) => {
      await page.goto(`/de/${path}`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'de-CH');
      // The operation reference of /api quotes the summaries of the /v1 contract as they are, the
      // same on every language: that contract does not change (FR-020).
      const body = await page.locator('body').evaluate((el) => {
        const copy = el.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('.op').forEach((op) => op.remove());
        document.body.append(copy);
        const text = copy.innerText;
        copy.remove();
        return text;
      });
      expect(FOREIGN.filter((text) => body.includes(text))).toEqual([]);
    });
  }
});

test.describe('alternate links (US3)', () => {
  for (const lang of LANGS) {
    test(`/${lang}/clean declares the other two languages`, async ({ page }) => {
      await page.goto(`/${lang}/clean`);
      const links = page.locator('link[rel="alternate"]');
      await expect(links).toHaveCount(2);
      const found = await links.evaluateAll((els) =>
        els.map((e) => [e.getAttribute('hreflang'), e.getAttribute('href')]),
      );
      const expected = LANGS.filter((l) => l !== lang).map((l) => [
        l === 'de' ? 'de-CH' : l,
        `/${l}/clean`,
      ]);
      expect(found.sort()).toEqual(expected.sort());
    });
  }
});
