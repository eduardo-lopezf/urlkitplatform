/**
 * «Descargar informe» on the history page (008/T018, research R10, SC-001, SC-008), with
 * /v1/account/history answered by page.route. The report served is a real document, written by
 * the API's own writer, so axe checks what people will open.
 */
import type { Page, Route } from '@playwright/test';
import { reportHtml } from '../../../api/src/presentation/report-html.ts';
import { summarize, type Report, type Row } from '../../../api/src/reports/summary.ts';
import { expect, expectAccessible, test } from './fixtures.ts';

const TOKEN = `uks_abcdefghjkmn_${'s'.repeat(43)}`;
const withSession = (page: Page) =>
  page.addInitScript((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);

const summary = (n: number, tool: string, domain: string) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  tool,
  domain,
  primaryUrl: `https://${domain}/${n}`,
  savedAt: `2026-11-2${n}T10:00:00.000Z`,
});
const ENTRIES = [
  summary(1, 'security', 'ejemplo.com'),
  summary(2, 'clean', 'ejemplo.com'),
  summary(3, 'security', 'otro.es'),
];

/** The document the API would write for these rows (contracts/api-reports.md «Documento»). */
function documentOf(lang: 'es' | 'en', tool?: string) {
  const rows: Row[] = ENTRIES.filter((e) => !tool || e.tool === tool).map((e, i) => ({
    position: i + 1,
    tool: e.tool as Row['tool'],
    at: e.savedAt,
    url: e.primaryUrl,
    domain: e.domain,
    status: 'done',
    error: null,
    catalogVersion: '1.3.0',
    cells:
      e.tool === 'security'
        ? {
            final: e.primaryUrl,
            high: 1,
            medium: 0,
            low: 2,
            info: 0,
            high_findings: [{ code: 'explain.signal.punycode' }],
          }
        : { output: e.primaryUrl, changed: true, removed: 1, unwrapped: 0, mode: 'safe' },
  }));
  const report: Report = {
    format: '1.0.0',
    source: { kind: 'history' },
    selection: tool ? { tool: tool as Row['tool'] } : {},
    generatedAt: '2026-11-26T10:00:00.000Z',
    count: rows.length,
    summary: summarize(rows, 'history'),
    rows,
  };
  return reportHtml(report, lang);
}

async function fakeHistory(page: Page) {
  const reports: URL[] = [];
  await page.route(/\/v1\/account\/history/, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if ((await request.headerValue('authorization')) !== `Bearer ${TOKEN}`)
      return route.fulfill({
        status: 401,
        json: { code: 'auth.invalid', message: { code: 'auth.invalid' } },
      });
    const url = new URL(request.url());
    const q = url.searchParams;
    const items = ENTRIES.filter(
      (e) =>
        (!q.get('tool') || e.tool === q.get('tool')) &&
        (!q.get('domain') || e.domain === q.get('domain')),
    );
    if (url.pathname.endsWith('/report')) {
      reports.push(url);
      const lang = q.get('lang') === 'en' ? 'en' : 'es';
      const html = q.get('format') === 'html';
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': html ? 'text/html; charset=utf-8' : 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="urlkit-history-report-2026-11-26.${html ? 'html' : 'csv'}"`,
        },
        body: html
          ? documentOf(lang, q.get('tool') ?? undefined)
          : '\uFEFFposition,tool\r\n1,security\r\n',
      });
    }
    return route.fulfill({ status: 200, json: { items, total: ENTRIES.length, max: 1000 } });
  });
  return reports;
}

test('asks for the format and warns about the URLs before any report request', async ({ page }) => {
  const reports = await fakeHistory(page);
  await withSession(page);
  await page.goto('/es/account/history');
  await page.getByRole('combobox', { name: 'Herramienta' }).selectOption('security');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.locator('.entries > li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Descargar informe' }).click();
  await expect(page.getByText('El fichero contendrá las URLs completas')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Documento/ })).toBeChecked();
  expect(reports).toEqual([]);
  await expectAccessible(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^urlkit-history-report-\d{4}-\d{2}-\d{2}\.html$/);
  expect(reports).toHaveLength(1);
  const q = reports[0]?.searchParams;
  expect([q?.get('format'), q?.get('lang'), q?.get('tool')]).toEqual(['html', 'es', 'security']);
});

test('downloads the CSV in English with the English page', async ({ page }) => {
  const reports = await fakeHistory(page);
  await withSession(page);
  await page.goto('/en/account/history');
  await page.getByRole('button', { name: 'Download report' }).click();
  await page.getByRole('radio', { name: /CSV/ }).check();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^urlkit-history-report-\d{4}-\d{2}-\d{2}\.csv$/);
  const q = reports[0]?.searchParams;
  expect([q?.get('format'), q?.get('lang'), q?.get('tool')]).toEqual(['csv', 'en', null]);
});

test('cannot make an empty report, and says why', async ({ page }) => {
  await fakeHistory(page);
  await withSession(page);
  await page.goto('/es/account/history');
  await page.getByLabel('Dominio', { exact: true }).fill('nada.example');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByRole('button', { name: 'Descargar informe' })).toBeDisabled();
  await expect(page.getByText('No hay entradas que incluir')).toBeVisible();
});

test('works at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await fakeHistory(page);
  await withSession(page);
  await page.goto('/es/account/history');
  await page.getByRole('button', { name: 'Descargar informe' }).click();
  await expect(page.getByRole('button', { name: 'Descargar', exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
});

test('the downloaded document is inert and accessible, in es and en', async ({ page }) => {
  for (const lang of ['es', 'en'] as const) {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.setContent(documentOf(lang));
    await expect(page.locator('h1')).toHaveText(
      lang === 'es' ? 'Informe de URL Pocket Knife' : 'URL Pocket Knife report',
    );
    await expect(page.locator('a, script, img, form')).toHaveCount(0);
    expect(requests.filter((u) => !u.startsWith('data:') && u !== 'about:blank')).toEqual([]);
    await expectAccessible(page);
  }
});
