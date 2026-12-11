/**
 * Schema of the persistence (003/T007, 005/T004, 006/T007 and 007/T004, data-model.md). Runs only with DATABASE_URL.
 * The migration and the Kysely `Database` interface must not diverge: the expected columns below
 * are typed against the interface, and the test compares them with the migrated schema.
 */
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/db/client.ts';
import { migrateDown, migrateDownOnce, migrateToLatest } from '../../src/db/migrate.ts';
import type {
  AccountSessionsTable,
  AccountsTable,
  ApiKeysTable,
  BatchItemsTable,
  BatchesTable,
  HistoryEntriesTable,
  SubscriptionsTable,
  OrganizationsTable,
  SignInChallengesTable,
  UsageDailyTable,
} from '../../src/db/schema.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

/** Column → PostgreSQL type. `satisfies` fails to compile if a column is added or removed. */
const ORGANIZATIONS = {
  id: 'uuid',
  name: 'text',
  note: 'text',
  plan_id: 'text',
  status: 'text',
  created_at: 'timestamp with time zone',
  deactivated_at: 'timestamp with time zone',
} satisfies Record<keyof OrganizationsTable, string>;
const API_KEYS = {
  id: 'text',
  organization_id: 'uuid',
  secret_hash: 'bytea',
  created_at: 'timestamp with time zone',
  revoked_at: 'timestamp with time zone',
} satisfies Record<keyof ApiKeysTable, string>;
const USAGE_DAILY = {
  day: 'date',
  organization_id: 'uuid',
  key_id: 'text',
  bucket: 'text',
  count: 'integer',
} satisfies Record<keyof UsageDailyTable, string>;
const BATCHES = {
  id: 'uuid',
  organization_id: 'uuid',
  key_id: 'text',
  tool: 'text',
  options: 'jsonb',
  status: 'text',
  item_count: 'integer',
  done_count: 'integer',
  error_count: 'integer',
  created_at: 'timestamp with time zone',
  started_at: 'timestamp with time zone',
  finished_at: 'timestamp with time zone',
  expires_at: 'timestamp with time zone',
  last_claimed_at: 'timestamp with time zone',
} satisfies Record<keyof BatchesTable, string>;
const BATCH_ITEMS = {
  batch_id: 'uuid',
  position: 'integer',
  input: 'jsonb',
  status: 'text',
  // `json` keeps the text of the endpoint's response, key order included (SC-002).
  result: 'json',
  attempt: 'integer',
  lease_until: 'timestamp with time zone',
  finished_at: 'timestamp with time zone',
} satisfies Record<keyof BatchItemsTable, string>;
const ACCOUNTS = {
  id: 'uuid',
  email: 'text',
  organization_id: 'uuid',
  created_at: 'timestamp with time zone',
  last_active_at: 'timestamp with time zone',
  deletion_warned_at: 'timestamp with time zone',
} satisfies Record<keyof AccountsTable, string>;
const ACCOUNT_SESSIONS = {
  id: 'text',
  account_id: 'uuid',
  secret_hash: 'bytea',
  created_at: 'timestamp with time zone',
  last_used_at: 'timestamp with time zone',
} satisfies Record<keyof AccountSessionsTable, string>;
const SIGN_IN_CHALLENGES = {
  id: 'uuid',
  purpose: 'text',
  email: 'text',
  account_id: 'uuid',
  code_hash: 'bytea',
  link_hash: 'bytea',
  failed_attempts: 'integer',
  created_at: 'timestamp with time zone',
  expires_at: 'timestamp with time zone',
} satisfies Record<keyof SignInChallengesTable, string>;
const HISTORY_ENTRIES = {
  id: 'uuid',
  account_id: 'uuid',
  tool: 'text',
  domain: 'text',
  primary_url: 'text',
  // `json`, like batch_items.result: the key order of the tool's response is kept.
  input: 'json',
  result: 'json',
  size_bytes: 'integer',
  saved_at: 'timestamp with time zone',
} satisfies Record<keyof HistoryEntriesTable, string>;
const SUBSCRIPTIONS = {
  organization_id: 'uuid',
  customer_id: 'text',
  subscription_id: 'text',
  status: 'text',
  plan_id: 'text',
  current_period_end: 'timestamp with time zone',
  cancel_at_period_end: 'boolean',
  next_retry_at: 'timestamp with time zone',
  checkout_session_id: 'text',
  checkout_expires_at: 'timestamp with time zone',
  synced_at: 'timestamp with time zone',
} satisfies Record<keyof SubscriptionsTable, string>;

