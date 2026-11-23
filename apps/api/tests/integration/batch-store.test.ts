/**
 * The PostgreSQL BatchStore (005/T016, research R1, R5): the same behaviour as MemoryBatchStore,
 * plus what only a real database can show — two workers at once never get the same item, and a
 * lease that expires hands the item out again. Runs only with DATABASE_URL; each test gets an
 * empty, migrated database.
 */
import pg from 'pg';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgBatchStore } from '../../src/db/batch-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { batchStoreBehaviour, type BatchFixture } from '../batch-store-behaviour.ts';
import { skipUnless } from '../requires.ts';

const T0 = new Date('2026-11-17T10:00:00Z');

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))('PostgreSQL BatchStore', () => {
  const open: Array<{ database: TestDatabase; db: Db }> = [];

  async function make() {
    const database = await freshDatabase();
    const db = createDb(database.url);
    await migrateToLatest(db.kysely);
    open.push({ database, db });
    const keys = createPgKeyStore(db.kysely);
    const party = async (name: string) => {
      const org = await keys.createOrganization({ name, planId: 'organization' });
      const key = generateKey();
      await keys.createKey(org.id, key.id, hashSecret(key.secret));
      return { org: org.id, key: key.id };
    };
    const fixture: BatchFixture & { db: Db; database: TestDatabase } = {
      db,
      database,
      store: createPgBatchStore(db.kysely),
      a: await party('A'),
      b: await party('B'),
      deactivate: (org) => keys.setStatus(org, 'inactive'),
    };
    return fixture;
  }

  const close = async () => {
    for (const { db, database } of open.splice(0)) {
      await db.close();
      await database.drop();
    }
  };
  afterEach(close);
  afterAll(close);

  batchStoreBehaviour(make);

  it('never hands the same item to two workers claiming at the same time', async () => {
    const f = await make();
    const items = Array.from({ length: 40 }, (_, i) => ({
      input: { url: `https://s${i}.example/` },
    }));
    await f.store.create({
      organizationId: f.a.org,
      keyId: f.a.key,
      tool: 'parse',
      options: {},
      items,
      now: T0,
    });
    // Two connections pools, as two worker processes would have.
    const other = createDb(f.database.url);
    const second = createPgBatchStore(other.kysely);
    try {
      const rounds = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          (i % 2 ? second : f.store).claim({ now: T0, limit: 4 }),
        ),
      );
      const positions = rounds.flat().map((c) => c.position);
      // Whatever the interleaving, then drain what is left: every item exactly once.
      for (;;) {
        const more = await second.claim({ now: T0, limit: 4 });
        if (more.length === 0) break;
        positions.push(...more.map((c) => c.position));
      }
      expect(positions.sort((x, y) => x - y)).toEqual(Array.from({ length: 40 }, (_, i) => i));
    } finally {
      await other.close();
    }
  });

  it('cancels and deletes safely while a worker holds a lease', async () => {
    const f = await make();
    const items = [
      { input: { url: 'https://a.example/' } },
      { input: { url: 'https://b.example/' } },
    ];
    const batch = await f.store.create({
      organizationId: f.a.org,
      keyId: f.a.key,
      tool: 'parse',
      options: {},
      items,
      now: T0,
    });
    if (batch === 'too-many-active') throw new Error('unexpected');
    const [held] = await f.store.claim({ now: T0, limit: 1 });
    await f.store.cancel(f.a.org, batch.id, T0);
    expect(await f.store.complete(held!, { kind: 'done', result: { ok: true } }, T0)).toBe(true);
    expect(await f.store.delete(f.a.org, batch.id)).toBe(true);
    const raw = new pg.Client({ connectionString: f.database.url });
    await raw.connect();
    try {
      const left = await raw.query('SELECT count(*)::int AS n FROM batch_items');
      expect(left.rows[0]?.n).toBe(0);
    } finally {
      await raw.end();
    }
  });
});

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL batch retention (005/T032)',
  () => {
    it('leaves no row of an expired or deleted batch in batch_items (SC-005)', async () => {
      const database = await freshDatabase();
      const db = createDb(database.url);
      try {
        await migrateToLatest(db.kysely);
        const keys = createPgKeyStore(db.kysely);
        const org = await keys.createOrganization({ name: 'R', planId: 'organization' });
        const key = generateKey();
        await keys.createKey(org.id, key.id, hashSecret(key.secret));
        const store = createPgBatchStore(db.kysely);
        const items = [{ input: { url: 'https://secret.example/path?q=1' } }];
        const make = () =>
          store.create({
            organizationId: org.id,
            keyId: key.id,
            tool: 'parse',
            options: {},
            items,
            now: T0,
          });
        const kept = await make();
        const removed = await make();
        if (kept === 'too-many-active' || removed === 'too-many-active')
          throw new Error('unexpected');
        await store.delete(org.id, removed.id);
        const { runRetention } = await import('../../src/batch/retention.ts');
        await runRetention(store, new Date(T0.getTime() + 48 * 3600 * 1000));
        const raw = new pg.Client({ connectionString: database.url });
        await raw.connect();
        try {
          const rows = await raw.query('SELECT count(*)::int AS n FROM batch_items');
          const batches = await raw.query('SELECT count(*)::int AS n FROM batches');
          expect([rows.rows[0]?.n, batches.rows[0]?.n]).toEqual([0, 0]);
        } finally {
          await raw.end();
        }
      } finally {
        await db.close();
        await database.drop();
      }
    });
  },
);

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL, a worker that dies and two creations at once (005/T040, T041)',
  () => {
    async function withDb<T>(run: (ctx: { db: Db; org: string; key: string }) => Promise<T>) {
      const database = await freshDatabase();
      const db = createDb(database.url);
      try {
        await migrateToLatest(db.kysely);
        const keys = createPgKeyStore(db.kysely);
        const org = await keys.createOrganization({ name: 'W', planId: 'organization' });
        const key = generateKey();
        await keys.createKey(org.id, key.id, hashSecret(key.secret));
        return await run({ db, org: org.id, key: key.id });
      } finally {
        await db.close();
        await database.drop();
      }
    }

    it('finishes every item exactly once after a worker dies halfway (SC-004)', async () => {
      await withDb(async ({ db, org, key }) => {
        const { createWorker } = await import('../../src/batch/worker.ts');
        const { createLogger } = await import('../../src/privacy/logger.ts');
        const { testApp } = await import('../helpers.ts');
        const { LEASE_MS } = await import('../../src/batch/store.ts');
        const store = createPgBatchStore(db.kysely);
        const items = Array.from({ length: 300 }, (_, i) => ({
          input: { url: `https://s${i}.example/` },
        }));
        const batch = await store.create({
          organizationId: org,
          keyId: key,
          tool: 'parse',
          options: {},
          items,
          now: T0,
        });
        if (batch === 'too-many-active') throw new Error('unexpected');
        // The dying worker: it finishes some items and holds the leases of others, then vanishes.
        const held = [
          ...(await store.claim({ now: T0, limit: 4 })),
          ...(await store.claim({ now: T0, limit: 4 })),
        ];
        for (const item of held.slice(0, 3))
          await store.complete(item, { kind: 'done', result: { early: true } }, T0);
        // A new worker, once the leases have expired.
        const later = T0.getTime() + LEASE_MS + 1;
        const { deps } = testApp();
        await createWorker({
          store,
          tools: deps,
          usage: { record: () => undefined },
          logger: createLogger(() => undefined),
          now: () => later,
        }).drain();
        // The dead worker's late writes change nothing.
        for (const item of held.slice(3))
          expect(await store.complete(item, { kind: 'done', result: { late: true } }, T0)).toBe(
            false,
          );
        expect(await store.get(org, batch.id)).toMatchObject({
          status: 'completed',
          doneCount: 300,
          errorCount: 0,
        });
        const rows = await store.items(org, batch.id, 0, 300);
        expect(rows?.map((r) => r.position)).toEqual(Array.from({ length: 300 }, (_, i) => i));
        expect(rows?.every((r) => r.status === 'done')).toBe(true);
        expect(rows?.filter((r) => (r.result as { late?: boolean }).late)).toEqual([]);
      });
    });

    it('creates exactly one batch from two creations at once when only one fits (research R7)', async () => {
      await withDb(async ({ db, org, key }) => {
        const store = createPgBatchStore(db.kysely);
        const create = () =>
          store.create({
            organizationId: org,
            keyId: key,
            tool: 'parse',
            options: {},
            items: [{ input: { url: 'https://a.example/' } }],
            now: T0,
            maxActive: 1,
          });
        const outcomes = await Promise.all([create(), create(), create()]);
        expect(outcomes.filter((o) => o === 'too-many-active')).toHaveLength(2);
        expect(await store.list(org, { limit: 10 })).toHaveLength(1);
      });
    });
  },
);

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL, deleting while the worker writes (005/T053)',
  () => {
    it('deletes a batch while an outcome is being written, without a deadlock', async () => {
      const database = await freshDatabase();
      const db = createDb(database.url);
      const writer = new pg.Client({ connectionString: database.url });
      try {
        await migrateToLatest(db.kysely);
        await writer.connect();
        const keys = createPgKeyStore(db.kysely);
        const org = await keys.createOrganization({ name: 'D', planId: 'organization' });
        const key = generateKey();
        await keys.createKey(org.id, key.id, hashSecret(key.secret));
        const store = createPgBatchStore(db.kysely);
        const items = [
          { input: { url: 'https://a.example/' } },
          { input: { url: 'https://b.example/' } },
        ];
        const batch = await store.create({
          organizationId: org.id,
          keyId: key.id,
          tool: 'parse',
          options: {},
          items,
          now: T0,
        });
        if (batch === 'too-many-active') throw new Error('unexpected');
        await store.claim({ now: T0, limit: 2 });
        // What complete() does, in its order: the item first, then the batch counts.
        await writer.query('BEGIN');
        await writer.query(
          `UPDATE batch_items SET status = 'done', result = '{}', lease_until = NULL, finished_at = now()
         WHERE batch_id = $1 AND position = 0`,
          [batch.id],
        );
        const deleting = store.delete(org.id, batch.id);
        await new Promise((resolve) => setTimeout(resolve, 200)); // the delete is now waiting
        await writer.query('UPDATE batches SET done_count = done_count + 1 WHERE id = $1', [
          batch.id,
        ]);
        await writer.query('COMMIT');
        expect(await deleting).toBe(true);
        expect(await store.get(org.id, batch.id)).toBeNull();
      } finally {
        await writer.end();
        await db.close();
        await database.drop();
      }
    });
  },
);
