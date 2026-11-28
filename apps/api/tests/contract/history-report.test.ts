/**
 * GET /v1/account/history/report (008/T015, contracts/api-reports.md): the file, its headers, the
 * same selection as the list, both formats describing the same entries, and every refusal.
 */
import { describe, expect, it } from 'vitest';
import { err, historySetup, TOOLS } from './history-harness.ts';

async function withEveryTool() {
  const t = await historySetup();
  for (const tool of TOOLS) {
    t.clock.set(t.clock.now() + 60_000);
    const res = await t.save(await t.entry(tool));
    if (res.status !== 201) throw new Error(`${tool}: ${res.status}`);
  }
  return t;
}
const report = (t: Awaited<ReturnType<typeof historySetup>>, query: string) =>
  t.call('GET', `/v1/account/history/report?${query}`);

/** The data records of a CSV (no quoted line breaks in these fixtures). */
const records = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .map((line) => line.split(','));

describe('GET /v1/account/history/report (008)', () => {
  it('writes the html document with the headers of the contract', async () => {
    const t = await withEveryTool();
    const res = await report(t, 'format=html&lang=es');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="urlkit-history-report-\d{4}-\d{2}-\d{2}\.html"$/,
    );
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('urlkit-report-format')).toBe('1.1.0');
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect(res.headers.get('ratelimit-limit')).toBe('30');
    const html = await res.text();
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Security Analysis');
  });

  it('writes the csv with one record per entry and the same entries as the document', async () => {
    const t = await withEveryTool();
    const res = await report(t, 'format=csv&lang=en');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8; header=present');
    expect(res.headers.get('content-disposition')).toMatch(/\.csv"$/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // The BOM (EF BB BF), checked on the bytes: a TextDecoder drops it.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder().decode(bytes);
    const [head, ...rows] = records(csv);
    expect(rows).toHaveLength(TOOLS.length);
    const tool = head?.indexOf('tool') ?? -1;
    // Newest first, as the list: the last saved tool comes first.
    expect(rows.map((r) => r[tool])).toEqual([...TOOLS].reverse());
    const html = await (await report(t, 'format=html&lang=en')).text();
    const urls = head?.indexOf('url') ?? -1;
    for (const r of rows) expect(html).toContain(String(r[urls]).replace(/&/g, '&amp;'));
  });

  it('selects exactly what the list selects with the same filters', async () => {
    const t = await withEveryTool();
    for (const filter of [
      'tool=security',
      'domain=https://WWW.EXAMPLE.com/x',
      'from=2026-01-01&to=2026-12-31',
    ]) {
      const list = await (await t.call('GET', `/v1/account/history?${filter}&limit=100`)).json();
      const listed = (list as { items: Array<{ tool: string }> }).items.map((i) => i.tool);
      const csv = await (await report(t, `format=csv&lang=es&${filter}`)).text();
      const [head, ...rows] = records(csv);
      const tool = head?.indexOf('tool') ?? -1;
      expect(
        rows.map((r) => r[tool]),
        filter,
      ).toEqual(listed);
    }
  });

  it('refuses a malformed query with request.invalid', async () => {
    const t = await withEveryTool();
    for (const q of [
      'lang=es',
      'format=html',
      'format=pdf&lang=es',
      'format=csv&lang=fr',
      'format=csv&lang=es&from=ayer',
    ]) {
      const res = await report(t, q);
      expect(res.status, q).toBe(400);
      expect(await res.json()).toEqual(err('request.invalid'));
    }
  });

  it('takes the session only: 401 without one and with an API key', async () => {
    const t = await withEveryTool();
    const none = await t.app.request('/v1/account/history/report?format=csv&lang=es');
    expect(none.status).toBe(401);
    expect(await none.json()).toEqual(err('auth.missing'));
    const keyed = await t.app.request('/v1/account/history/report?format=csv&lang=es', {
      headers: { authorization: 'Bearer uk_abc_def' },
    });
    expect(keyed.status).toBe(401);
    expect(await keyed.json()).toEqual(err('auth.invalid'));
  });

  it('answers 422 report.empty for an empty selection', async () => {
    const t = await historySetup();
    const res = await report(t, 'format=html&lang=es');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual(err('report.empty'));
    await t.save(await t.entry('clean'));
    const filtered = await report(t, 'format=html&lang=es&tool=dns');
    expect(filtered.status).toBe(422);
  });

  it('answers 422 report.too-many-entries above the maximum of the plan', async () => {
    const t = await historySetup();
    const one = await t.entry('clean');
    await t.save(one);
    const stored = await t.historyStore.get(t.accountId, one.id);
    if (!stored) throw new Error('saved');
    for (let i = 0; i < 1000; i++)
      await t.historyStore.insertWithin({ ...stored, id: crypto.randomUUID() }, 5000);
    const res = await report(t, 'format=csv&lang=es');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual(err('report.too-many-entries', { max: 1000, count: 1001 }));
  });

  it('answers 429 after 30 reports in an hour, and the tools keep working', async () => {
    const t = await historySetup();
    await t.save(await t.entry('clean'));
    for (let i = 0; i < 30; i++) expect((await report(t, 'format=csv&lang=es')).status).toBe(200);
    const res = await report(t, 'format=csv&lang=es');
    expect(res.status).toBe(429);
    expect(((await res.json()) as { code: string }).code).toBe('quota.exceeded');
    expect((await t.call('GET', '/v1/account/history')).status).toBe(200);
  });

  it('does not take «report» as the id of an entry', async () => {
    const t = await historySetup();
    const res = await t.call('GET', '/v1/account/history/report');
    expect(res.status).toBe(400);
    const entry = await t.entry('clean');
    await t.save(entry);
    expect((await t.call('GET', `/v1/account/history/${entry.id}`)).status).toBe(200);
  });
});
