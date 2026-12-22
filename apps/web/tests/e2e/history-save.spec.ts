/**
 * «Guardar en el historial» under the result of the ten tools (007/T017), with /v1/account answered
 * by page.route and the network tools by the responses of their own specs. The page sends the input
 * it ran and the result it shows, with the session, only after «Confirmar».
 */
import type { Page, Request } from '@playwright/test';
import { expect, expectAccessible, fill, test } from './fixtures.ts';
import { NETWORK_RESULTS } from './tool-results.ts';

const TOKEN = `uks_abcdefghjkmn_${'s'.repeat(43)}`;
const CORS = { 'Access-Control-Allow-Origin': '*' };

type Case = {
  tool: string;
  path: string;
  run: (page: Page) => Promise<void>;
  input: Record<string, unknown>;
  local: boolean;
};

const runWith =
  (label: string, value: string, button?: string) =>
  async (page: Page): Promise<void> => {
    await fill(page, label, value);
    if (button) await page.getByRole('button', { name: button }).click();
  };

const CASES: Case[] = [
  {
    tool: 'clean',
    path: '/es/clean',
    run: runWith('URL', 'https://ejemplo.com/a?utm_source=x&id=1'),
    input: { url: 'https://ejemplo.com/a?utm_source=x&id=1', mode: 'safe', keep: [] },
    local: true,
  },
  {
    tool: 'parse',
    path: '/es/parse',
    run: runWith('URL', 'https://ejemplo.com/a?b=1'),
    input: { url: 'https://ejemplo.com/a?b=1' },
    local: true,
  },
  {
    tool: 'explain',
    path: '/es/explain',
    run: runWith('URL', 'https://login.ejemplo.com/x'),
    input: { url: 'https://login.ejemplo.com/x' },
    local: true,
  },
  {
    tool: 'diff',
    path: '/es/diff',
    run: async (page) => {
      await fill(page, 'Primera URL', 'https://ejemplo.com/?a=1');
      await fill(page, 'Segunda URL', 'https://ejemplo.com/?a=2');
    },
    input: {
      a: 'https://ejemplo.com/?a=1',
      b: 'https://ejemplo.com/?a=2',
      options: { ignoreParamOrder: true, ignoreTracking: false, normalize: true },
    },
    local: true,
  },
  {
    tool: 'inspect',
    path: '/es/inspect',
    run: runWith('URL', 'https://bit.example/x', 'Inspeccionar'),
    input: { url: 'https://bit.example/x' },
    local: false,
  },
  {
    tool: 'headers',
    path: '/es/headers',
    run: runWith('URL', NETWORK_RESULTS.headers.input, 'Analizar'),
    input: { url: NETWORK_RESULTS.headers.input },
    local: false,
  },
  {
    tool: 'metadata',
    path: '/es/metadata',
    run: runWith('URL', NETWORK_RESULTS.metadata.input, 'Analizar'),
    input: { url: NETWORK_RESULTS.metadata.input },
    local: false,
  },
  {
    tool: 'tls',
    path: '/es/tls',
    run: runWith('Sitio', 'example.com', 'Analizar'),
    input: { target: 'example.com' },
    local: false,
  },
  {
    tool: 'dns',
    path: '/es/dns',
    run: runWith('Dominio', 'https://www.example.com/x', 'Consultar'),
    input: { target: 'https://www.example.com/x', scope: 'host' },
    local: false,
  },
  {
    tool: 'security',
    path: '/es/security',
    run: runWith('URL', NETWORK_RESULTS.security.input, 'Analizar'),
    input: { url: NETWORK_RESULTS.security.input },
    local: false,
  },
  {
    tool: 'reputation',
    path: '/es/reputation',
    run: runWith('URL', NETWORK_RESULTS.reputation.input, 'Comprobar'),
    input: { url: NETWORK_RESULTS.reputation.input },
    local: false,
  },
];

/** A field of each local tool's result, to tell it was the result that went. */
const LOCAL_FIELD: Record<string, string> = {
  clean: 'output',
  parse: 'href',
  explain: 'signals',
  diff: 'differences',
};

/** The network tools answer with their spec's response; /v1/account/history with `answer`. */
async function fakeApi(
  page: Page,
  answer: { status: number; json?: unknown } = { status: 201 },
): Promise<Request[]> {
  const saves: Request[] = [];
  for (const [tool, value] of Object.entries(NETWORK_RESULTS))
    await page.route(`**/v1/${tool}`, (route) =>
      route.fulfill({ status: 200, json: value, headers: CORS }),
    );
  await page.route('**/v1/account/history', (route) => {
    saves.push(route.request());
    const body = JSON.parse(route.request().postData() ?? '{}') as { id: string; tool: string };
    return route.fulfill({
      status: answer.status,
      headers: CORS,
      json: answer.json ?? {
        id: body.id,
        tool: body.tool,
        domain: 'ejemplo.com',
        primaryUrl: 'https://ejemplo.com/',
        savedAt: '2026-11-26T10:00:00.000Z',
      },
    });
  });
  return saves;
}

