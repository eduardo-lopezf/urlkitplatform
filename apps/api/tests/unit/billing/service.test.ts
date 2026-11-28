/**
 * The billing service (009/T015, T024, T033; research R3, R5–R7, data-model.md). Platform logic, with
 * MemoryBillingProvider, MemorySubscriptionStore and MemoryKeyStore and an injected clock.
 */
import { describe, expect, it } from 'vitest';
import { createBillingService } from '../../../src/billing/service.ts';
import { billingSetup, T0, WEB } from './harness.ts';

describe('billing service: buying (009, US1)', () => {
  it('shows the plan and the offer without calling the provider', async () => {
    const t = await billingSetup();
    expect(await t.service.state(t.account)).toEqual({
      available: true,
      plan: 'trial',
      offer: { plan: 'organization', monthlyPrice: 2900, currency: 'eur' },
      organizationActive: true,
    });
    expect(t.provider.calls.filter((c) => c.op !== 'getPrice')).toEqual([]);
  });

  it('is unavailable without a provider, and when the provider price disagrees', async () => {
    const t = await billingSetup();
    const off = createBillingService({
      store: t.store,
      provider: null,
      keys: t.keys,
      now: Date.now,
      webOrigin: WEB,
      logger: { info() {}, warn() {}, error() {} },
    });
    expect((await off.state(t.account)).available).toBe(false);
    expect(await off.checkout(t.account, 'es')).toEqual({ kind: 'unavailable' });
    for (const price of [
      { amount: 3000, currency: 'eur', interval: 'month' },
      { amount: 2900, currency: 'usd', interval: 'month' },
      { amount: 2900, currency: 'eur', interval: 'year' },
    ]) {
      const u = await billingSetup();
      u.provider.price = price;
      expect((await u.service.state(u.account)).available).toBe(false);
      expect(await u.service.checkout(u.account, 'es')).toEqual({ kind: 'unavailable' });
      expect(u.lines.join('\n')).toContain('billing.price-mismatch');
    }
  });

  it('creates the customer once with only the e-mail and the organization, and opens Checkout', async () => {
    const t = await billingSetup();
    const first = await t.service.checkout(t.account, 'en');
    expect(first).toMatchObject({ kind: 'checkout', url: expect.stringContaining('checkout') });
    expect([...t.provider.customers.values()]).toEqual([
      { email: 'pago@example.com', organizationId: t.org.id },
    ]);
    const checkout = t.provider.calls.find((c) => c.op === 'createCheckout')?.input;
    expect(checkout).toMatchObject({
      successUrl: `${WEB}/en/account?billing=done`,
      cancelUrl: `${WEB}/en/account?billing=cancelled`,
      locale: 'en',
      organizationId: t.org.id,
    });
    expect((await t.store.get(t.org.id))?.status).toBe('none');
  });

  it('reuses the open session: a double click or two tabs never open two payments', async () => {
    const t = await billingSetup();
    const [a, b] = await Promise.all([
      t.service.checkout(t.account, 'es'),
      t.service.checkout(t.account, 'es'),
    ]);
    const c = await t.service.checkout(t.account, 'es');
    expect(new Set([a, b, c].map((x) => (x as { url: string }).url)).size).toBe(1);
    expect(t.provider.customers.size).toBe(1);
    expect(t.provider.sessions.size).toBe(1);
  });

  it('sends a subscribed organization to the portal instead of a second payment', async () => {
    for (const status of ['active', 'past_due'] as const) {
      const t = await billingSetup();
      await t.subscribe(status);
      expect(await t.service.checkout(t.account, 'es')).toMatchObject({ kind: 'portal' });
      expect(t.provider.sessions.size).toBe(1);
    }
  });

  it('refuses an inactive organization', async () => {
    const t = await billingSetup();
    await t.keys.setStatus(t.org.id, 'inactive');
    expect(await t.service.checkout(t.account, 'es')).toEqual({ kind: 'organization-inactive' });
    expect((await t.service.state(t.account)).organizationActive).toBe(false);
  });

  it('applies the plan of the subscription state, logging plan ids only', async () => {
    const t = await billingSetup();
    await t.subscribe('active');
    expect(await t.planOf()).toBe('organization');
    expect(await t.service.state(t.account)).toMatchObject({
      plan: 'organization',
      subscription: { status: 'active', currentPeriodEnd: expect.any(String) },
    });
    expect((await t.service.state(t.account)).offer).toBeUndefined();
    const log = t.lines.join('\n');
    expect(log).toContain('"planFrom":"trial","planTo":"organization"');
    for (const needle of ['cus_', 'sub_', 'cs_test', 'pago@example.com'])
      expect(log).not.toContain(needle);
  });

  it('follows the table of data-model.md for every state', async () => {
    const table = [
      ['active', 'organization'],
      ['trialing', 'organization'],
      ['past_due', 'organization'],
      ['incomplete', 'trial'],
      ['canceled', 'trial'],
      ['unpaid', 'trial'],
      ['incomplete_expired', 'trial'],
    ] as const;
    for (const [status, plan] of table) {
      const t = await billingSetup();
      await t.subscribe(status);
      expect(await t.planOf(), status).toBe(plan);
    }
    // `incomplete` changes nothing: an organization on a paid plan keeps it.
    const t = await billingSetup();
    const sub = await t.subscribe('active');
    t.provider.setSubscription(sub, { status: 'incomplete' });
    await t.service.syncOrganization(t.org.id);
    expect(await t.planOf()).toBe('organization');
  });

  it('leaves organizations without a subscription row to the operator', async () => {
    const t = await billingSetup('organization');
    await t.service.syncOrganization(t.org.id);
    expect(await t.planOf()).toBe('organization');
    expect(t.provider.calls.filter((c) => c.op !== 'getPrice')).toEqual([]);
  });

  it('sweeps every subscription that is not in a final state', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe('active');
    t.provider.setSubscription(sub, { status: 'canceled' });
    expect(await t.service.sweep()).toEqual({ synced: 1, failed: 0 });
    expect(await t.planOf()).toBe('trial');
    expect(await t.service.sweep()).toEqual({ synced: 0, failed: 0 });
  });
});

