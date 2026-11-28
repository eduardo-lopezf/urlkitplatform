/**
 * URL Reputation page (010/T018, FR-050–FR-052): what each list says about each hop, the lists
 * consulted next to the result, listed URLs as text and never a verdict. The API is mocked.
 */
import { expect, expectAccessible, fill, test } from './fixtures.ts';

const SHORT = 'https://sho.rt.example/abc';
const LISTED = 'https://login.example-bank.example/verify';
const CORS = { 'Access-Control-Allow-Origin': '*' };

const SOURCE = {
  sourceId: 'tweetfeed',
  name: 'TweetFeed',
  homepage: 'https://tweetfeed.live/',
  license: 'CC0-1.0',
  removal: 'https://github.com/0xDanielLopez/TweetFeed/issues/new?template=false-positive.yml',
  state: 'loaded',
  dataAsOf: '2026-11-27T09:45:00.000Z',
  version: '2026-11-27T09:45:00.000Z/3f9a1c0b7d2e',
  stale: false,
};

const LISTED_CHECK = {
  input: SHORT,
  finalUrl: LISTED,
  chain: { state: 'complete', stopReason: 'final' },
  hops: [
    { url: SHORT, sources: [{ sourceId: 'tweetfeed', state: 'not-listed' }] },
    {
      url: LISTED,
      sources: [
        {
          sourceId: 'tweetfeed',
          state: 'listed',
          match: 'url',
          category: 'phishing',
          originalCategory: 'phishing',
        },
      ],
    },
  ],
  sources: [SOURCE],
  summary: null,
  findings: [
    {
      code: 'reputation.listed.url',
      severity: 'high',
      tool: 'reputation',
      params: {
        source: 'tweetfeed',
        sourceName: 'TweetFeed',
        category: 'phishing',
        originalCategory: 'phishing',
        hop: 1,
      },
    },
  ],
  scope: { consulted: ['tweetfeed'], notConsulted: [] },
  catalogVersion: '1.4.0',
  observedAt: '2026-11-27T10:02:11.000Z',
};

const CLEAN_CHECK = {
  ...LISTED_CHECK,
  input: 'https://www.example.com/',
  finalUrl: 'https://www.example.com/',
  hops: [
    { url: 'https://www.example.com/', sources: [{ sourceId: 'tweetfeed', state: 'not-listed' }] },
  ],
  summary: { code: 'reputation.not-listed', params: { sources: 1 } },
  findings: [],
};

function mock(page: import('@playwright/test').Page, status: number, body: unknown) {
  return page.route('**/v1/reputation', (route) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(body),
    }),
  );
}

test('a listed destination behind a redirect: list, category, date and removal, as text', async ({
  page,
}) => {
  await mock(page, 200, LISTED_CHECK);
  await page.goto('/es/reputation');
  await fill(page, 'URL', SHORT);
  await page.getByRole('button', { name: 'Comprobar' }).click();

  await expect(page.getByText('Esta URL aparece en la lista TweetFeed.')).toBeVisible();
  const final = page.locator('.hop[data-final="true"]');
  await expect(final.getByRole('heading')).toHaveText('Destino final');
  await expect(final).toContainText('Aparece en la lista');
  await expect(final).toContainText('Categoría: Phishing');
  await expect(page.locator('.hop[data-final="false"]')).toContainText('No aparece');
  await expect(page.getByRole('link', { name: /Pedir la retirada/ })).toHaveAttribute(
    'href',
    SOURCE.removal,
  );
  await expect(page.getByText('Datos del', { exact: false })).toBeVisible();
  // The listed URL is never an active link (FR-051).
  await expect(page.locator(`a[href="${LISTED}"]`)).toHaveCount(0);
  await expectAccessible(page);
});

test('a link no list holds: says so, names the lists and that it does not mean safe', async ({
  page,
}) => {
  await mock(page, 200, CLEAN_CHECK);
  await page.goto('/es/reputation');
  await fill(page, 'URL', 'https://www.example.com/');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(
    page.getByText('No aparece en las listas consultadas (1)', { exact: false }),
  ).toBeVisible();
  const scope = page.locator('section[aria-labelledby="reputation-sources"]');
  await expect(scope).toContainText('TweetFeed');
  await expect(scope).toContainText('no significa que sea seguro');
  // The scope sits right after the summary, before the hops: next to the result (research R11).
  const order = await page.evaluate(() => {
    const s = document.querySelector('section[aria-labelledby="reputation-sources"]');
    const h = document.querySelector('section[aria-labelledby="reputation-hops"]');
    return !!s && !!h && !!(s.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
  const text = (await page.locator('main').innerText()).toLowerCase();
  for (const word of ['puntuación', 'veredicto', 'es seguro', 'enlace seguro', 'score'])
    expect(text).not.toContain(word);
  await expectAccessible(page);
});

test('a chain stopped by a blocked destination says where and why (010/T030)', async ({ page }) => {
  await mock(page, 200, {
    ...LISTED_CHECK,
    finalUrl: SHORT,
    chain: {
      state: 'incomplete',
      stopReason: 'blocked',
      reason: { code: 'inspect.blocked.private-address' },
    },
    hops: [LISTED_CHECK.hops[0]],
    findings: [],
    summary: { code: 'reputation.not-listed', params: { sources: 1 } },
  });
  await page.goto('/es/reputation');
  await fill(page, 'URL', SHORT);
  await page.getByRole('button', { name: 'Comprobar' }).click();
  const hops = page.locator('section[aria-labelledby="reputation-hops"]');
  await expect(hops).toContainText('Las redirecciones no se pudieron seguir hasta el final.');
  await expect(page.locator('.hop')).toHaveCount(1);
  await expectAccessible(page);
});

test('with reputation off, the page says it is not available', async ({ page }) => {
  await mock(page, 503, { code: 'reputation.disabled', message: { code: 'reputation.disabled' } });
  await page.goto('/es/reputation');
  await fill(page, 'URL', 'https://www.example.com/');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(
    page.getByText('La comprobación de reputación no está disponible', { exact: false }),
  ).toBeVisible();
  await expectAccessible(page);
});

test('works with the keyboard and in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await mock(page, 200, LISTED_CHECK);
  await page.goto('/en/reputation');
  await fill(page, 'URL', SHORT);
  const check = page.getByRole('button', { name: 'Check' });
  // Unlike click(), focus() does not wait for the island to enable the button.
  await expect(check).toBeEnabled();
  await check.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('This URL appears in the TweetFeed list.')).toBeVisible();
  await expectAccessible(page);
});
