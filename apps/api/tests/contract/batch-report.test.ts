/**
 * GET /v1/batches/{id}/report (008/T025, contracts/api-reports.md): the report of a completed or
 * cancelled batch, its items in the order sent, with results and errors; and every refusal. The
 * batch and its results do not change.
 */
import { describe, expect, it } from 'vitest';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { MemoryBatchStore } from '../../src/batch/store.ts';
import { createWorker } from '../../src/batch/worker.ts';
import { noUsageRecorder } from '../../src/usage/record.ts';
import { post, T0, testApp } from '../helpers.ts';

const err = (code: string, params?: Record<string, number>) => ({
  code,
  message: { code, ...(params ? { params } : {}) },
});

async function setup(planId = 'organization') {
  const keys = new MemoryKeyStore(() => T0);
  const issue = async (name: string) => {
    const org = await keys.createOrganization({ name, planId });
    const key = generateKey();
    await keys.createKey(org.id, key.id, hashSecret(key.secret));
    return { org: org.id, auth: { authorization: `Bearer ${key.key}` } };
  };
  const batchStore = new MemoryBatchStore();
  const harness = testApp({
    keyVerifier: createKeyVerifier({ store: keys, now: () => T0 }),
    batchStore,
  });
  const a = await issue('A');
  const b = await issue('B');
  const create = async (items: unknown[], tool = 'clean') => {
    const res = await post(harness.app, '/v1/batches', { tool, items }, a.auth);
    return ((await res.json()) as { id: string }).id;
  };
  const drain = () =>
    createWorker({
      store: batchStore,
      tools: harness.deps,
      usage: noUsageRecorder,
      logger: harness.deps.logger,
      now: () => T0,
    }).drain();
  const report = (id: string, query: string, auth = a.auth) =>
    harness.app.request(`/v1/batches/${id}/report?${query}`, { headers: auth });
  return { ...harness, batchStore, a, b, create, drain, report };
}

/** Twenty entries: eighteen good ones and two that are no URL, which the tool answers with an error. */
const TWENTY = Array.from({ length: 20 }, (_, i) =>
  i === 4 || i === 13
    ? { url: 'no es una url' }
    : { url: `https://s${i}.example.org/p?utm_source=x` },
);
const records = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .map((l) => l.split(','));

describe('GET /v1/batches/{id}/report (008)', () => {
  it('reports a completed batch in both formats, in the order sent, results and errors', async () => {
    const t = await setup();
    const id = await t.create(TWENTY);
    await t.drain();
    const csvRes = await t.report(id, 'format=csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-disposition')).toBe(
      `attachment; filename="urlkit-batch-${id}-report.csv"`,
    );
    expect(csvRes.headers.get('cache-control')).toBe('no-store');
    expect(csvRes.headers.get('urlkit-report-format')).toBe('1.1.0');
    const [head, ...rows] = records(await csvRes.text());
    expect(rows).toHaveLength(20);
    const col = (name: string) => head?.indexOf(name) ?? -1;
    expect(rows.map((r) => r[col('position')])).toEqual(TWENTY.map((_, i) => String(i + 1)));
    expect(rows.map((r) => r[col('status')]).filter((s) => s === 'error')).toHaveLength(2);
    // What was sent, as sent: the row of an error keeps its input.
    expect(rows[4]?.[col('url')]).toBe('no es una url');
    expect(rows[4]?.[col('error_code')]).toBe('url.invalid');
    expect(rows[0]?.[col('url')]).toBe('https://s0.example.org/p?utm_source=x');
    // English by default.
    expect(rows[4]?.[col('error_text')]).toMatch(/[A-Za-z]/);
    expect(rows[0]?.[col('report_source')]).toBe(`batch:${id}`);

    const htmlRes = await t.report(id, 'format=html&lang=es');
    expect(htmlRes.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(htmlRes.headers.get('content-security-policy')).toContain('sandbox');
    const html = await htmlRes.text();
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Entradas por estado');
    // The summary says what the rows say: 18 analyzed, 2 errors.
    expect(html).toMatch(/Analizada<\/th><td>18</);
    expect(html).toMatch(/Error<\/th><td>2</);
  });

  it('shows the items a cancelled batch did not analyze as cancelled', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 3));
    await t.app.request(`/v1/batches/${id}/cancel`, { method: 'POST', headers: t.a.auth });
    const [head, ...rows] = records(await (await t.report(id, 'format=csv')).text());
    expect(rows.map((r) => r[head?.indexOf('status') ?? -1])).toEqual([
      'skipped',
      'skipped',
      'skipped',
    ]);
  });

  it('answers 409 batch.not-finished while the batch is queued', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 2));
    const res = await t.report(id, 'format=csv');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(err('batch.not-finished'));
  });

  it('answers 404 batch.not-found for another organization, an unknown id or a deleted batch', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 1));
    await t.drain();
    for (const res of [
      await t.report(id, 'format=csv', t.b.auth),
      await t.report('00000000-0000-4000-8000-000000000000', 'format=csv'),
    ]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(err('batch.not-found'));
    }
    await t.app.request(`/v1/batches/${id}`, { method: 'DELETE', headers: t.a.auth });
    expect((await t.report(id, 'format=html')).status).toBe(404);
  });

  it('takes a key only: 401 without one and with a session token', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 1));
    await t.drain();
    const none = await t.app.request(`/v1/batches/${id}/report?format=csv`);
    expect(none.status).toBe(401);
    expect(await none.json()).toEqual(err('auth.missing'));
    const session = await t.report(id, 'format=csv', {
      authorization: `Bearer uks_abcdefghjkmn_${'s'.repeat(43)}`,
    });
    expect(session.status).toBe(401);
  });

  it('refuses a malformed query with request.invalid', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 1));
    await t.drain();
    for (const q of ['', 'format=pdf', 'format=csv&lang=fr']) {
      const res = await t.report(id, q);
      expect(res.status, q).toBe(400);
      expect(await res.json()).toEqual(err('request.invalid'));
    }
  });

  it('answers 429 after 30 reports in an hour on the organization', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 1));
    await t.drain();
    for (let i = 0; i < 30; i++) expect((await t.report(id, 'format=csv')).status).toBe(200);
    const res = await t.report(id, 'format=csv');
    expect(res.status).toBe(429);
    expect(((await res.json()) as { code: string }).code).toBe('quota.exceeded');
    expect((await t.app.request(`/v1/batches/${id}`, { headers: t.a.auth })).status).toBe(200);
  });

  it('changes neither the results nor the expiry of the batch', async () => {
    const t = await setup();
    const id = await t.create(TWENTY.slice(0, 3));
    await t.drain();
    const before = await (
      await t.app.request(`/v1/batches/${id}/results`, { headers: t.a.auth })
    ).text();
    await t.report(id, 'format=html');
    await t.report(id, 'format=csv');
    const after = await (
      await t.app.request(`/v1/batches/${id}/results`, { headers: t.a.auth })
    ).text();
    expect(after).toBe(before);
  });
});
