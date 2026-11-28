/**
 * Personal history (007, data-model.md): the analyses an account asked to keep. After batch_items,
 * the second table with URLs, and the only one without a deadline of its own, because the person
 * asked for it (Principio V). Rows are never updated; deleting the account deletes them (FR-022).
 * `input` and `result` are `json`, not `jsonb`: like batch_items.result (005), the text keeps the
 * key order the tool gave, which some results show as is (header order, for one).
 * `down` drops only this table.
 */
import { sql, type Kysely } from 'kysely';

const TOOLS = sql`('clean', 'parse', 'inspect', 'diff', 'explain', 'headers', 'metadata', 'tls', 'dns', 'security')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('history_entries')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('account_id', 'uuid', (c) =>
      c.notNull().references('accounts.id').onDelete('cascade'),
    )
    .addColumn('tool', 'text', (c) => c.notNull().check(sql`tool IN ${TOOLS}`))
    .addColumn('domain', 'text')
    .addColumn('primary_url', 'text', (c) => c.notNull())
    .addColumn('input', 'json', (c) => c.notNull())
    .addColumn('result', 'json', (c) => c.notNull())
    .addColumn('size_bytes', 'integer', (c) => c.notNull().check(sql`size_bytes > 0`))
    .addColumn('saved_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await sql`CREATE INDEX history_entries_list ON history_entries (account_id, saved_at DESC, id)`.execute(
    db,
  );
  await db.schema
    .createIndex('history_entries_domain')
    .on('history_entries')
    .columns(['account_id', 'domain'])
    .execute();
  await db.schema
    .createIndex('history_entries_tool')
    .on('history_entries')
    .columns(['account_id', 'tool'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('history_entries').execute();
}
