/**
 * The row of each tool in a report (008/T005, research R3, data-model.md «Fila»). Each result is the
 * real 200 body of the tool's own endpoint, from the history contract harness; the row only selects
 * and counts what the tool already said, as values and codes, never text.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { TOOL_RESULTS } from '@urlkit/contracts';
import type { StorableToolId } from '@urlkit/core';
import { ROW_COLUMNS, csvColumnsOf, rowOf } from '../../../src/reports/rows.ts';
import { historySetup, TOOLS } from '../../contract/history-harness.ts';

type Result = Record<string, unknown>;
const results = {} as Record<StorableToolId, Result>;

beforeAll(async () => {
  const h = await historySetup();
  for (const tool of TOOLS) results[tool] = await h.resultOf(tool);
});

const isMessageRef = (v: unknown) =>
  typeof v === 'object' && v !== null && typeof (v as { code?: unknown }).code === 'string';

describe('report rows (008)', () => {
  it('has a row function and a column list for every tool of the contract', () => {
    expect(Object.keys(ROW_COLUMNS).sort()).toEqual(Object.keys(TOOL_RESULTS).sort());
  });

  it.each(TOOLS)('gives %s exactly its columns, as values and codes, never text', (tool) => {
    const cells = rowOf(tool, results[tool]);
    expect(Object.keys(cells).sort()).toEqual(ROW_COLUMNS[tool].map((c) => c.name).sort());
    for (const column of ROW_COLUMNS[tool]) {
      const cell = cells[column.name];
      if (column.kind === 'codes') {
        expect(Array.isArray(cell), `${tool}.${column.name}`).toBe(true);
        for (const ref of cell as unknown[]) {
          expect(isMessageRef(ref)).toBe(true);
          expect(ref).not.toHaveProperty('text');
        }
      } else {
        expect(['string', 'number', 'boolean', 'object']).toContain(typeof cell);
        if (typeof cell === 'object') expect(cell).toBeNull();
      }
    }
  });

  it('takes Smart Cleaner output, changes and counts from the result', () => {
    const r = results.clean as { output: string; changed: boolean; removed: unknown[] };
    expect(rowOf('clean', r)).toMatchObject({
      output: r.output,
      changed: r.changed,
      removed: r.removed.length,
      mode: 'safe',
    });
  });

  it('reports the final URL, hops, stop reason and flags of Redirect Inspector', () => {
    const r = results.inspect as { final: string | null; hops: unknown[]; stopReason: string };
    expect(rowOf('inspect', r)).toMatchObject({
      final: r.final,
      hops: r.hops.length,
      stop: r.stopReason,
    });
    const flagged = {
      ...r,
      hops: [
        { flags: ['domain-change'] },
        { flags: ['https-downgrade', 'domain-change'] },
        { flags: [] },
      ],
    };
    expect(rowOf('inspect', flagged).flags).toBe('domain-change; https-downgrade');
  });

  it.each(['challenge', 'computed-redirect', 'cookie-loop', 'form-submit'])(
    'writes the 013, 016 and 017 stop reason %s in the same stop column, with no final URL',
    (stopReason) => {
      const r = results.inspect as Result;
      const cells = rowOf('inspect', { ...r, final: null, stopReason });
      expect(cells).toMatchObject({ final: null, stop: stopReason });
      expect(Object.keys(cells).sort()).toEqual(ROW_COLUMNS.inspect.map((c) => c.name).sort());
    },
  );

  it('adds no column for the domains of a chain (016 T056: the CSV format does not change)', () => {
    const r = results.inspect as Result;
    const cells = rowOf('inspect', { ...r, domains: 3 });
    expect(Object.keys(cells).sort()).toEqual(ROW_COLUMNS.inspect.map((c) => c.name).sort());
    expect(Object.values(cells)).not.toContain(3);
  });

  it('counts Security Analysis findings by severity and lists the high codes', () => {
    const findings = [
      { code: 'explain.signal.lookalike', severity: 'high', tool: 'explain' },
      { code: 'tls.expired', severity: 'high', tool: 'tls', params: { days: 3 } },
      { code: 'headers.hsts.missing', severity: 'medium', tool: 'headers' },
      { code: 'dns.no-caa', severity: 'info', tool: 'dns' },
    ];
    const cells = rowOf('security', { ...results.security, findings, text: 'x' });
    expect(cells).toMatchObject({ high: 2, medium: 1, low: 0, info: 1 });
    expect(cells.high_findings).toEqual([
      { code: 'explain.signal.lookalike' },
      { code: 'tls.expired', params: { days: 3 } },
    ]);
  });

  it('counts the listed hops, the lists not consulted and the matches of reputation (010/T039)', () => {
    const listed = {
      sourceId: 'l',
      state: 'listed',
      match: 'url',
      category: 'phishing',
      originalCategory: '*',
    };
    const cells = rowOf('reputation', {
      ...results.reputation,
      finalUrl: 'https://p.example.com/',
      hops: [
        { url: 'https://s.example.com/', sources: [{ sourceId: 'l', state: 'not-listed' }] },
        { url: 'https://p.example.com/', sources: [listed] },
      ],
      scope: {
        consulted: ['l'],
        notConsulted: [{ sourceId: 'm', reason: { code: 'reputation.source.not-loaded' } }],
      },
      findings: [
        { code: 'reputation.listed.url', severity: 'high', tool: 'reputation', params: { hop: 1 } },
        { code: 'reputation.stale', severity: 'info', tool: 'reputation', params: { source: 'l' } },
      ],
    });
    expect(cells).toEqual({
      final: 'https://p.example.com/',
      listed: 1,
      not_consulted: 1,
      matches: [{ code: 'reputation.listed.url', params: { hop: 1 } }],
    });
    expect(csvColumnsOf('reputation')).toEqual([
      'reputation_final',
      'reputation_listed',
      'reputation_not_consulted',
      'reputation_matches_codes',
      'reputation_matches_text',
    ]);
  });

  it('names the CSV columns with the tool prefix and splits codes into code and text', () => {
    expect(csvColumnsOf('security')).toEqual(
      expect.arrayContaining([
        'security_final',
        'security_high',
        'security_high_findings_codes',
        'security_high_findings_text',
      ]),
    );
    expect(csvColumnsOf('clean')[0]).toBe('clean_output');
  });
});
