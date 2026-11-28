/**
 * Behaviour every BatchStore must have (005/T012). Run against MemoryBatchStore in the unit suite
 * and against PostgreSQL in the integration suite, so both stay interchangeable.
 */
import { expect, it } from 'vitest';
import {
  EXHAUSTED,
  LEASE_MS,
  PROCESSING_MS,
  RETENTION_MS,
  type BatchStore,
  type NewItem,
} from '../src/batch/store.ts';

export interface BatchFixture {
  store: BatchStore;
  /** Two organizations, each with one active key. */
  a: { org: string; key: string };
  b: { org: string; key: string };
  /** Deactivates an organization (FR-026). */
  deactivate(org: string): Promise<void>;
}

const T0 = new Date('2026-11-17T10:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const items = (n: number): NewItem[] =>
  Array.from({ length: n }, (_, i) => ({ input: { url: `https://site${i}.example/` } }));
const invalid: NewItem = {
  input: null,
  error: { code: 'request.invalid', message: { code: 'request.invalid' } },
};

export function batchStoreBehaviour(make: () => Promise<BatchFixture>) {
  async function created(f: BatchFixture, list: NewItem[] = items(3), now = T0) {
    const batch = await f.store.create({
      organizationId: f.a.org,
      keyId: f.a.key,
      tool: 'clean',
      options: {},
      items: list,
      now,
    });
    if (batch === 'too-many-active') throw new Error('unexpected');
    return batch;
  }

  it('creates a queued batch with its items in order, visible only to its organization', async () => {
    const f = await make();
    const batch = await created(f, [...items(2), invalid]);
    expect(batch).toMatchObject({
      organizationId: f.a.org,
      keyId: f.a.key,
      tool: 'clean',
      status: 'queued',
      itemCount: 3,
      doneCount: 0,
      errorCount: 1,
      finishedAt: null,
    });
    expect(batch.expiresAt.getTime()).toBe(T0.getTime() + PROCESSING_MS + RETENTION_MS);
    expect(await f.store.get(f.a.org, batch.id)).toEqual(batch);
    expect(await f.store.get(f.b.org, batch.id)).toBeNull();
    expect(await f.store.items(f.b.org, batch.id, 0, 10)).toBeNull();
    expect(await f.store.items(f.a.org, batch.id, 0, 10)).toEqual([
      { position: 0, status: 'pending', result: null },
      { position: 1, status: 'pending', result: null },
      { position: 2, status: 'error', result: invalid.input === null ? invalid.error : null },
    ]);
    expect(await f.store.items(f.a.org, batch.id, 1, 1)).toHaveLength(1);
  });

  it('completes at once a batch whose items all failed validation', async () => {
    const f = await make();
    const batch = await created(f, [invalid]);
    expect(batch).toMatchObject({ status: 'completed', errorCount: 1, finishedAt: T0 });
    expect(batch.expiresAt.getTime()).toBe(T0.getTime() + RETENTION_MS);
  });

  it('lists newest first, page by page', async () => {
    const f = await make();
    const first = await created(f, items(1), at(0));
    const second = await created(f, items(1), at(1000));
    const third = await created(f, items(1), at(2000));
    const page = await f.store.list(f.a.org, { limit: 2 });
    expect(page.map((b) => b.id)).toEqual([third.id, second.id]);
    const last = page[1];
    const next = await f.store.list(f.a.org, {
      limit: 2,
      before: { createdAt: last!.createdAt, id: last!.id },
    });
    expect(next.map((b) => b.id)).toEqual([first.id]);
    expect(await f.store.list(f.b.org, { limit: 10 })).toEqual([]);
  });

  it('refuses a batch over the active limit, storing nothing', async () => {
    const f = await make();
    await created(f);
    const create = () =>
      f.store.create({
        organizationId: f.a.org,
        keyId: f.a.key,
        tool: 'clean',
        options: {},
        items: items(1),
        now: T0,
        maxActive: 1,
      });
    expect(await create()).toBe('too-many-active');
    expect(await f.store.list(f.a.org, { limit: 10 })).toHaveLength(1);
    // Another organization has its own limit.
    expect(
      await f.store.create({
        organizationId: f.b.org,
        keyId: f.b.key,
        tool: 'clean',
        options: {},
        items: items(1),
        now: T0,
        maxActive: 1,
      }),
    ).not.toBe('too-many-active');
  });

  it('hands out items with a lease, writes outcomes and completes the batch', async () => {
    const f = await make();
    const batch = await created(f, items(2));
    const claimed = await f.store.claim({ now: at(10), limit: 10 });
    expect(claimed.map((c) => [c.position, c.attempt, c.tool, c.keyId])).toEqual([
      [0, 1, 'clean', f.a.key],
      [1, 1, 'clean', f.a.key],
    ]);
    expect(claimed[0]?.input).toEqual({ url: 'https://site0.example/' });
    expect(await f.store.get(f.a.org, batch.id)).toMatchObject({
      status: 'running',
      startedAt: at(10),
    });
    expect(await f.store.claim({ now: at(20), limit: 10 })).toEqual([]);

    const [one, two] = claimed;
    expect(await f.store.complete(one!, { kind: 'done', result: { cleaned: 'x' } }, at(30))).toBe(
      true,
    );
    expect(await f.store.get(f.a.org, batch.id)).toMatchObject({ status: 'running', doneCount: 1 });
    expect(
      await f.store.complete(two!, { kind: 'error', error: { code: 'url.invalid' } }, at(40)),
    ).toBe(true);
    const done = await f.store.get(f.a.org, batch.id);
    expect(done).toMatchObject({
      status: 'completed',
      doneCount: 1,
      errorCount: 1,
      finishedAt: at(40),
    });
    expect(done?.expiresAt.getTime()).toBe(at(40).getTime() + RETENTION_MS);
    expect(await f.store.items(f.a.org, batch.id, 0, 10)).toEqual([
      { position: 0, status: 'done', result: { cleaned: 'x' } },
      { position: 1, status: 'error', result: { code: 'url.invalid' } },
    ]);
    // A second write of the same item changes nothing.
    expect(await f.store.complete(one!, { kind: 'done', result: { other: true } }, at(50))).toBe(
      false,
    );
  });

  it('claims at most `limit` items, in position order', async () => {
    const f = await make();
    await created(f, items(5));
    expect((await f.store.claim({ now: T0, limit: 2 })).map((c) => c.position)).toEqual([0, 1]);
    expect((await f.store.claim({ now: T0, limit: 2 })).map((c) => c.position)).toEqual([2, 3]);
  });

  it('hands out again an item whose lease expired, and ignores the old holder', async () => {
    const f = await make();
    await created(f, items(1));
    const [first] = await f.store.claim({ now: T0, limit: 1 });
    expect(await f.store.claim({ now: at(LEASE_MS - 1), limit: 1 })).toEqual([]);
    const [again] = await f.store.claim({ now: at(LEASE_MS + 1), limit: 1 });
    expect(again).toMatchObject({ position: 0, attempt: 2 });
    expect(
      await f.store.complete(first!, { kind: 'done', result: { stale: true } }, at(LEASE_MS + 2)),
    ).toBe(false);
    expect(
      await f.store.complete(again!, { kind: 'done', result: { fresh: true } }, at(LEASE_MS + 3)),
    ).toBe(true);
  });

  it('closes with internal.error an item that never finished in three attempts', async () => {
    const f = await make();
    const batch = await created(f, items(1));
    let now = 0;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const [claimed] = await f.store.claim({ now: at(now), limit: 1 });
      expect(claimed?.attempt).toBe(attempt);
      now += LEASE_MS + 1;
    }
    expect(await f.store.claim({ now: at(now), limit: 1 })).toEqual([]);
    expect(await f.store.items(f.a.org, batch.id, 0, 1)).toEqual([
      { position: 0, status: 'error', result: EXHAUSTED },
    ]);
    expect(await f.store.get(f.a.org, batch.id)).toMatchObject({
      status: 'completed',
      errorCount: 1,
    });
  });

  it('serves the batch served longest ago first', async () => {
    const f = await make();
    const big = await created(f, items(6), at(0));
    const small = await f.store.create({
      organizationId: f.b.org,
      keyId: f.b.key,
      tool: 'clean',
      options: {},
      items: items(2),
      now: at(1),
    });
    if (small === 'too-many-active') throw new Error('unexpected');
    const order: string[] = [];
    for (let round = 0; round < 4; round += 1)
      for (const c of await f.store.claim({ now: at(10 + round), limit: 2 })) order.push(c.batchId);
    expect(order).toEqual([big.id, big.id, small.id, small.id, big.id, big.id, big.id, big.id]);
  });

  it('cancels an active batch, keeps its results and hands out nothing more', async () => {
    const f = await make();
    const batch = await created(f, items(3));
    const [one] = await f.store.claim({ now: T0, limit: 1 });
    const cancelled = await f.store.cancel(f.a.org, batch.id, at(5));
    expect(cancelled).toMatchObject({ status: 'cancelled', finishedAt: at(5) });
    expect(cancelled !== 'finished' && cancelled?.expiresAt.getTime()).toBe(
      at(5).getTime() + RETENTION_MS,
    );
    expect(await f.store.claim({ now: at(6), limit: 10 })).toEqual([]);
    // The item already running may still finish.
    expect(await f.store.complete(one!, { kind: 'done', result: { ok: 1 } }, at(7))).toBe(true);
    expect(await f.store.get(f.a.org, batch.id)).toMatchObject({
      status: 'cancelled',
      doneCount: 1,
    });
    expect(await f.store.cancel(f.a.org, batch.id, at(8))).toBe('finished');
    expect(await f.store.cancel(f.b.org, batch.id, at(8))).toBeNull();
  });

  it('deletes a batch with its items, only for its organization', async () => {
    const f = await make();
    const batch = await created(f);
    const [claimed] = await f.store.claim({ now: T0, limit: 1 });
    expect(await f.store.delete(f.b.org, batch.id)).toBe(false);
    expect(await f.store.delete(f.a.org, batch.id)).toBe(true);
    expect(await f.store.get(f.a.org, batch.id)).toBeNull();
    expect(await f.store.delete(f.a.org, batch.id)).toBe(false);
    expect(await f.store.complete(claimed!, { kind: 'done', result: {} }, at(1))).toBe(false);
  });

  it('deletes expired batches and cancels stale ones', async () => {
    const f = await make();
    const finished = await created(f, [invalid], at(0));
    const stale = await created(f, items(1), at(0));
    expect(await f.store.deleteExpired(at(RETENTION_MS - 1))).toBe(0);
    expect(await f.store.deleteExpired(at(RETENTION_MS))).toBe(1);
    expect(await f.store.get(f.a.org, finished.id)).toBeNull();
    expect(await f.store.cancelStale(at(PROCESSING_MS - 1))).toBe(0);
    expect(await f.store.cancelStale(at(PROCESSING_MS))).toBe(1);
    expect(await f.store.get(f.a.org, stale.id)).toMatchObject({ status: 'cancelled' });
    expect(await f.store.cancelStale(at(PROCESSING_MS + 1))).toBe(0);
  });

  it('hands out nothing of an inactive organization and cancels its batches (FR-026)', async () => {
    const f = await make();
    const batch = await created(f);
    await f.deactivate(f.a.org);
    expect(await f.store.claim({ now: T0, limit: 10 })).toEqual([]);
    expect(await f.store.cancelOrphaned(at(1))).toBe(1);
    expect(await f.store.get(f.a.org, batch.id)).toMatchObject({ status: 'cancelled' });
    expect(await f.store.cancelOrphaned(at(2))).toBe(0);
  });

  it('summarizes existing batches for the operator, never their items (FR-043)', async () => {
    const f = await make();
    const mine = await created(f, items(2), at(0));
    const theirs = await f.store.create({
      organizationId: f.b.org,
      keyId: f.b.key,
      tool: 'clean',
      options: {},
      items: items(1),
      now: at(1),
    });
    if (theirs === 'too-many-active') throw new Error('unexpected');
    expect((await f.store.summaries()).map((b) => b.id)).toEqual([theirs.id, mine.id]);
    expect((await f.store.summaries(f.a.org)).map((b) => b.id)).toEqual([mine.id]);
    expect(JSON.stringify(await f.store.summaries())).not.toContain('site0.example');
  });

  it('reads the items of a report with their input, without changing anything (008)', async () => {
    const f = await make();
    const batch = await created(f, [...items(2), invalid]);
    const before = await f.store.items(f.a.org, batch.id, 0, 10);
    const report = await f.store.reportItems(f.a.org, batch.id, 0, 10);
    expect(report?.map((i) => i.input)).toEqual([
      { url: 'https://site0.example/' },
      { url: 'https://site1.example/' },
      null,
    ]);
    expect(report?.map(({ input: _input, ...rest }) => rest)).toEqual(before);
    expect(await f.store.reportItems(f.a.org, batch.id, 1, 1)).toHaveLength(1);
    expect(await f.store.reportItems(f.b.org, batch.id, 0, 10)).toBeNull();
    expect(await f.store.items(f.a.org, batch.id, 0, 10)).toEqual(before);
    expect((await f.store.get(f.a.org, batch.id))?.expiresAt).toEqual(batch.expiresAt);
  });
}
