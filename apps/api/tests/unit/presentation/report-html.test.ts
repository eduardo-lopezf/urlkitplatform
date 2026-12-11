/**
 * The report document (008/T009, research R4, contracts/api-reports.md «Documento»): self-contained
 * and inert. Every hostile vector of report-vectors.json, in every field, shows as text only.
 */
import { describe, expect, it } from 'vitest';
import { STORABLE_TOOL_IDS, type StorableToolId } from '@urlkit/core';
import { hasReportText } from '@urlkit/i18n/report';
import vectorsFile from '../../fixtures/report-vectors.json' with { type: 'json' };
import { reportHtml } from '../../../src/presentation/report-html.ts';
import { ROW_COLUMNS } from '../../../src/reports/rows.ts';
import { summarize, type Report, type Row } from '../../../src/reports/summary.ts';

const VECTORS = vectorsFile.vectors.map((v) => v.value);

function report(rows: Row[], over: Partial<Report> = {}): Report {
  return {
    format: '1.0.0',
    source: { kind: 'history' },
    selection: { tool: 'security' },
    generatedAt: '2026-11-26T10:00:00.000Z',
    count: rows.length,
    summary: summarize(rows, 'history'),
    rows,
    ...over,
  };
}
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
    high: 1,
    medium: 0,
    low: 0,
    info: 0,
    high_findings: [{ code: 'explain.signal.punycode' }],
  },
  ...over,
});

/** A row of each tool with every value cell set to `value` and a hostile URL and domain. */
function hostileRows(value: string): Row[] {
  return STORABLE_TOOL_IDS.map((tool, i) =>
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
}

describe('report document (008)', () => {
  it('puts the metadata, the notice, the summary and the table in this order', () => {
    const html = reportHtml(report([row()]), 'es');
    const at = (s: string) => html.indexOf(s);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(at('Datos del informe')).toBeGreaterThan(0);
    expect(at('Este documento contiene las URLs completas')).toBeGreaterThan(
      at('Datos del informe'),
    );
    expect(at('<h2>Resumen</h2>')).toBeGreaterThan(at('Este documento contiene'));
    expect(at('<h2>Entradas</h2>')).toBeGreaterThan(at('<h2>Resumen</h2>'));
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Herramienta: Security Analysis');
  });

  it('is accessible: captions and header scopes on every table', () => {
    const html = reportHtml(report([row()]), 'en');
    const tables = html.match(/<table>/g)?.length ?? 0;
    expect(tables).toBeGreaterThan(1);
    expect(html.match(/<caption>/g)?.length).toBe(tables);
    expect(html).not.toMatch(/<th(?=[\s>])(?![^>]*scope=)/);
    expect(html).toContain('<html lang="en">');
  });

  it('declares its CSP and loads, runs and links nothing', () => {
    const html = reportHtml(report([row()]), 'es');
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    );
    for (const forbidden of ['<script', '<a ', '<a>', '<img', '<form', 'src=', 'href=', 'url('])
      expect(html.toLowerCase()).not.toContain(forbidden);
  });

  it.each(VECTORS)('shows the hostile value %j only as text, in every field', (value) => {
    const html = reportHtml(
      report(hostileRows(value), {
        source: { kind: 'batch', id: value, tool: 'clean', status: 'completed' },
      }),
      'es',
    );
    // As escaped text a vector may still read `src=`; what must never appear is markup.
    for (const forbidden of ['<script', '<img', '<b>', '</td></tr></table>', '<a '])
      expect(html.toLowerCase()).not.toContain(forbidden);
    expect(html).not.toContain('\u0000');
    if (value.includes('<')) expect(html).toContain('&lt;');
  });

  it('says when the entries mix catalog versions', () => {
    const mixed = reportHtml(report([row(), row({ position: 2, catalogVersion: '1.2.0' })]), 'es');
    expect(mixed).toContain('Las entradas usan versiones distintas del catálogo');
    expect(reportHtml(report([row()]), 'es')).not.toContain('versiones distintas');
  });

  it('writes es and en with the same codes, and shows a deprecated or unknown code with its code', () => {
    const r = report([row({ cells: { ...row().cells, high_findings: [{ code: 'old.code' }] } })]);
    const es = reportHtml(r, 'es');
    const en = reportHtml(r, 'en');
    expect(es).toContain('Gravedad alta');
    expect(en).toContain('High severity');
    expect(es).toContain('old.code');
    expect(en).toContain('old.code');
  });

  it('shows errors and cancelled entries of a batch', () => {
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
    const html = reportHtml(
      {
        ...report(rows),
        source: { kind: 'batch', id: 'b1', tool: 'security', status: 'cancelled' },
        selection: 'all',
        summary: summarize(rows, 'batch'),
      },
      'es',
    );
    expect(html).toContain('Cancelada');
    expect(html).toContain('url.invalid');
    expect(html).toContain('Errores por código');
    expect(html).toContain('Lote b1 (Security Analysis)');
  });

  it('has a text for every column and highlight in both languages', () => {
    for (const tool of STORABLE_TOOL_IDS as readonly StorableToolId[])
      for (const { name } of ROW_COLUMNS[tool])
        expect(hasReportText(`cell.${tool}.${name}`), `${tool}.${name}`).toBe(true);
    const all = summarize(hostileRows('x'), 'history');
    for (const [tool, list] of Object.entries(all.highlights))
      for (const { key } of list ?? [])
        expect(hasReportText(`highlight.${tool}.${key}`), `${tool}.${key}`).toBe(true);
  });

  it('prints on A4 and letter with the table header on every page', () => {
    const html = reportHtml(report([row()]), 'es');
    expect(html).toContain('@page');
    expect(html).toContain('thead{display:table-header-group}');
  });
});
