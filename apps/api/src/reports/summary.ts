/**
 * The summary of a report (008, FR-011, FR-013, research R3). Pure: every figure is a count or a sum
 * over the rows, so the summary can never disagree with the table below it.
 */
import { STORABLE_TOOL_IDS, type StorableToolId } from '@urlkit/core';
import type { Cells, CodeRef } from './rows.ts';

export type RowStatus = 'done' | 'error' | 'skipped';

/** One entry of a report (data-model.md «Fila»). `cells` only when `status` is `done`. */
export interface Row {
  position: number;
  tool: StorableToolId;
  at: string;
  url: string | null;
  domain: string | null;
  status: RowStatus;
  error: CodeRef | null;
  catalogVersion: string | null;
  cells: Cells | null;
}

export interface Highlight {
  key: string;
  value: number;
}

export interface Summary {
  byTool: Array<{ tool: StorableToolId; count: number }>;
  byDomain: { top: Array<{ domain: string; count: number }>; others: number; none: number };
  /** Batches only. */
  byStatus?: Record<RowStatus, number>;
  /** Batches only: the error codes, most frequent first (ties alphabetical). */
  errors?: Array<{ code: string; count: number }>;
  /** Per present tool, the figures of research R3. */
  highlights: Partial<Record<StorableToolId, Highlight[]>>;
  /** The distinct catalog versions, in order. */
  versions: string[];
}

const TOP_DOMAINS = 10;

const num = (cells: Cells, key: string) => {
  const value = cells[key];
  return typeof value === 'number' ? value : 0;
};
const has = (cells: Cells, key: string) => {
  const value = cells[key];
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
};
const flag = (cells: Cells, name: string) =>
  String(cells.flags ?? '')
    .split('; ')
    .includes(name);

/** What the summary counts for each tool (research R3, «Lo que cuenta el resumen»). */
const HIGHLIGHTS: Record<StorableToolId, Array<[string, (rows: Cells[]) => number]>> = {
  clean: [
    ['changed', (rs) => rs.filter((c) => c.changed === true).length],
    ['removed', (rs) => rs.reduce((a, c) => a + num(c, 'removed'), 0)],
  ],
  parse: [['with_warnings', (rs) => rs.filter((c) => has(c, 'warnings')).length]],
  inspect: [
    ['domain_change', (rs) => rs.filter((c) => flag(c, 'domain-change')).length],
    ['https_downgrade', (rs) => rs.filter((c) => flag(c, 'https-downgrade')).length],
    ['not_final', (rs) => rs.filter((c) => c.stop !== 'final').length],
  ],
  diff: [
    ['equivalent', (rs) => rs.filter((c) => c.equivalent === true).length],
    ['different', (rs) => rs.filter((c) => c.equivalent !== true).length],
  ],
  explain: [['with_cautions', (rs) => rs.filter((c) => has(c, 'cautions')).length]],
  headers: [['with_failing', (rs) => rs.filter((c) => num(c, 'failing') > 0).length]],
  metadata: [['with_warnings', (rs) => rs.filter((c) => has(c, 'warnings')).length]],
  tls: [
    [
      'expired',
      (rs) => rs.filter((c) => typeof c.days_remaining === 'number' && c.days_remaining < 0).length,
    ],
    [
      'expiring',
      (rs) =>
        rs.filter(
          (c) =>
            typeof c.days_remaining === 'number' && c.days_remaining >= 0 && c.days_remaining <= 30,
        ).length,
    ],
    ['blocked', (rs) => rs.filter((c) => has(c, 'blocked')).length],
  ],
  dns: [
    ['nxdomain', (rs) => rs.filter((c) => c.outcome === 'nxdomain').length],
    ['failed', (rs) => rs.filter((c) => c.outcome === 'failed').length],
    ['bogus', (rs) => rs.filter((c) => c.dnssec === 'bogus').length],
  ],
  reputation: [
    ['listed', (rs) => rs.filter((c) => num(c, 'listed') > 0).length],
    ['with_not_consulted', (rs) => rs.filter((c) => num(c, 'not_consulted') > 0).length],
  ],
  security: [
    ['with_high', (rs) => rs.filter((c) => num(c, 'high') > 0).length],
    ['high', (rs) => rs.reduce((a, c) => a + num(c, 'high'), 0)],
    ['medium', (rs) => rs.reduce((a, c) => a + num(c, 'medium'), 0)],
    ['low', (rs) => rs.reduce((a, c) => a + num(c, 'low'), 0)],
    ['info', (rs) => rs.reduce((a, c) => a + num(c, 'info'), 0)],
  ],
};

const byCountThenName =
  <T extends { count: number }>(name: (x: T) => string) =>
  (a: T, b: T) =>
    b.count - a.count || name(a).localeCompare(name(b));

export function summarize(rows: readonly Row[], source: 'history' | 'batch'): Summary {
  const byTool = STORABLE_TOOL_IDS.map((tool) => ({
    tool,
    count: rows.filter((r) => r.tool === tool).length,
  })).filter((t) => t.count > 0);

  const domains = new Map<string, number>();
  let none = 0;
  for (const { domain } of rows) {
    if (domain === null) none += 1;
    else domains.set(domain, (domains.get(domain) ?? 0) + 1);
  }
  const sorted = [...domains]
    .map(([domain, count]) => ({ domain, count }))
    .sort(byCountThenName((d) => d.domain));
  const top = sorted.slice(0, TOP_DOMAINS);
  const others = sorted.slice(TOP_DOMAINS).reduce((a, d) => a + d.count, 0);

  const highlights: Summary['highlights'] = {};
  for (const { tool } of byTool) {
    const cells = rows.filter((r) => r.tool === tool && r.cells).map((r) => r.cells as Cells);
    highlights[tool] = HIGHLIGHTS[tool].map(([key, count]) => ({ key, value: count(cells) }));
  }

  const versions = [
    ...new Set(rows.map((r) => r.catalogVersion).filter((x): x is string => x !== null)),
  ].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  const summary: Summary = { byTool, byDomain: { top, others, none }, highlights, versions };
  if (source === 'batch') {
    const byStatus = { done: 0, error: 0, skipped: 0 };
    const errors = new Map<string, number>();
    for (const r of rows) {
      byStatus[r.status] += 1;
      if (r.error) errors.set(r.error.code, (errors.get(r.error.code) ?? 0) + 1);
    }
    summary.byStatus = byStatus;
    summary.errors = [...errors]
      .map(([code, count]) => ({ code, count }))
      .sort(byCountThenName((e) => e.code));
  }
  return summary;
}

/** The filters of a history report, already normalized, as the list applies them. */
export interface HistorySelection {
  tool?: StorableToolId;
  domain?: string;
  from?: string;
  to?: string;
}

/** A report, in memory only (data-model.md «Informe»). Never stored. */
export interface Report {
  format: string;
  source: { kind: 'history' } | { kind: 'batch'; id: string; tool: StorableToolId; status: string };
  selection: HistorySelection | 'all';
  generatedAt: string;
  count: number;
  summary: Summary;
  rows: Row[];
}
