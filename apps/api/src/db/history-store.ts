/**
 * PostgreSQL HistoryStore (007, data-model.md). Same behaviour as MemoryHistoryStore
 * (tests/history-store-behaviour.ts). `insertWithin()` locks the account row, counts and inserts in
 * one transaction, so two tabs can never pass the maximum together (research R5).
 */
import { sql, type Kysely } from 'kysely';
import type { StorableToolId } from '@urlkit/core';
import type {
  HistoryEntry,
  HistoryFilter,
  HistorySelection,
  HistoryStore,
  HistorySummary,
  InsertOutcome,
} from '../history/store.ts';
import type { Database } from './schema.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUMMARY = ['id', 'tool', 'domain', 'primary_url', 'saved_at'] as const;
const ENTRY = [...SUMMARY, 'account_id', 'input', 'result', 'size_bytes'] as const;

interface SummaryRow {
  id: string;
  tool: string;
  domain: string | null;
  primary_url: string;
  saved_at: Date;
}
interface EntryRow extends SummaryRow {
  account_id: string;
  input: Record<string, unknown>;
  result: Record<string, unknown>;
  size_bytes: number;
}

const summaryOf = (r: SummaryRow): HistorySummary => ({
  id: r.id,
  tool: r.tool as StorableToolId,
  domain: r.domain,
  primaryUrl: r.primary_url,
  savedAt: r.saved_at,
});
const entryOf = (r: EntryRow): HistoryEntry => ({
  ...summaryOf(r),
  accountId: r.account_id,
  input: r.input,
  result: r.result,
  sizeBytes: r.size_bytes,
});

