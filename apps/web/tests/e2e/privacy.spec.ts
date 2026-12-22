import { expect, expectNoUrlLeak, fill, test } from './fixtures.ts';

const PAGES = [
  '/es/',
  '/es/check',
  '/es/clean',
  '/es/parse',
  '/es/inspect',
  '/es/diff',
  '/es/explain',
  '/es/headers',
  '/es/metadata',
  '/es/tls',
  '/es/dns',
  '/es/security',
  '/es/about',
  '/es/api',
  '/en/',
];

test('no page sets cookies or loads third-party resources', async ({
  page,
  context,
  requests,
  baseURL,
}) => {
  for (const path of PAGES) await page.goto(path);
  expect(await context.cookies()).toEqual([]);
  const thirdParty = requests.filter(
    (r) => !r.url().startsWith(baseURL ?? '') && !r.url().includes('/v1/metrics/events'),
  );
  expect(thirdParty.map((r) => r.url())).toEqual([]);
});

test('local tools send nothing but the anonymous metrics event', async ({
  page,
  requests,
  baseURL,
}) => {
  const secret = 'privado-123';
  await page.goto('/es/clean');
  await fill(page, 'URL', `https://ejemplo.com/${secret}?utm_source=x`);
  await page.goto('/es/parse');
  await fill(page, 'URL', `https://ejemplo.com/${secret}`);
  await page.goto('/es/explain');
  await fill(page, 'URL', `https://ejemplo.com/${secret}`);
  await page.goto('/es/diff');
  await fill(page, 'Primera URL', `https://ejemplo.com/${secret}`);
  await fill(page, 'Segunda URL', 'https://ejemplo.com/');
  await page.waitForTimeout(2000);
  expectNoUrlLeak(requests, baseURL ?? '', secret);
  for (const r of requests.filter((x) => x.url().includes('/v1/metrics/events'))) {
    expect(Object.keys(JSON.parse(r.postData() ?? '{}')).sort()).toEqual(['outcome', 'tool']);
  }
});

test('tool pages never send Authorization nor read the session, with one stored or not (006, FR-052)', async ({
  page,
  requests,
}) => {
  // Network tools answer from a stub: only the outgoing request matters here.
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      status: 429,
      json: { code: 'quota.exceeded', message: { code: 'quota.exceeded' }, retryAfterSeconds: 60 },
    }),
  );
  // A stored session, and a record of every localStorage key a page reads.
  await page.addInitScript(() => {
    localStorage.setItem('urlkit.account.session', `uks_abcdefghjkmn_${'s'.repeat(43)}`);
    const read = Storage.prototype.getItem;
    (window as unknown as { readKeys: string[] }).readKeys = [];
    Storage.prototype.getItem = function (key: string) {
      (window as unknown as { readKeys: string[] }).readKeys.push(key);
      return read.call(this, key);
    };
  });
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForTimeout(100);
    const readKeys = await page.evaluate(
      () => (window as unknown as { readKeys: string[] }).readKeys,
    );
    expect(readKeys, path).not.toContain('urlkit.account.session');
  }
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://ejemplo.com/');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await page.goto('/es/headers');
  await fill(page, 'URL', 'https://ejemplo.com/');
  await page.getByRole('button', { name: 'Analizar' }).click();
  await page.waitForTimeout(500);
  expect(requests.some((r) => r.url().includes('/v1/inspect'))).toBe(true);
  for (const r of requests) expect(await r.headerValue('authorization'), r.url()).toBeNull();
  expect(await page.context().cookies()).toEqual([]);
});

