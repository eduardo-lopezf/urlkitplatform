/**
 * The «Plan» section of the account page (009/T019, T028, T034), with /v1/account and
 * /v1/account/billing answered by page.route. Payment itself happens on Stripe's pages, which here
 * are fake URLs answered locally: the test checks where the page navigates, not Stripe.
 */
import type { Page, Route } from '@playwright/test';
import { TERMS_EFFECTIVE } from '../../src/lib/terms.ts';
import { expect, expectAccessible, test } from './fixtures.ts';

const TOKEN = `uks_abcdefghjkmn_${'s'.repeat(43)}`;
const ACCOUNT = {
  email: 'ana@example.com',
  createdAt: '2026-11-19T10:00:00.000Z',
  organization: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'cuenta-abcd2345',
    status: 'active',
    plan: 'trial',
  },
  limits: [{ bucket: 'local', hour: 1200, remaining: 1200, resetSeconds: 1800 }],
  maxActiveKeys: 5,
};
const OFFER = {
  available: true,
  plan: 'trial',
  offer: { plan: 'organization', monthlyPrice: 2900, currency: 'usd' },
  organizationActive: true,
};
const CHECKOUT_URL = 'https://checkout.stripe.test/c/pay/cs_test_1';
const PORTAL_URL = 'https://billing.stripe.test/p/session/x';

async function fakeApi(page: Page, states: unknown[]) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  let state = 0;
  await page.route('**/v1/account**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const path = new URL(request.url()).pathname.replace(/^\/v1\/account/, '') || '/';
    const body = request.postData() ? JSON.parse(request.postData() ?? '{}') : undefined;
    calls.push({ method: request.method(), path, body });
    const json = (status: number, value: unknown) => route.fulfill({ status, json: value });
    if ((await request.headerValue('authorization')) !== `Bearer ${TOKEN}`)
      return json(401, { code: 'auth.invalid', message: { code: 'auth.invalid' } });
    if (path === '/') {
      // The plan of the account follows the billing state, as in the API.
      const { plan } = states[Math.min(state, states.length - 1)] as { plan: string };
      return json(200, { ...ACCOUNT, organization: { ...ACCOUNT.organization, plan } });
    }
    if (path === '/billing') return json(200, states[Math.min(state, states.length - 1)]);
    if (path === '/billing/sync') {
      state += 1;
      return json(200, states[Math.min(state, states.length - 1)]);
    }
    if (path === '/billing/checkout') return json(200, { kind: 'checkout', url: CHECKOUT_URL });
    if (path === '/billing/portal') return json(200, { url: PORTAL_URL });
    if (path === '/keys') return json(200, { keys: [] });
    if (path === '/usage') return json(200, { rows: [], total: 0 });
    if (path.startsWith('/history')) return json(200, { items: [], total: 0, max: 1000 });
    return json(404, { code: 'x', message: { code: 'x' } });
  });
  // The provider's pages, answered locally so the navigation can be asserted.
  await page.route('https://*.stripe.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Stripe</title>' }),
  );
  return calls;
}
const withSession = (page: Page) =>
  page.addInitScript((token) => localStorage.setItem('urlkit.account.session', token), TOKEN);
const plan = (page: Page) => page.locator('section[aria-labelledby="account-billing"]');

