/**
 * The report document (008, research R4): one self-contained HTML file that opens offline and prints
 * or saves as PDF from the browser. Inert by construction: no scripts, no links, no images, no
 * external resources, a CSP of its own, and every value from a result goes through `text()`.
 */
import type { StorableToolId } from '@urlkit/core';
import { t, type ApiLang } from '@urlkit/i18n';
import { rt, type ReportTextKey } from '@urlkit/i18n/report';
import { ROW_COLUMNS, type Cell, type CodeRef } from '../reports/rows.ts';
import type { Report, Row } from '../reports/summary.ts';

/** The only escape of the document: every value that is not a fixed string goes through it. */
function text(value: unknown): string {
  return String(value ?? '')
    .replaceAll('\u0000', '\uFFFD')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const toolName = (tool: StorableToolId, lang: ApiLang) => t(`ui.tool.${tool}.name` as never, lang);

/** One formatter per language: building one per row made a 1 000-entry document ~20 times slower. */
const DATES: Record<ApiLang, Intl.DateTimeFormat> = {
  es: new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }),
  en: new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }),
};

export function formatDate(iso: string, lang: ApiLang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${DATES[lang].format(date)} UTC`;
}

/** A message as text, with its code beside it when the catalog knows it (so it can be looked up). */
function message(ref: CodeRef, lang: ApiLang): string {
  const said = t(ref as never, lang);
  return said === ref.code
    ? `<span class="code">${text(ref.code)}</span>`
    : `${text(said)} <span class="code">${text(ref.code)}</span>`;
}

function value(cell: Cell, lang: ApiLang): string {
  if (Array.isArray(cell))
    return cell.length === 0
      ? text(rt('value.none', lang))
      : `<ul>${cell.map((ref) => `<li>${message(ref, lang)}</li>`).join('')}</ul>`;
  if (cell === null || cell === '') return text(rt('value.none', lang));
  if (typeof cell === 'boolean') return text(rt(cell ? 'value.yes' : 'value.no', lang));
  return `<span class="v">${text(cell)}</span>`;
}

function result(row: Row, lang: ApiLang): string {
  if (row.status === 'skipped') return text(rt('status.skipped', lang));
  if (row.status === 'error')
    return `${text(rt('status.error', lang))}: ${row.error ? message(row.error, lang) : ''}`;
  const cells = row.cells ?? {};
  const items = ROW_COLUMNS[row.tool].map(
    ({ name }) =>
      `<dt>${text(rt(`cell.${row.tool}.${name}` as ReportTextKey, lang))}</dt><dd>${value(cells[name] ?? null, lang)}</dd>`,
  );
  return `<dl>${items.join('')}</dl>`;
}

const th = (label: string, scope: 'col' | 'row' = 'col') => `<th scope="${scope}">${label}</th>`;

function table(caption: string, head: string[], body: string[][]): string {
  return `<table><caption>${caption}</caption><thead><tr>${head.map((h) => th(h)).join('')}</tr></thead><tbody>${body
    .map(
      ([first, ...rest]) =>
        `<tr>${th(first ?? '', 'row')}${rest.map((c) => `<td>${c}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table>`;
}

function selection(report: Report, lang: ApiLang): string {
  if (report.selection === 'all') return text(rt('meta.selection.all', lang));
  const { tool, domain, from, to } = report.selection;
  const parts = [
    tool && rt('meta.filter.tool', lang, { value: toolName(tool, lang) }),
    domain && rt('meta.filter.domain', lang, { value: domain }),
    from && rt('meta.filter.from', lang, { value: from }),
    to && rt('meta.filter.to', lang, { value: to }),
  ].filter((p): p is string => Boolean(p));
  return parts.length ? parts.map(text).join('; ') : text(rt('meta.selection.all', lang));
}

const STYLE = [
  ':root{color-scheme:light}',
  'body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;background:#fff;margin:24px;max-width:1100px}',
  'h1{font-size:22px;margin:0 0 12px}h2{font-size:18px;margin:28px 0 8px}h3{font-size:15px;margin:16px 0 6px}',
  '.notice{border:2px solid #111;padding:8px 12px;margin:12px 0;font-weight:600}',
  'table{border-collapse:collapse;width:100%;margin:8px 0 16px}',
  'caption{text-align:left;font-weight:600;padding:4px 0}',
  'th,td{border:1px solid #555;padding:4px 6px;text-align:left;vertical-align:top}',
  'thead{display:table-header-group}tr{break-inside:avoid}',
  '.v,td{overflow-wrap:anywhere;word-break:break-word}',
  '.code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#333}',
  'dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:0 8px}dt{font-weight:600}dd{margin:0}',
  'ul{margin:0;padding-left:18px}',
  '@page{size:auto;margin:14mm}',
  '@media print{body{margin:0;max-width:none;font-size:11px}}',
].join('');

export function reportHtml(report: Report, lang: ApiLang): string {
  const { summary } = report;
  const source =
    report.source.kind === 'history'
      ? text(rt('meta.source.history', lang))
      : text(
          rt('meta.source.batch', lang, {
            id: report.source.id,
            tool: toolName(report.source.tool, lang),
          }),
        );
  const versions = summary.versions.length
    ? summary.versions.map(text).join(', ')
    : text(rt('meta.versions.none', lang));
  const meta = table(
    text(rt('meta.title', lang)),
    [text(rt('summary.figure', lang)), text(rt('summary.value', lang))],
    [
      [text(rt('meta.source', lang)), source],
      [text(rt('meta.selection', lang)), selection(report, lang)],
      [text(rt('meta.generated', lang)), text(formatDate(report.generatedAt, lang))],
      [text(rt('meta.count', lang)), text(report.count)],
      [text(rt('meta.format', lang)), text(report.format)],
      [text(rt('meta.versions', lang)), versions],
    ],
  );
  const mixed =
    summary.versions.length > 1 ? `<p>${text(rt('meta.versions.mixed', lang))}</p>` : '';

  const countHead = [text(rt('col.tool', lang)), text(rt('summary.count', lang))];
  const parts: string[] = [
    table(
      text(rt('summary.byTool', lang)),
      countHead,
      summary.byTool.map(({ tool, count }) => [text(toolName(tool, lang)), text(count)]),
    ),
    table(
      text(rt('summary.byDomain', lang)),
      [text(rt('col.domain', lang)), text(rt('summary.count', lang))],
      [
        ...summary.byDomain.top.map(({ domain, count }) => [text(domain), text(count)]),
        ...(summary.byDomain.others
          ? [[text(rt('summary.others', lang)), text(summary.byDomain.others)]]
          : []),
        ...(summary.byDomain.none
          ? [[text(rt('summary.noDomain', lang)), text(summary.byDomain.none)]]
          : []),
      ],
    ),
  ];
  if (summary.byStatus)
    parts.push(
      table(
        text(rt('summary.byStatus', lang)),
        [text(rt('summary.figure', lang)), text(rt('summary.count', lang))],
        (['done', 'error', 'skipped'] as const).map((s) => [
          text(rt(`status.${s}`, lang)),
          text(summary.byStatus?.[s] ?? 0),
        ]),
      ),
    );
  if (summary.errors?.length)
    parts.push(
      table(
        text(rt('summary.errors', lang)),
        [text(rt('col.code', lang)), text(rt('summary.count', lang))],
        summary.errors.map(({ code, count }) => [message({ code }, lang), text(count)]),
      ),
    );
  for (const { tool } of summary.byTool) {
    const list = summary.highlights[tool] ?? [];
    if (!list.length) continue;
    parts.push(
      table(
        text(rt('summary.highlights', lang, { tool: toolName(tool, lang) })),
        [text(rt('summary.figure', lang)), text(rt('summary.value', lang))],
        list.map(({ key, value: n }) => [
          text(rt(`highlight.${tool}.${key}` as ReportTextKey, lang)),
          text(n),
        ]),
      ),
    );
  }

  const entries = table(
    text(rt('table.title', lang)),
    ['position', 'tool', 'date', 'url', 'domain', 'result', 'version'].map((c) =>
      text(rt(`col.${c}` as ReportTextKey, lang)),
    ),
    report.rows.map((row) => [
      text(row.position),
      text(toolName(row.tool, lang)),
      text(formatDate(row.at, lang)),
      row.url === null ? text(rt('value.none', lang)) : `<span class="v">${text(row.url)}</span>`,
      text(row.domain ?? rt('value.none', lang)),
      result(row, lang),
      text(row.catalogVersion ?? rt('value.none', lang)),
    ]),
  );

  return [
    '<!doctype html>',
    `<html lang="${lang === 'es' ? 'es' : 'en'}">`,
    '<head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="referrer" content="no-referrer">`,
    `<title>${text(rt('title', lang))}</title>`,
    `<style>${STYLE}</style></head>`,
    '<body><main>',
    `<h1>${text(rt('title', lang))}</h1>`,
    meta,
    mixed,
    `<p class="notice">${text(rt('notice', lang))}</p>`,
    `<h2>${text(rt('summary.title', lang))}</h2>`,
    ...parts,
    `<h2>${text(rt('table.title', lang))}</h2>`,
    entries,
    '</main></body></html>',
    '',
  ].join('\n');
}
