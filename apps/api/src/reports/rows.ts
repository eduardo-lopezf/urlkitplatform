/**
 * The row of each tool in a report (008, research R3). Platform logic, not core: it only selects and
 * counts what the tool already said in its 200 response, with the same codes. No new findings, no
 * verdicts, no text (texts live in presentation/, the only module that may import packages/i18n).
 */
import type { StorableToolId } from '@urlkit/core';

/** A message as the result carries it: code and params, never text. */
export interface CodeRef {
  code: string;
  params?: Record<string, string | number>;
}

export type Value = string | number | boolean | null;
export type Cell = Value | CodeRef[];
export type Cells = Record<string, Cell>;

export interface Column {
  name: string;
  /** `value`: one CSV cell. `codes`: a list of messages, as `<name>_codes` and `<name>_text`. */
  kind: 'value' | 'codes';
}

const v = (name: string): Column => ({ name, kind: 'value' });
const c = (name: string): Column => ({ name, kind: 'codes' });

/** The columns of each tool, in their fixed order. Adding one is MINOR; removing one is MAJOR. */
export const ROW_COLUMNS: Record<StorableToolId, Column[]> = {
  clean: [v('output'), v('changed'), v('removed'), v('unwrapped'), v('mode')],
  parse: [v('registrable_domain'), v('scheme'), v('host'), v('params'), c('warnings')],
  inspect: [v('final'), v('hops'), v('stop'), v('flags')],
  diff: [v('equivalent'), v('differences'), v('cosmetic')],
  explain: [v('real_domain'), c('cautions')],
  headers: [v('status'), v('final'), v('failing'), v('failing_headers'), v('cookie_findings')],
  metadata: [v('title'), v('final'), c('warnings')],
  tls: [v('protocol'), v('days_remaining'), c('problems'), c('blocked')],
  dns: [v('outcome'), v('dnssec'), c('warnings')],
  security: [v('final'), v('high'), v('medium'), v('low'), v('info'), c('high_findings')],
  // 010 (research R10): a new tool adds its own prefixed columns, a MINOR change of the format.
  reputation: [v('final'), v('listed'), v('not_consulted'), c('matches')],
};

/** The CSV column names of a tool, with its prefix (contracts/api-reports.md «CSV»). */
export function csvColumnsOf(tool: StorableToolId): string[] {
  return ROW_COLUMNS[tool].flatMap(({ name, kind }) =>
    kind === 'value' ? [`${tool}_${name}`] : [`${tool}_${name}_codes`, `${tool}_${name}_text`],
  );
}

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const len = (x: unknown) => (Array.isArray(x) ? x.length : 0);
const orNull = (x: unknown): Value =>
  typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' ? x : null;
/** Only code and params: the text a `?lang` request may have added is not part of a report row. */
const refs = (list: unknown): CodeRef[] =>
  (Array.isArray(list) ? list : []).map(({ code, params }: R) =>
    params ? { code, params } : { code },
  );
const SEVERITIES = ['high', 'medium', 'low', 'info'] as const;

const ROWS: Record<StorableToolId, (r: R) => Cells> = {
  clean: (r) => ({
    output: orNull(r.output),
    changed: Boolean(r.changed),
    removed: len(r.removed),
    unwrapped: len(r.unwrapped),
    mode: orNull(r.mode),
  }),
  parse: (r) => ({
    registrable_domain: orNull(r.registrableDomain),
    scheme: orNull(r.scheme),
    host: orNull(r.host?.unicode),
    params: len(r.query),
    warnings: refs(r.warnings),
  }),
  inspect: (r) => {
    const flags = new Set<string>();
    for (const hop of Array.isArray(r.hops) ? r.hops : [])
      for (const flag of hop?.flags ?? []) flags.add(flag);
    return {
      final: orNull(r.final),
      hops: len(r.hops),
      stop: orNull(r.stopReason),
      flags: [...flags].join('; '),
    };
  },
  diff: (r) => ({
    equivalent: Boolean(r.equivalent),
    differences: len(r.differences),
    cosmetic: len(r.cosmetic),
  }),
  explain: (r) => ({
    real_domain: orNull(r.url?.registrableDomain ?? r.url?.host?.unicode),
    cautions: refs(
      (r.signals ?? []).filter((s: R) => s.severity === 'caution').map((s: R) => s.message),
    ),
  }),
  headers: (r) => {
    const failing = (r.security ?? []).filter(
      (h: R) => h.state === 'missing' || h.state === 'misconfigured',
    );
    return {
      status: orNull(r.status),
      final: orNull(r.finalUrl),
      failing: failing.length,
      failing_headers: failing.map((h: R) => h.header).join('; '),
      cookie_findings: (r.cookies ?? []).reduce((n: number, k: R) => n + len(k.findings), 0),
    };
  },
  metadata: (r) => ({
    title: orNull(r.effective?.title?.value),
    final: orNull(r.finalUrl),
    warnings: refs(r.warnings),
  }),
  tls: (r) => ({
    protocol: orNull(r.protocol),
    days_remaining: orNull(r.chain?.[0]?.daysRemaining),
    problems: refs(r.problems),
    blocked: refs(r.blocked ? [r.blocked] : []),
  }),
  dns: (r) => ({
    outcome: orNull(r.outcome),
    dnssec: orNull(r.dnssec),
    warnings: refs(r.warnings),
  }),
  security: (r) => {
    const findings: R[] = r.findings ?? [];
    const count = (s: string) => findings.filter((f) => f.severity === s).length;
    return {
      final: orNull(r.finalUrl),
      ...Object.fromEntries(SEVERITIES.map((s) => [s, count(s)])),
      high_findings: refs(findings.filter((f) => f.severity === 'high')),
    };
  },
  reputation: (r) => {
    const hops: R[] = r.hops ?? [];
    const findings: R[] = r.findings ?? [];
    return {
      final: orNull(r.finalUrl),
      listed: hops.filter((h) => (h.sources ?? []).some((s: R) => s.state === 'listed')).length,
      not_consulted: (r.scope?.notConsulted ?? []).length,
      matches: refs(findings.filter((f) => String(f.code).startsWith('reputation.listed.'))),
    };
  },
};

/** The cells of one result of `tool`, in the columns of ROW_COLUMNS. Pure. */
export function rowOf(tool: StorableToolId, result: Record<string, unknown>): Cells {
  return ROWS[tool](result as R);
}
