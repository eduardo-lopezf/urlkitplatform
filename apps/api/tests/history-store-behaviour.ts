/**
 * Behaviour every HistoryStore must have (007/T010). Run against MemoryHistoryStore in the unit
 * suite and against PostgreSQL in the integration suite, so both stay interchangeable.
 */
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import type { HistoryEntry, HistoryStore } from '../src/history/store.ts';

export interface HistoryFixture {
  store: HistoryStore;
  /** Creates an account and returns its id. */
  account(): Promise<string>;
}

const T0 = new Date('2026-11-24T10:00:00Z');
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

function entry(accountId: string, over: Partial<HistoryEntry> = {}): HistoryEntry {
  const url = over.primaryUrl ?? 'https://www.example.com/a?utm_source=x';
  return {
    id: randomUUID(),
    accountId,
    tool: 'clean',
    domain: 'example.com',
    primaryUrl: url,
    input: { url, mode: 'safe', keep: [] },
    result: { output: 'https://www.example.com/a', removed: [], catalogVersion: '1.0.0' },
    sizeBytes: 120,
    savedAt: T0,
    ...over,
  };
}

export function historyStoreBehaviour(setup: () => Promise<HistoryFixture>): void {
  it('stores an entry and reads it back unchanged', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const saved = entry(owner, { result: { nested: { list: [1, 'dos', null], flag: true } } });
    expect(await store.insertWithin(saved, 10)).toEqual({ kind: 'created', entry: saved });
    expect(await store.get(owner, saved.id)).toEqual(saved);
    expect(await store.get(owner, randomUUID())).toBeNull();
    // The key order of the tool's response is kept (header order, for one).
    const ordered = entry(owner, { result: { zeta: 1, alpha: 2, 'x-mid': { b: 1, a: 2 } } });
    await store.insertWithin(ordered, 10);
    const back = await store.get(owner, ordered.id);
    expect(JSON.stringify(back?.result)).toBe(JSON.stringify(ordered.result));
    expect(await store.get(owner, 'not-a-uuid')).toBeNull();
  });

  it('lists newest first, with a stable cursor over (savedAt, id)', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const entries = [0, 1, 1, 2, 3].map((minutes) => entry(owner, { savedAt: at(minutes) }));
    for (const e of entries) await store.insertWithin(e, 10);
    const ids: string[] = [];
    let cursor: { savedAt: Date; id: string } | undefined;
    for (let page = 0; page < 5; page++) {
      const { items, next } = await store.list(owner, { limit: 2, ...(cursor ? { cursor } : {}) });
      ids.push(...items.map((i) => i.id));
      if (!next) break;
      cursor = next;
    }
    const expected = [...entries]
      .sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime() || (a.id < b.id ? 1 : -1))
      .map((e) => e.id);
    expect(ids).toEqual(expected);
  });

  it('filters by tool, domain and dates, from included and before excluded', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const a = entry(owner, { tool: 'clean', domain: 'example.com', savedAt: at(0) });
    const b = entry(owner, { tool: 'security', domain: 'example.com', savedAt: at(60) });
    const c = entry(owner, { tool: 'security', domain: 'otro.es', savedAt: at(120) });
    for (const e of [a, b, c]) await store.insertWithin(e, 10);
    const ids = async (filter: Omit<Parameters<HistoryStore['list']>[1], 'limit'>) =>
      (await store.list(owner, { ...filter, limit: 10 })).items.map((i) => i.id);
    expect(await ids({ tool: 'security' })).toEqual([c.id, b.id]);
    expect(await ids({ domain: 'example.com' })).toEqual([b.id, a.id]);
    expect(await ids({ tool: 'security', domain: 'example.com' })).toEqual([b.id]);
    expect(await ids({ from: at(60) })).toEqual([c.id, b.id]);
    expect(await ids({ before: at(60) })).toEqual([a.id]);
    expect(await ids({ from: at(60), before: at(61) })).toEqual([b.id]);
  });

  it('lists summaries without input and result', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const e = entry(owner);
    await store.insertWithin(e, 10);
    const [item] = (await store.list(owner, { limit: 10 })).items;
    expect(item).toEqual({
      id: e.id,
      tool: e.tool,
      domain: e.domain,
      primaryUrl: e.primaryUrl,
      savedAt: e.savedAt,
    });
  });

  it('refuses to insert beyond the maximum, and deletes nothing to make room', async () => {
    const { store, account } = await setup();
    const owner = await account();
    await store.insertWithin(entry(owner), 2);
    await store.insertWithin(entry(owner), 2);
    expect(await store.insertWithin(entry(owner), 2)).toEqual({ kind: 'full' });
    expect(await store.count(owner)).toBe(2);
  });

  it('returns the stored entry for a repeated id, and a conflict for an id of another account', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const other = await account();
    const first = entry(owner);
    await store.insertWithin(first, 10);
    const again = { ...first, primaryUrl: 'https://changed.example/', savedAt: at(5) };
    expect(await store.insertWithin(again, 10)).toEqual({ kind: 'exists', entry: first });
    expect(await store.insertWithin({ ...first, accountId: other }, 10)).toEqual({
      kind: 'conflict',
    });
    expect(await store.count(owner)).toBe(1);
    expect(await store.count(other)).toBe(0);
    // A repeated id counts as already saved even when the history is full.
    expect(await store.insertWithin(again, 1)).toEqual({ kind: 'exists', entry: first });
  });

  it('never shows, deletes or counts the entries of another account', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const other = await account();
    const mine = entry(owner);
    await store.insertWithin(mine, 10);
    expect(await store.get(other, mine.id)).toBeNull();
    expect((await store.list(other, { limit: 10 })).items).toEqual([]);
    expect(await store.delete(other, mine.id)).toBe(false);
    expect(await store.deleteAll(other)).toBe(0);
    expect(await store.count(owner)).toBe(1);
  });

  it('deletes one entry, or all of them and says how many', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const [a, b, c] = [entry(owner), entry(owner), entry(owner)];
    for (const e of [a, b, c]) if (e) await store.insertWithin(e, 10);
    expect(await store.delete(owner, a?.id ?? '')).toBe(true);
    expect(await store.delete(owner, a?.id ?? '')).toBe(false);
    expect(await store.get(owner, a?.id ?? '')).toBeNull();
    expect(await store.deleteAll(owner)).toBe(2);
    expect(await store.count(owner)).toBe(0);
  });

  it('exports every entry, oldest first, in pages', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const entries = [3, 0, 2, 1].map((minutes) => entry(owner, { savedAt: at(minutes) }));
    for (const e of entries) await store.insertWithin(e, 10);
    const seen: HistoryEntry[] = [];
    for await (const e of store.exportAll(owner, 3)) seen.push(e);
    expect(seen.map((e) => e.savedAt)).toEqual([at(0), at(1), at(2), at(3)]);
    expect(seen[0]).toEqual(entries[1]);
  });

  it('selects a whole filtered selection, total first, in the list order (008)', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const other = await account();
    const entries = [0, 1, 1, 2, 3].map((minutes) =>
      entry(owner, { savedAt: at(minutes), tool: minutes === 2 ? 'parse' : 'clean' }),
    );
    for (const e of entries) await store.insertWithin(e, 10);
    await store.insertWithin(entry(other), 10);
    const seen: HistoryEntry[] = [];
    const { total } = await store.select(owner, { tool: 'clean' }, 10, (e) => void seen.push(e), 2);
    expect(total).toBe(4);
    const listed = await store.list(owner, { tool: 'clean', limit: 10 });
    expect(seen.map((e) => e.id)).toEqual(listed.items.map((i) => i.id));
    expect(seen[0]?.result).toEqual(entries[4]?.result);
  });

  it('reads nothing when the selection is empty or above the maximum (008)', async () => {
    const { store, account } = await setup();
    const owner = await account();
    for (const minutes of [0, 1, 2])
      await store.insertWithin(entry(owner, { savedAt: at(minutes) }), 10);
    const seen: HistoryEntry[] = [];
    expect(await store.select(owner, {}, 2, (e) => void seen.push(e))).toEqual({ total: 3 });
    expect(await store.select(owner, { tool: 'dns' }, 2, (e) => void seen.push(e))).toEqual({
      total: 0,
    });
    expect(await store.select(randomUUID(), {}, 2, (e) => void seen.push(e))).toEqual({ total: 0 });
    expect(seen).toEqual([]);
  });

  it('reads a selection as of one moment, even if an entry is deleted meanwhile (008)', async () => {
    const { store, account } = await setup();
    const owner = await account();
    const entries = [0, 1, 2, 3, 4].map((minutes) => entry(owner, { savedAt: at(minutes) }));
    for (const e of entries) await store.insertWithin(e, 10);
    const seen: string[] = [];
    const oldest = entries[0]?.id ?? '';
    const { total } = await store.select(
      owner,
      {},
      10,
      async (e) => {
        if (seen.length === 0) await store.delete(owner, oldest);
        seen.push(e.id);
      },
      2,
    );
    expect(total).toBe(5);
    expect(seen).toHaveLength(5);
    expect(seen).toContain(oldest);
    expect(await store.count(owner)).toBe(4);
  });
}
