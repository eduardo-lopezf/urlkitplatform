/**
 * The history service (007/T014, T029; data-model.md, «Reglas de validación al guardar»). Platform
 * logic, with MemoryHistoryStore and MemoryKeyStore and an injected clock; the domain comes from the
 * core's analyzeHost, never from a rule of its own.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { clean, explain, parseUrl } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import type { Account } from '../../../src/account/store.ts';
import { MemoryKeyStore } from '../../../src/auth/key-store.ts';
import { createHistoryService } from '../../../src/history/service.ts';
import { MemoryHistoryStore } from '../../../src/history/store.ts';

const T0 = Date.parse('2026-11-24T10:00:00Z');

async function setup(planId = 'trial') {
  let now = T0;
  const keys = new MemoryKeyStore(() => now);
  const store = new MemoryHistoryStore();
  const org = await keys.createOrganization({ name: `cuenta-${randomUUID().slice(0, 8)}`, planId });
  const account: Account = {
    id: randomUUID(),
    email: 'h@example.com',
    organizationId: org.id,
    createdAt: new Date(T0),
    lastActiveAt: new Date(T0),
    deletionWarnedAt: null,
  };
  const service = createHistoryService({ store, keys, now: () => now });
  return {
    keys,
    store,
    org,
    account,
    service,
    tick: (ms: number) => (now += ms),
  };
}

const cleanEntry = (url = 'https://www.Example.com/a?utm_source=x') => {
  const input = { url, mode: 'safe' as const, keep: [] };
  const result = clean({ ...input, catalog });
  if (!result.ok) throw new Error('clean failed');
  return { id: randomUUID(), tool: 'clean', input, result: result.value };
};

describe('history service: saving (007, US1)', () => {
  it('saves an entry with its primary URL, its registrable domain and the time', async () => {
    const t = await setup();
    const body = cleanEntry();
    const outcome = await t.service.save(t.account, body);
    expect(outcome).toEqual({
      kind: 'created',
      summary: {
        id: body.id,
        tool: 'clean',
        domain: 'example.com',
        primaryUrl: body.input.url,
        savedAt: new Date(T0).toISOString(),
      },
    });
    const stored = await t.store.get(t.account.id, body.id);
    expect(stored?.input).toEqual(body.input);
    expect(stored?.result).toEqual(body.result);
  });

  it('keeps the input and the result exactly as sent, key order included', async () => {
    const t = await setup();
    const body = cleanEntry();
    const reordered = Object.fromEntries(Object.entries(body.result).reverse());
    await t.service.save(t.account, { ...body, result: reordered });
    const stored = await t.store.get(t.account.id, body.id);
    expect(JSON.stringify(stored?.result)).toBe(JSON.stringify(reordered));
  });

  it('takes the primary URL from `a` in diff and from `target` in tls and dns', async () => {
    const t = await setup();
    const parse = parseUrl('https://a.example.org/x');
    if (!parse.ok) throw new Error('parse');
    const explained = explain({ url: 'https://sub.example.org/', catalog });
    if (!explained.ok) throw new Error('explain');
    expect(
      await t.service.save(t.account, {
        id: randomUUID(),
        tool: 'parse',
        input: { url: 'https://a.example.org/x' },
        result: parse.value,
      }),
    ).toMatchObject({ summary: { domain: 'example.org', primaryUrl: 'https://a.example.org/x' } });
    expect(
      await t.service.save(t.account, {
        id: randomUUID(),
        tool: 'explain',
        input: { url: 'https://sub.example.org/' },
        result: explained.value,
      }),
    ).toMatchObject({ summary: { domain: 'example.org' } });
    expect(t.service.primaryUrlOf('diff', { a: 'https://x.es/', b: 'https://y.es/' })).toBe(
      'https://x.es/',
    );
    expect(t.service.primaryUrlOf('tls', { target: 'example.com:8443' })).toBe('example.com:8443');
    expect(t.service.primaryUrlOf('dns', { target: 'example.com', scope: 'host' })).toBe(
      'example.com',
    );
  });

  it('uses the ASCII host when there is no registrable domain, and null when the URL does not parse', async () => {
    const t = await setup();
    expect(t.service.domainOf('https://192.0.2.1/')).toBe('192.0.2.1');
    expect(t.service.domainOf('http://localhost:8080/')).toBe('localhost');
    expect(t.service.domainOf('https://bücher.example/')).toBe('xn--bcher-kva.example');
    expect(t.service.domainOf('mailto:ana@example.com')).toBeNull();
  });

  it('saves an Explain URL result with the signals of 012, with no new field (012/T066)', async () => {
    const t = await setup();
    const input = {
      url: 'https://docs.google.com/forms/d/e/1FAIpQL/viewform?s=f4c1b8e2a97d6035e1b4c82af70d9165&rol=a&rol=b#https://example.net/',
    };
    const result = explain({ ...input, catalog });
    if (!result.ok) throw new Error('explain failed');
    expect(result.value.signals.map((s) => s.id)).toEqual([
      'nested-url-fragment',
      'shared-platform',
      'payload-repeated-param',
      'secret-token',
    ]);
    const body = { id: randomUUID(), tool: 'explain', input, result: result.value };
    expect(await t.service.save(t.account, body)).toMatchObject({ kind: 'created' });
  });

  it('refuses an inactive organization first (FR-008)', async () => {
    const t = await setup();
    await t.keys.setStatus(t.org.id, 'inactive');
    expect(await t.service.save(t.account, { tool: 'nope' })).toEqual({
      kind: 'organization-inactive',
    });
  });

  it('refuses a plan without history (history.unavailable)', async () => {
    const t = await setup('anonymous');
    expect(await t.service.save(t.account, cleanEntry())).toEqual({ kind: 'unavailable' });
  });

  it('refuses an unknown tool, or an input or a result that is not the tool’s own', async () => {
    const t = await setup();
    const body = cleanEntry();
    expect(await t.service.save(t.account, { ...body, tool: 'nope' })).toEqual({
      kind: 'invalid',
    });
    expect(await t.service.save(t.account, { ...body, input: { url: 42 } })).toEqual({
      kind: 'invalid',
    });
    expect(await t.service.save(t.account, { ...body, result: { output: 'x' } })).toEqual({
      kind: 'invalid',
    });
    expect(await t.service.save(t.account, { ...body, tool: 'parse' })).toEqual({
      kind: 'invalid',
    });
    expect(await t.service.save(t.account, { ...body, id: 'not-a-uuid' })).toEqual({
      kind: 'invalid',
    });
    expect(await t.store.count(t.account.id)).toBe(0);
  });

  it('measures the UTF-8 bytes of { input, result } and refuses above the plan maximum, never truncating', async () => {
    const t = await setup();
    const body = cleanEntry();
    expect(t.service.sizeOf(body.input, body.result)).toBe(
      Buffer.byteLength(JSON.stringify({ input: body.input, result: body.result }), 'utf8'),
    );
    // 140 000 «ñ» are 280 000 bytes in UTF-8, though only 140 000 characters.
    const long = { ...body, result: { ...body.result, unwrapped: ['ñ'.repeat(140_000)] } };
    expect(await t.service.save(t.account, long)).toEqual({ kind: 'too-large', max: 262_144 });
    expect(await t.store.count(t.account.id)).toBe(0);
  });

  it('returns the stored entry for a repeated id and creates nothing; another account’s id is a conflict', async () => {
    const t = await setup();
    const body = cleanEntry();
    await t.service.save(t.account, body);
    t.tick(60_000);
    const again = await t.service.save(t.account, body);
    expect(again).toMatchObject({
      kind: 'exists',
      summary: { id: body.id, savedAt: new Date(T0).toISOString() },
    });
    const other = await setup();
    await other.store.insertWithin(
      {
        id: body.id,
        accountId: randomUUID(),
        tool: 'clean',
        domain: null,
        primaryUrl: 'x',
        input: {},
        result: {},
        sizeBytes: 2,
        savedAt: new Date(T0),
      },
      10,
    );
    expect(await other.service.save(other.account, body)).toEqual({ kind: 'conflict' });
  });

  it('refuses a full history with its maximum, and deletes nothing', async () => {
    const t = await setup();
    for (let i = 0; i < 1000; i++)
      await t.store.insertWithin(
        {
          id: randomUUID(),
          accountId: t.account.id,
          tool: 'clean',
          domain: 'example.com',
          primaryUrl: 'https://example.com/',
          input: {},
          result: {},
          sizeBytes: 2,
          savedAt: new Date(T0),
        },
        1000,
      );
    expect(await t.service.save(t.account, cleanEntry())).toEqual({ kind: 'full', max: 1000 });
    expect(await t.store.count(t.account.id)).toBe(1000);
  });

  it('lists newest first with an opaque cursor, the total and the maximum', async () => {
    const t = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const body = cleanEntry();
      ids.unshift(body.id);
      await t.service.save(t.account, body);
      t.tick(1000);
    }
    const first = await t.service.list(t.account, { limit: 2 });
    if (first.kind !== 'ok') throw new Error(first.kind);
    expect(first.value.items.map((i) => i.id)).toEqual(ids.slice(0, 2));
    expect(first.value).toMatchObject({ total: 3, max: 1000 });
    const cursor = first.value.nextCursor ?? '';
    const second = await t.service.list(t.account, { limit: 2, cursor });
    if (second.kind !== 'ok') throw new Error(second.kind);
    expect(second.value.items.map((i) => i.id)).toEqual(ids.slice(2));
    expect(second.value.nextCursor).toBeUndefined();
    expect(await t.service.list(t.account, { limit: 2, cursor: 'garbage' })).toEqual({
      kind: 'invalid-cursor',
    });
  });
});

describe('history service: finding, downloading and deleting (007, US3)', () => {
  async function filled() {
    const t = await setup();
    const save = async (url: string) => {
      const body = cleanEntry(url);
      await t.service.save(t.account, body);
      return body.id;
    };
    const a = await save('https://www.example.com/a?utm_source=x');
    t.tick(86_400_000);
    const b = await save('https://sub.example.com/b');
    t.tick(86_400_000);
    const c = await save('https://otro.es/c');
    return { ...t, ids: { a, b, c } };
  }
  const idsOf = (outcome: Awaited<ReturnType<ReturnType<typeof createHistoryService>['list']>>) =>
    outcome.kind === 'ok' ? outcome.value.items.map((i) => i.id) : [];

  it('normalizes the domain filter to the registrable domain', async () => {
    const t = await filled();
    for (const domain of ['Example.COM', 'https://www.example.com/x', 'example.com'])
      expect(idsOf(await t.service.list(t.account, { limit: 10, domain }))).toEqual([
        t.ids.b,
        t.ids.a,
      ]);
    expect(idsOf(await t.service.list(t.account, { limit: 10, domain: 'nada.es' }))).toEqual([]);
  });

  it('takes from and to as whole UTC days, both included', async () => {
    const t = await filled();
    const day = (offset: number) => new Date(T0 + offset * 86_400_000).toISOString().slice(0, 10);
    expect(idsOf(await t.service.list(t.account, { limit: 10, from: day(1) }))).toEqual([
      t.ids.c,
      t.ids.b,
    ]);
    expect(idsOf(await t.service.list(t.account, { limit: 10, to: day(1) }))).toEqual([
      t.ids.b,
      t.ids.a,
    ]);
    expect(idsOf(await t.service.list(t.account, { limit: 10, from: day(1), to: day(1) }))).toEqual(
      [t.ids.b],
    );
  });

  it('filters by tool', async () => {
    const t = await filled();
    expect(idsOf(await t.service.list(t.account, { limit: 10, tool: 'clean' }))).toHaveLength(3);
    expect(idsOf(await t.service.list(t.account, { limit: 10, tool: 'security' }))).toEqual([]);
  });

  it('exports every entry, oldest first, without the account or the size', async () => {
    const t = await filled();
    const seen = [];
    for await (const e of t.service.export(t.account)) seen.push(e);
    expect(seen.map((e) => e.id)).toEqual([t.ids.a, t.ids.b, t.ids.c]);
    expect(Object.keys(seen[0] ?? {}).sort()).toEqual(
      ['domain', 'id', 'input', 'primaryUrl', 'result', 'savedAt', 'tool'].sort(),
    );
  });

  it('deletes one entry, and all of them only with «delete-all»', async () => {
    const t = await filled();
    expect(await t.service.delete(t.account, t.ids.a)).toBe(true);
    expect(await t.service.delete(t.account, t.ids.a)).toBe(false);
    expect(await t.service.deleteAll(t.account, 'borrar')).toEqual({ kind: 'confirm-mismatch' });
    expect(await t.service.deleteAll(t.account, 'delete-all')).toEqual({
      kind: 'deleted',
      deleted: 2,
    });
    expect(await t.store.count(t.account.id)).toBe(0);
  });

  it('lets an inactive organization list, read, export and delete (FR-008)', async () => {
    const t = await filled();
    await t.keys.setStatus(t.org.id, 'inactive');
    expect(idsOf(await t.service.list(t.account, { limit: 10 }))).toHaveLength(3);
    expect(await t.service.get(t.account, t.ids.a)).toMatchObject({ id: t.ids.a });
    let exported = 0;
    for await (const _ of t.service.export(t.account)) exported++;
    expect(exported).toBe(3);
    expect(await t.service.delete(t.account, t.ids.a)).toBe(true);
    expect(await t.service.save(t.account, cleanEntry())).toEqual({
      kind: 'organization-inactive',
    });
  });
});