test('says when payments are not available yet', async ({ page }) => {
  await fakeApi(page, [{ available: false, plan: 'trial', organizationActive: true }]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('Los planes de pago todavía no están disponibles');
  await expect(plan(page).getByRole('button')).toHaveCount(0);
});

test('shows the price and goes to the provider to pay, in Spanish', async ({ page }) => {
  const calls = await fakeApi(page, [OFFER]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('29,00 US$');
  await expect(plan(page)).toContainText('impuestos incluidos');
  await expectAccessible(page);
  await plan(page).getByRole('button', { name: 'Pasar al plan de pago' }).click();
  await page.waitForURL(CHECKOUT_URL);
  expect(calls.find((c) => c.path === '/billing/checkout')?.body).toEqual({ lang: 'es' });
});

test('the offer links to the terms of service only once they are in force (FR-072, FR-073)', async ({
  page,
}) => {
  await fakeApi(page, [OFFER]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('29,00 US$');
  const link = plan(page).getByRole('link', { name: 'Condiciones del servicio del plan de pago' });
  if (TERMS_EFFECTIVE === null) await expect(link).toHaveCount(0);
  else await expect(link).toHaveAttribute('href', '/es/terms/');
});

test('shows the price in English, and works at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await fakeApi(page, [OFFER]);
  await withSession(page);
  await page.goto('/en/account');
  await expect(plan(page)).toContainText('$29.00 a month, taxes included');
  await expect(plan(page).getByRole('button', { name: 'Upgrade to the paid plan' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test('coming back from paying syncs and shows the paid plan', async ({ page }) => {
  const calls = await fakeApi(page, [
    OFFER,
    {
      available: true,
      plan: 'organization',
      subscription: { status: 'active', currentPeriodEnd: '2026-12-27T10:00:00.000Z' },
      organizationActive: true,
    },
  ]);
  await withSession(page);
  await page.goto('/es/account?billing=done');
  await expect(plan(page)).toContainText('Pago recibido');
  await expect(plan(page)).toContainText('27 dic 2026');
  expect(calls.some((c) => c.path === '/billing/sync' && c.method === 'POST')).toBe(true);
  // The account card follows too, not only this section (T047, finding 4).
  const card = page.locator('section[aria-labelledby="account-who"]');
  await expect(card).toContainText('organization');
  await expect(card).not.toContainText('trial');
  await expect(page).toHaveURL(/\/es\/account$/);
});

test('coming back without paying says nothing was charged', async ({ page }) => {
  await fakeApi(page, [OFFER]);
  await withSession(page);
  await page.goto('/es/account?billing=cancelled');
  await expect(plan(page)).toContainText('No se ha cobrado nada');
});

test('a subscription is managed on the provider’s page; canceling shows the date', async ({
  page,
}) => {
  const calls = await fakeApi(page, [
    {
      available: true,
      plan: 'organization',
      subscription: { status: 'canceling', currentPeriodEnd: '2026-12-27T10:00:00.000Z' },
      organizationActive: true,
    },
  ]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('conservas el plan hasta el 27 dic 2026');
  await expect(page.locator('section[aria-labelledby="account-delete"]')).toContainText(
    'se cancelará al momento',
  );
  await plan(page).getByRole('button', { name: 'Gestionar la suscripción' }).click();
  await page.waitForURL(PORTAL_URL);
  expect(calls.find((c) => c.path === '/billing/portal')?.body).toEqual({ lang: 'es' });
});

test('a failed charge says when it retries; an ended subscription says nothing was lost', async ({
  page,
}) => {
  await fakeApi(page, [
    {
      available: true,
      plan: 'organization',
      subscription: { status: 'past_due', nextRetryAt: '2026-11-30T10:00:00.000Z' },
      organizationActive: true,
    },
  ]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('No se pudo cobrar');
  await expect(plan(page)).toContainText('30 nov 2026');
  await expectAccessible(page);
});

test('an ended subscription explains the way back to trial', async ({ page }) => {
  await fakeApi(page, [{ ...OFFER, endedAt: '2026-11-25T10:00:00.000Z' }]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('Tu suscripción terminó');
  await expect(plan(page)).not.toContainText('No se pudo cobrar');
  await expect(plan(page).getByRole('button', { name: 'Pasar al plan de pago' })).toBeVisible();
});

test('a subscription lost for lack of payment says so (FR-031)', async ({ page }) => {
  await fakeApi(page, [
    { ...OFFER, endedAt: '2026-11-25T10:00:00.000Z', endedReason: 'payment-failed' },
  ]);
  await withSession(page);
  await page.goto('/es/account');
  await expect(plan(page)).toContainText('No se pudo cobrar');
  await expect(plan(page)).toContainText('25 nov 2026');
  await expect(plan(page).getByRole('button', { name: 'Pasar al plan de pago' })).toBeVisible();
  await expectAccessible(page);
});

test('no tool page mentions the paid plan (FR-071)', async ({ page }) => {
  for (const tool of [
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
  ]) {
    await page.goto(`/es/${tool}`);
    const body = (await page.locator('body').innerText()).toLowerCase();
    for (const word of ['plan de pago', 'suscripción', '€', 'precio'])
      expect(body, `${tool}: ${word}`).not.toContain(word);
  }
});