const withSession = (page: Page) =>
  page.addInitScript((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);

for (const c of CASES)
  test(`${c.tool}: «Confirmar» sends the input it ran and the result, with the session`, async ({
    page,
  }) => {
    const saves = await fakeApi(page);
    await withSession(page);
    await page.goto(c.path);
    await c.run(page);
    await page.getByRole('button', { name: 'Guardar en el historial' }).click();
    await expect(page.getByText('Se guardará en tu historial la URL completa')).toBeVisible();
    const leaves = page.getByText('saldrá de tu navegador');
    if (c.local) await expect(leaves).toBeVisible();
    else await expect(leaves).toHaveCount(0);
    expect(saves).toHaveLength(0);

    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Guardado en tu historial.')).toBeVisible();
    expect(saves).toHaveLength(1);
    const sent = saves[0];
    expect(await sent?.headerValue('authorization')).toBe(`Bearer ${TOKEN}`);
    const body = JSON.parse(sent?.postData() ?? '{}') as {
      id: string;
      tool: string;
      input: unknown;
      result: Record<string, unknown>;
    };
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.tool).toBe(c.tool);
    expect(body.input).toEqual(c.input);
    if (!c.local)
      expect(body.result).toEqual(NETWORK_RESULTS[c.tool as keyof typeof NETWORK_RESULTS]);
    else expect(body.result).toHaveProperty(LOCAL_FIELD[c.tool] ?? 'missing');
    // The result stays on screen.
    await expect(page.getByRole('button', { name: 'Guardar en el historial' })).toHaveCount(0);
  });

test('«Cancelar» sends nothing, and a double click on «Confirmar» saves once', async ({ page }) => {
  const saves = await fakeApi(page);
  await withSession(page);
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://ejemplo.com/a?utm_source=x');
  await page.getByRole('button', { name: 'Guardar en el historial' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar' })).toHaveCount(0);
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Guardar en el historial' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).dblclick();
  await expect(page.getByText('Guardado en tu historial.')).toBeVisible();
  expect(saves).toHaveLength(1);
});

test('without a session, «Confirmar» asks to sign in in another tab and keeps the result', async ({
  page,
}) => {
  const saves = await fakeApi(page);
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://ejemplo.com/a?utm_source=x');
  await page.getByRole('button', { name: 'Guardar en el historial' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Entra en tu cuenta para guardar')).toBeVisible();
  const link = page.getByRole('link', { name: /Entrar/ });
  await expect(link).toHaveAttribute('href', '/es/account/sign-in/');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(page.locator('#clean-output')).toBeVisible();
  expect(saves).toHaveLength(0);
});

const ERRORS: Array<[number, unknown, string]> = [
  [
    409,
    { code: 'history.full', message: { code: 'history.full', params: { max: 1000 } } },
    'Tu historial está lleno (1000 entradas)',
  ],
  [
    413,
    {
      code: 'history.entry-too-large',
      message: { code: 'history.entry-too-large', params: { max: 262144 } },
    },
    'demasiado grande',
  ],
  [
    403,
    {
      code: 'account.organization-inactive',
      message: { code: 'account.organization-inactive' },
    },
    'Tu organización está desactivada',
  ],
  [
    503,
    { code: 'account.unavailable', message: { code: 'account.unavailable' } },
    'El historial no está disponible',
  ],
];

for (const [status, json, shown] of ERRORS)
  test(`a ${status} ${(json as { code: string }).code} is explained`, async ({ page }) => {
    await fakeApi(page, { status, json });
    await withSession(page);
    await page.goto('/es/clean');
    await fill(page, 'URL', 'https://ejemplo.com/a?utm_source=x');
    await page.getByRole('button', { name: 'Guardar en el historial' }).click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText(shown)).toBeVisible();
  });

test('the button and its notice are accessible, in es and en', async ({ page }) => {
  await fakeApi(page);
  await withSession(page);
  for (const [path, button] of [
    ['/es/clean', 'Guardar en el historial'],
    ['/en/clean', 'Save to history'],
  ] as const) {
    await page.goto(path);
    await fill(page, 'URL', 'https://ejemplo.com/a?utm_source=x');
    await page.getByRole('button', { name: button }).click();
    await expectAccessible(page);
  }
});
