/**
 * The PostgreSQL SubscriptionStore has the same behaviour as MemorySubscriptionStore (009/T005).
 * Runs only with DATABASE_URL; each test gets an empty, migrated database.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe } from 'vitest';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createPgSubscriptionStore } from '../../src/db/subscription-store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';
import { subscriptionStoreBehaviour } from '../subscription-store-behaviour.ts';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'PostgreSQL SubscriptionStore',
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

    subscriptionStoreBehaviour(async () => {
      const database = await freshDatabase();
      const db = createDb(database.url);
      await migrateToLatest(db.kysely);
      open.push({ database, db });
      const keys = createPgKeyStore(db.kysely);
      return {
        store: createPgSubscriptionStore(db.kysely),
        organization: async () =>
          (
            await keys.createOrganization({
              name: `o-${randomUUID().slice(0, 8)}`,
              planId: 'trial',
            })
          ).id,
      };
    });
  },
);
