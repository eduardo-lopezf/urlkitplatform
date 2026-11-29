/**
 * /v1/account/billing and /v1/billing/webhook (009/T017, T024, contracts/api-billing.md), with the
 * account harness and MemoryBillingProvider. After a paid Checkout and its webhook, an existing key
 * gets the limits of the paid plan.
 */
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { MemoryBillingProvider } from '../../src/billing/provider.ts';
import { createBillingService } from '../../src/billing/service.ts';
import { MemorySubscriptionStore } from '../../src/billing/store.ts';
import { post } from '../helpers.ts';
import { err, historySetup } from './history-harness.ts';

const SECRET = 'whsec_test_contrato';

async function setup({ provider = true } = {}) {
  const t = await historySetup();
  const memory = new MemoryBillingProvider(t.clock.now);
  const store = new MemorySubscriptionStore();
  const service = createBillingService({
    store,
    provider: provider ? memory : null,
    keys: t.deps.keyStore,
    now: t.clock.now,
    webOrigin: t.deps.webOrigin,
    logger: t.deps.logger,
  });
  const { testApp } = await import('../helpers.ts');
  const app = testApp({
    ...t.deps,
    keyVerifier: createKeyVerifier({ store: t.deps.keyStore, now: t.clock.now }),
    billing: { service, webhookSecret: SECRET },
  }).app;
  const call = (method: string, path: string, body?: unknown, headers = t.auth) =>
    app.request(path, {
      method,
      headers: {
        ...headers,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const webhook = (event: object, signature?: string) => {
    const body = JSON.stringify(event);
    const ts = Math.floor(t.clock.now() / 1000);
    const v1 = createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');
    return app.request('/v1/billing/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(signature === '' ? {} : { 'stripe-signature': signature ?? `t=${ts},v1=${v1}` }),
      },
      body,
    });
  };
  const account = await t.deps.accountStore.findAccountByEmail('h@example.com');
  return {
    ...t,
    app,
    memory,
    store,
    service,
    call,
    webhook,
    organizationId: account?.organizationId ?? '',
  };
}

describe('GET /v1/account/billing (009)', () => {
  it('shows the plan and the offer with the price of plans.json', async () => {
    const t = await setup();
    const res = await t.call('GET', '/v1/account/billing');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      available: true,
      plan: 'trial',
      offer: { plan: 'organization', monthlyPrice: 2900, currency: 'eur' },
      organizationActive: true,
    });
  });

  it('says payments are not available without a provider', async () => {
    const t = await setup({ provider: false });
    expect(await (await t.call('GET', '/v1/account/billing')).json()).toMatchObject({
      available: false,
      plan: 'trial',
    });
    const res = await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(err('billing.unavailable'));
  });

  it('takes the session only: an API key is 401 on every billing operation', async () => {
    const t = await setup();
    const key = { authorization: 'Bearer uk_abc_def' };
    for (const [method, path, body] of [
      ['GET', '/v1/account/billing', undefined],
      ['POST', '/v1/account/billing/checkout', { lang: 'es' }],
      ['POST', '/v1/account/billing/portal', { lang: 'es' }],
      ['POST', '/v1/account/billing/sync', undefined],
    ] as const) {
      const res = await t.call(method, path, body, key);
      expect(res.status, path).toBe(401);
    }
  });
});

describe('buying the paid plan (009)', () => {
  it('opens Checkout, and after the webhook an existing key has the paid limits', async () => {
    const t = await setup();
    const k = generateKey();
    await t.deps.keyStore.createKey(t.organizationId, k.id, hashSecret(k.secret));
    const keyed = { authorization: `Bearer ${k.key}` };
    const before = await post(t.app, '/v1/parse', { url: 'https://example.com/' }, keyed);
    expect(before.headers.get('ratelimit-limit')).toBe('1200');

    const started = await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    expect(started.status).toBe(200);
    const { kind, url } = (await started.json()) as { kind: string; url: string };
    expect(kind).toBe('checkout');
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.test\//);

    const session = [...t.memory.sessions.keys()][0] ?? '';
    const sub = t.memory.completeCheckout(session);
    const customer = t.memory.subscriptions.get(sub)?.customerId;
    const res = await t.webhook({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: { object: { id: session, object: 'checkout.session', customer, subscription: sub } },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    // The key's plan is cached for under a minute, as every plan change (003, FR-022; FR-012).
    t.clock.set(t.clock.now() + 61_000);
    const after = await post(t.app, '/v1/parse', { url: 'https://example.com/' }, keyed);
    expect(after.headers.get('ratelimit-limit')).toBe('6000');
    expect(await (await t.call('GET', '/v1/account/billing')).json()).toMatchObject({
      plan: 'organization',
      subscription: { status: 'active' },
    });
    // Asking again leads to the portal, never to a second payment.
    const again = (await (
      await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' })
    ).json()) as {
      kind: string;
    };
    expect(again.kind).toBe('portal');
  });

  it('brings the plan with sync when the webhook never arrives', async () => {
    const t = await setup();
    await t.call('POST', '/v1/account/billing/checkout', { lang: 'en' });
    t.memory.completeCheckout([...t.memory.sessions.keys()][0] ?? '');
    const res = await t.call('POST', '/v1/account/billing/sync');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ plan: 'organization' });
  });

  it('refuses an inactive organization and a bad body', async () => {
    const t = await setup();
    expect((await t.call('POST', '/v1/account/billing/checkout', { lang: 'fr' })).status).toBe(400);
    await t.deps.keyStore.setStatus(t.organizationId, 'inactive');
    const res = await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(err('billing.organization-inactive'));
  });

  it('limits Checkout and the portal to 20 an hour', async () => {
    const t = await setup();
    for (let i = 0; i < 20; i++)
      expect((await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' })).status).toBe(
        200,
      );
    const res = await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { code: string }).code).toBe('quota.exceeded');
  });

  it('answers 503 when the provider does not answer', async () => {
    const t = await setup();
    t.memory.failing.add('createCustomer');
    const res = await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(err('billing.unavailable'));
  });
});

