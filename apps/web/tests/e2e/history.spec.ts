/**
 * The history page (007/T024, T026, T034), with /v1/account/history answered by page.route, like
 * the other account pages. The list, newest first and 50 at a time; escaped values; no session.
 */
import type { Page, Route } from '@playwright/test';
import { expect, expectAccessible, test } from './fixtures.ts';
import { NETWORK_RESULTS } from './tool-results.ts';

const TOKEN = `uks_abcdefghjkmn_${'s'.repeat(43)}`;

const summary = (n: number, over: Record<string, unknown> = {}) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  tool: 'security',
  domain: 'ejemplo.com',
  primaryUrl: `https://ejemplo.com/${n}`,
  savedAt: `2026-11-2${n % 6}T10:00:00.000Z`,
  ...over,
});

/** A fake list: page 1 has `first`, and its cursor `c2` gives `second`. */
async function fakeHistory(page: Page, first: unknown[], second: unknown[] = []) {
  const queries: URLSearchParams[] = [];
  await page.route('**/v1/account/history?**', async (route: Route) => {
    const request = route.request();
    if ((await request.headerValue('authorization')) !== `Bearer ${TOKEN}`)
      return route.fulfill({
        status: 401,
        json: { code: 'auth.invalid', message: { code: 'auth.invalid' } },
      });
    const query = new URL(request.url()).searchParams;
    queries.push(query);
    const more = query.get('cursor') === 'c2';
    return route.fulfill({
      status: 200,
      json: {
        items: more ? second : first,
        ...(!more && second.length ? { nextCursor: 'c2' } : {}),
        total: first.length + second.length,
        max: 1000,
      },
    });
  });
  return queries;
}

const withSession = (page: Page) =>
  page.addInitScript((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);

test('lists the saved analyses newest first, with the count, and loads more', async ({ page }) => {
  const queries = await fakeHistory(page, [summary(1), summary(2)], [summary(3)]);
  await withSession(page);
  await page.goto('/es/account/history');
  await expect(page.getByText('3 de 1000 entradas')).toBeVisible();
  const entries = page.locator('.entries > li');
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText('Security Analysis');
  await expect(entries.first()).toContainText('https://ejemplo.com/1');
  await page.getByRole('button', { name: 'Cargar más' }).click();
  await expect(entries).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Cargar más' })).toHaveCount(0);
  expect(queries[0]?.get('limit')).toBe('50');
  expect(queries[1]?.get('cursor')).toBe('c2');
});

test('shows a saved javascript: URL as text, never as a link (FR-014)', async ({ page }) => {
  await fakeHistory(page, [
    summary(1, { tool: 'parse', domain: null, primaryUrl: 'javascript:alert(1)' }),
  ]);
  await withSession(page);
  await page.goto('/es/account/history');
  await expect(page.getByText('javascript:alert(1)')).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
});

test('an empty history says how to save, and the page is accessible in es and en', async ({
  page,
}) => {
  await fakeHistory(page, []);
  await withSession(page);
  await page.goto('/es/account/history');
  await expect(page.getByText('Aún no has guardado ningún análisis')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/en/account/history');
  await expect(page.getByText('You have not saved any analysis yet')).toBeVisible();
  await expectAccessible(page);
});

test('without a session it goes to the sign-in page', async ({ page }) => {
  await fakeHistory(page, []);
  await page.goto('/es/account/history');
  await page.waitForURL(/\/es\/account\/sign-in\/$/);
});

/** One saved entry behind GET /v1/account/history/{id}, besides the list. */
async function fakeEntry(page: Page, entry: Record<string, unknown>) {
  await fakeHistory(page, [summary(1, { id: entry.id, tool: entry.tool })]);
  const reads: string[] = [];
  await page.route('**/v1/account/history/*', (route: Route) => {
    // Only the reads: a cross-origin request with a session also has its CORS preflight.
    if (route.request().method() === 'GET') reads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, json: entry });
  });
  return reads;
}

const SECURITY_ENTRY = {
  id: '00000000-0000-4000-8000-000000000001',
  tool: 'security',
  domain: 'bit.example',
  primaryUrl: NETWORK_RESULTS.security.input,
  input: { url: NETWORK_RESULTS.security.input },
  result: NETWORK_RESULTS.security,
  savedAt: '2026-11-20T10:00:00.000Z',
};

