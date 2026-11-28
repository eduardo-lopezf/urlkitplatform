/**
 * A report leaves no copy anywhere (008/T017, T026; SC-004, research R8), against a real PostgreSQL
 * and a real Valkey: the rows of every table are the same before and after generating reports, and
 * the only Valkey keys that change are the limiter's counters. The history and the batch, its
 * `expires_at` included, do not change.
 */
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgBatchStore } from '../../src/db/batch-store.ts';
import { createPgHistoryStore } from '../../src/db/history-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createLimiter } from '../../src/quota/limiter.ts';
import { RedisStore } from '../../src/quota/store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { historySetup, TOOLS } from '../contract/history-harness.ts';
import { skipUnless } from '../requires.ts';

const REDIS_URL = process.env.REDIS_URL;

describe.skipIf(
  skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL') || skipUnless(Boolean(REDIS_URL), 'REDIS_URL'),
)('reports leave no copy (008, SC-004)', () => {
  let redis: Redis;
  const open: Array<{ database: TestDatabase; db: Db }> = [];
  beforeAll(async () => {
    redis = new Redis(REDIS_URL ?? '', { maxRetriesPerRequest: 2, lazyConnect: true });
    await redis.connect();
  });
  afterEach(async () => {
    for (const { db, database } of open.splice(0)) {
      await db.close();
      await database.drop();
    }
  });
  afterAll(() => redis.disconnect());

  async function make() {
    const database = await freshDatabase();
    const db = createDb(database.url);
    await migrateToLatest(db.kysely);
    open.push({ database, db });
    const keyStore = createPgKeyStore(db.kysely);
    const batchStore = createPgBatchStore(db.kysely);
    const t = await historySetup({
      keyStore,
      accountStore: createPgAccountStore(db.kysely),
      historyStore: createPgHistoryStore(db.kysely),
      batchStore,
    });
    // The limiter on the real Valkey, with the harness's clock.
    const limiter = createLimiter({ store: new RedisStore(redis), now: t.clock.now });
    const { testApp } = await import('../helpers.ts');
    const keyVerifier = createKeyVerifier({ store: keyStore, now: t.clock.now });
    const app = testApp({ ...t.deps, limiter, keyVerifier }).app;
    return { t, db, app, keyStore, batchStore };
  }

  /** Every row of every table of the schema, as text, in a stable order. */
  async function snapshot(db: Db) {
    const tables = await sql<{ name: string }>`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`.execute(
      db.kysely,
    );
    const out: Record<string, string[]> = {};
    for (const { name } of tables.rows) {
      const rows = await sql<{ r: string }>`SELECT t::text AS r FROM ${sql.table(name)} t`.execute(
        db.kysely,
      );
      out[name] = rows.rows.map((x) => x.r).sort();
    }
    return out;
  }
  async function valkey() {
    const keys = (await redis.keys('*')).sort();
    const values = keys.length ? await redis.mget(...keys) : [];
    return new Map(keys.map((k, i) => [k, values[i]]));
  }
  /** The keys that changed or appeared must all be limiter counters. */
  function onlyCounters(
    before: Map<string, string | null | undefined>,
    after: Map<string, string | null | undefined>,
  ) {
    const changed = [...after].filter(([k, v]) => before.get(k) !== v).map(([k]) => k);
    expect(changed.length).toBeGreaterThan(0);
    for (const key of changed) expect(key, key).toMatch(/^quota:(reports|account|batches):/);
    for (const key of before.keys()) if (!after.has(key)) expect(key).toMatch(/^quota:/);
  }

  it('the history report, in both formats, writes nothing but counters', async () => {
    const { t, db, app } = await make();
    for (const tool of TOOLS) await t.save(await t.entry(tool));
    const tablesBefore = await snapshot(db);
    const keysBefore = await valkey();
    for (const format of ['html', 'csv'])
      for (const q of ['', '&tool=security', '&domain=example.com']) {
        const res = await app.request(`/v1/account/history/report?format=${format}&lang=es${q}`, {
          headers: t.auth,
        });
        expect(res.status).toBe(200);
        await res.arrayBuffer();
      }
    expect(await snapshot(db)).toEqual(tablesBefore);
    onlyCounters(keysBefore, await valkey());
  });

  it('the batch report writes nothing but counters and keeps expires_at', async () => {
    const { t, db, app, keyStore, batchStore } = await make();
    const org = await keyStore.createOrganization({
      name: `o-${randomUUID().slice(0, 8)}`,
      planId: 'organization',
    });
    const key = generateKey();
    await keyStore.createKey(org.id, key.id, hashSecret(key.secret));
    const batch = await batchStore.create({
      organizationId: org.id,
      keyId: key.id,
      tool: 'clean',
      options: {},
      items: [
        { input: { url: 'https://marca-008.example/a?utm_source=x', mode: 'safe', keep: [] } },
        { input: null, error: { code: 'request.invalid', message: { code: 'request.invalid' } } },
      ],
      now: new Date(t.clock.now()),
    });
    if (batch === 'too-many-active') throw new Error('batch');
    await batchStore.cancel(org.id, batch.id, new Date(t.clock.now()));
    const tablesBefore = await snapshot(db);
    const keysBefore = await valkey();
    for (const format of ['html', 'csv']) {
      const res = await app.request(`/v1/batches/${batch.id}/report?format=${format}`, {
        headers: { authorization: `Bearer ${key.key}` },
      });
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }
    expect(await snapshot(db)).toEqual(tablesBefore);
    onlyCounters(keysBefore, await valkey());
  });
});
