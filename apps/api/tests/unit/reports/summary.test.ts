/**
 * The summary of a report (008/T007, FR-011, FR-013). Every figure is a sum over the rows, so the
 * property test recomputes each one from the rows of random mixes.
 */
import { describe, expect, it } from 'vitest';
import type { StorableToolId } from '@urlkit/core';
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import { summarize, type Row } from '../../../src/reports/summary.ts';

let n = 0;
function row(tool: StorableToolId, cells: Row['cells'], over: Partial<Row> = {}): Row {
  n += 1;
  return {
    position: n,
    tool,
    at: '2026-11-26T10:00:00.000Z',
    url: `https://site${n % 3}.example/`,
    domain: `site${n % 3}.example`,
    status: 'done',
    error: null,
    catalogVersion: '1.3.0',
    cells,
    ...over,
  };
}
const sec = (high: number, medium = 0) =>
  row('security', { final: null, high, medium, low: 0, info: 0, high_findings: [] });

describe('report summary (008)', () => {
  it('counts entries by tool in the fixed order of the ten tools', () => {
    const s = summarize([sec(1), row('clean', { changed: true, removed: 2 }), sec(0)], 'history');
    expect(s.byTool).toEqual([
      { tool: 'clean', count: 1 },
      { tool: 'security', count: 2 },
    ]);
    expect(STORABLE_TOOL_IDS.indexOf('clean')).toBeLessThan(STORABLE_TOOL_IDS.indexOf('security'));
  });

  it('keeps the ten domains with most entries, ties alphabetical, and the rest as others', () => {
    const rows: Row[] = [];
    for (let i = 0; i < 12; i++)
      for (let k = 0; k <= i % 4; k++)
        rows.push(row('parse', {}, { domain: `d${String(i).padStart(2, '0')}.example` }));
    rows.push(row('parse', {}, { domain: null }));
    const s = summarize(rows, 'history');
    expect(s.byDomain.top).toHaveLength(10);
    expect(s.byDomain.top[0]).toEqual({ domain: 'd03.example', count: 4 });
    expect(s.byDomain.top[1]).toEqual({ domain: 'd07.example', count: 4 });
    const shown = s.byDomain.top.reduce((a, d) => a + d.count, 0);
    expect(shown + s.byDomain.others + s.byDomain.none).toBe(rows.length);
    expect(s.byDomain.none).toBe(1);
  });

  it('gives status and error codes only for batches', () => {
    const rows = [
      sec(1),
      row('security', null, { status: 'error', error: { code: 'url.invalid' } }),
      row('security', null, { status: 'error', error: { code: 'url.invalid' } }),
      row('security', null, { status: 'skipped' }),
    ];
    expect(summarize(rows, 'history').byStatus).toBeUndefined();
    const s = summarize(rows, 'batch');
    expect(s.byStatus).toEqual({ done: 1, error: 2, skipped: 1 });
    expect(s.errors).toEqual([{ code: 'url.invalid', count: 2 }]);
  });

  it('gives the highlights of research R3, counting only done rows', () => {
    const s = summarize(
      [
        sec(2, 1),
        sec(0, 3),
        row('security', null, { status: 'skipped' }),
        row('tls', { days_remaining: -1, blocked: [] }),
        row('tls', { days_remaining: 10, blocked: [] }),
        row('tls', { days_remaining: 90, blocked: [{ code: 'inspect.blocked.private' }] }),
        row('inspect', { flags: 'domain-change; https-downgrade', stop: 'final' }),
        row('inspect', { flags: '', stop: 'loop' }),
        // 013: a challenge page is not the destination either.
        row('inspect', { flags: '', stop: 'challenge' }),
      ],
      'batch',
    );
    expect(s.highlights.security).toEqual([
      { key: 'with_high', value: 1 },
      { key: 'high', value: 2 },
      { key: 'medium', value: 4 },
      { key: 'low', value: 0 },
      { key: 'info', value: 0 },
    ]);
    expect(s.highlights.tls).toEqual([
      { key: 'expired', value: 1 },
      { key: 'expiring', value: 1 },
      { key: 'blocked', value: 1 },
    ]);
    expect(s.highlights.inspect).toEqual([
      { key: 'domain_change', value: 1 },
      { key: 'https_downgrade', value: 1 },
      { key: 'not_final', value: 2 },
    ]);
    expect(s.highlights.clean).toBeUndefined();
  });

  it('lists the distinct catalog versions in order', () => {
    const s = summarize(
      [
        sec(0),
        row('clean', {}, { catalogVersion: '1.2.0' }),
        row('diff', {}, { catalogVersion: null }),
      ],
      'history',
    );
    expect(s.versions).toEqual(['1.2.0', '1.3.0']);
  });

  it('every figure equals the sum recomputed from the rows, for random mixes', () => {
    let seed = 7;
    const rnd = (k: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % k);
    for (let round = 0; round < 50; round++) {
      const rows: Row[] = [];
      for (let i = 0, size = 1 + rnd(40); i < size; i++) {
        const status = (['done', 'done', 'error', 'skipped'] as const)[rnd(4)] ?? 'done';
        rows.push(
          status === 'done'
            ? sec(rnd(3), rnd(3))
            : row('security', null, {
                status,
                error: status === 'error' ? { code: 'url.invalid' } : null,
              }),
        );
      }
      const s = summarize(rows, 'batch');
      const done = rows.filter((r) => r.status === 'done');
      const sum = (k: string) => done.reduce((a, r) => a + Number(r.cells?.[k] ?? 0), 0);
      const h = Object.fromEntries((s.highlights.security ?? []).map((x) => [x.key, x.value]));
      expect(s.byTool.reduce((a, t) => a + t.count, 0)).toBe(rows.length);
      expect((s.byStatus?.done ?? 0) + (s.byStatus?.error ?? 0) + (s.byStatus?.skipped ?? 0)).toBe(
        rows.length,
      );
      if (done.length) {
        expect(h.high).toBe(sum('high'));
        expect(h.medium).toBe(sum('medium'));
        expect(h.with_high).toBe(done.filter((r) => Number(r.cells?.high) > 0).length);
      }
    }
  });
});
