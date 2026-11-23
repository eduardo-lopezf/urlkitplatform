/** The batch service (005/T015, research R4, R9, R10), on MemoryBatchStore with a fixed clock. */
import { describe, expect, it } from 'vitest';
import { CODES } from '@urlkit/core';
import { createBatchService } from '../../../src/batch/service.ts';
import { MemoryBatchStore, PROCESSING_MS, RETENTION_MS } from '../../../src/batch/store.ts';

const T0 = Date.UTC(2026, 10, 17, 10, 0, 0);
const LIMITS = { itemsPerDay: 10_000, itemsPerBatch: 5, concurrentBatches: 3 };
const A = { organizationId: 'org-a', keyId: 'key-a' };
const B = { organizationId: 'org-b', keyId: 'key-b' };
const INVALID = { code: 'request.invalid', message: { code: 'request.invalid' } };

function setup() {
  const store = new MemoryBatchStore();
  let now = T0;
  const service = createBatchService({ store, now: () => now });
  return { store, service, advance: (ms: number) => (now += ms) };
}

async function create(
  service: ReturnType<typeof setup>['service'],
  body: { tool: string; options?: Record<string, unknown>; items: Array<Record<string, unknown>> },
  who = A,
) {
  const outcome = await service.create({ ...who, ...body, limits: LIMITS });
  if (outcome.kind !== 'created') throw new Error(`not created: ${outcome.kind}`);
  return outcome.batch;
}

describe('creating a batch (research R4)', () => {
  it('stores { ...options, ...item } per item, in order, validated by the tool schema', async () => {
    const { store, service } = setup();
    const batch = await create(service, {
      tool: 'clean',
      options: { mode: 'max' },
      items: [
        { url: 'https://a.example/?utm_source=x' },
        { url: 'https://b.example/', mode: 'safe' },
      ],
    });
    expect(batch).toMatchObject({
      tool: 'clean',
      status: 'queued',
      counts: { total: 2, done: 0, error: 0, pending: 2 },
      createdAt: new Date(T0).toISOString(),
      expiresAt: new Date(T0 + PROCESSING_MS + RETENTION_MS).toISOString(),
    });
    expect(batch).not.toHaveProperty('finishedAt');
    const claimed = await store.claim({ now: new Date(T0), limit: 10 });
    expect(claimed.map((c) => c.input)).toEqual([
      { url: 'https://a.example/?utm_source=x', mode: 'max', keep: [] },
      { url: 'https://b.example/', mode: 'safe', keep: [] },
    ]);
  });

  it('keeps the batch when an item fails the schema: that item ends with request.invalid', async () => {
    const { service } = setup();
    const batch = await create(service, {
      tool: 'diff',
      items: [
        { a: 'https://a.example/', b: 'https://b.example/' },
        { a: 'https://a.example/' },
        {},
      ],
    });
    expect(batch.counts).toEqual({ total: 3, done: 0, error: 2, pending: 1 });
    const page = await service.results(A.organizationId, batch.id, {});
    expect(page?.items).toEqual([
      { position: 0, status: 'pending' },
      { position: 1, status: 'error', error: INVALID },
      { position: 2, status: 'error', error: INVALID },
    ]);
  });

  it('completes at once a batch where every item failed the schema', async () => {
    const { service } = setup();
    const batch = await create(service, { tool: 'tls', items: [{ url: 'x' }] });
    expect(batch).toMatchObject({
      status: 'completed',
      finishedAt: new Date(T0).toISOString(),
      expiresAt: new Date(T0 + RETENTION_MS).toISOString(),
    });
  });

  it('rejects the whole request for invalid options, an unknown tool or too many items', async () => {
    const { store, service } = setup();
    const attempt = (body: Record<string, unknown>) =>
      service.create({
        ...A,
        limits: LIMITS,
        items: [{ url: 'https://a.example/' }],
        ...body,
      } as never);
    expect(await attempt({ tool: 'clean', options: { mode: 'extreme' } })).toEqual({
      kind: 'invalid',
    });
    expect(await attempt({ tool: 'clean', options: { colour: 'red' } })).toEqual({
      kind: 'invalid',
    });
    expect(await attempt({ tool: 'nope' })).toEqual({ kind: 'invalid' });
    expect(await attempt({ tool: 'parse', items: [] })).toEqual({ kind: 'invalid' });
    expect(
      await attempt({
        tool: 'parse',
        items: Array.from({ length: 6 }, () => ({ url: 'https://a.example/' })),
      }),
    ).toEqual({ kind: 'invalid' });
    expect(await store.list(A.organizationId, { limit: 10 })).toEqual([]);
  });

  it('refuses a batch over the concurrent limit of the plan', async () => {
    const { service } = setup();
    const limits = { ...LIMITS, concurrentBatches: 1 };
    const body = { ...A, tool: 'parse', items: [{ url: 'https://a.example/' }], limits };
    expect((await service.create(body)).kind).toBe('created');
    expect(await service.create(body)).toEqual({ kind: 'too-many-active' });
  });
});

