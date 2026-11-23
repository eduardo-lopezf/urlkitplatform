/** Retention of batches (005/T031, research R10), with an injected clock. */
import { describe, expect, it } from 'vitest';
import { runRetention } from '../../../src/batch/retention.ts';
import { MemoryBatchStore, PROCESSING_MS, RETENTION_MS } from '../../../src/batch/store.ts';

const T0 = new Date('2026-11-17T10:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const ITEM = { input: { url: 'https://a.example/' } };

async function batch(store: MemoryBatchStore, now = T0) {
  const created = await store.create({
    organizationId: 'o',
    keyId: 'k',
    tool: 'parse',
    options: {},
    items: [ITEM],
    now,
  });
  if (created === 'too-many-active') throw new Error('unexpected');
  return created;
}

describe('batch retention (005)', () => {
  it('deletes a batch 24 h after it finishes, with its items', async () => {
    const store = new MemoryBatchStore();
    const done = await batch(store);
    const [item] = await store.claim({ now: T0, limit: 1 });
    await store.complete(item!, { kind: 'done', result: {} }, at(1000));
    expect(await runRetention(store, at(1000 + RETENTION_MS - 1))).toEqual({
      deleted: 0,
      cancelled: 0,
    });
    expect(await runRetention(store, at(1000 + RETENTION_MS))).toEqual({
      deleted: 1,
      cancelled: 0,
    });
    expect(await store.get('o', done.id)).toBeNull();
    expect(await store.items('o', done.id, 0, 10)).toBeNull();
  });

  it('cancels a batch still unfinished 24 h after creation, and deletes it 24 h later', async () => {
    const store = new MemoryBatchStore();
    const stuck = await batch(store);
    expect(await runRetention(store, at(PROCESSING_MS))).toEqual({ deleted: 0, cancelled: 1 });
    expect(await store.get('o', stuck.id)).toMatchObject({ status: 'cancelled' });
    // Running it twice changes nothing the second time.
    expect(await runRetention(store, at(PROCESSING_MS))).toEqual({ deleted: 0, cancelled: 0 });
    expect(await runRetention(store, at(PROCESSING_MS + RETENTION_MS))).toEqual({
      deleted: 1,
      cancelled: 0,
    });
  });

  it('never keeps a batch past 48 h from its creation', async () => {
    const store = new MemoryBatchStore();
    const created = await batch(store);
    expect(created.expiresAt.getTime() - T0.getTime()).toBe(PROCESSING_MS + RETENTION_MS);
    await runRetention(store, at(PROCESSING_MS));
    await runRetention(store, at(PROCESSING_MS + RETENTION_MS));
    expect(await store.get('o', created.id)).toBeNull();
  });

  it('lets no write from the worker reach an item of a deleted batch', async () => {
    const store = new MemoryBatchStore();
    const created = await batch(store);
    const [item] = await store.claim({ now: T0, limit: 1 });
    await store.delete('o', created.id);
    expect(await store.complete(item!, { kind: 'done', result: { late: true } }, at(1))).toBe(
      false,
    );
  });
});
