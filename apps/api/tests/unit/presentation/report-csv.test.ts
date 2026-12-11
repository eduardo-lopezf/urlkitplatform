/**
 * The report CSV (008/T011, research R5, contracts/api-reports.md «CSV»). The output is parsed back
 * with a minimal RFC 4180 parser written here and compared cell by cell.
 */
import { describe, expect, it } from 'vitest';
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import vectorsFile from '../../fixtures/report-vectors.json' with { type: 'json' };
import { reportCsv } from '../../../src/presentation/report-csv.ts';
import { ROW_COLUMNS, csvColumnsOf } from '../../../src/reports/rows.ts';
import { summarize, type Report, type Row } from '../../../src/reports/summary.ts';

/** RFC 4180: quoted fields with doubled quotes, CRLF between records. */
function parse(csv: string): string[][] {
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' && csv[i + 1] === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      i++;
    } else field += ch;
  }
  if (field !== '' || record.length) {
    record.push(field);
    records.push(record);
  }
  return records;
}

const COMMON = [
  'position',
  'tool',
  'at',
  'url',
  'domain',
  'status',
  'error_code',
  'error_text',
  'catalog_version',
];
const TRAILING = ['report_source', 'report_selection', 'report_generated_at', 'report_format'];

const row = (over: Partial<Row> = {}): Row => ({
  position: 1,
  tool: 'security',
  at: '2026-11-25T09:30:00.000Z',
  url: 'https://www.example.com/',
  domain: 'example.com',
  status: 'done',
  error: null,
  catalogVersion: '1.3.0',
  cells: {
    final: 'https://www.example.com/',
    high: 2,
    medium: 0,
    low: 0,
    info: 0,
    high_findings: [{ code: 'explain.signal.punycode' }, { code: 'old.code' }],
  },
  ...over,
});
function report(rows: Row[], over: Partial<Report> = {}): Report {
  return {
    format: '1.0.0',
    source: { kind: 'history' },
    selection: { tool: 'security', domain: 'example.com' },
    generatedAt: '2026-11-26T10:00:00.000Z',
    count: rows.length,
    summary: summarize(rows, 'history'),
    rows,
    ...over,
  };
}

describe('report CSV (008)', () => {
  it('starts with a BOM, ends records with CRLF and has the columns in order', () => {
    const csv = reportCsv(report([row()]), 'es');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    const [head] = parse(csv.slice(1));
    expect(head).toEqual([...COMMON, ...csvColumnsOf('security'), ...TRAILING]);
  });

  it('puts only the present tools, in the fixed order of the ten', () => {
    const rows = [row(), row({ position: 2, tool: 'clean', cells: { output: 'x' } })];
    const [head] = parse(reportCsv(report(rows), 'en').slice(1));
    expect(head).toEqual([
      ...COMMON,
      ...csvColumnsOf('clean'),
      ...csvColumnsOf('security'),
      ...TRAILING,
    ]);
    expect(STORABLE_TOOL_IDS.indexOf('clean')).toBeLessThan(STORABLE_TOOL_IDS.indexOf('security'));
  });

  it('writes one record per row with codes and text, lists joined with "; "', () => {
    const [head, first, ...rest] = parse(reportCsv(report([row()]), 'es').slice(1));
    expect(rest).toEqual([]);
    const cell = (name: string) => first?.[head?.indexOf(name) ?? -1];
    expect(cell('position')).toBe('1');
    expect(cell('status')).toBe('done');
    expect(cell('security_high')).toBe('2');
    expect(cell('security_high_findings_codes')).toBe('explain.signal.punycode; old.code');
    expect(cell('security_high_findings_text')).toContain('; old.code');
    expect(cell('report_source')).toBe('history');
    expect(cell('report_selection')).toBe('tool=security; domain=example.com');
    expect(cell('report_format')).toBe('1.0.0');
  });

  it('writes errors and cancelled batch entries with empty tool columns', () => {
    const rows = [
      row({
        status: 'error',
        cells: null,
        url: null,
        domain: null,
        error: { code: 'url.invalid' },
      }),
      row({ position: 2, status: 'skipped', cells: null }),
    ];
    const csv = reportCsv(
      report(rows, {
        source: { kind: 'batch', id: 'b1', tool: 'security', status: 'cancelled' },
        selection: 'all',
      }),
      'en',
    );
    const [head, a, b] = parse(csv.slice(1));
    const at = (r: string[] | undefined, n: string) => r?.[head?.indexOf(n) ?? -1];
    expect(at(a, 'error_code')).toBe('url.invalid');
    expect(at(a, 'url')).toBe('');
    expect(at(a, 'security_high')).toBe('');
    expect(at(b, 'status')).toBe('skipped');
    expect(at(b, 'report_source')).toBe('batch:b1');
    expect(at(b, 'report_selection')).toBe('all');
  });

  it.each(vectorsFile.vectors)('neutralizes $id in every cell', ({ value }) => {
    const rows = STORABLE_TOOL_IDS.map((tool, i) =>
      row({
        position: i + 1,
        tool,
        url: value,
        domain: value,
        catalogVersion: value,
        cells: Object.fromEntries(
          ROW_COLUMNS[tool].map((c) => [c.name, c.kind === 'codes' ? [] : value]),
        ),
      }),
    );
    const records = parse(reportCsv(report(rows), 'es').slice(1));
    const width = records[0]?.length;
    for (const record of records) {
      expect(record).toHaveLength(width ?? 0);
      for (const cell of record) {
        expect(cell).not.toMatch(/^[=+\-@\t\r]/);
        expect(cell).not.toContain('\u0000');
      }
    }
    const url = records[1]?.[3];
    expect(url).toBe(
      /^[=+\-@\t\r]/.test(value)
        ? `'${value.replaceAll('\u0000', '\uFFFD')}`
        : value.replaceAll('\u0000', '\uFFFD'),
    );
  });
});
