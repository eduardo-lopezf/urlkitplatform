/**
 * /v1/batches (005/T018, T019, T034, T041; contracts/api-batches.md). Runs on MemoryKeyStore and
 * MemoryBatchStore; every response body is validated against the published contract,
 * packages/contracts/openapi.json, since the batches are designed in prose.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { MemoryBatchStore, type BatchStore } from '../../src/batch/store.ts';
import type { AppDeps } from '../../src/app.ts';
import { post, T0, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

const err = (code: string) => ({ code, message: { code } });

async function setup(overrides: Partial<AppDeps> = {}) {
  const keys = new MemoryKeyStore(() => T0);
  const issue = async (name: string) => {
    const org = await keys.createOrganization({ name, planId: 'organization' });
    const key = generateKey();
    await keys.createKey(org.id, key.id, hashSecret(key.secret));
    return { org: org.id, auth: { authorization: `Bearer ${key.key}` } };
  };
  const batchStore = new MemoryBatchStore();
  const harness = testApp({
    keyVerifier: createKeyVerifier({ store: keys, now: () => T0 }),
    batchStore,
    ...overrides,
  });
  const a = await issue('A');
  const b = await issue('B');
  const call = (method: string, path: string, auth = a.auth) =>
    harness.app.request(path, { method, headers: auth });
  const create = (body: unknown, auth = a.auth) => post(harness.app, '/v1/batches', body, auth);
  return { ...harness, batchStore, a, b, call, create };
}

const urls = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ url: `https://s${i}.example/` }));

describe('creating a batch (005)', () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  it('answers 202 with the batch, its Location and the daily batch quota', async () => {
    const res = await t.create({ tool: 'parse', items: urls(3) });
    expect(res.status).toBe(202);
    const batch = await conforms(res, 'post', '/batches');
    expect(batch).toMatchObject({
      tool: 'parse',
      status: 'queued',
      counts: { total: 3, pending: 3 },
    });
    expect(res.headers.get('Location')).toBe(`/v1/batches/${String(batch?.id)}`);
    expect(res.headers.get('RateLimit-Limit')).toBe('10000');
    expect(res.headers.get('RateLimit-Remaining')).toBe('9997');
  });

  it('accepts URL Reputation entries, which count in the batch quota like any tool (010/T037)', async () => {
    const res = await t.create({ tool: 'reputation', items: urls(4) });
    expect(res.status).toBe(202);
    expect(await conforms(res, 'post', '/batches')).toMatchObject({
      tool: 'reputation',
      counts: { total: 4, pending: 4 },
    });
    expect(res.headers.get('RateLimit-Remaining')).toBe('9996');
    // The individual limit of URL Reputation is untouched (FR-030 of 005).
    const own = await post(t.app, '/v1/reputation', { url: 'https://s0.example/' }, t.a.auth);
    expect(own.headers.get('RateLimit-Remaining')).toBe('99');
  });

  it('requires a key: 401 auth.missing without one, auth.invalid with a bad one', async () => {
    const missing = await post(t.app, '/v1/batches', { tool: 'parse', items: urls(1) });
    expect(missing.status).toBe(401);
    expect(await conforms(missing, 'post', '/batches')).toEqual(err('auth.missing'));
    expect(missing.headers.get('WWW-Authenticate')).toBe('Bearer');
    const bad = await t.create({ tool: 'parse', items: urls(1) }, { authorization: 'Bearer nope' });
    expect(bad.status).toBe(401);
    expect(await bad.json()).toEqual(err('auth.invalid'));
    expect(bad.headers.get('WWW-Authenticate')).toBe('Bearer');
  });

  it('rejects whole requests that are not valid, creating nothing (FR-006)', async () => {
    for (const body of [
      { tool: 'parse', items: [] },
      { tool: 'parse', items: urls(1001) },
      { tool: 'nope', items: urls(1) },
      // 011 (research R8): Smart Check is not a batch tool
      { tool: 'check', items: urls(1) },
      { tool: 'clean', options: { mode: 'extreme' }, items: urls(1) },
      { items: urls(1) },
      'not json',
    ]) {
      const res = await t.create(body);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
      expect(await conforms(res, 'post', '/batches')).toEqual(err('request.invalid'));
    }
    const big = await t.create({
      tool: 'parse',
      items: [{ url: `https://a.example/${'x'.repeat(2_200_000)}` }],
    });
    expect(big.status).toBe(400);
    expect(await big.json()).toEqual(err('request.too-large'));
    expect(await t.batchStore.list(t.a.org, { limit: 10 })).toEqual([]);
  });

  it('accepts bodies over 128 KiB only on /v1/batches', async () => {
    const long = Array.from({ length: 200 }, (_, i) => ({
      url: `https://s${i}.example/${'p'.repeat(900)}`,
    }));
    expect((await t.create({ tool: 'parse', items: long })).status).toBe(202);
    const tool = await post(
      t.app,
      '/v1/parse',
      { url: `https://a.example/${'x'.repeat(140_000)}` },
      t.a.auth,
    );
    expect(await tool.json()).toEqual(err('request.too-large'));
  });

  it('refuses with 429 a batch that does not fit in the daily quota, reserving nothing (FR-032)', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await t.create({ tool: 'parse', items: urls(1000) });
      expect(res.status).toBe(202);
      const { id } = (await res.json()) as { id: string };
      expect((await t.call('DELETE', `/v1/batches/${id}`)).status).toBe(204);
    }
    const over = await t.create({ tool: 'parse', items: urls(1) });
    expect(over.status).toBe(429);
    expect(await conforms(over, 'post', '/batches')).toMatchObject(err('quota.exceeded'));
    expect(Number(over.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(over.headers.get('RateLimit-Remaining')).toBe('0');
    expect(await t.batchStore.list(t.a.org, { limit: 10 })).toEqual([]);
    // The other organization has its own quota.
    expect((await t.create({ tool: 'parse', items: urls(1) }, t.b.auth)).status).toBe(202);
  });

  it('does not touch the limits of the individual tools (FR-030)', async () => {
    const before = await post(t.app, '/v1/parse', { url: 'https://a.example/' }, t.a.auth);
    const remaining = Number(before.headers.get('RateLimit-Remaining'));
    await t.create({ tool: 'parse', items: urls(500) });
    const after = await post(t.app, '/v1/parse', { url: 'https://a.example/' }, t.a.auth);
    expect(Number(after.headers.get('RateLimit-Remaining'))).toBe(remaining - 1);
  });

  it('refuses a fourth active batch with 429 and Retry-After: 60, giving the items back (T041)', async () => {
    for (let i = 0; i < 3; i += 1)
      expect((await t.create({ tool: 'parse', items: urls(1) })).status).toBe(202);
    const fourth = await t.create({ tool: 'parse', items: urls(1) });
    expect(fourth.status).toBe(429);
    expect(fourth.headers.get('Retry-After')).toBe('60');
    expect(await fourth.json()).toMatchObject(err('quota.exceeded'));
    const [first] = await t.batchStore.list(t.a.org, { limit: 1 });
    await t.batchStore.cancel(t.a.org, first!.id, new Date(T0));
    const fifth = await t.create({ tool: 'parse', items: urls(1) });
    expect(fifth.status).toBe(202);
    // 4 reserved items: the refused one was given back.
    expect(fifth.headers.get('RateLimit-Remaining')).toBe('9996');
  });
});

describe('reading and managing a batch (005)', () => {
  let t: Awaited<ReturnType<typeof setup>>;
  let id: string;
  beforeEach(async () => {
    t = await setup();
    const res = await t.create({ tool: 'parse', items: [...urls(2), {}] });
    id = ((await res.json()) as { id: string }).id;
  });

  it('shows the batch and its results as the contract says', async () => {
    const got = await t.call('GET', `/v1/batches/${id}`);
    expect(got.status).toBe(200);
    expect(await conforms(got, 'get', '/batches/{id}')).toMatchObject({
      id,
      counts: { total: 3, error: 1 },
    });
    const page = await t.call('GET', `/v1/batches/${id}/results?limit=2`);
    expect(page.status).toBe(200);
    expect(await conforms(page, 'get', '/batches/{id}/results')).toMatchObject({
      items: [
        { position: 0, status: 'pending' },
        { position: 1, status: 'pending' },
      ],
      nextCursor: 2,
    });
    const rest = await t.call('GET', `/v1/batches/${id}/results?cursor=2`);
    expect(await conforms(rest, 'get', '/batches/{id}/results')).toMatchObject({
      items: [{ position: 2, status: 'error', error: err('request.invalid') }],
    });
    expect(got.headers.get('RateLimit-Limit')).toBe('3600');
  });

  it('lists the batches of the organization, newest first (T034)', async () => {
    await t.create({ tool: 'clean', items: urls(1) });
    const list = await t.call('GET', '/v1/batches?limit=1');
    const body = await conforms(list, 'get', '/batches');
    expect((body?.batches as Array<{ tool: string }>).map((b) => b.tool)).toEqual(['clean']);
    expect(body?.nextCursor).toEqual(expect.any(String));
    const next = await t.call('GET', `/v1/batches?limit=1&cursor=${String(body?.nextCursor)}`);
    const rest = await conforms(next, 'get', '/batches');
    expect((rest?.batches as Array<{ id: string }>).map((b) => b.id)).toEqual([id]);
    expect(rest).not.toHaveProperty('nextCursor');
    const other = await conforms(await t.call('GET', '/v1/batches', t.b.auth), 'get', '/batches');
    expect(other?.batches).toEqual([]);
  });

  it('cancels once, then answers 409 batch.finished (T034)', async () => {
    const cancelled = await t.call('POST', `/v1/batches/${id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(await conforms(cancelled, 'post', '/batches/{id}/cancel')).toMatchObject({
      status: 'cancelled',
    });
    const again = await t.call('POST', `/v1/batches/${id}/cancel`);
    expect(again.status).toBe(409);
    expect(await conforms(again, 'post', '/batches/{id}/cancel')).toEqual(err('batch.finished'));
    const page = await t.call('GET', `/v1/batches/${id}/results`);
    expect(((await page.json()) as { items: unknown[] }).items).toEqual([
      { position: 0, status: 'skipped' },
      { position: 1, status: 'skipped' },
      { position: 2, status: 'error', error: err('request.invalid') },
    ]);
  });

  it('deletes with 204, and then the batch is gone (T034)', async () => {
    const deleted = await t.call('DELETE', `/v1/batches/${id}`);
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
    const gone = await t.call('GET', `/v1/batches/${id}`);
    expect(gone.status).toBe(404);
    expect(await conforms(gone, 'get', '/batches/{id}')).toEqual(err('batch.not-found'));
    expect((await t.call('DELETE', `/v1/batches/${id}`)).status).toBe(404);
  });

  it("answers another organization's batch exactly like an unknown id (FR-025, SC-006)", async () => {
    const unknown = '00000000-0000-4000-8000-999999999999';
    const ops: Array<[string, (x: string) => string]> = [
      ['GET', (x) => `/v1/batches/${x}`],
      ['GET', (x) => `/v1/batches/${x}/results`],
      ['POST', (x) => `/v1/batches/${x}/cancel`],
      ['DELETE', (x) => `/v1/batches/${x}`],
    ];
    for (const [method, path] of ops) {
      const theirs = await t.call(method, path(id), t.b.auth);
      const none = await t.call(method, path(unknown), t.b.auth);
      const junk = await t.call(method, path('not-an-id'), t.b.auth);
      for (const res of [theirs, none, junk]) {
        expect(res.status, `${method} ${path('x')}`).toBe(404);
        expect(await res.json()).toEqual(err('batch.not-found'));
      }
    }
    expect((await t.call('GET', `/v1/batches/${id}`)).status).toBe(200);
  });

  it('requires a key on every operation', async () => {
    for (const [method, path] of [
      ['GET', '/v1/batches'],
      ['GET', `/v1/batches/${id}`],
      ['GET', `/v1/batches/${id}/results`],
      ['POST', `/v1/batches/${id}/cancel`],
      ['DELETE', `/v1/batches/${id}`],
    ] as const) {
      const res = await t.app.request(path, { method });
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(await res.json()).toEqual(err('auth.missing'));
    }
  });
});

describe('a batch store that does not answer (FR-045)', () => {
  it('answers 503 batch.unavailable on batches while the tools keep working', async () => {
    const broken = new Proxy({} as BatchStore, {
      get: () => async () => {
        throw new Error('down');
      },
    });
    const t = await setup({ batchStore: broken });
    const created = await t.create({ tool: 'parse', items: urls(2) });
    expect(created.status).toBe(503);
    expect(await conforms(created, 'post', '/batches')).toEqual(err('batch.unavailable'));
    expect(created.headers.get('Retry-After')).toBe('30');
    const read = await t.call('GET', '/v1/batches/00000000-0000-4000-8000-000000000001');
    expect(read.status).toBe(503);
    expect((await post(t.app, '/v1/clean', { url: 'https://a.example/' })).status).toBe(200);
  });
});
