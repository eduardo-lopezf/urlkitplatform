/**
 * Webhook events (009/T016, FR-040, FR-041, SC-004): an event only makes the service read the
 * subscription in the provider, so repeated, reversed, interleaved or dropped events always leave
 * the plan of the provider's final state. Signed with the real HMAC of research R4.
 */
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { billingSetup } from './harness.ts';

const SECRET = 'whsec_test_eventos';
const NOW = Date.parse('2026-11-27T10:00:00Z');

function signed(event: object, now = NOW) {
  const body = JSON.stringify(event);
  const t = Math.floor(now / 1000);
  const v1 = createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex');
  return { body, signature: `t=${t},v1=${v1}` };
}
const subEvent = (type: string, sub: { id: string; customerId: string }, orgId: string | null) => ({
  id: `evt_${Math.random()}`,
  type,
  data: {
    object: {
      id: sub.id,
      object: 'subscription',
      customer: sub.customerId,
      metadata: orgId ? { organization_id: orgId } : {},
    },
  },
});

async function setup() {
  const t = await billingSetup();
  const handle = (event: object, now = NOW) => {
    const { body, signature } = signed(event, now);
    return t.service.handleEvent(body, signature, SECRET);
  };
  return { ...t, handle };
}

describe('billing webhook events (009)', () => {
  it('reads the subscription for each of the six event types', async () => {
    for (const type of [
      'checkout.session.completed',
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'invoice.paid',
      'invoice.payment_failed',
    ]) {
      const t = await setup();
      await t.service.checkout(t.account, 'es');
      const session = [...t.provider.sessions.keys()][0] ?? '';
      const id = t.provider.completeCheckout(session);
      const customerId = t.provider.subscriptions.get(id)?.customerId ?? '';
      const object =
        type === 'checkout.session.completed'
          ? {
              id: session,
              object: 'checkout.session',
              customer: customerId,
              subscription: id,
              client_reference_id: t.org.id,
            }
          : type.startsWith('invoice')
            ? { id: 'in_1', object: 'invoice', customer: customerId, subscription: id }
            : {
                id,
                object: 'subscription',
                customer: customerId,
                metadata: { organization_id: t.org.id },
              };
      expect(await t.handle({ id: 'evt_1', type, data: { object } }), type).toEqual({
        kind: 'processed',
      });
      expect(await t.planOf(), type).toBe('organization');
    }
  });

  it('ignores other types and organizations it does not know', async () => {
    const t = await setup();
    expect(await t.handle({ id: 'e', type: 'charge.refunded', data: { object: {} } })).toEqual({
      kind: 'ignored',
    });
    expect(
      await t.handle(
        subEvent('customer.subscription.updated', { id: 'sub_x', customerId: 'cus_x' }, null),
      ),
    ).toEqual({ kind: 'ignored' });
    expect(t.lines.join('\n')).toContain('billing.event-ignored');
    expect(await t.planOf()).toBe('trial');
  });

  it('changes nothing without a valid signature', async () => {
    const t = await setup();
    const sub = await t.subscribe();
    t.provider.setSubscription(sub, { status: 'canceled' });
    const { body } = signed(
      subEvent('customer.subscription.deleted', { id: sub, customerId: 'cus_1' }, t.org.id),
    );
    expect(await t.service.handleEvent(body, undefined, SECRET)).toEqual({ kind: 'invalid' });
    expect(await t.service.handleEvent(body, 't=1,v1=00', SECRET)).toEqual({ kind: 'invalid' });
    expect(await t.planOf()).toBe('organization');
  });

  it('follows the new subscription of whoever subscribes again, not the late events of the old one', async () => {
    const t = await setup();
    const old = await t.subscribe();
    const customerId = t.provider.subscriptions.get(old)?.customerId ?? '';
    t.provider.setSubscription(old, { status: 'canceled' });
    await t.handle(subEvent('customer.subscription.deleted', { id: old, customerId }, t.org.id));
    expect(await t.planOf()).toBe('trial');
    const later = t.tick(60 * 60_000);
    await t.service.checkout(t.account, 'es');
    const id = t.provider.completeCheckout([...t.provider.sessions.keys()].at(-1) ?? '');
    const event = (type: string, sub: string) =>
      t.handle(subEvent(type, { id: sub, customerId }, t.org.id), later);
    expect(await event('customer.subscription.created', id)).toEqual({ kind: 'processed' });
    expect(await t.planOf()).toBe('organization');
    await event('customer.subscription.deleted', old);
    expect(await t.planOf()).toBe('organization');
    t.provider.setSubscription(id, { status: 'canceled' });
    await event('customer.subscription.deleted', id);
    expect(await t.planOf()).toBe('trial');
  });

  it('answers unavailable when the provider does not answer, so the provider retries', async () => {
    const t = await setup();
    const sub = await t.subscribe();
    t.provider.failing.add('getSubscription');
    const customerId = t.provider.subscriptions.get(sub)?.customerId ?? '';
    expect(
      await t.handle(subEvent('customer.subscription.updated', { id: sub, customerId }, t.org.id)),
    ).toEqual({ kind: 'unavailable' });
  });

  it('always ends with the plan of the final state, whatever the order of the events', async () => {
    const types = [
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'invoice.paid',
      'invoice.payment_failed',
    ];
    let seed = 11;
    const rnd = (k: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % k);
    const finals = ['active', 'past_due', 'canceled', 'unpaid'] as const;
    for (let round = 0; round < 40; round++) {
      const t = await setup();
      const sub = await t.subscribe();
      const customerId = t.provider.subscriptions.get(sub)?.customerId ?? '';
      const final = finals[rnd(finals.length)] ?? 'active';
      t.provider.setSubscription(sub, { status: final });
      const events = Array.from({ length: 1 + rnd(8) }, () =>
        subEvent(types[rnd(types.length)] ?? 'invoice.paid', { id: sub, customerId }, t.org.id),
      );
      // Repeat some, drop some: what reaches us is a shuffled subset.
      const delivered = events.flatMap((e) => (rnd(4) === 0 ? [] : rnd(3) === 0 ? [e, e] : [e]));
      for (const e of delivered) await t.handle(e);
      if (delivered.length === 0) await t.service.syncOrganization(t.org.id); // a lost event: sync
      const want = final === 'active' || final === 'past_due' ? 'organization' : 'trial';
      expect(await t.planOf(), `${final} after ${delivered.length} events`).toBe(want);
    }
  });
});
