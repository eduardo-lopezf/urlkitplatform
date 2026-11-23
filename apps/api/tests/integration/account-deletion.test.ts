/**
 * Deleting an account leaves its address nowhere (006/T044, SC-007), on request and by inactivity,
 * against a real PostgreSQL. Its organization stays, inactive, with its usage counts.
 */
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { createAccountService } from '../../src/account/service.ts';
import { runInactivity, warningDate, deletionDate } from '../../src/account/inactivity.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { createPgBatchStore } from '../../src/db/batch-store.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { createPgUsageStore } from '../../src/db/usage-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createLimiter } from '../../src/quota/limiter.ts';
import { MemoryStore } from '../../src/quota/store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

const T0 = Date.UTC(2026, 10, 19, 10, 0, 0);

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'deleting an account (006, SC-007)',
  () => {
    const open: Array<{ database: TestDatabase; db: Db }> = [];
    afterEach(async () => {
      for (const { db, database } of open.splice(0)) {
        await db.close();
        await database.drop();
      }
    });

    async function make() {
      const database = await freshDatabase();
      const db = createDb(database.url);
      await migrateToLatest(db.kysely);
      open.push({ database, db });
      let now = T0;
      const store = createPgAccountStore(db.kysely);
      const keys = createPgKeyStore(db.kysely);
      const usage = createPgUsageStore(db.kysely);
      const mailer = new MemoryMailer();
      const service = createAccountService({
        store,
        keys,
        mailer,
        limiter: createLimiter({ store: new MemoryStore(() => now), now: () => now }),
        usage,
        now: () => now,
        webOrigin: 'http://localhost:4321',
      });
      const signIn = async (email: string) => {
        const { challengeId } = await service.signIn(email, 'es');
        const code = /\b(\d{6})\b/.exec(mailer.last(email)?.text ?? '')?.[1] ?? '';
        const outcome = await service.verify({ challengeId, code });
        if (outcome.kind !== 'session') throw new Error(outcome.kind);
        return (await store.findAccountByEmail(email))!;
      };
      /** Every text column of the schema that holds the address, as `table.column`. */
      const holders = async (email: string) => {
        const raw = new pg.Client({ connectionString: database.url });
        await raw.connect();
        try {
          const { rows: columns } = await raw.query<{ table_name: string; column_name: string }>(
            `SELECT table_name, column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND data_type IN ('text', 'json', 'jsonb')`,
          );
          const found: string[] = [];
          for (const { table_name, column_name } of columns) {
            const { rowCount } = await raw.query(
              `SELECT 1 FROM "${table_name}" WHERE "${column_name}"::text ILIKE $1 LIMIT 1`,
              [`%${email}%`],
            );
            if (rowCount) found.push(`${table_name}.${column_name}`);
          }
          return found;
        } finally {
          await raw.end();
        }
      };
      return {
        db,
        store,
        keys,
        usage,
        mailer,
        service,
        signIn,
        holders,
        set: (ms: number) => (now = ms),
      };
    }

    it('on request: the address goes, the organization stays inactive with its counts', async () => {
      const t = await make();
      const me = await t.signIn('borrar@example.com');
      const created = await t.service.createKey(me);
      if (created.kind !== 'created') throw new Error(created.kind);
      await t.usage.add('2026-11-19', me.organizationId, created.key.id, 'local');
      // A batch of the organization, still queued.
      await createPgBatchStore(t.db.kysely).create({
        organizationId: me.organizationId,
        keyId: created.key.id,
        tool: 'parse',
        options: {},
        items: [{ input: { url: 'https://a.example/' } }],
        now: new Date(T0),
      });
      await t.service.changeEmail(me, 'pendiente@example.com', 'es');
      expect(await t.holders('borrar@example.com')).toEqual(['accounts.email']);
      expect(await t.service.delete(me, 'borrar@example.com')).toEqual({ kind: 'deleted' });
      expect(await t.holders('borrar@example.com')).toEqual([]);
      expect(await t.holders('pendiente@example.com')).toEqual([]);
      expect((await t.keys.findOrganization(me.organizationId))?.status).toBe('inactive');
      expect(
        await createKeyVerifier({ store: t.keys }).verify(`Bearer ${created.key.key}`),
      ).toEqual({ kind: 'invalid' });
      expect(await createPgBatchStore(t.db.kysely).cancelOrphaned(new Date(T0))).toBe(1);
      expect(await t.usage.read(me.organizationId)).toHaveLength(1);
    });

    it('by inactivity: the same, 24 months after the last use', async () => {
      const t = await make();
      const me = await t.signIn('olvidada@example.com');
      const run = (now: Date) =>
        runInactivity({
          store: t.store,
          usage: t.usage,
          mailer: t.mailer,
          service: t.service,
          now,
          webOrigin: 'http://localhost:4321',
        });
      expect(await run(warningDate(me.lastActiveAt))).toEqual({ warned: 1, deleted: 0 });
      expect(await run(deletionDate(me.lastActiveAt))).toEqual({ warned: 0, deleted: 1 });
      expect(await t.holders('olvidada@example.com')).toEqual([]);
    });
  },
);