export function createPgHistoryStore(db: Kysely<Database>): HistoryStore {
  const get = async (accountId: string, id: string) => {
    if (!UUID.test(id) || !UUID.test(accountId)) return null;
    const row = await db
      .selectFrom('history_entries')
      .select(ENTRY)
      .where('id', '=', id)
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    return row ? entryOf(row) : null;
  };

  return {
    async insertWithin(entry, max): Promise<InsertOutcome> {
      return db.transaction().execute(async (tx) => {
        // The lock serializes the saves of one account; other accounts are not blocked.
        await tx
          .selectFrom('accounts')
          .select('id')
          .where('id', '=', entry.accountId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        const existing = await tx
          .selectFrom('history_entries')
          .select(ENTRY)
          .where('id', '=', entry.id)
          .executeTakeFirst();
        if (existing)
          return existing.account_id === entry.accountId
            ? { kind: 'exists', entry: entryOf(existing) }
            : { kind: 'conflict' };
        const { n } = await tx
          .selectFrom('history_entries')
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .where('account_id', '=', entry.accountId)
          .executeTakeFirstOrThrow();
        if (Number(n) >= max) return { kind: 'full' };
        await tx
          .insertInto('history_entries')
          .values({
            id: entry.id,
            account_id: entry.accountId,
            tool: entry.tool,
            domain: entry.domain,
            primary_url: entry.primaryUrl,
            input: JSON.stringify(entry.input),
            result: JSON.stringify(entry.result),
            size_bytes: entry.sizeBytes,
            saved_at: entry.savedAt,
          })
          .execute();
        return { kind: 'created', entry };
      });
    },

    get,

    async list(accountId, f: HistoryFilter) {
      if (!UUID.test(accountId)) return { items: [] };
      let q = db
        .selectFrom('history_entries')
        .select(SUMMARY)
        .where('account_id', '=', accountId)
        .orderBy('saved_at', 'desc')
        .orderBy('id', 'desc')
        .limit(f.limit + 1);
      if (f.tool) q = q.where('tool', '=', f.tool);
      if (f.domain) q = q.where('domain', '=', f.domain);
      if (f.from) q = q.where('saved_at', '>=', f.from);
      if (f.before) q = q.where('saved_at', '<', f.before);
      if (f.cursor) {
        const { savedAt, id } = f.cursor;
        q = q.where(sql<boolean>`(saved_at, id) < (${savedAt}, ${id}::uuid)`);
      }
      const rows = await q.execute();
      const page = rows.slice(0, f.limit);
      const last = page.at(-1);
      return {
        items: page.map(summaryOf),
        ...(rows.length > f.limit && last ? { next: { savedAt: last.saved_at, id: last.id } } : {}),
      };
    },

    async count(accountId) {
      if (!UUID.test(accountId)) return 0;
      const { n } = await db
        .selectFrom('history_entries')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('account_id', '=', accountId)
        .executeTakeFirstOrThrow();
      return Number(n);
    },

    async *exportAll(accountId, pageSize = 200) {
      if (!UUID.test(accountId)) return;
      let after: { savedAt: Date; id: string } | undefined;
      for (;;) {
        let q = db
          .selectFrom('history_entries')
          .select(ENTRY)
          .where('account_id', '=', accountId)
          .orderBy('saved_at', 'asc')
          .orderBy('id', 'asc')
          .limit(pageSize);
        if (after) {
          const { savedAt, id } = after;
          q = q.where(sql<boolean>`(saved_at, id) > (${savedAt}, ${id}::uuid)`);
        }
        const rows = await q.execute();
        for (const row of rows) yield entryOf(row);
        const last = rows.at(-1);
        if (rows.length < pageSize || !last) return;
        after = { savedAt: last.saved_at, id: last.id };
      }
    },

    async select(accountId, f: HistorySelection, max, onEntry, pageSize = 200) {
      if (!UUID.test(accountId)) return { total: 0 };
      // REPEATABLE READ: the count and every page see the same snapshot (research R6).
      return db
        .transaction()
        .setIsolationLevel('repeatable read')
        .execute(async (tx) => {
          let count = tx
            .selectFrom('history_entries')
            .select((eb) => eb.fn.countAll<string>().as('n'))
            .where('account_id', '=', accountId);
          if (f.tool) count = count.where('tool', '=', f.tool);
          if (f.domain) count = count.where('domain', '=', f.domain);
          if (f.from) count = count.where('saved_at', '>=', f.from);
          if (f.before) count = count.where('saved_at', '<', f.before);
          const total = Number((await count.executeTakeFirstOrThrow()).n);
          if (total === 0 || total > max) return { total };
          let before: { savedAt: Date; id: string } | undefined;
          for (;;) {
            let q = tx
              .selectFrom('history_entries')
              .select(ENTRY)
              .where('account_id', '=', accountId)
              .orderBy('saved_at', 'desc')
              .orderBy('id', 'desc')
              .limit(pageSize);
            if (f.tool) q = q.where('tool', '=', f.tool);
            if (f.domain) q = q.where('domain', '=', f.domain);
            if (f.from) q = q.where('saved_at', '>=', f.from);
            if (f.before) q = q.where('saved_at', '<', f.before);
            if (before) {
              const { savedAt, id } = before;
              q = q.where(sql<boolean>`(saved_at, id) < (${savedAt}, ${id}::uuid)`);
            }
            const rows = await q.execute();
            for (const row of rows) await onEntry(entryOf(row));
            const last = rows.at(-1);
            if (rows.length < pageSize || !last) return { total };
            before = { savedAt: last.saved_at, id: last.id };
          }
        });
    },

    async delete(accountId, id) {
      if (!UUID.test(id) || !UUID.test(accountId)) return false;
      const res = await db
        .deleteFrom('history_entries')
        .where('id', '=', id)
        .where('account_id', '=', accountId)
        .executeTakeFirst();
      return Number(res.numDeletedRows) > 0;
    },

    async deleteAll(accountId) {
      if (!UUID.test(accountId)) return 0;
      const res = await db
        .deleteFrom('history_entries')
        .where('account_id', '=', accountId)
        .executeTakeFirst();
      return Number(res.numDeletedRows);
    },
  };
}
