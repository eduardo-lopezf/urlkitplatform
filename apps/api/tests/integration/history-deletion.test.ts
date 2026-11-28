/**
 * Deleting from the history leaves the URL nowhere (007/T031, SC-004), against a real PostgreSQL:
 * one entry, all of them, the account on request and the account by inactivity. And the download
 * reads the history in pages (research R7).
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { clean } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { createAccountService } from '../../src/account/service.ts';
import { deletionDate, runInactivity, warningDate } from '../../src/account/inactivity.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { createPgHistoryStore } from '../../src/db/history-store.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { createPgUsageStore } from '../../src/db/usage-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createHistoryService } from '../../src/history/service.ts';
import { createLimiter } from '../../src/quota/limiter.ts';
import { MemoryStore } from '../../src/quota/store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

const T0 = Date.UTC(2026, 10, 26, 10, 0, 0);
const MARK = 'marca-007';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))(
  'deleting from the history (007, SC-004)',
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
      const now = () => T0;
      const store = createPgAccountStore(db.kysely);
      const keys = createPgKeyStore(db.kysely);
      const usage = createPgUsageStore(db.kysely);
      const mailer = new MemoryMailer();
      const accounts = createAccountService({
        store,
        keys,
        mailer,
        limiter: createLimiter({ store: new MemoryStore(now), now }),
        usage,
        now,
        webOrigin: 'http://localhost:4321',
      });
      const historyStore = createPgHistoryStore(db.kysely);
      const history = createHistoryService({ store: historyStore, keys, now });
      const signIn = async (email: string) => {
        const { challengeId } = await accounts.signIn(email, 'es');
        const code = /\b(\d{6})\b/.exec(mailer.last(email)?.text ?? '')?.[1] ?? '';
        const outcome = await accounts.verify({ challengeId, code });
        if (outcome.kind !== 'session') throw new Error(outcome.kind);
        return (await store.findAccountByEmail(email))!;
      };
      const saveMarked = async (account: Awaited<ReturnType<typeof signIn>>, n: number) => {
        const url = `https://${MARK}.example/${n}?token=secreto-${n}`;
        const input = { url, mode: 'safe' as const, keep: [] };
        const result = clean({ ...input, catalog });
        if (!result.ok) throw new Error('clean');
        const id = randomUUID();
        const outcome = await history.save(account, {
          id,
          tool: 'clean',
          input,
          result: result.value,
        });
        if (outcome.kind !== 'created') throw new Error(outcome.kind);
        return id;
      };
      /** Every text or JSON column of the schema that holds `needle`, as `table.column`. */
      const holders = async (needle: string) => {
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
              [`%${needle}%`],
            );
            if (rowCount) found.push(`${table_name}.${column_name}`);
          }
          return found;
        } finally {
          await raw.end();
        }
      };
      return { store, usage, mailer, accounts, history, historyStore, signIn, saveMarked, holders };
    }

    it('keeps the URL only in history_entries while it is saved', async () => {
      const t = await make();
      const me = await t.signIn('h1@example.com');
      await t.saveMarked(me, 1);
      expect((await t.holders(MARK)).sort()).toEqual([
        'history_entries.domain',
        'history_entries.input',
        'history_entries.primary_url',
        'history_entries.result',
      ]);
    });

    it('one entry: its URL goes, the others stay', async () => {
      const t = await make();
      const me = await t.signIn('h2@example.com');
      const first = await t.saveMarked(me, 1);
      await t.saveMarked(me, 2);
      expect(await t.history.delete(me, first)).toBe(true);
      expect(await t.holders('secreto-1')).toEqual([]);
      expect(await t.holders('secreto-2')).not.toEqual([]);
    });

    it('all of them, the account on request and the account by inactivity', async () => {
      const t = await make();
      const all = await t.signIn('h3@example.com');
      await t.saveMarked(all, 1);
      await t.saveMarked(all, 2);
      expect(await t.history.deleteAll(all, 'delete-all')).toEqual({ kind: 'deleted', deleted: 2 });
      expect(await t.holders(MARK)).toEqual([]);

      const asked = await t.signIn('h4@example.com');
      await t.saveMarked(asked, 3);
      expect(await t.accounts.delete(asked, 'h4@example.com')).toEqual({ kind: 'deleted' });
      expect(await t.holders(MARK)).toEqual([]);

      const forgotten = await t.signIn('h5@example.com');
      await t.saveMarked(forgotten, 4);
      // The warning first, then the deletion a month later (006, FR-042).
      const sweep = (now: Date) =>
        runInactivity({
          store: t.store,
          usage: t.usage,
          mailer: t.mailer,
          service: t.accounts,
          now,
          webOrigin: 'http://localhost:4321',
        });
      await sweep(warningDate(forgotten.lastActiveAt));
      const outcome = await sweep(deletionDate(forgotten.lastActiveAt));
      // h3, still there with an empty history and as unused, goes too.
      expect(outcome.deleted).toBe(2);
      expect(await t.holders(MARK)).toEqual([]);
    });

    it('downloads in pages: every entry, oldest first, across page boundaries', async () => {
      const t = await make();
      const me = await t.signIn('h6@example.com');
      const ids: string[] = [];
      for (let i = 0; i < 450; i++) {
        const id = randomUUID();
        ids.push(id);
        await t.historyStore.insertWithin(
          {
            id,
            accountId: me.id,
            tool: 'parse',
            domain: 'example.com',
            primaryUrl: 'https://example.com/',
            input: { url: 'https://example.com/' },
            result: { n: i },
            sizeBytes: 40,
            savedAt: new Date(T0 + i * 1000),
          },
          1000,
        );
      }
      const seen: string[] = [];
      for await (const entry of t.historyStore.exportAll(me.id, 200)) seen.push(entry.id);
      expect(seen).toEqual(ids);
    });
  },
);