test('opens an entry as the tool shows it, with its date, options and catalog version', async ({
  page,
  requests,
}) => {
  const reads = await fakeEntry(page, SECURITY_ENTRY);
  await withSession(page);
  await page.goto('/es/account/history');
  await page.locator('.entries').getByRole('link', { name: 'Security Analysis' }).click();
  await expect(page).toHaveURL(/#e=00000000-0000-4000-8000-000000000001$/);
  // The same headings Security Analysis shows for this result (security.spec.ts).
  await expect(page.locator('section[aria-labelledby="security-findings"] h3')).toHaveText([
    'Gravedad alta',
    'Gravedad media',
    'Gravedad baja',
    'Informativo',
  ]);
  await expect(page.locator('.not-checked-summary')).toContainText('la reputación del sitio');
  const facts = page.locator('.entry-facts');
  await expect(facts).toContainText('20 nov 2026');
  await expect(facts).toContainText(NETWORK_RESULTS.security.input);
  await expect(facts).toContainText('1.3.0');
  expect(reads).toEqual(['/v1/account/history/00000000-0000-4000-8000-000000000001']);
  // Reading an entry runs nothing: no tool request leaves the page.
  expect(requests.some((r) => /\/v1\/(security|tls|headers|inspect|dns)$/.test(r.url()))).toBe(
    false,
  );
  await expectAccessible(page);
});

test('shows the same entry in English on the English page', async ({ page }) => {
  await fakeEntry(page, SECURITY_ENTRY);
  await withSession(page);
  await page.goto(`/en/account/history#e=${SECURITY_ENTRY.id}`);
  await expect(page.locator('section[aria-labelledby="security-findings"] h3').first()).toHaveText(
    'High severity',
  );
});

test('«Volver a analizar» opens the tool with the input in the fragment, and the list comes back', async ({
  page,
  requests,
}) => {
  await fakeEntry(page, SECURITY_ENTRY);
  await withSession(page);
  await page.goto(`/es/account/history#e=${SECURITY_ENTRY.id}`);
  const again = page.getByRole('link', { name: 'Volver a analizar' });
  await expect(again).toHaveAttribute('href', /^\/es\/security\/#u=/);
  await page.getByRole('link', { name: 'Volver al historial' }).click();
  await expect(page.locator('.entries > li')).toHaveCount(1);
  await page.goto(`/es/account/history#e=${SECURITY_ENTRY.id}`);
  await again.click();
  await expect(page).toHaveURL(/\/es\/security\/#u=/);
  await expect(page.getByLabel('URL').first()).toHaveValue(NETWORK_RESULTS.security.input);
  // Opening the tool does not run it, and the URL never went in a request path or query.
  for (const r of requests) expect(r.url()).not.toContain(encodeURIComponent('bit.example/x'));
});

test('a saved javascript: URL in an entry shows as text, never as a link, and read-only', async ({
  page,
}) => {
  const url = 'javascript:alert(1)';
  await fakeEntry(page, {
    id: '00000000-0000-4000-8000-000000000002',
    tool: 'parse',
    domain: null,
    primaryUrl: url,
    input: { url },
    result: {
      input: url,
      href: url,
      scheme: 'javascript',
      special: false,
      username: '',
      password: '',
      host: { kind: 'none', ascii: '', unicode: '' },
      registrableDomain: null,
      subdomain: null,
      port: { value: null, isDefault: true },
      path: { raw: 'alert(1)', decoded: 'alert(1)', segments: [] },
      query: [],
      fragment: null,
      warnings: [],
    },
    savedAt: '2026-11-20T10:00:00.000Z',
  });
  await withSession(page);
  await page.goto('/es/account/history#e=00000000-0000-4000-8000-000000000002');
  await expect(page.locator('#parse-output')).toContainText(url);
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  // Read-only: no field can be edited and there is nothing to add or remove.
  await expect(page.getByRole('button', { name: 'Añadir parámetro' })).toHaveCount(0);
});

/** A fake history that filters and deletes for real, with every request recorded. */
async function liveHistory(page: Page, entries: Array<ReturnType<typeof summary>>) {
  const store = [...entries];
  const seen: Array<{ method: string; path: string; query: URLSearchParams; body: unknown }> = [];
  await page.route(/\/v1\/account\/history/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const url = new URL(request.url());
    const body = request.postData() ? JSON.parse(request.postData() ?? '{}') : undefined;
    seen.push({ method: request.method(), path: url.pathname, query: url.searchParams, body });
    const id = /\/history\/([0-9a-f-]{36})$/.exec(url.pathname)?.[1];
    if (url.pathname.endsWith('/export'))
      return route.fulfill({
        status: 200,
        json: {
          exportedAt: '2026-11-26T10:00:00.000Z',
          entries: store.map((e) => ({ ...e, input: { url: e.primaryUrl }, result: {} })),
        },
      });
    if (request.method() === 'DELETE' && id) {
      const at = store.findIndex((e) => e.id === id);
      if (at >= 0) store.splice(at, 1);
      return route.fulfill({ status: 204 });
    }
    if (request.method() === 'DELETE') {
      if ((body as { confirm?: string })?.confirm !== 'delete-all')
        return route.fulfill({
          status: 400,
          json: { code: 'account.confirm-mismatch', message: { code: 'account.confirm-mismatch' } },
        });
      const deleted = store.length;
      store.length = 0;
      return route.fulfill({ status: 200, json: { deleted } });
    }
    const q = url.searchParams;
    const items = store.filter(
      (e) =>
        (!q.get('tool') || e.tool === q.get('tool')) &&
        (!q.get('domain') || e.domain === q.get('domain')) &&
        (!q.get('from') || e.savedAt.slice(0, 10) >= (q.get('from') ?? '')) &&
        (!q.get('to') || e.savedAt.slice(0, 10) <= (q.get('to') ?? '')),
    );
    return route.fulfill({ status: 200, json: { items, total: store.length, max: 1000 } });
  });
  return seen;
}

const MIXED = [
  summary(1, { tool: 'security', domain: 'ejemplo.com', savedAt: '2026-11-21T10:00:00.000Z' }),
  summary(2, { tool: 'clean', domain: 'ejemplo.com', savedAt: '2026-11-22T10:00:00.000Z' }),
  summary(3, { tool: 'clean', domain: 'otro.es', savedAt: '2026-11-23T10:00:00.000Z' }),
];

test('filters by tool, domain and dates, and keeps the filters after opening an entry', async ({
  page,
}) => {
  const seen = await liveHistory(page, MIXED);
  await page.route('**/v1/account/history/*', (route) =>
    route.request().method() === 'GET' && !route.request().url().endsWith('/export')
      ? route.fulfill({ status: 200, json: SECURITY_ENTRY })
      : route.fallback(),
  );
  await withSession(page);
  await page.goto('/es/account/history');
  const entries = page.locator('.entries > li');
  await expect(entries).toHaveCount(3);
  await page.getByRole('combobox', { name: 'Herramienta' }).selectOption('clean');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(entries).toHaveCount(2);
  await page.getByLabel('Dominio', { exact: true }).fill('ejemplo.com');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(entries).toHaveCount(1);
  const last = seen.at(-1)?.query;
  expect([last?.get('tool'), last?.get('domain')]).toEqual(['clean', 'ejemplo.com']);
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await page.getByLabel('Desde').fill('2026-11-22');
  await page.getByLabel('Hasta').fill('2026-11-22');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText('https://ejemplo.com/2');
  // Open an entry and come back: the dates are still applied.
  await entries.first().getByRole('link').click();
  await page.getByRole('link', { name: 'Volver al historial' }).click();
  await expect(page.getByLabel('Desde')).toHaveValue('2026-11-22');
  await expect(entries).toHaveCount(1);
  await expectAccessible(page);
});

test('downloads the whole history as a JSON file', async ({ page }) => {
  const seen = await liveHistory(page, MIXED);
  await withSession(page);
  await page.goto('/es/account/history');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar el historial' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^urlkit-history-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const doc = JSON.parse(readFileSync(path, 'utf8')) as { entries: Array<{ id: string }> };
  expect(doc.entries.map((e) => e.id)).toEqual(MIXED.map((e) => e.id));
  expect(seen.some((s) => s.path.endsWith('/export'))).toBe(true);
});

test('deletes one entry, and the whole history after an inline confirmation', async ({ page }) => {
  const seen = await liveHistory(page, MIXED);
  await withSession(page);
  await page.goto('/es/account/history');
  const entries = page.locator('.entries > li');
  await entries.first().getByRole('button', { name: 'Borrar' }).click();
  await entries.first().getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(entries).toHaveCount(2);
  expect(seen.filter((s) => s.method === 'DELETE')).toHaveLength(1);

  await page.getByRole('button', { name: 'Borrar todo el historial' }).click();
  await expect(page.getByText('Se borrarán las 2 entradas')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(entries).toHaveCount(2);
  await page.getByRole('button', { name: 'Borrar todo el historial' }).click();
  await page.getByRole('button', { name: 'Sí, borrar todo' }).click();
  await expect(page.getByText('Aún no has guardado ningún análisis')).toBeVisible();
  const all = seen.filter((s) => s.method === 'DELETE' && s.path.endsWith('/history'));
  expect(all.map((s) => s.body)).toEqual([{ confirm: 'delete-all' }]);
});

test('deletes the open entry and goes back to the list', async ({ page }) => {
  await liveHistory(page, [summary(1, { id: SECURITY_ENTRY.id })]);
  await page.route('**/v1/account/history/*', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 200, json: SECURITY_ENTRY })
      : route.fallback(),
  );
  await withSession(page);
  await page.goto(`/es/account/history#e=${SECURITY_ENTRY.id}`);
  await page.getByRole('button', { name: 'Borrar esta entrada' }).click();
  await page.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(page.getByText('Aún no has guardado ningún análisis')).toBeVisible();
});