test('a tool page sends the session only with a confirmed save, only to /v1/account/history (007, SC-002)', async ({
  page,
  requests,
}) => {
  await page.route('**/v1/account/history', (route) =>
    route.fulfill({
      status: 201,
      json: {
        id: '00000000-0000-4000-8000-000000000001',
        tool: 'clean',
        domain: 'ejemplo.com',
        primaryUrl: 'https://ejemplo.com/',
        savedAt: '2026-11-26T10:00:00.000Z',
      },
    }),
  );
  await page.addInitScript(() => {
    localStorage.setItem('urlkit.account.session', `uks_abcdefghjkmn_${'s'.repeat(43)}`);
    const read = Storage.prototype.getItem;
    (window as unknown as { readKeys: string[] }).readKeys = [];
    Storage.prototype.getItem = function (key: string) {
      (window as unknown as { readKeys: string[] }).readKeys.push(key);
      return read.call(this, key);
    };
  });
  const readKeys = () =>
    page.evaluate(() => (window as unknown as { readKeys: string[] }).readKeys);
  const scripts: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'script') scripts.push(r.url());
  });
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://ejemplo.com/a?utm_source=x');
  // Opening the notice and cancelling it reads and sends nothing.
  await page.getByRole('button', { name: 'Guardar en el historial' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Guardar en el historial' }).click();
  await page.waitForTimeout(200);
  expect(await readKeys()).not.toContain('urlkit.account.session');
  expect(scripts.some((url) => /history-save/.test(url))).toBe(false);
  for (const r of requests) expect(await r.headerValue('authorization'), r.url()).toBeNull();

  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Guardado en tu historial.')).toBeVisible();
  expect(await readKeys()).toContain('urlkit.account.session');
  const sent = [];
  for (const r of requests)
    if (await r.headerValue('authorization'))
      sent.push(`${r.method()} ${new URL(r.url()).pathname}`);
  expect(sent).toEqual(['POST /v1/account/history']);
  expect(await page.context().cookies()).toEqual([]);
});

test('the account pages send Authorization only to /v1/account, and set no cookie (006, FR-052)', async ({
  page,
  requests,
}) => {
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { code: 'auth.invalid', message: { code: 'auth.invalid' } },
    }),
  );
  await page.addInitScript(() =>
    localStorage.setItem('urlkit.account.session', `uks_abcdefghjkmn_${'s'.repeat(43)}`),
  );
  await page.goto('/es/account');
  await page.waitForURL(/\/es\/account\/sign-in\/$/);
  const sent = [];
  for (const r of requests)
    if (await r.headerValue('authorization')) sent.push(new URL(r.url()).pathname);
  expect(sent.length).toBeGreaterThan(0);
  for (const path of sent) expect(path).toMatch(/^\/v1\/account(\/|$)/);
  expect(await page.context().cookies()).toEqual([]);
});

test('every page carries a strict CSP and no referrer', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    const csp = await page
      .locator('meta[http-equiv="content-security-policy"]')
      .getAttribute('content');
    expect(csp, path).toContain("default-src 'self'");
    expect(csp, path).not.toContain('unsafe-inline');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  }
});

// 002/T091: each network analysis makes exactly one request, a POST to the API with the input in
// the body. Nothing goes to third parties, not even the preview image or the icons of Metadata.
test('network tools make one POST each, with the input only in the body', async ({
  page,
  context,
  requests,
  baseURL,
}) => {
  const secret = 'privado-456';
  const url = `https://ejemplo.com/${secret}`;
  const image = 'https://cdn.third-party.example/og.png';
  await page.route('**/v1/metadata', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: url,
        finalUrl: url,
        hops: 0,
        stopReason: 'final',
        contentType: 'text/html',
        truncated: false,
        sources: {
          basic: {},
          openGraph: { image: [image] },
          twitter: {},
          links: { icon: [image] },
        },
        effective: { image: { value: image, from: 'openGraph' } },
        warnings: [],
        catalogVersion: '1.3.0',
      }),
    }),
  );
  for (const tool of ['headers', 'tls', 'dns', 'security'])
    await page.route(`**/v1/${tool}`, (route) =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ code: 'url.invalid', message: { code: 'url.invalid' } }),
      }),
    );
  const runs: Array<[string, string, string]> = [
    ['/es/headers', 'URL', 'Analizar'],
    ['/es/metadata', 'URL', 'Analizar'],
    ['/es/tls', 'Sitio', 'Analizar'],
    ['/es/dns', 'Dominio', 'Consultar'],
    ['/es/security', 'URL', 'Analizar'],
  ];
  for (const [path, label, button] of runs) {
    await page.goto(path);
    await fill(page, label, url);
    await page.getByRole('button', { name: button }).click();
    await page.waitForTimeout(300);
  }
  const api = requests.filter((r) => /\/v1\/(headers|metadata|tls|dns|security)$/.test(r.url()));
  expect(api.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([
    'POST /v1/headers',
    'POST /v1/metadata',
    'POST /v1/tls',
    'POST /v1/dns',
    'POST /v1/security',
  ]);
  for (const r of api) expect(r.postData()).toContain(secret);
  for (const r of requests) expect(r.url()).not.toContain(secret);
  const thirdParty = requests.filter(
    (r) => !r.url().startsWith(baseURL ?? '') && !/\/v1\//.test(r.url()),
  );
  expect(thirdParty.map((r) => r.url())).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});