describe('reading a batch (research R9)', () => {
  it('pages results by position, with every status, and nextCursor while positions remain', async () => {
    const { store, service } = setup();
    const batch = await create(service, {
      tool: 'parse',
      items: [
        { url: 'https://a.example/' },
        { url: 'https://b.example/' },
        {},
        { url: 'https://d.example/' },
      ],
    });
    const [first, second] = await store.claim({ now: new Date(T0), limit: 2 });
    await store.complete(
      first!,
      { kind: 'done', result: { href: 'https://a.example/' } },
      new Date(T0),
    );
    expect(second?.position).toBe(1);

    const page = await service.results(A.organizationId, batch.id, { cursor: 0, limit: 3 });
    expect(page?.items).toEqual([
      { position: 0, status: 'done', result: { href: 'https://a.example/' } },
      { position: 1, status: 'pending' },
      { position: 2, status: 'error', error: INVALID },
    ]);
    expect(page?.nextCursor).toBe(3);
    expect(page?.batch.counts).toEqual({ total: 4, done: 1, error: 1, pending: 2 });
    const rest = await service.results(A.organizationId, batch.id, { cursor: 3, limit: 3 });
    expect(rest?.items.map((i) => i.position)).toEqual([3]);
    expect(rest).not.toHaveProperty('nextCursor');
    expect((await service.results(A.organizationId, batch.id, { cursor: 10 }))?.items).toEqual([]);
  });

  it('uses 100 items per page by default and 500 at most', async () => {
    const { service } = setup();
    const limits = { ...LIMITS, itemsPerBatch: 600 };
    const outcome = await service.create({
      ...A,
      tool: 'parse',
      items: Array.from({ length: 600 }, () => ({ url: 'https://a.example/' })),
      limits,
    });
    if (outcome.kind !== 'created') throw new Error('not created');
    expect((await service.results(A.organizationId, outcome.batch.id, {}))?.items).toHaveLength(
      100,
    );
    expect(
      (await service.results(A.organizationId, outcome.batch.id, { limit: 900 }))?.items,
    ).toHaveLength(500);
  });

  it('shows the pending items of a cancelled batch as skipped', async () => {
    const { store, service } = setup();
    const batch = await create(service, { tool: 'parse', items: [{ url: 'https://a.example/' }] });
    await store.cancel(A.organizationId, batch.id, new Date(T0));
    expect((await service.results(A.organizationId, batch.id, {}))?.items).toEqual([
      { position: 0, status: 'skipped' },
    ]);
  });

  it('adds texts only when lang is given', async () => {
    const { store, service } = setup();
    const batch = await create(service, { tool: 'parse', items: [{ url: 'https://a.example/' }] });
    const [item] = await store.claim({ now: new Date(T0), limit: 1 });
    await store.complete(
      item!,
      { kind: 'done', result: { notes: [{ code: CODES[0] }] } },
      new Date(T0),
    );
    const plain = await service.results(A.organizationId, batch.id, {});
    expect(plain?.items[0]).toEqual({
      position: 0,
      status: 'done',
      result: { notes: [{ code: CODES[0] }] },
    });
    const es = await service.results(A.organizationId, batch.id, { lang: 'es' });
    expect(es?.items[0]).toEqual({
      position: 0,
      status: 'done',
      result: { notes: [{ code: CODES[0], text: expect.any(String) }] },
    });
  });

  it('reports a batch of another organization exactly like an unknown id', async () => {
    const { service } = setup();
    const batch = await create(service, { tool: 'parse', items: [{ url: 'https://a.example/' }] });
    expect(await service.get(B.organizationId, batch.id)).toBeNull();
    expect(await service.get(B.organizationId, 'no-such-id')).toBeNull();
    expect(await service.results(B.organizationId, batch.id, {})).toBeNull();
    expect(await service.get(A.organizationId, batch.id)).toMatchObject({ id: batch.id });
  });
});