describe('billing service: managing (009, US2)', () => {
  it('opens the portal with the return to the account, and says when there is no customer', async () => {
    const t = await billingSetup();
    expect(await t.service.portal(t.account, 'es')).toEqual({ kind: 'no-subscription' });
    await t.subscribe();
    expect(await t.service.portal(t.account, 'en')).toMatchObject({
      kind: 'ok',
      url: expect.any(String),
    });
    expect(t.provider.calls.find((c) => c.op === 'createPortal')?.input).toMatchObject({
      returnUrl: `${WEB}/en/account`,
      locale: 'en',
    });
  });

  it('shows a cancellation at period end as canceling, with the date', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    t.provider.setSubscription(sub, { cancelAtPeriodEnd: true });
    await t.service.syncOrganization(t.org.id);
    expect((await t.service.state(t.account)).subscription).toMatchObject({
      status: 'canceling',
      currentPeriodEnd: expect.any(String),
    });
    expect(await t.planOf()).toBe('organization');
  });

  it('cancels at once before an account is deleted, and refuses when the provider fails', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    t.provider.failing.add('cancelNow');
    await expect(t.service.cancelForDeletion(t.org.id)).rejects.toThrow();
    expect(await t.store.get(t.org.id)).not.toBeNull();
    t.provider.failing.clear();
    await t.service.cancelForDeletion(t.org.id);
    expect(t.provider.subscriptions.get(sub)?.status).toBe('canceled');
    expect(await t.store.get(t.org.id)).toBeNull();
    // Without a subscription it does nothing and does not call the provider.
    const u = await billingSetup();
    await u.service.cancelForDeletion(u.org.id);
    expect(u.provider.calls.filter((c) => c.op !== 'getPrice')).toEqual([]);
  });

  it('schedules the cancellation at period end when the operator deactivates', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    expect(await t.service.cancelAtPeriodEnd(t.org.id)).toBe(true);
    expect(t.provider.subscriptions.get(sub)?.cancelAtPeriodEnd).toBe(true);
    const u = await billingSetup();
    expect(await u.service.cancelAtPeriodEnd(u.org.id)).toBe(false);
  });
});

describe('billing service: failed charges (009, US3)', () => {
  it('keeps the plan while retrying, says when, and goes back to trial when lost', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    const retry = new Date(T0 + 3 * 24 * 3600_000);
    t.provider.setSubscription(sub, { status: 'past_due', nextRetryAt: retry });
    await t.service.syncOrganization(t.org.id);
    expect(await t.planOf()).toBe('organization');
    expect((await t.service.state(t.account)).subscription).toEqual({
      status: 'past_due',
      currentPeriodEnd: expect.any(String),
      nextRetryAt: retry.toISOString(),
    });
    t.provider.setSubscription(sub, { status: 'active', nextRetryAt: null });
    await t.service.syncOrganization(t.org.id);
    expect((await t.service.state(t.account)).subscription?.nextRetryAt).toBeUndefined();
    t.provider.setSubscription(sub, { status: 'unpaid' });
    await t.service.syncOrganization(t.org.id);
    expect(await t.planOf()).toBe('trial');
    expect(await t.service.state(t.account)).toMatchObject({
      plan: 'trial',
      offer: { plan: 'organization' },
      endedAt: expect.any(String),
    });
  });
});