const HASH = Buffer.alloc(32, 1);

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))('database schema (003)', () => {
  let database: TestDatabase;
  let db: Db;
  let raw: pg.Client;

  beforeAll(async () => {
    database = await freshDatabase();
    db = createDb(database.url);
    raw = new pg.Client({ connectionString: database.url });
    await raw.connect();
  });

  afterAll(async () => {
    await raw?.end();
    await db?.close();
    await database?.drop();
  });

  async function columns(table: string) {
    const { rows } = await raw.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1`,
      [table],
    );
    return Object.fromEntries(rows.map((r) => [r.column_name, r.data_type]));
  }

  async function tables() {
    const { rows } = await raw.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name NOT LIKE 'kysely_%'`,
    );
    return rows.map((r) => r.table_name).sort();
  }

  it('creates exactly the tables of both data models, with the interface columns', async () => {
    await migrateToLatest(db.kysely);
    expect(await tables()).toEqual([
      'account_sessions',
      'accounts',
      'api_keys',
      'batch_items',
      'batches',
      'history_entries',
      'organizations',
      'sign_in_challenges',
      'subscriptions',
      'usage_daily',
    ]);
    expect(await columns('organizations')).toEqual(ORGANIZATIONS);
    expect(await columns('api_keys')).toEqual(API_KEYS);
    expect(await columns('usage_daily')).toEqual(USAGE_DAILY);
    expect(await columns('batches')).toEqual(BATCHES);
    expect(await columns('batch_items')).toEqual(BATCH_ITEMS);
    expect(await columns('accounts')).toEqual(ACCOUNTS);
    expect(await columns('account_sessions')).toEqual(ACCOUNT_SESSIONS);
    expect(await columns('sign_in_challenges')).toEqual(SIGN_IN_CHALLENGES);
    expect(await columns('history_entries')).toEqual(HISTORY_ENTRIES);
    expect(await columns('subscriptions')).toEqual(SUBSCRIPTIONS);
  });

  it('keeps payment, tax and invoice data out of every column of every table (009, SC-003)', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name NOT LIKE 'kysely_%'`,
    );
    expect(rows.length).toBeGreaterThan(50);
    for (const { table_name, column_name } of rows)
      expect(`${table_name}.${column_name}`).not.toMatch(
        /\.(.*_)?(card|pan|cvc|cvv|iban|tax|vat|nif|address|amount|price|invoice|billing_details)(_.*)?$/,
      );
  });

  it('keeps URLs out of every column but those of batch_items (005) and history_entries (007)', async () => {
    const all = [
      ...Object.keys(ORGANIZATIONS),
      ...Object.keys(API_KEYS),
      ...Object.keys(USAGE_DAILY),
      ...Object.keys(BATCHES),
      ...Object.keys(BATCH_ITEMS),
      ...Object.keys(ACCOUNTS),
      ...Object.keys(ACCOUNT_SESSIONS),
      ...Object.keys(SIGN_IN_CHALLENGES),
      ...Object.keys(HISTORY_ENTRIES).filter((name) => name !== 'primary_url'),
    ];
    for (const name of all) expect(name).not.toMatch(/url|uri|query|^ip$|_ip$|address/);
    // The history keeps what the person asked to keep, and nothing about the request (007, FR-034).
    for (const name of Object.keys(HISTORY_ENTRIES))
      expect(name).not.toMatch(/agent|email|lang|ip$/);
    // The only free-form JSON outside batch_items is batches.options, validated by the tool's schema.
    const json = Object.entries({ ...BATCHES }).filter(([, type]) => type === 'jsonb');
    expect(json.map(([name]) => name)).toEqual(['options']);
  });

  it('has no column that could hold a URL, an IP, a secret or contact data (FR-040, FR-041)', async () => {
    const all = [
      ...Object.keys(ORGANIZATIONS),
      ...Object.keys(API_KEYS),
      ...Object.keys(USAGE_DAILY),
    ];
    for (const name of all)
      expect(name).not.toMatch(/url|uri|query|^ip$|_ip$|address|^secret$|email|phone|contact/);
  });

  it('enforces the rules of data-model.md', async () => {
    const org = await raw.query<{ id: string }>(
      `INSERT INTO organizations (name, plan_id) VALUES ('Acme', 'organization') RETURNING id`,
    );
    const orgId = org.rows[0]?.id;
    const reject = (text: string, values: unknown[] = []) =>
      expect(raw.query(text, values)).rejects.toThrow();

    // Names are unique without regard to case, and bounded.
    await reject(`INSERT INTO organizations (name, plan_id) VALUES ('ACME', 'organization')`);
    await reject(`INSERT INTO organizations (name, plan_id) VALUES ('', 'organization')`);
    await reject(
      `INSERT INTO organizations (name, plan_id, note) VALUES ('N', 'p', repeat('x', 501))`,
    );
    // Status and its date go together.
    await reject(`UPDATE organizations SET status = 'paused' WHERE id = $1`, [orgId]);
    await reject(`UPDATE organizations SET status = 'inactive' WHERE id = $1`, [orgId]);
    // Key ids are 12 lower-case Crockford base32 characters; hashes are 32 bytes.
    await reject(
      `INSERT INTO api_keys (id, organization_id, secret_hash) VALUES ('short', $1, $2)`,
      [orgId, HASH],
    );
    await reject(
      `INSERT INTO api_keys (id, organization_id, secret_hash) VALUES ('abcdefghjkmn', $1, $2)`,
      [orgId, Buffer.alloc(31)],
    );
    await raw.query(
      `INSERT INTO api_keys (id, organization_id, secret_hash) VALUES ('abcdefghjkmn', $1, $2)`,
      [orgId, HASH],
    );
    // Usage counts are positive and unique per day, key and bucket.
    await reject(
      `INSERT INTO usage_daily (day, organization_id, key_id, bucket, count)
       VALUES ('2026-11-13', $1, 'abcdefghjkmn', 'inspect', 0)`,
      [orgId],
    );
    await raw.query(
      `INSERT INTO usage_daily (day, organization_id, key_id, bucket, count)
       VALUES ('2026-11-13', $1, 'abcdefghjkmn', 'inspect', 1)`,
      [orgId],
    );
    await reject(
      `INSERT INTO usage_daily (day, organization_id, key_id, bucket, count)
       VALUES ('2026-11-13', $1, 'abcdefghjkmn', 'inspect', 1)`,
      [orgId],
    );
  });

  it('enforces the batch rules of 005 data-model.md', async () => {
    const org = await raw.query<{ id: string }>(
      `INSERT INTO organizations (name, plan_id) VALUES ('Batches', 'organization') RETURNING id`,
    );
    const orgId = org.rows[0]?.id;
    await raw.query(
      `INSERT INTO api_keys (id, organization_id, secret_hash) VALUES ('bcdefghjkmnp', $1, $2)`,
      [orgId, HASH],
    );
    const reject = (text: string, values: unknown[] = []) =>
      expect(raw.query(text, values)).rejects.toThrow();
    const batch = (columns: string, values: string) =>
      `INSERT INTO batches (organization_id, key_id, tool, item_count, expires_at${columns})
       VALUES ($1, 'bcdefghjkmnp', 'clean', 2, now() + interval '48 hours'${values}) RETURNING id`;

    await reject(batch('', '').replace("'clean'", "'nope'"), [orgId]);
    await reject(batch(', status', ", 'paused'"), [orgId]);
    await reject(batch('', '').replace("'clean', 2,", "'clean', 0,"), [orgId]);
    await reject(batch(', done_count, error_count', ', 2, 1'), [orgId]);
    await reject(batch(', finished_at', ', now()'), [orgId]);
    await reject(batch(', status', ", 'completed'"), [orgId]);
    const created = await raw.query<{ id: string }>(batch('', ''), [orgId]);
    const batchId = created.rows[0]?.id;
    // Same guard as history_entries: the CHECK must hold every tool of the registry (010/T113).
    for (const tool of STORABLE_TOOL_IDS)
      await raw.query(batch('', '').replace("'clean'", `'${tool}'`), [orgId]);
    // Removed again: the `down` of 0006 narrows the CHECK back to ten tools and PostgreSQL
    // refuses it while a `reputation` row exists, which the rollback tests below exercise.
    await raw.query(`DELETE FROM batches WHERE tool = 'reputation'`);

    const item = `INSERT INTO batch_items (batch_id, position, input, status, attempt, lease_until)
                  VALUES ($1, $2, '{}', $3, $4, $5)`;
    await reject(item, [batchId, -1, 'pending', 0, null]);
    await reject(item, [batchId, 0, 'waiting', 0, null]);
    await reject(item, [batchId, 0, 'pending', 4, null]);
    await reject(item, [batchId, 0, 'running', 1, null]);
    await reject(item, [batchId, 0, 'pending', 0, new Date()]);
    await raw.query(item, [batchId, 0, 'pending', 0, null]);
    await reject(item, [batchId, 0, 'pending', 0, null]);
    await raw.query(item, [batchId, 1, 'running', 1, new Date()]);
    await reject(`UPDATE batch_items SET status = 'done' WHERE position = 0`);

    // Deleting a batch deletes its items: no URL outlives its batch.
    await raw.query(`DELETE FROM batches WHERE id = $1`, [batchId]);
    const left = await raw.query(`SELECT 1 FROM batch_items WHERE batch_id = $1`, [batchId]);
    expect(left.rowCount).toBe(0);
  });

  it('keeps the only personal datum in accounts.email and, for 15 minutes, in the challenges (006, FR-050)', () => {
    const personal = (columns: Record<string, string>) =>
      Object.keys(columns).filter((name) => /email|phone|contact|name|password/.test(name));
    expect(personal(ACCOUNTS)).toEqual(['email']);
    expect(personal(SIGN_IN_CHALLENGES)).toEqual(['email']);
    expect(personal(ACCOUNT_SESSIONS)).toEqual([]);
    // No passwords at all, and secrets only as hashes (006, FR-002).
    for (const columns of [ACCOUNTS, ACCOUNT_SESSIONS, SIGN_IN_CHALLENGES])
      for (const name of Object.keys(columns))
        expect(name).not.toMatch(/^secret$|^code$|^token$|password/);
  });

  it('enforces the account rules of 006 data-model.md', async () => {
    const reject = (text: string, values: unknown[] = []) =>
      expect(raw.query(text, values)).rejects.toThrow();
    const org = async (name: string) =>
      (
        await raw.query<{ id: string }>(
          `INSERT INTO organizations (name, plan_id) VALUES ($1, 'trial') RETURNING id`,
          [name],
        )
      ).rows[0]?.id;
    const first = await org('cuenta-aaaaaaaa');
    const second = await org('cuenta-bbbbbbbb');
    const account = `INSERT INTO accounts (email, organization_id) VALUES ($1, $2) RETURNING id`;
    await reject(account, ['ab', first]);
    await reject(account, [`${'a'.repeat(250)}@x.es`, first]);
    const created = await raw.query<{ id: string }>(account, ['ana@example.com', first]);
    const accountId = created.rows[0]?.id;
    // One account per address and one per organization (FR-010).
    await reject(account, ['ana@example.com', second]);
    await reject(account, ['otra@example.com', first]);

    const session = `INSERT INTO account_sessions (id, account_id, secret_hash) VALUES ($1, $2, $3)`;
    await reject(session, ['short', accountId, HASH]);
    await reject(session, ['abcdefghjkmn', accountId, Buffer.alloc(31)]);
    await raw.query(session, ['abcdefghjkmn', accountId, HASH]);

    const challenge = `INSERT INTO sign_in_challenges
      (purpose, email, account_id, code_hash, link_hash, failed_attempts, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, now() + interval '15 minutes')`;
    await reject(challenge, ['reset', 'ana@example.com', null, HASH, HASH, 0]);
    await reject(challenge, ['sign-in', 'ana@example.com', null, Buffer.alloc(31), HASH, 0]);
    await reject(challenge, ['sign-in', 'ana@example.com', null, HASH, null, 0]);
    await reject(challenge, ['sign-in', 'ana@example.com', accountId, HASH, HASH, 0]);
    await reject(challenge, ['email-change', 'nueva@example.com', null, HASH, null, 0]);
    await reject(challenge, ['email-change', 'nueva@example.com', accountId, HASH, HASH, 0]);
    await reject(challenge, ['sign-in', 'ana@example.com', null, HASH, HASH, 6]);
    await raw.query(challenge, ['sign-in', 'ana@example.com', null, HASH, HASH, 0]);
    await raw.query(challenge, ['email-change', 'nueva@example.com', accountId, HASH, null, 5]);

    // Deleting the account deletes its sessions and its challenges (FR-040).
    await raw.query('DELETE FROM accounts WHERE id = $1', [accountId]);
    const sessions = await raw.query('SELECT 1 FROM account_sessions WHERE account_id = $1', [
      accountId,
    ]);
    const changes = await raw.query('SELECT 1 FROM sign_in_challenges WHERE account_id = $1', [
      accountId,
    ]);
    expect([sessions.rowCount, changes.rowCount]).toEqual([0, 0]);
    await raw.query('DELETE FROM sign_in_challenges');
  });

  it('enforces the history rules of 007 data-model.md', async () => {
    const reject = (text: string, values: unknown[] = []) =>
      expect(raw.query(text, values)).rejects.toThrow();
    const org = await raw.query<{ id: string }>(
      `INSERT INTO organizations (name, plan_id) VALUES ('cuenta-hhhhhhhh', 'trial') RETURNING id`,
    );
    const account = await raw.query<{ id: string }>(
      `INSERT INTO accounts (email, organization_id) VALUES ('h@example.com', $1) RETURNING id`,
      [org.rows[0]?.id],
    );
    const accountId = account.rows[0]?.id;
    const entry = `INSERT INTO history_entries
      (id, account_id, tool, domain, primary_url, input, result, size_bytes)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, '{}', '{}', $5)`;
    await reject(entry, [accountId, 'nope', 'example.com', 'https://example.com/', 10]);
    await reject(entry, [accountId, 'clean', 'example.com', 'https://example.com/', 0]);
    await reject(entry, [null, 'clean', 'example.com', 'https://example.com/', 10]);
    await reject(entry, [accountId, 'clean', 'example.com', null, 10]);
    // Every tool of the registry, not a copy of the list: a new tool must be added to the CHECK
    // of this column in a migration, or saving its result to the history fails (010/T113).
    for (const tool of STORABLE_TOOL_IDS)
      await raw.query(entry, [accountId, tool, 'example.com', 'https://example.com/', 10]);
    await raw.query(`DELETE FROM history_entries WHERE tool = 'reputation'`); // see batches above
    await raw.query(entry, [accountId, 'parse', null, 'mailto:x', 10]);
    const saved = await raw.query(`SELECT saved_at FROM history_entries WHERE account_id = $1`, [
      accountId,
    ]);
    expect(saved.rows.every((r: { saved_at: Date | null }) => r.saved_at instanceof Date)).toBe(
      true,
    );
    const indexes = await raw.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'history_entries'`,
    );
    const defs = indexes.rows.map((r) => r.indexdef).join('\n');
    expect(defs).toMatch(/\(account_id, saved_at DESC, id\)/);
    expect(defs).toMatch(/\(account_id, domain\)/);
    expect(defs).toMatch(/\(account_id, tool\)/);

    // Deleting the account deletes its history (FR-022).
    await raw.query('DELETE FROM accounts WHERE id = $1', [accountId]);
    const left = await raw.query('SELECT 1 FROM history_entries WHERE account_id = $1', [
      accountId,
    ]);
    expect(left.rowCount).toBe(0);
  });

  it('keeps one subscription per organization, with known states, deleted with it (009)', async () => {
    const reject = (text: string, values: unknown[] = []) =>
      expect(raw.query(text, values)).rejects.toThrow();
    const org = await raw.query<{ id: string }>(
      `INSERT INTO organizations (name, plan_id) VALUES ('pago-ssssssss', 'trial') RETURNING id`,
    );
    const other = await raw.query<{ id: string }>(
      `INSERT INTO organizations (name, plan_id) VALUES ('pago-tttttttt', 'trial') RETURNING id`,
    );
    const orgId = org.rows[0]?.id;
    const insert = `INSERT INTO subscriptions
      (organization_id, customer_id, subscription_id, status, plan_id, synced_at)
      VALUES ($1, $2, $3, $4, 'organization', now())`;
    await reject(insert, [orgId, 'cus_1', null, 'paid']);
    await raw.query(insert, [orgId, 'cus_1', null, 'none']);
    await reject(insert, [orgId, 'cus_2', null, 'none']);
    await reject(insert, [other.rows[0]?.id, 'cus_1', null, 'none']);
    for (const status of [
      'incomplete',
      'active',
      'trialing',
      'past_due',
      'canceled',
      'unpaid',
      'incomplete_expired',
    ])
      await raw.query('UPDATE subscriptions SET status = $2 WHERE organization_id = $1', [
        orgId,
        status,
      ]);
    const row = await raw.query<{ cancel_at_period_end: boolean }>(
      'SELECT cancel_at_period_end FROM subscriptions WHERE organization_id = $1',
      [orgId],
    );
    expect(row.rows[0]?.cancel_at_period_end).toBe(false);
    const indexes = await raw.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'subscriptions'`,
    );
    expect(indexes.rows.map((r) => r.indexdef).join('\n')).toMatch(/\(status\)/);
    await raw.query('DELETE FROM organizations WHERE id = $1', [orgId]);
    const left = await raw.query('SELECT 1 FROM subscriptions WHERE organization_id = $1', [orgId]);
    expect(left.rowCount).toBe(0);
  });

  it('migrates 0006-reputation-tool down alone: the CHECK goes back to ten tools', async () => {
    await migrateDownOnce(db.kysely);
    expect(await tables()).toContain('subscriptions'); // 0005 is still applied
    const defs = await raw.query<{ def: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE conname IN ('batches_tool_check', 'history_entries_tool_check')`,
    );
    expect(defs.rows).toHaveLength(2);
    for (const row of defs.rows) expect(row.def).not.toContain('reputation');
  });

  it('migrates 0005-billing down alone', async () => {
    await migrateDownOnce(db.kysely);
    expect(await tables()).not.toContain('subscriptions');
    expect(await tables()).toContain('history_entries');
  });

  it('migrates each migration down alone: 0004-history, 0003-accounts, then 0002-batches', async () => {
    await migrateDownOnce(db.kysely);
    expect(await tables()).toEqual([
      'account_sessions',
      'accounts',
      'api_keys',
      'batch_items',
      'batches',
      'organizations',
      'sign_in_challenges',
      'usage_daily',
    ]);
    await migrateDownOnce(db.kysely);
    expect(await tables()).toEqual([
      'api_keys',
      'batch_items',
      'batches',
      'organizations',
      'usage_daily',
    ]);
    await migrateDownOnce(db.kysely);
    expect(await tables()).toEqual(['api_keys', 'organizations', 'usage_daily']);
    await migrateToLatest(db.kysely);
  });

  it('migrates down to an empty schema', async () => {
    await migrateDown(db.kysely);
    expect(await tables()).toEqual([]);
  });
});
