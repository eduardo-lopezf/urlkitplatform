/**
 * PostgreSQL SubscriptionStore (009, data-model.md). Same behaviour as MemorySubscriptionStore
 * (tests/subscription-store-behaviour.ts).
 */
import type { Kysely, Selectable } from 'kysely';
import { FINAL_STATES, type SubscriptionRecord, type SubscriptionStore } from '../billing/store.ts';
import type { Database, SubscriptionsTable } from './schema.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Selectable<SubscriptionsTable>;

const recordOf = (r: Row): SubscriptionRecord => ({
  organizationId: r.organization_id,
  customerId: r.customer_id,
  subscriptionId: r.subscription_id,
  status: r.status,
  planId: r.plan_id,
  currentPeriodEnd: r.current_period_end,
  cancelAtPeriodEnd: r.cancel_at_period_end,
  nextRetryAt: r.next_retry_at,
  checkoutSessionId: r.checkout_session_id,
  checkoutExpiresAt: r.checkout_expires_at,
  syncedAt: r.synced_at,
});

export function createPgSubscriptionStore(db: Kysely<Database>): SubscriptionStore {
  const select = () => db.selectFrom('subscriptions').selectAll();
  return {
    async get(organizationId) {
      if (!UUID.test(organizationId)) return null;
      const row = await select().where('organization_id', '=', organizationId).executeTakeFirst();
      return row ? recordOf(row) : null;
    },

    async byCustomer(customerId) {
      const row = await select().where('customer_id', '=', customerId).executeTakeFirst();
      return row ? recordOf(row) : null;
    },

    async upsert(r) {
      const values = {
        organization_id: r.organizationId,
        customer_id: r.customerId,
        subscription_id: r.subscriptionId,
        status: r.status,
        plan_id: r.planId,
        current_period_end: r.currentPeriodEnd,
        cancel_at_period_end: r.cancelAtPeriodEnd,
        next_retry_at: r.nextRetryAt,
        checkout_session_id: r.checkoutSessionId,
        checkout_expires_at: r.checkoutExpiresAt,
        synced_at: r.syncedAt,
      };
      const { organization_id: _id, ...update } = values;
      await db
        .insertInto('subscriptions')
        .values(values)
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(update))
        .execute();
    },

    async saveCheckout(organizationId, sessionId, expiresAt) {
      await db
        .updateTable('subscriptions')
        .set({ checkout_session_id: sessionId, checkout_expires_at: expiresAt })
        .where('organization_id', '=', organizationId)
        .execute();
    },

    async sweepable(pendingSince) {
      const rows = await select()
        .where((eb) =>
          eb.or([
            eb('status', 'not in', [...FINAL_STATES]),
            eb('checkout_expires_at', '>', pendingSince),
          ]),
        )
        .execute();
      return rows.map((r) => recordOf(r));
    },

    async delete(organizationId) {
      if (!UUID.test(organizationId)) return false;
      const res = await db
        .deleteFrom('subscriptions')
        .where('organization_id', '=', organizationId)
        .executeTakeFirst();
      return Number(res.numDeletedRows) > 0;
    },
  };
}
