/**
 * Paid plans (009, data-model.md): one row per organization that ever started a payment, written
 * only from the state read in Stripe (research R3). No payment, tax, address, amount or invoice data:
 * Stripe keeps those (FR-060). Deleted with its organization, and with the account (research R8).
 * `down` drops only this table.
 */
import { sql, type Kysely } from 'kysely';

const STATES = sql`('none', 'incomplete', 'active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete_expired')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('subscriptions')
    .addColumn('organization_id', 'uuid', (c) =>
      c.primaryKey().references('organizations.id').onDelete('cascade'),
    )
    .addColumn('customer_id', 'text', (c) => c.notNull().unique())
    .addColumn('subscription_id', 'text', (c) => c.unique())
    .addColumn('status', 'text', (c) => c.notNull().check(sql`status IN ${STATES}`))
    .addColumn('plan_id', 'text', (c) => c.notNull())
    .addColumn('current_period_end', 'timestamptz')
    .addColumn('cancel_at_period_end', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('next_retry_at', 'timestamptz')
    .addColumn('checkout_session_id', 'text')
    .addColumn('checkout_expires_at', 'timestamptz')
    .addColumn('synced_at', 'timestamptz', (c) => c.notNull())
    .execute();
  await db.schema
    .createIndex('subscriptions_status')
    .on('subscriptions')
    .column('status')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('subscriptions').execute();
}
