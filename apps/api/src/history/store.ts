/**
 * Storage of the personal history (007, data-model.md). The history service depends on this
 * interface; production uses PostgreSQL (`db/history-store.ts`), tests use `MemoryHistoryStore`.
 * Both pass `tests/history-store-behaviour.ts`. Entries are never updated: only created or deleted.
 */
import type { StorableToolId } from '@urlkit/core';

export interface HistoryEntry {
  id: string;
  accountId: string;
  tool: StorableToolId;
  domain: string | null;
  primaryUrl: string;
  input: Record<string, unknown>;
  result: Record<string, unknown>;
  sizeBytes: number;
  savedAt: Date;
}

export type HistorySummary = Pick<
  HistoryEntry,
  'id' | 'tool' | 'domain' | 'primaryUrl' | 'savedAt'
>;

export interface HistoryCursor {
  savedAt: Date;
  id: string;
}

export interface HistoryFilter {
  tool?: StorableToolId;
  domain?: string;
  /** Saved at or after. */
  from?: Date;
  /** Saved strictly before. */
  before?: Date;
  cursor?: HistoryCursor;
  limit: number;
}

/** The filters of a whole selection (008): those of the list, without paging. */
export type HistorySelection = Omit<HistoryFilter, 'cursor' | 'limit'>;

export type InsertOutcome =
  | { kind: 'created'; entry: HistoryEntry }
  /** The id was already saved in this account: that entry, untouched (research R6). */
  | { kind: 'exists'; entry: HistoryEntry }
  /** The id belongs to an entry of another account. */
  | { kind: 'conflict' }
  /** The account already has `max` entries. */
  | { kind: 'full' };

export interface HistoryStore {
  /** Inserts unless the account already has `max` entries; atomic per account (research R5). */
  insertWithin(entry: HistoryEntry, max: number): Promise<InsertOutcome>;
  get(accountId: string, id: string): Promise<HistoryEntry | null>;
  /** Newest first, by `(savedAt, id)` descending; `next` is set when more may follow. */
  list(
    accountId: string,
    filter: HistoryFilter,
  ): Promise<{ items: HistorySummary[]; next?: HistoryCursor }>;
  count(accountId: string): Promise<number>;
  /** Every entry, oldest first, read `pageSize` at a time (research R7). */
  exportAll(accountId: string, pageSize?: number): AsyncIterable<HistoryEntry>;
  delete(accountId: string, id: string): Promise<boolean>;
  deleteAll(accountId: string): Promise<number>;
  /**
   * The whole selection as of one moment, for a report (008, research R6): counts it first and,
   * only if `0 < total <= max`, hands every entry to `onEntry` in the list order, `pageSize` at a
   * time. Never writes.
   */
  select(
    accountId: string,
    filter: HistorySelection,
    max: number,
    onEntry: (entry: HistoryEntry) => void | Promise<void>,
    pageSize?: number,
  ): Promise<{ total: number }>;
}

const summaryOf = ({ id, tool, domain, primaryUrl, savedAt }: HistoryEntry): HistorySummary => ({
  id,
  tool,
  domain,
  primaryUrl,
  savedAt,
});

/** Descending by savedAt, then by id. */
const newestFirst = (a: HistoryEntry, b: HistoryEntry) =>
  b.savedAt.getTime() - a.savedAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

const afterCursor = (e: HistoryEntry, c: HistoryCursor) =>
  e.savedAt.getTime() < c.savedAt.getTime() ||
  (e.savedAt.getTime() === c.savedAt.getTime() && e.id < c.id);

export class MemoryHistoryStore implements HistoryStore {
  readonly #entries = new Map<string, HistoryEntry>();

  #of(accountId: string) {
    return [...this.#entries.values()].filter((e) => e.accountId === accountId);
  }

  async insertWithin(entry: HistoryEntry, max: number): Promise<InsertOutcome> {
    const existing = this.#entries.get(entry.id);
    if (existing)
      return existing.accountId === entry.accountId
        ? { kind: 'exists', entry: structuredClone(existing) }
        : { kind: 'conflict' };
    if (this.#of(entry.accountId).length >= max) return { kind: 'full' };
    this.#entries.set(entry.id, structuredClone(entry));
    return { kind: 'created', entry: structuredClone(entry) };
  }

  async get(accountId: string, id: string) {
    const e = this.#entries.get(id);
    return e && e.accountId === accountId ? structuredClone(e) : null;
  }

  async list(accountId: string, f: HistoryFilter) {
    const matching = this.#of(accountId)
      .filter(
        (e) =>
          (!f.tool || e.tool === f.tool) &&
          (!f.domain || e.domain === f.domain) &&
          (!f.from || e.savedAt >= f.from) &&
          (!f.before || e.savedAt < f.before) &&
          (!f.cursor || afterCursor(e, f.cursor)),
      )
      .sort(newestFirst);
    const page = matching.slice(0, f.limit);
    const last = page.at(-1);
    return {
      items: page.map(summaryOf),
      ...(matching.length > f.limit && last
        ? { next: { savedAt: last.savedAt, id: last.id } }
        : {}),
    };
  }

  async count(accountId: string) {
    return this.#of(accountId).length;
  }

  async select(
    accountId: string,
    f: HistorySelection,
    max: number,
    onEntry: (entry: HistoryEntry) => void | Promise<void>,
    _pageSize?: number,
  ) {
    // A copy taken at once: what happens to the store meanwhile does not change the selection.
    const matching = this.#of(accountId)
      .filter(
        (e) =>
          (!f.tool || e.tool === f.tool) &&
          (!f.domain || e.domain === f.domain) &&
          (!f.from || e.savedAt >= f.from) &&
          (!f.before || e.savedAt < f.before),
      )
      .sort(newestFirst)
      .map((e) => structuredClone(e));
    const total = matching.length;
    if (total > 0 && total <= max) for (const e of matching) await onEntry(e);
    return { total };
  }

  async *exportAll(accountId: string): AsyncIterable<HistoryEntry> {
    for (const e of this.#of(accountId).sort(newestFirst).reverse()) yield structuredClone(e);
  }

  async delete(accountId: string, id: string) {
    const e = this.#entries.get(id);
    if (!e || e.accountId !== accountId) return false;
    return this.#entries.delete(id);
  }

  async deleteAll(accountId: string) {
    const mine = this.#of(accountId);
    for (const e of mine) this.#entries.delete(e.id);
    return mine.length;
  }
}
