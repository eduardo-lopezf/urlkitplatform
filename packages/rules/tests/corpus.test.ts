import { describe, expect, it } from 'vitest';
import { clean, explain, parseUrl } from '@urlkit/core';
import { catalog } from '../dist/compiled.ts';
import { loadRuleFiles } from '../build/compile.ts';
import corpus from './corpus/urls.json' with { type: 'json' };

interface Case {
  id: string;
  url: string;
  mode: 'safe' | 'max';
  expected: string;
  trackingParams: string[];
}

const cases = corpus.cases as Case[];
const run = (c: Case) => {
  const result = clean({ url: c.url, mode: c.mode, catalog });
  if (!result.ok) throw new Error(`${c.id}: ${result.error.code}`);
  return result.value;
};

describe('SC-002 corpus', () => {
  it('has at least 200 cases with unique ids', () => {
    expect(cases.length).toBeGreaterThanOrEqual(200);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s produces the expected clean URL', (_id, c) => {
    expect(run(c).output).toBe(c.expected);
  });

  it('removes at least 95 % of the tracking params', () => {
    let total = 0;
    let removed = 0;
    for (const c of cases) {
      const out = parseUrl(run(c).output);
      const left = new Set(out.ok ? out.value.query.map((p) => p.name.toLowerCase()) : []);
      for (const name of c.trackingParams) {
        total++;
        if (!left.has(name.toLowerCase())) removed++;
      }
    }
    expect(total).toBeGreaterThan(300);
    expect(removed / total).toBeGreaterThanOrEqual(0.95);
  });

  it('exercises every rule of the catalog at least once (Principio X)', () => {
    const used = new Set(cases.flatMap((c) => run(c).removed.map((item) => item.ruleId)));
    const ids = loadRuleFiles().map(({ rule }) => (rule as { id: string }).id);
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
  });
});

/**
 * 012 FR-004 and SC-002: each new signal adds a case to the corpus (ids `signal-012-*`), and no URL of
 * the corpus from before 012 gains a signal of stages A or B: zero false positives on real links.
 * Stage C is informative and measured apart, on apps/api/tests/fixtures/explain/legit.json (SC-005).
 */
describe('012 signals over the corpus', () => {
  const STAGE_A = ['invisible-char', 'backslash', 'nested-url-fragment'];
  const STAGE_B = ['unicode-separator-absorbed', 'unicode-separator-mapped', 'shared-platform'];
  const STAGE_C = [
    'encoded-destination',
    'payload-traversal',
    'payload-crlf',
    'payload-repeated-param',
    'payload-internal-target',
    'secret-jwt',
    'secret-token',
    'secret-email',
  ];
  const signalsOf = (url: string) => {
    const result = explain({ url, catalog });
    return result.ok ? result.value.signals.map((s) => s.id as string) : [];
  };

  // app-scheme has no case here: Smart Cleaner refuses a non-web scheme (url.unsupported-scheme),
  // and every corpus case is a cleaning. Its cases are in apps/api/tests/fixtures/check/reference.json
  // and packages/rules/tests/explain.test.ts.
  it('has a case for every signal of stages A, B and C, which finds it', () => {
    for (const id of [...STAGE_A, ...STAGE_B, ...STAGE_C]) {
      const c = cases.find((x) => x.id === `signal-012-${id}`);
      expect(c, id).toBeDefined();
      expect(signalsOf(c?.url ?? '')).toContain(id);
    }
  });

  it('gives no stage A or B signal to any URL of the corpus from before 012 (SC-002)', () => {
    const before = cases.filter((c) => !c.id.startsWith('signal-012-'));
    const hits = before.flatMap((c) =>
      signalsOf(c.url)
        .filter((id) => [...STAGE_A, 'app-scheme', ...STAGE_B].includes(id))
        .map((id) => `${c.id}: ${id}`),
    );
    // SC-002, corrected on 2026-12-13: shared-platform on a site of publishedAt is true, one by one.
    expect(hits).toEqual([
      'special-google-docs-usp-max: shared-platform',
      'special-google-docs-usp-safe-keeps: shared-platform',
    ]);
  });
});
