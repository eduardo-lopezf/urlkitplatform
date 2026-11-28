/**
 * A billing service with every dependency in memory and an injected clock, for the billing tests
 * (009). Not a test file: importing a test file from another would run its tests twice.
 */
import { randomUUID } from 'node:crypto';
import type { Account } from '../../../src/account/store.ts';
import { MemoryKeyStore } from '../../../src/auth/key-store.ts';
import { MemoryBillingProvider, type ProviderSubscription } from '../../../src/billing/provider.ts';
import { createBillingService } from '../../../src/billing/service.ts';
import { MemorySubscriptionStore } from '../../../src/billing/store.ts';

export const T0 = Date.parse('2026-11-27T10:00:00Z');
export const WEB = 'http://localhost:4321';

export async function billingSetup(planId = 'trial') {
  let now = T0;
  const keys = new MemoryKeyStore(() => now);
  const store = new MemorySubscriptionStore();
  const provider = new MemoryBillingProvider(() => now);
  const lines: string[] = [];
  const logger = {
    info: (event: string, fields?: object) => lines.push(JSON.stringify({ event, ...fields })),
    warn: (event: string, fields?: object) => lines.push(JSON.stringify({ event, ...fields })),
    error: (event: string, fields?: object) => lines.push(JSON.stringify({ event, ...fields })),
  };
  const org = await keys.createOrganization({ name: `o-${randomUUID().slice(0, 8)}`, planId });
  const account: Account = {
    id: randomUUID(),
    email: 'pago@example.com',
    organizationId: org.id,
    createdAt: new Date(T0),
    lastActiveAt: new Date(T0),
    deletionWarnedAt: null,
  };
  const service = createBillingService({
    store,
    provider,
    keys,
    now: () => now,
    webOrigin: WEB,
    logger,
  });
  const planOf = async () => (await keys.findOrganization(org.id))?.planId;
  /** Starts Checkout and pays it; returns the subscription id. */
  async function subscribe(status: ProviderSubscription['status'] = 'active') {
    const started = await service.checkout(account, 'es');
    if (started.kind !== 'checkout') throw new Error(started.kind);
    const sessionId = [...provider.sessions.keys()].at(-1) ?? '';
    const sub = provider.completeCheckout(sessionId, status);
    await service.syncOrganization(org.id);
    return sub;
  }
  return {
    keys,
    store,
    provider,
    org,
    account,
    service,
    lines,
    planOf,
    subscribe,
    tick: (ms: number) => (now += ms),
  };
}
