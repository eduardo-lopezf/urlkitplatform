/**
 * The account pages (006/T023), with /v1/account answered by page.route, like every e2e test of the
 * web (it runs without an API). Sign in with the code and with the link, the account page, signing
 * out in another tab, and accessibility at desktop and 320 px.
 */
import type { Page, Route } from '@playwright/test';
import { expect, expectAccessible, fill, test } from './fixtures.ts';

const TOKEN = `uks_abcdefghjkmn_${'s'.repeat(43)}`;
const LINK = 'L'.repeat(43);
const ACCOUNT = {
  email: 'ana@example.com',
  createdAt: '2026-11-19T10:00:00.000Z',
  organization: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'cuenta-abcd2345',
    status: 'active',
    plan: 'trial',
  },
  limits: [
    { bucket: 'local', hour: 1200, remaining: 1200, resetSeconds: 1800 },
    { bucket: 'headers', hour: 30, day: 150, remaining: 29, resetSeconds: 1800 },
    { bucket: 'batches', hour: 600, remaining: 600, resetSeconds: 1800 },
  ],
  batch: { itemsPerDay: 200, itemsPerBatch: 50, concurrentBatches: 1, remainingToday: 200 },
  maxActiveKeys: 5,
};

/** A fake /v1/account: one challenge whose code is 123456, and its link token. */
async function fakeAccountApi(page: Page) {
  const calls: Array<{ path: string; body: unknown; authorization: string | null }> = [];
  const keys: Array<{ id: string; createdAt: string; revokedAt?: string }> = [];
  await page.route('**/v1/account**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/v1\/account/, '') || '/';
    const body = request.postData()
      ? (JSON.parse(request.postData() ?? '{}') as Record<string, string>)
      : undefined;
    calls.push({ path, body, authorization: await request.headerValue('authorization') });
    const json = (status: number, value: unknown) => route.fulfill({ status, json: value });
    if (path === '/sign-in')
      return json(202, {
        challengeId: '00000000-0000-4000-9000-000000000001',
        expiresAt: '2026-11-19T10:15:00.000Z',
      });
    if (path === '/verify') {
      if (body?.code === '123456' || body?.link === LINK)
        return json(200, { session: TOKEN, account: ACCOUNT });
      if (body?.code)
        return json(400, {
          code: 'account.code-invalid',
          message: { code: 'account.code-invalid', params: { attemptsLeft: 4 } },
        });
      return json(410, {
        code: 'account.challenge-expired',
        message: { code: 'account.challenge-expired' },
      });
    }
    const authorized = (await request.headerValue('authorization')) === `Bearer ${TOKEN}`;
    if (!authorized) return json(401, { code: 'auth.invalid', message: { code: 'auth.invalid' } });
    if (path === '/' && request.method() === 'DELETE') {
      if (body?.confirm?.trim().toLowerCase() !== ACCOUNT.email)
        return json(400, {
          code: 'account.confirm-mismatch',
          message: { code: 'account.confirm-mismatch' },
        });
      return route.fulfill({ status: 204 });
    }
    if (path === '/') return json(200, ACCOUNT);
    if (path === '/usage')
      return json(200, {
        rows: [{ day: '2026-11-19', keyId: 'abcdefghjkmn', bucket: 'headers', count: 7 }],
        total: 7,
      });
    if (path === '/email')
      return json(202, {
        challengeId: '00000000-0000-4000-9000-000000000002',
        expiresAt: '2026-11-19T10:15:00.000Z',
      });
    if (path === '/email/verify') {
      if (body?.code === '654321')
        return json(200, { session: TOKEN, account: { ...ACCOUNT, email: 'nueva@example.com' } });
      return json(400, {
        code: 'account.code-invalid',
        message: { code: 'account.code-invalid', params: { attemptsLeft: 4 } },
      });
    }
    if (path === '/keys' && request.method() === 'GET') return json(200, { keys });
    if (path === '/keys' && request.method() === 'POST') {
      if (keys.filter((k) => !k.revokedAt).length >= 2)
        return json(409, { code: 'account.key-limit', message: { code: 'account.key-limit' } });
      const id = `k${keys.length}bcdefghjkmn`.slice(0, 12);
      keys.push({ id, createdAt: '2026-11-19T10:00:00.000Z' });
      return json(201, {
        id,
        key: `uk_${id}_${'k'.repeat(43)}`,
        createdAt: '2026-11-19T10:00:00.000Z',
      });
    }
    const revoke = /^\/keys\/([^/]+)\/revoke$/.exec(path);
    if (revoke) {
      const key = keys.find((k) => k.id === revoke[1]);
      if (key) key.revokedAt = '2026-11-19T11:00:00.000Z';
      return json(200, { id: revoke[1], revokedAt: '2026-11-19T11:00:00.000Z' });
    }
    if (path === '/sign-out' || path === '/sign-out-all') return route.fulfill({ status: 204 });
    return json(404, { code: 'request.invalid', message: { code: 'request.invalid' } });
  });
  return calls;
}

test('signs in with the code and shows the account', async ({ page }) => {
  const calls = await fakeAccountApi(page);
  await page.goto('/es/account/sign-in');
  await expectAccessible(page);
  await fill(page, 'Dirección de correo', 'ana@example.com');
  await page.getByRole('button', { name: 'Enviar el código' }).click();
  await expect(page.getByText('Hemos enviado un código a ana@example.com')).toBeVisible();
  await fill(page, 'Código de 6 cifras', '000000');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Te quedan 4 intentos')).toBeVisible();
  await fill(page, 'Código de 6 cifras', '123456');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/es\/account\/$/);
  await expect(page.getByText('ana@example.com')).toBeVisible();
  await expect(page.getByText('cuenta-abcd2345')).toBeVisible();
  await expect(page.getByText('Quedan 29')).toBeVisible();
  await expectAccessible(page);
  expect(calls.find((c) => c.path === '/')?.authorization).toBe(`Bearer ${TOKEN}`);
  expect(
    calls
      .filter((c) => c.path === '/sign-in' || c.path === '/verify')
      .every((c) => c.authorization === null),
  ).toBe(true);
});