describe('POST /v1/account/billing/portal (009)', () => {
  it('answers 404 without a customer, and the portal URL with one', async () => {
    const t = await setup();
    const none = await t.call('POST', '/v1/account/billing/portal', { lang: 'es' });
    expect(none.status).toBe(404);
    expect(await none.json()).toEqual(err('billing.no-subscription'));
    await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    const res = await t.call('POST', '/v1/account/billing/portal', { lang: 'es' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: expect.stringMatching(/^https:\/\/billing\.stripe\.test\//),
    });
  });
});

describe('POST /v1/billing/webhook (009)', () => {
  it('changes nothing without a valid signature', async () => {
    const t = await setup();
    const event = { id: 'e', type: 'customer.subscription.updated', data: { object: {} } };
    for (const signature of [
      '',
      't=1,v1=00',
      `t=${Math.floor(t.clock.now() / 1000)},v1=${'a'.repeat(64)}`,
    ]) {
      const res = await t.webhook(event, signature);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual(err('billing.signature-invalid'));
    }
  });

  it('accepts and ignores events it does not use', async () => {
    const t = await setup();
    const res = await t.webhook({ id: 'e', type: 'charge.refunded', data: { object: {} } });
    expect(res.status).toBe(200);
  });

  it('refuses a body above 256 KB', async () => {
    const t = await setup();
    const res = await t.webhook({ id: 'e', type: 'x', pad: 'x'.repeat(300 * 1024) });
    expect(res.status).toBe(413);
  });

  it('answers 503 when the provider does not answer, so it retries', async () => {
    const t = await setup();
    await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    const sub = t.memory.completeCheckout([...t.memory.sessions.keys()][0] ?? '');
    const customer = t.memory.subscriptions.get(sub)?.customerId;
    t.memory.failing.add('getSubscription').add('latestSubscriptionOf');
    const res = await t.webhook({
      id: 'e',
      type: 'customer.subscription.updated',
      data: { object: { id: sub, object: 'subscription', customer } },
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(err('billing.unavailable'));
  });
});

describe('deleting an account with a subscription (009, FR-024)', () => {
  async function subscribed() {
    const t = await setup();
    await t.call('POST', '/v1/account/billing/checkout', { lang: 'es' });
    const sub = t.memory.completeCheckout([...t.memory.sessions.keys()][0] ?? '');
    await t.call('POST', '/v1/account/billing/sync');
    return { ...t, sub };
  }

  it('cancels the subscription at once before deleting', async () => {
    const t = await subscribed();
    const res = await t.call('DELETE', '/v1/account', { confirm: 'h@example.com' });
    expect(res.status).toBe(204);
    expect(t.memory.subscriptions.get(t.sub)?.status).toBe('canceled');
    expect(t.memory.calls.map((c) => c.op)).toContain('cancelNow');
    expect(await t.store.get(t.organizationId)).toBeNull();
  });

  it('keeps the account when the provider does not answer', async () => {
    const t = await subscribed();
    t.memory.failing.add('cancelNow');
    const res = await t.call('DELETE', '/v1/account', { confirm: 'h@example.com' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(err('billing.unavailable'));
    expect(await t.deps.accountStore.findAccountByEmail('h@example.com')).not.toBeNull();
  });

  it('deletes as before without a subscription', async () => {
    const t = await setup();
    const res = await t.call('DELETE', '/v1/account', { confirm: 'h@example.com' });
    expect(res.status).toBe(204);
    expect(t.memory.calls.filter((c) => c.op !== 'getPrice')).toEqual([]);
  });

  it('the inactivity sweep cancels too, and retries an account it could not delete', async () => {
    const t = await subscribed();
    const { runInactivity, warningDate, deletionDate } =
      await import('../../src/account/inactivity.ts');
    const { createAccountService } = await import('../../src/account/service.ts');
    const { createLimiter } = await import('../../src/quota/limiter.ts');
    const { MemoryStore } = await import('../../src/quota/store.ts');
    const { MemoryMailer } = await import('../../src/account/mail/mailer.ts');
    const mailer = new MemoryMailer();
    const accounts = createAccountService({
      store: t.deps.accountStore,
      keys: t.deps.keyStore,
      mailer,
      limiter: createLimiter({ store: new MemoryStore() }),
      usage: null,
      now: t.clock.now,
      webOrigin: t.deps.webOrigin,
      billing: t.service,
    });
    const me = (await t.deps.accountStore.findAccountByEmail('h@example.com'))!;
    const run = (now: Date) =>
      runInactivity({
        store: t.deps.accountStore,
        usage: null,
        mailer,
        service: accounts,
        now,
        webOrigin: t.deps.webOrigin,
      });
    await run(warningDate(me.lastActiveAt));
    t.memory.failing.add('cancelNow');
    expect(await run(deletionDate(me.lastActiveAt))).toEqual({ warned: 0, deleted: 0 });
    expect(await t.deps.accountStore.findAccountByEmail('h@example.com')).not.toBeNull();
    t.memory.failing.clear();
    expect(await run(new Date(deletionDate(me.lastActiveAt).getTime() + 86_400_000))).toEqual({
      warned: 0,
      deleted: 1,
    });
    expect(t.memory.subscriptions.get(t.sub)?.status).toBe('canceled');
  });
});