describe('managing batches (005/T030)', () => {
  it('lists only the organization batches, newest first, with an opaque cursor', async () => {
    const { service, advance } = setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      ids.push(
        (await create(service, { tool: 'parse', items: [{ url: 'https://a.example/' }] })).id,
      );
      advance(1000);
    }
    await create(service, { tool: 'parse', items: [{ url: 'https://b.example/' }] }, B);
    const first = await service.list(A.organizationId, { limit: 2 });
    expect(first.batches.map((b) => b.id)).toEqual([ids[2], ids[1]]);
    expect(JSON.stringify(first)).not.toContain('a.example');
    const second = await service.list(A.organizationId, { limit: 2, cursor: first.nextCursor });
    expect(second.batches.map((b) => b.id)).toEqual([ids[0]]);
    expect(second).not.toHaveProperty('nextCursor');
    expect((await service.list(A.organizationId, {})).batches).toHaveLength(3);
    expect(await service.list(A.organizationId, { cursor: 'garbage' })).toEqual({ batches: [] });
  });

  it('cancels a queued or running batch once; then reports finished', async () => {
    const { store, service } = setup();
    const batch = await create(service, {
      tool: 'parse',
      items: [{ url: 'https://a.example/' }, { url: 'https://b.example/' }],
    });
    const [running] = await store.claim({ now: new Date(T0), limit: 1 });
    const cancelled = await service.cancel(A.organizationId, batch.id);
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      finishedAt: new Date(T0).toISOString(),
      expiresAt: new Date(T0 + RETENTION_MS).toISOString(),
    });
    // The item that was running may still write its outcome.
    expect(
      await store.complete(running!, { kind: 'done', result: { href: 'x' } }, new Date(T0)),
    ).toBe(true);
    expect((await service.results(A.organizationId, batch.id, {}))?.items).toEqual([
      { position: 0, status: 'done', result: { href: 'x' } },
      { position: 1, status: 'skipped' },
    ]);
    expect(await service.cancel(A.organizationId, batch.id)).toBe('finished');
    const done = await create(service, { tool: 'parse', items: [{}] });
    expect(await service.cancel(A.organizationId, done.id)).toBe('finished');
  });

  it('deletes in any state, and then every operation reports not found', async () => {
    const { service } = setup();
    const batch = await create(service, { tool: 'parse', items: [{ url: 'https://a.example/' }] });
    expect(await service.delete(B.organizationId, batch.id)).toBe(false);
    expect(await service.cancel(B.organizationId, batch.id)).toBeNull();
    expect(await service.delete(A.organizationId, batch.id)).toBe(true);
    expect(await service.get(A.organizationId, batch.id)).toBeNull();
    expect(await service.results(A.organizationId, batch.id, {})).toBeNull();
    expect(await service.cancel(A.organizationId, batch.id)).toBeNull();
    expect(await service.delete(A.organizationId, batch.id)).toBe(false);
  });
});
