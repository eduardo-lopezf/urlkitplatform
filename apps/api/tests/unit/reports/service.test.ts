/**
 * The report service (008/T014, T024; research R6): the source, empty, maximum and plan checks, the
 * rows in the source's order and the metadata of the report. It only reads: the stores are never
 * written.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { clean, explain } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import type { Account } from '../../../src/account/store.ts';
import { MemoryKeyStore } from '../../../src/auth/key-store.ts';
import { MemoryBatchStore } from '../../../src/batch/store.ts';
import { createHistoryService } from '../../../src/history/service.ts';
import { MemoryHistoryStore } from '../../../src/history/store.ts';
import { createReportService } from '../../../src/reports/service.ts';

const T0 = Date.parse('2026-11-26T10:00:00Z');

async function setup(planId = 'trial') {
  let now = T0;
  const keys = new MemoryKeyStore(() => now);
  const historyStore = new MemoryHistoryStore();
  const batchStore = new MemoryBatchStore();
  const org = await keys.createOrganization({ name: `o-${randomUUID().slice(0, 8)}`, planId });
  const account: Account = {
    id: randomUUID(),
    email: 'r@example.com',
    organizationId: org.id,
    createdAt: new Date(T0),
    lastActiveAt: new Date(T0),
    deletionWarnedAt: null,
  };
  const history = createHistoryService({ store: historyStore, keys, now: () => now });
  const reports = createReportService({
    history,
    historyStore,
    batchStore,
    keys,
    now: () => now,
  });
  async function saveClean(url: string) {
    now += 60_000;
    const input = { url, mode: 'safe' as const, keep: [] };
    const result = clean({ ...input, catalog });
    if (!result.ok) throw new Error('clean');
    return history.save(account, { id: randomUUID(), tool: 'clean', input, result: result.value });
  }
  async function saveExplain(url: string) {
    now += 60_000;
    const result = explain({ url, catalog });
    if (!result.ok) throw new Error('explain');
    return history.save(account, {
      id: randomUUID(),
      tool: 'explain',
      input: { url },
      result: result.value,
    });
  }
  return { keys, historyStore, batchStore, org, planId, account, reports, saveClean, saveExplain };
}

describe('report service: history (008, US1)', () => {
  it('builds the report of the filtered selection, newest first, with its metadata', async () => {
    const t = await setup();
    await t.saveClean('https://www.example.com/a?utm_source=x');
    await t.saveExplain('https://login.example.com/x');
    await t.saveClean('https://shop.example.org/b?utm_medium=y');
    const outcome = await t.reports.historyReport(t.account, { tool: 'clean' });
    expect(outcome.kind).toBe('ok');
    if (outcome.kind !== 'ok') return;
    const { report } = outcome;
    expect(report).toMatchObject({
      format: '1.1.0',
      source: { kind: 'history' },
      selection: { tool: 'clean' },
      generatedAt: new Date(T0 + 3 * 60_000).toISOString(),
      count: 2,
    });
    expect(report.rows.map((r) => r.url)).toEqual([
      'https://shop.example.org/b?utm_medium=y',
      'https://www.example.com/a?utm_source=x',
    ]);
    expect(report.rows[0]).toMatchObject({
      position: 1,
      tool: 'clean',
      domain: 'example.org',
      status: 'done',
      error: null,
      catalogVersion: catalog.version,
    });
    expect(report.rows[0]?.cells).toMatchObject({ changed: true, removed: 1 });
    expect(report.summary.byTool).toEqual([{ tool: 'clean', count: 2 }]);
  });

  it('normalizes the domain filter as the list does', async () => {
    const t = await setup();
    await t.saveClean('https://www.example.com/a?utm_source=x');
    await t.saveClean('https://other.example.net/');
    const outcome = await t.reports.historyReport(t.account, {
      domain: 'https://WWW.Example.COM/z',
    });
    expect(outcome.kind === 'ok' && outcome.report.rows.map((r) => r.domain)).toEqual([
      'example.com',
    ]);
    expect(outcome.kind === 'ok' && outcome.report.selection).toEqual({ domain: 'example.com' });
  });

  it('refuses an empty selection', async () => {
    const t = await setup();
    expect(await t.reports.historyReport(t.account, {})).toEqual({ kind: 'empty' });
    await t.saveClean('https://www.example.com/');
    expect(await t.reports.historyReport(t.account, { tool: 'dns' })).toEqual({ kind: 'empty' });
  });

  it('refuses a selection above report.maxEntries without reading the entries', async () => {
    const t = await setup();
    const saved = await t.saveClean('https://www.example.com/');
    const one =
      saved.kind === 'created' ? await t.historyStore.get(t.account.id, saved.summary.id) : null;
    if (!one) throw new Error('saved');
    // 1 000 more copies straight into the store: the trial maximum is 1 000 per report.
    for (let i = 0; i < 1000; i++)
      await t.historyStore.insertWithin({ ...one, id: randomUUID() }, 5000);
    let read = 0;
    const original = t.historyStore.select.bind(t.historyStore);
    t.historyStore.select = (...[a, f, max, onEntry, size]: Parameters<typeof original>) =>
      original(a, f, max, (e) => ((read += 1), onEntry(e)), size);
    expect(await t.reports.historyReport(t.account, {})).toEqual({
      kind: 'too-many',
      max: 1000,
      count: 1001,
    });
    expect(read).toBe(0);
  });

  it('refuses a plan without reports', async () => {
    const t = await setup('anonymous');
    expect(await t.reports.historyReport(t.account, {})).toEqual({ kind: 'unavailable' });
  });

  it('still reports with the organization deactivated', async () => {
    const t = await setup();
    await t.saveClean('https://www.example.com/');
    await t.keys.setStatus(t.org.id, 'inactive');
    expect((await t.reports.historyReport(t.account, {})).kind).toBe('ok');
  });

  it('never writes the history', async () => {
    const t = await setup();
    await t.saveClean('https://www.example.com/');
    const before = JSON.stringify(await t.historyStore.list(t.account.id, { limit: 100 }));
    await t.reports.historyReport(t.account, {});
    expect(JSON.stringify(await t.historyStore.list(t.account.id, { limit: 100 }))).toBe(before);
  });
});

describe('report service: batches (008, US2)', () => {
  async function batchOf(t: Awaited<ReturnType<typeof setup>>, n: number, invalidAt = -1) {
    const items = Array.from({ length: n }, (_, i) =>
      i === invalidAt
        ? { input: null, error: { code: 'request.invalid', message: { code: 'request.invalid' } } }
        : { input: { url: `https://s${i}.example.com/p?utm_source=x`, mode: 'safe', keep: [] } },
    );
    const batch = await t.batchStore.create({
      organizationId: t.org.id,
      keyId: 'k1',
      tool: 'clean',
      options: {},
      items,
      now: new Date(T0),
    });
    if (batch === 'too-many-active') throw new Error('batch');
    return batch;
  }
  /** Runs every claimable item through the real tool, as the worker would. */
  async function work(t: Awaited<ReturnType<typeof setup>>, upTo = Infinity) {
    let done = 0;
    for (;;) {
      const claimed = await t.batchStore.claim({ now: new Date(T0), limit: 5 });
      if (!claimed.length) return;
      for (const item of claimed) {
        if (done++ >= upTo) return;
        const r = clean({ ...(item.input as { url: string; mode: 'safe'; keep: [] }), catalog });
        if (!r.ok) throw new Error('clean');
        await t.batchStore.complete(item, { kind: 'done', result: r.value as never }, new Date(T0));
      }
    }
  }

  it('refuses a batch still queued or running with not-finished', async () => {
    const t = await setup('organization');
    const batch = await batchOf(t, 3);
    expect(await t.reports.batchReport(t.org.id, t.planId, batch.id)).toEqual({
      kind: 'not-finished',
    });
    await work(t, 1);
    expect(await t.reports.batchReport(t.org.id, t.planId, batch.id)).toEqual({
      kind: 'not-finished',
    });
  });

  it('answers not-found for a missing batch or one of another organization', async () => {
    const t = await setup('organization');
    const batch = await batchOf(t, 1);
    await work(t);
    expect(await t.reports.batchReport(t.org.id, t.planId, randomUUID())).toEqual({
      kind: 'not-found',
    });
    const other = await t.keys.createOrganization({ name: 'otra', planId: 'organization' });
    expect(await t.reports.batchReport(other.id, t.planId, batch.id)).toEqual({
      kind: 'not-found',
    });
  });

  it('builds the rows in position order, with URL, domain, errors and the end date', async () => {
    const t = await setup('organization');
    const batch = await batchOf(t, 4, 2);
    await work(t);
    const outcome = await t.reports.batchReport(t.org.id, t.planId, batch.id);
    if (outcome.kind !== 'ok') throw new Error(outcome.kind);
    const { report } = outcome;
    expect(report.source).toEqual({
      kind: 'batch',
      id: batch.id,
      tool: 'clean',
      status: 'completed',
    });
    expect(report.selection).toBe('all');
    expect(report.rows.map((r) => [r.position, r.status, r.domain])).toEqual([
      [1, 'done', 'example.com'],
      [2, 'done', 'example.com'],
      [3, 'error', null],
      [4, 'done', 'example.com'],
    ]);
    expect(report.rows[0]?.url).toBe('https://s0.example.com/p?utm_source=x');
    expect(report.rows[2]).toMatchObject({
      url: null,
      error: { code: 'request.invalid' },
      cells: null,
    });
    const finished = (await t.batchStore.get(t.org.id, batch.id))?.finishedAt?.toISOString();
    expect(report.rows.every((r) => r.at === finished)).toBe(true);
    expect(report.summary.byStatus).toEqual({ done: 3, error: 1, skipped: 0 });
  });

  it('shows the items of a cancelled batch that were not analyzed as skipped', async () => {
    const t = await setup('organization');
    const batch = await batchOf(t, 3);
    await work(t, 1);
    await t.batchStore.cancel(t.org.id, batch.id, new Date(T0));
    const outcome = await t.reports.batchReport(t.org.id, t.planId, batch.id);
    if (outcome.kind !== 'ok') throw new Error(outcome.kind);
    expect(outcome.report.rows.map((r) => r.status)).toEqual(['done', 'skipped', 'skipped']);
  });

  it('refuses a batch above report.maxEntries', async () => {
    const t = await setup('trial');
    const batch = await batchOf(t, 1);
    await work(t);
    const big = { ...(await t.batchStore.get(t.org.id, batch.id))!, itemCount: 1001 };
    t.batchStore.get = async () => big;
    expect(await t.reports.batchReport(t.org.id, t.planId, batch.id)).toEqual({
      kind: 'too-many',
      max: 1000,
      count: 1001,
    });
  });

  it('changes neither the batch nor its expiry', async () => {
    const t = await setup('organization');
    const batch = await batchOf(t, 2);
    await work(t);
    const before = await t.batchStore.get(t.org.id, batch.id);
    const items = await t.batchStore.items(t.org.id, batch.id, 0, 10);
    await t.reports.batchReport(t.org.id, t.planId, batch.id);
    expect(await t.batchStore.get(t.org.id, batch.id)).toEqual(before);
    expect(await t.batchStore.items(t.org.id, batch.id, 0, 10)).toEqual(items);
  });
});