test('a link only signs in when "Entrar" is pressed, and leaves the address bar clean', async ({
  page,
}) => {
  const calls = await fakeAccountApi(page);
  await page.goto(`/es/account/sign-in#t=${LINK}`);
  await expect(page.getByRole('heading', { name: 'Confirma la entrada' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.waitForTimeout(300);
  expect(calls.some((c) => c.path === '/verify')).toBe(false);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/es\/account\/$/);
  expect(calls.find((c) => c.path === '/verify')?.body).toEqual({ link: LINK });
});

test('signing out in one tab sends the other one to sign-in', async ({ page, context }) => {
  await fakeAccountApi(page);
  // Stored once, as signing in would; an init script would store it again on every navigation.
  await page.goto('/es/');
  await page.evaluate((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);
  await page.goto('/es/account');
  await expect(page.getByText('ana@example.com')).toBeVisible();
  const other = await context.newPage();
  await fakeAccountApi(other);
  await other.goto('/es/account');
  await expect(other.getByText('ana@example.com')).toBeVisible();
  await other.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(other).toHaveURL(/\/es\/account\/sign-in\/$/);
  await expect(page).toHaveURL(/\/es\/account\/sign-in\/$/);
});

test('the header of every page links to the account (006, FR-061)', async ({ page }) => {
  await page.goto('/es/');
  await page.getByRole('banner').getByRole('link', { name: 'Cuenta' }).click();
  await page.waitForURL(/\/es\/account\/sign-in\/$/);
});

test('the account page without a session goes to sign-in', async ({ page }) => {
  await fakeAccountApi(page);
  await page.goto('/es/account');
  await expect(page).toHaveURL(/\/es\/account\/sign-in\/$/);
});

test('the English pages are accessible and fit the viewport', async ({ page }) => {
  await fakeAccountApi(page);
  await page.goto('/en/account/sign-in');
  await expect(page.getByRole('heading', { name: 'Sign in or create an account' })).toBeVisible();
  await expectAccessible(page);
  await page.evaluate((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);
  await page.goto('/en/account');
  await expect(page.getByText('29 left')).toBeVisible();
  await expectAccessible(page);
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
});

test('creates a key, shows it once with a copy button, and revokes it after confirming (006/T037)', async ({
  page,
}) => {
  await fakeAccountApi(page);
  await page.goto('/es/');
  await page.evaluate((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);
  await page.goto('/es/account');
  await expect(page.getByText('Aún no tienes claves.')).toBeVisible();
  await page.getByRole('button', { name: 'Crear una clave' }).click();
  await expect(page.getByText('Cópiala ahora: no volverás a verla.')).toBeVisible();
  const key = `uk_k0bcdefghjkm_${'k'.repeat(43)}`;
  await expect(page.getByText(key, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar la clave' })).toBeVisible();
  // A first request with that key, ready to paste, and the way to the API docs (006, SC-001).
  await expect(page.locator('pre')).toContainText(`POST http://localhost:8787/v1/clean`);
  await expect(page.locator('pre')).toContainText(`authorization: Bearer ${key}`);
  await expect(
    page.getByRole('link', { name: 'Ejemplos y límites, en la página de la API.' }),
  ).toHaveAttribute('href', '/es/api/');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Crear una clave' }).click();
  await page.getByRole('button', { name: 'Crear una clave' }).click();
  await expect(page.getByText('el máximo de tu plan')).toBeVisible();
  // Revoking the key just created also hides it: it no longer works.
  await page.getByRole('button', { name: 'Revocar' }).last().click();
  await expect(page.getByRole('alertdialog')).toContainText('no se puede deshacer');
  await page.getByRole('button', { name: 'Sí, revocar' }).click();
  await expect(page.getByText(/Revocada el/)).toBeVisible();
  await expect(page.getByText('Cópiala ahora')).toHaveCount(0);
});

test('shows the usage, changes the address with its code and deletes with the typed confirmation (006/T047)', async ({
  page,
}) => {
  await fakeAccountApi(page);
  await page.goto('/es/');
  await page.evaluate((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);
  await page.goto('/es/account');
  await expect(page.getByText('7 usos en los últimos 13 meses.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'HTTP Headers' })).toBeVisible();

  await fill(page, 'Dirección nueva', 'nueva@example.com');
  await page.getByRole('button', { name: 'Enviar el código' }).click();
  await fill(page, 'Código de 6 cifras', '654321');
  await page.getByRole('button', { name: 'Cambiar la dirección' }).click();
  await expect(page.getByText('Dirección cambiada.')).toBeVisible();
  await expect(page.getByText('nueva@example.com').first()).toBeVisible();
  await expectAccessible(page);

  await fill(page, 'Escribe tu dirección para confirmar', 'otra@example.com');
  await page.getByRole('button', { name: 'Borrar la cuenta' }).click();
  await expect(page.getByText('La dirección no coincide')).toBeVisible();
  await fill(page, 'Escribe tu dirección para confirmar', 'ana@example.com');
  await page.getByRole('button', { name: 'Borrar la cuenta' }).click();
  await expect(page).toHaveURL(/\/es\/account\/sign-in\/$/);
  expect(await page.evaluate(() => localStorage.getItem('urlkit.account.session'))).toBeNull();
});
