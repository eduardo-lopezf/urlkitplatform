/**
 * The report CSV (008, research R5): RFC 4180 with CRLF, UTF-8 with BOM, one record per row. Every
 * cell a spreadsheet could read as a formula gains a leading apostrophe (FR-024). Column names are
 * public contract (contracts/api-reports.md «CSV»).
 */
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import { t, type ApiLang } from '@urlkit/i18n';
import { ROW_COLUMNS, csvColumnsOf, type Cell, type CodeRef } from '../reports/rows.ts';
import type { Report, Row } from '../reports/summary.ts';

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

/** One cell: NUL replaced, formulas neutralized, quoted when it has to be. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  s = s.replaceAll('\u0000', '\uFFFD');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const codesOf = (refs: CodeRef[]) => refs.map((r) => r.code).join('; ');
const textsOf = (refs: CodeRef[], lang: ApiLang) => refs.map((r) => t(r as never, lang)).join('; ');

function toolCells(row: Row, tool: (typeof STORABLE_TOOL_IDS)[number], lang: ApiLang): unknown[] {
  const own = row.tool === tool && row.status === 'done' ? (row.cells ?? {}) : null;
  return ROW_COLUMNS[tool].flatMap(({ name, kind }) => {
    const cell: Cell | undefined = own?.[name];
    if (kind === 'codes') {
      const refs = Array.isArray(cell) ? cell : [];
      return own ? [codesOf(refs), textsOf(refs, lang)] : ['', ''];
    }
    return [own ? (Array.isArray(cell) ? '' : (cell ?? '')) : ''];
  });
}

function selectionOf(report: Report): string {
  if (report.selection === 'all') return 'all';
  const parts = Object.entries(report.selection)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`);
  return parts.length ? parts.join('; ') : 'all';
}

export function reportCsv(report: Report, lang: ApiLang): string {
  const present = STORABLE_TOOL_IDS.filter((tool) => report.rows.some((r) => r.tool === tool));
  const head = [...COMMON, ...present.flatMap(csvColumnsOf), ...TRAILING];
  const source = report.source.kind === 'history' ? 'history' : `batch:${report.source.id}`;
  const trailing = [source, selectionOf(report), report.generatedAt, report.format];
  const lines = [head.map(csvCell).join(',')];
  for (const row of report.rows) {
    const common = [
      row.position,
      row.tool,
      row.at,
      row.url ?? '',
      row.domain ?? '',
      row.status,
      row.error?.code ?? '',
      row.error ? t(row.error as never, lang) : '',
      row.catalogVersion ?? '',
    ];
    const cells = [
      ...common,
      ...present.flatMap((tool) => toolCells(row, tool, lang)),
      ...trailing,
    ];
    lines.push(cells.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
