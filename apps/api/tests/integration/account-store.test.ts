/**
 * The PostgreSQL AccountStore has the same behaviour as MemoryAccountStore (006/T017). Runs only with
 * DATABASE_URL; each test gets an empty, migrated database.
 */
import { afterAll, afterEach, describe } from 'vitest';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { accountStoreBehaviour } from '../account-store-behaviour.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL AccountStore',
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

    accountStoreBehaviour(async () => {
      const database = await freshDatabase();
      const db = createDb(database.url);
      await migrateToLatest(db.kysely);
      open.push({ database, db });
      const keys = createPgKeyStore(db.kysely);
      return {
        store: createPgAccountStore(db.kysely),
        organization: async (name) => (await keys.createOrganization({ name, planId: 'trial' })).id,
      };
    });
  },
);
