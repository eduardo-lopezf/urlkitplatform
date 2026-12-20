/**
 * The billing service (009/T015, T024, T033; research R3, R5–R7, data-model.md). Platform logic, with
 * MemoryBillingProvider, MemorySubscriptionStore and MemoryKeyStore and an injected clock.
 */
import { describe, expect, it } from 'vitest';
import { createBillingService } from '../../../src/billing/service.ts';
import { billingSetup, T0, WEB } from './harness.ts';
import { ProviderError } from '../../../src/billing/provider.ts';

describe('billing service: buying (009, US1)', () => {
  it('shows the plan and the offer without calling the provider', async () => {
    const t = await billingSetup();
    expect(await t.service.state(t.account)).toEqual({
      available: true,
      plan: 'trial',
      offer: { plan: 'organization', monthlyPrice: 2900, currency: 'usd' },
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
      { amount: 3000, currency: 'usd', interval: 'month', taxIncluded: true },
      { amount: 2900, currency: 'eur', interval: 'month', taxIncluded: true },
      { amount: 2900, currency: 'usd', interval: 'year', taxIncluded: true },
      // The web says the price includes taxes (FR-002): never charge them on top.
      { amount: 2900, currency: 'usd', interval: 'month', taxIncluded: false },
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
      termsUrl: `${WEB}/en/terms`,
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

  it('closes an open Checkout before an account is deleted, or keeps the account (T047, finding 6)', async () => {
    const t = await billingSetup();
    await t.service.checkout(t.account, 'es');
    const [session] = [...t.provider.sessions.values()];
    t.provider.failing.add('expireCheckout');
    await expect(t.service.cancelForDeletion(t.org.id)).rejects.toThrow();
    expect(await t.store.get(t.org.id)).not.toBeNull();
    t.provider.failing.clear();
    await t.service.cancelForDeletion(t.org.id);
    expect(session?.open).toBe(false);
    expect(await t.store.get(t.org.id)).toBeNull();
    // Closed first and the subscription read after: a payment in between is not missed.
    const ops = t.provider.calls.map((c) => c.op);
    expect(ops.lastIndexOf('latestSubscriptionOf')).toBeGreaterThan(
      ops.lastIndexOf('expireCheckout'),
    );
    // One already paid is not closed, its subscription is canceled.
    const u = await billingSetup();
    await u.service.checkout(u.account, 'es');
    const sub = u.provider.completeCheckout([...u.provider.sessions.keys()][0] ?? '');
    await u.service.cancelForDeletion(u.org.id);
    expect(u.provider.calls.some((c) => c.op === 'expireCheckout')).toBe(false);
    expect(u.provider.subscriptions.get(sub)?.status).toBe('canceled');
  });

  it('schedules the cancellation at period end when the operator deactivates', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    expect(await t.service.cancelAtPeriodEnd(t.org.id)).toBe(true);
    expect(t.provider.subscriptions.get(sub)?.cancelAtPeriodEnd).toBe(true);
    const u = await billingSetup();
    expect(await u.service.cancelAtPeriodEnd(u.org.id)).toBe(false);
  });

  it('refuses to schedule it with payments off, like a deletion, instead of leaving it charging', async () => {
    const t = await billingSetup();
    await t.subscribe();
    const off = createBillingService({
      store: t.store,
      provider: null,
      keys: t.keys,
      now: Date.now,
      webOrigin: WEB,
      logger: { info() {}, warn() {}, error() {} },
    });
    await expect(off.cancelAtPeriodEnd(t.org.id)).rejects.toBeInstanceOf(ProviderError);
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

/** T047, finding 1: whoever subscribes again after a subscription ended. */
describe('billing service: subscribing again (009, FR-013, FR-024, FR-031)', () => {
  const ENDED = ['canceled', 'unpaid', 'incomplete_expired'] as const;

  /** A subscription that ended, and a second Checkout open for the same organization. */
  async function again(ended: (typeof ENDED)[number] | 'incomplete' = 'canceled') {
    const t = await billingSetup();
    const first = await t.subscribe(ended === 'incomplete' ? 'incomplete' : 'active');
    t.provider.setSubscription(first, { status: ended });
    await t.service.syncOrganization(t.org.id);
    expect(await t.planOf()).toBe('trial');
    t.tick(60 * 60_000);
    const started = await t.service.checkout(t.account, 'es');
    expect(started.kind).toBe('checkout');
    const pay = () => t.provider.completeCheckout([...t.provider.sessions.keys()].at(-1) ?? '');
    return { ...t, first, pay };
  }

  it('applies the new subscription after any ended one, and after one never completed', async () => {
    for (const status of [...ENDED, 'incomplete'] as const) {
      const t = await again(status);
      const second = t.pay();
      await t.service.syncOrganization(t.org.id);
      expect(await t.planOf(), status).toBe('organization');
      expect((await t.store.get(t.org.id))?.subscriptionId, status).toBe(second);
      const state = await t.service.state(t.account);
      expect(state.subscription?.status, status).toBe('active');
      expect(state.endedAt, status).toBeUndefined();
    }
  });

  it('never sends anyone to a session already paid or expired, even within minutes (T047, finding 2)', async () => {
    const t = await billingSetup();
    const sub = await t.subscribe();
    const paid = [...t.provider.sessions.keys()];
    t.provider.setSubscription(sub, { status: 'canceled' });
    await t.service.syncOrganization(t.org.id);
    const again = await t.service.checkout(t.account, 'es');
    expect(again.kind).toBe('checkout');
    const second = [...t.provider.sessions.keys()].at(-1) ?? '';
    expect(paid).not.toContain(second);
    expect((again as { url: string }).url).toContain(second);
    // Closed without paying: the next one is new too.
    const session = t.provider.sessions.get(second);
    if (session) session.open = false;
    const third = await t.service.checkout(t.account, 'es');
    expect((third as { url: string }).url).not.toContain(second);
    expect(t.provider.sessions.size).toBe(3);
  });

  it('says when a subscription ended for lack of payment, and only then (T047, finding 3)', async () => {
    for (const [status, reason] of [
      ['unpaid', 'payment-failed'],
      ['canceled', undefined],
    ] as const) {
      const t = await billingSetup();
      const sub = await t.subscribe();
      const at = new Date(T0 + 3600_000);
      t.provider.setSubscription(sub, { status, currentPeriodEnd: at });
      await t.service.syncOrganization(t.org.id);
      const state = await t.service.state(t.account);
      expect(state.endedAt, status).toBe(at.toISOString());
      expect(state.endedReason, status).toBe(reason);
    }
  });

  it('keeps the new subscription when the old one is read late', async () => {
    const t = await again();
    const second = t.pay();
    await t.service.syncOrganization(t.org.id);
    t.provider.setSubscription(t.first, { cancelAtPeriodEnd: true });
    await t.service.syncOrganization(t.org.id);
    expect((await t.store.get(t.org.id))?.subscriptionId).toBe(second);
    expect(await t.planOf()).toBe('organization');
  });

  it('reads the new one when the end of the old one never reached us', async () => {
    const t = await billingSetup();
    const first = await t.subscribe();
    const customerId = t.provider.subscriptions.get(first)?.customerId ?? '';
    t.provider.setSubscription(first, { status: 'canceled' });
    t.provider.subscriptions.set('sub_new', {
      id: 'sub_new',
      customerId,
      status: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: new Date(T0 + 24 * 3600_000),
      nextRetryAt: null,
      organizationId: t.org.id,
    });
    await t.service.syncOrganization(t.org.id);
    expect((await t.store.get(t.org.id))?.subscriptionId).toBe('sub_new');
    expect(await t.planOf()).toBe('organization');
  });

  it('never offers another payment to whoever has paid, even before any event', async () => {
    const first = await billingSetup();
    await first.service.checkout(first.account, 'es');
    first.provider.completeCheckout([...first.provider.sessions.keys()][0] ?? '');
    first.tick(60 * 60_000);
    const t = await again();
    t.pay();
    for (const u of [first, t]) {
      const before = u.provider.sessions.size;
      u.tick(25 * 3600_000); // also once the session has expired
      expect(await u.service.checkout(u.account, 'es')).toMatchObject({ kind: 'portal' });
      expect(u.provider.sessions.size).toBe(before);
      expect(await u.planOf()).toBe('organization');
    }
  });

  it('sweeps an ended subscription while a later Checkout may have been paid', async () => {
    const t = await again();
    t.pay();
    expect(await t.service.sweep()).toEqual({ synced: 1, failed: 0 });
    expect(await t.planOf()).toBe('organization');
    const u = await again(); // opened and never paid
    expect(await u.service.sweep()).toEqual({ synced: 1, failed: 0 });
    u.tick(27 * 3600_000);
    expect(await u.service.sweep()).toEqual({ synced: 0, failed: 0 });
  });

  it('cancels the new subscription before the account is deleted, even before any event', async () => {
    for (const synced of [true, false]) {
      const t = await again();
      const second = t.pay();
      if (synced) await t.service.syncOrganization(t.org.id);
      await t.service.cancelForDeletion(t.org.id);
      expect(t.provider.subscriptions.get(second)?.status).toBe('canceled');
      expect(await t.store.get(t.org.id)).toBeNull();
    }
    const u = await again();
    u.pay();
    u.provider.failing.add('latestSubscriptionOf');
    await expect(u.service.cancelForDeletion(u.org.id)).rejects.toThrow();
    expect(await u.store.get(u.org.id)).not.toBeNull();
  });
});
