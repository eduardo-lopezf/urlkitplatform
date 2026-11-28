/**
 * The PostgreSQL HistoryStore has the same behaviour as MemoryHistoryStore (007/T012), and keeps
 * the maximum with concurrent saves. Runs only with DATABASE_URL; each test gets an empty, migrated
 * database.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgHistoryStore } from '../../src/db/history-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import type { HistoryEntry } from '../../src/history/store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { historyStoreBehaviour, type HistoryFixture } from '../history-store-behaviour.ts';
import { skipUnless } from '../requires.ts';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL HistoryStore',
  () => {
    const open: Array<{ database: TestDatabase; db: Db }> = [];
    const close = async () => {
      for (const { db, database } of open.splice(0)) {
        await db.close();
        await database.drop();
      }
    };
    afterEach(close);
    afterAll(close);

    async function setup(): Promise<HistoryFixture> {
      const database = await freshDatabase();
      const db = createDb(database.url);
      await migrateToLatest(db.kysely);
      open.push({ database, db });
      const keys = createPgKeyStore(db.kysely);
      const accounts = createPgAccountStore(db.kysely);
      return {
        store: createPgHistoryStore(db.kysely),
        account: async () => {
          const name = `cuenta-${randomUUID().slice(0, 8)}`;
          const org = await keys.createOrganization({ name, planId: 'trial' });
          const account = await accounts.createAccount({
            email: `${name}@example.com`,
            organizationId: org.id,
            now: new Date(),
          });
          return account.id;
        },
      };
    }

    historyStoreBehaviour(setup);

    it('lets only one of two concurrent saves take the last free slot (research R5)', async () => {
      const { store, account } = await setup();
      const owner = await account();
      const entry = (): HistoryEntry => ({
        id: randomUUID(),
        accountId: owner,
        tool: 'parse',
        domain: 'example.com',
        primaryUrl: 'https://example.com/',
        input: { url: 'https://example.com/' },
        result: { href: 'https://example.com/' },
        sizeBytes: 60,
        savedAt: new Date(),
      });
      await store.insertWithin(entry(), 3);
      await store.insertWithin(entry(), 3);
      const outcomes = await Promise.all(
        Array.from({ length: 6 }, () => store.insertWithin(entry(), 3)),
      );
      expect(outcomes.filter((o) => o.kind === 'created')).toHaveLength(1);
      expect(outcomes.filter((o) => o.kind === 'full')).toHaveLength(5);
      expect(await store.count(owner)).toBe(3);
    });
  },
);
