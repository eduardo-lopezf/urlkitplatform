/**
 * Behaviour every SubscriptionStore must have (009/T005). Run against MemorySubscriptionStore in the
 * unit suite and against PostgreSQL in the integration suite, so both stay interchangeable.
 */
import { expect, it } from 'vitest';
import type { SubscriptionRecord, SubscriptionStore } from '../src/billing/store.ts';

export interface SubscriptionFixture {
  store: SubscriptionStore;
  /** Creates an organization and returns its id. */
  organization(): Promise<string>;
}

const T0 = new Date('2026-11-27T10:00:00Z');
let n = 0;

function record(
  organizationId: string,
  over: Partial<SubscriptionRecord> = {},
): SubscriptionRecord {
  n += 1;
  return {
    organizationId,
    customerId: `cus_${n}`,
    subscriptionId: null,
    status: 'none',
    planId: 'organization',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    nextRetryAt: null,
    checkoutSessionId: null,
    checkoutExpiresAt: null,
    syncedAt: T0,
    ...over,
  };
}

export function subscriptionStoreBehaviour(setup: () => Promise<SubscriptionFixture>): void {
  it('stores one row per organization and reads it by organization and by customer', async () => {
    const { store, organization } = await setup();
    const org = await organization();
    const saved = record(org);
    await store.upsert(saved);
    expect(await store.get(org)).toEqual(saved);
    expect(await store.byCustomer(saved.customerId)).toEqual(saved);
    expect(await store.byCustomer('cus_none')).toBeNull();
    const updated = {
      ...saved,
      subscriptionId: 'sub_1',
      status: 'active' as const,
      currentPeriodEnd: new Date('2026-12-27T10:00:00Z'),
      cancelAtPeriodEnd: true,
      nextRetryAt: new Date('2026-12-28T10:00:00Z'),
      syncedAt: new Date('2026-11-27T11:00:00Z'),
    };
    await store.upsert(updated);
    expect(await store.get(org)).toEqual(updated);
  });

  it('keeps the Checkout session it opened', async () => {
    const { store, organization } = await setup();
    const org = await organization();
    await store.upsert(record(org));
    const expires = new Date('2026-11-28T10:00:00Z');
    await store.saveCheckout(org, 'cs_test_1', expires);
    expect(await store.get(org)).toMatchObject({
      checkoutSessionId: 'cs_test_1',
      checkoutExpiresAt: expires,
    });
  });

  it('lists the subscriptions that are not in a final state', async () => {
    const { store, organization } = await setup();
    const states = [
      'none',
      'incomplete',
      'active',
      'past_due',
      'canceled',
      'unpaid',
      'incomplete_expired',
    ] as const;
    const orgs: string[] = [];
    for (const status of states) {
      const org = await organization();
      orgs.push(org);
      await store.upsert(record(org, { status }));
    }
    const since = new Date('2026-11-27T10:00:00Z');
    const open = (await store.sweepable(since)).map((r) => r.status).sort();
    expect(open).toEqual(['active', 'incomplete', 'none', 'past_due']);
  });

  it('also lists an ended one whose later Checkout may have been paid', async () => {
    const { store, organization } = await setup();
    const since = new Date('2026-11-27T10:00:00Z');
    const recent = await organization();
    await store.upsert(record(recent, { status: 'canceled' }));
    await store.saveCheckout(recent, `cs_${recent}`, new Date('2026-11-27T11:00:00Z'));
    const old = await organization();
    await store.upsert(record(old, { status: 'canceled' }));
    await store.saveCheckout(old, `cs_${old}`, new Date('2026-11-27T09:00:00Z'));
    const listed = (await store.sweepable(since)).map((r) => r.organizationId);
    expect(listed).toContain(recent);
    expect(listed).not.toContain(old);
  });

  it('deletes the row of an organization', async () => {
    const { store, organization } = await setup();
    const org = await organization();
    await store.upsert(record(org));
    expect(await store.delete(org)).toBe(true);
    expect(await store.get(org)).toBeNull();
    expect(await store.delete(org)).toBe(false);
  });
}
