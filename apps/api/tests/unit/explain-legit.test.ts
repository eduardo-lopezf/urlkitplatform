/**
 * 012/T055, SC-005 (quickstart C4): the false positives of stage C over legitimate URLs, with the
 * REAL catalog, which is why it lives here and not in the core (CLAUDE.md, rule 2). The rate of each
 * signal is recorded in specs/012-url-signals/validation/false-positives.md.
 *
 * A case with `expected` lists the signals that are right on it (a signed link, a session in the
 * URL): those are not false positives, and they must be found.
 */
import { explain } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { describe, expect, it } from 'vitest';
import legit from '../fixtures/explain/legit.json' with { type: 'json' };

interface LegitCase {
  id: string;
  url: string;
  expected?: string[];
}

const STAGE_C = [
  'encoded-destination',
  'payload-traversal',
  'payload-crlf',
  'payload-repeated-param',
  'payload-internal-target',
  'secret-jwt',
  'secret-token',
  'secret-email',
] as const;

/**
 * Highest rate each signal may reach: the rates measured on 2026-12-14 with the entropy threshold
 * the person kept that day (012/T062). The test stops a change that makes a signal noisier.
 */
const MAX_RATE: Record<(typeof STAGE_C)[number], number> = {
  'encoded-destination': 0,
  'payload-traversal': 0,
  'payload-crlf': 0,
  'payload-repeated-param': 0.02,
  'payload-internal-target': 0,
  'secret-jwt': 0,
  'secret-token': 0.065,
  'secret-email': 0,
};

const cases = legit.cases as LegitCase[];

function stageC(url: string): string[] {
  const result = explain({ url, catalog });
  if (!result.ok) throw new Error(`${url}: ${result.error.code}`);
  return result.value.signals
    .map((s) => s.id as string)
    .filter((id) => STAGE_C.includes(id as never));
}

describe('stage C over legitimate URLs (012 SC-005)', () => {
  it('has at least 200 legitimate URLs', () => {
    expect(cases.filter((c) => !c.expected).length).toBeGreaterThanOrEqual(200);
  });

  it('keeps every signal within its false positive rate', () => {
    const clean = cases.filter((c) => !c.expected);
    const rates = Object.fromEntries(
      STAGE_C.map((id) => [
        id,
        clean.filter((c) => stageC(c.url).includes(id)).length / clean.length,
      ]),
    );
    for (const id of STAGE_C) expect(rates[id], id).toBeLessThanOrEqual(MAX_RATE[id]);
  });

  it('finds the signals that are right on a legitimate URL, and nothing else', () => {
    for (const c of cases.filter((x) => x.expected)) {
      expect(stageC(c.url).sort(), c.id).toEqual([...(c.expected ?? [])].sort());
    }
  });
});
