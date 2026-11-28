/**
 * Going back to the trial plan above its limits loses nothing (009/T025, FR-023, SC-005, research
 * R10), against a real PostgreSQL: 20 active keys and 1 500 history entries, then the subscription
 * ends. Every key still works and nothing is deleted; creating keys and saving entries is refused.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';
import { clean } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { createAccountService } from '../../src/account/service.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { MemoryBillingProvider } from '../../src/billing/provider.ts';
import { createBillingService } from '../../src/billing/service.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgHistoryStore } from '../../src/db/history-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createPgSubscriptionStore } from '../../src/db/subscription-store.ts';
import { createHistoryService } from '../../src/history/service.ts';
import { createLimiter } from '../../src/quota/limiter.ts';
import { MemoryStore } from '../../src/quota/store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'going back to trial above its limits (009, SC-005)',
  () => {
    const open: Array<{ database: TestDatabase; db: Db }> = [];
    afterEach(async () => {
      for (const { db, database } of open.splice(0)) {
        await db.close();
        await database.drop();
      }
    });

    it('keeps every key and entry, and refuses only new ones', async () => {
      const database = await freshDatabase();
      const db = createDb(database.url);
      await migrateToLatest(db.kysely);
      open.push({ database, db });
      const now = () => Date.now();
      const keys = createPgKeyStore(db.kysely);
      const accountStore = createPgAccountStore(db.kysely);
      const historyStore = createPgHistoryStore(db.kysely);
      const provider = new MemoryBillingProvider(now);
      const billing = createBillingService({
        store: createPgSubscriptionStore(db.kysely),
        provider,
        keys,
        now,
        webOrigin: 'http://localhost:4321',
        logger: { info() {}, warn() {}, error() {} },
      });
      const accounts = createAccountService({
        store: accountStore,
        keys,
        mailer: new MemoryMailer(),
        limiter: createLimiter({ store: new MemoryStore(now), now }),
        usage: null,
        now,
        webOrigin: 'http://localhost:4321',
        billing,
      });
      const history = createHistoryService({ store: historyStore, keys, now });
      const org = await keys.createOrganization({ name: 'baja', planId: 'trial' });
      const account = await accountStore.createAccount({
        email: 'baja@example.com',
        organizationId: org.id,
        now: new Date(),
      });

      // Pays, and on the paid plan gets 20 keys and 1 500 entries.
      await billing.checkout(account, 'es');
      const sub = provider.completeCheckout([...provider.sessions.keys()][0] ?? '');
      await billing.syncOrganization(org.id);
      expect((await keys.findOrganization(org.id))?.planId).toBe('organization');
      const issued: string[] = [];
      for (let i = 0; i < 20; i++) {
        const k = generateKey();
        await keys.createKey(org.id, k.id, hashSecret(k.secret));
        issued.push(k.key);
      }
      const url = 'https://www.example.com/a?utm_source=x';
      const input = { url, mode: 'safe' as const, keep: [] };
      const result = clean({ ...input, catalog });
      if (!result.ok) throw new Error('clean');
      const saved = await history.save(account, {
        id: randomUUID(),
        tool: 'clean',
        input,
        result: result.value,
      });
      if (saved.kind !== 'created') throw new Error(saved.kind);
      // 1 499 copies in one statement: one by one is too slow under the load of the whole suite.
      await sql`INSERT INTO history_entries
          (id, account_id, tool, domain, primary_url, input, result, size_bytes, saved_at)
        SELECT gen_random_uuid(), account_id, tool, domain, primary_url, input, result, size_bytes, saved_at
        FROM history_entries, generate_series(1, 1499)
        WHERE id = ${saved.summary.id}`.execute(db.kysely);

      // The subscription ends: back to trial (5 keys, 1 000 entries).
      provider.setSubscription(sub, { status: 'canceled' });
      await billing.syncOrganization(org.id);
      expect((await keys.findOrganization(org.id))?.planId).toBe('trial');

      // Nothing was revoked or deleted, and every key still authenticates.
      expect((await keys.listKeys(org.id)).filter((k) => !k.revokedAt)).toHaveLength(20);
      expect(await historyStore.count(account.id)).toBe(1500);
      const verifier = createKeyVerifier({ store: keys, now });
      for (const key of issued) {
        const v = await verifier.verify(`Bearer ${key}`);
        expect(v).toMatchObject({ kind: 'valid', planId: 'trial' });
      }
      // Only new ones are refused, with the codes the 006 and the 007 already have.
      expect(await accounts.createKey(account)).toEqual({ kind: 'key-limit' });
      const more = await history.save(account, {
        id: randomUUID(),
        tool: 'clean',
        input,
        result: result.value,
      });
      expect(more).toEqual({ kind: 'full', max: 1000 });
    });
  },
);
