/**
 * Batch analysis (005, data-model.md): batches and their items, which are also the work queue
 * (research R1). `batch_items.input` and `batch_items.result` are the only columns of the product
 * that can hold a URL, and they go with their batch (`ON DELETE CASCADE`). `down` drops only these
 * two tables.
 */
import { sql, type Kysely } from 'kysely';

const TOOLS = sql`('clean', 'parse', 'inspect', 'diff', 'explain', 'headers', 'metadata', 'tls', 'dns', 'security')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('batches')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('organization_id', 'uuid', (c) => c.notNull().references('organizations.id'))
    .addColumn('key_id', 'text', (c) => c.notNull().references('api_keys.id'))
    .addColumn('tool', 'text', (c) => c.notNull().check(sql`tool IN ${TOOLS}`))
    .addColumn('options', 'jsonb', (c) => c.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('status', 'text', (c) =>
      c
        .notNull()
        .defaultTo('queued')
        .check(sql`status IN ('queued', 'running', 'completed', 'cancelled')`),
    )
    .addColumn('item_count', 'integer', (c) => c.notNull().check(sql`item_count >= 1`))
    .addColumn('done_count', 'integer', (c) =>
      c
        .notNull()
        .defaultTo(0)
        .check(sql`done_count >= 0`),
    )
    .addColumn('error_count', 'integer', (c) =>
      c
        .notNull()
        .defaultTo(0)
        .check(sql`error_count >= 0`),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('started_at', 'timestamptz')
    .addColumn('finished_at', 'timestamptz')
    .addColumn('expires_at', 'timestamptz', (c) => c.notNull())
    .addColumn('last_claimed_at', 'timestamptz')
    .addCheckConstraint('batches_counts', sql`done_count + error_count <= item_count`)
    .addCheckConstraint(
      'batches_finished_at',
      sql`(status IN ('completed', 'cancelled')) = (finished_at IS NOT NULL)`,
    )
    .execute();
  await db.schema
    .createIndex('batches_organization_created')
    .on('batches')
    .expression(sql`organization_id, created_at DESC`)
    .execute();
  await db.schema.createIndex('batches_expires').on('batches').column('expires_at').execute();
  await db.schema
    .createIndex('batches_active')
    .on('batches')
    .columns(['organization_id', 'last_claimed_at'])
    .where(sql.ref('status'), 'in', ['queued', 'running'])
    .execute();

  await db.schema
    .createTable('batch_items')
    .addColumn('batch_id', 'uuid', (c) => c.notNull().references('batches.id').onDelete('cascade'))
    .addColumn('position', 'integer', (c) => c.notNull().check(sql`position >= 0`))
    .addColumn('input', 'jsonb')
    .addColumn('status', 'text', (c) =>
      c
        .notNull()
        .defaultTo('pending')
        .check(sql`status IN ('pending', 'running', 'done', 'error')`),
    )
    .addColumn('result', 'json') // `json`, not `jsonb`: keeps the endpoint's key order (SC-002)
    .addColumn('attempt', 'integer', (c) =>
      c
        .notNull()
        .defaultTo(0)
        .check(sql`attempt BETWEEN 0 AND 3`),
    )
    .addColumn('lease_until', 'timestamptz')
    .addColumn('finished_at', 'timestamptz')
    .addPrimaryKeyConstraint('batch_items_pkey', ['batch_id', 'position'])
    .addCheckConstraint('batch_items_lease', sql`(status = 'running') = (lease_until IS NOT NULL)`)
    .addCheckConstraint(
      'batch_items_finished',
      sql`(status IN ('done', 'error')) = (finished_at IS NOT NULL AND result IS NOT NULL)`,
    )
    .execute();
  await db.schema
    .createIndex('batch_items_open')
    .on('batch_items')
    .columns(['batch_id', 'position'])
    .where(sql.ref('status'), 'in', ['pending', 'running'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('batch_items').execute();
  await db.schema.dropTable('batches').execute();
}
