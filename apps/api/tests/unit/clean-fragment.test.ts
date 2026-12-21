/**
 * 018 (research R9): tracking in the fragment against the REAL catalog, which is why it lives here
 * and not in the core (CLAUDE.md, rule 2). Where each URL comes from is recorded in
 * specs/018-fragment-tracking/validation/fixtures-sources.md.
 */
import { clean, diff, explain, fragmentParams, type RemovedItem } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { describe, expect, it } from 'vitest';
import baseline from '../fixtures/clean/legit-baseline.json' with { type: 'json' };
import legit from '../fixtures/clean/fragment-legit.json' with { type: 'json' };
import tracking from '../fixtures/clean/fragment-tracking.json' with { type: 'json' };

const MODES = ['safe', 'max'] as const;

function cleaned(url: string, mode: (typeof MODES)[number]) {
  const result = clean({ url, mode, catalog });
  if (!result.ok) throw new Error(`${url}: ${result.error.code}`);
  return result.value;
}

describe('SC-001: catalogued params in the fragment are removed, and nothing else', () => {
  it('has at least 30 cases', () => {
    expect(tracking.cases.length).toBeGreaterThanOrEqual(30);
  });

  it.each(tracking.cases.map((c) => [c.id, c] as const))('%s', (_, c) => {
    const r = cleaned(c.url, 'safe');
    expect(r.output).toBe(c.expected);
    expect(r.removed.filter((i) => i.kind === 'param').map((i) => i.name)).toEqual(c.removed);
  });
});

describe('SC-002: legitimate fragments never change', () => {
  it('has at least 100 cases', () => {
    expect(legit.cases.length).toBeGreaterThanOrEqual(100);
  });

  it.each(legit.cases.map((c) => [c.id, c.url] as const))('%s', (_, url) => {
    for (const mode of MODES) {
      const r = cleaned(url, mode);
      expect(r.removed.filter((i) => i.location === 'fragment')).toEqual([]);
      expect(new URL(r.output).hash).toBe(new URL(url).hash);
    }
  });
});

/**
 * SC-003: the URLs of 012 clean as before the 018 (`legit-baseline.json`, 018/T002). The only new
 * thing they may carry is `location: 'query'` on the params they already lost.
 */
const CHANGED_BY_018: string[] = [];

describe('SC-003: the legitimate URLs of 012 clean as before', () => {
  const withoutLocation = (items: RemovedItem[]) =>
    items.map(({ location: _location, ...item }) => item);

  it.each(baseline.cases.map((c) => [c.id, c] as const))('%s', (id, c) => {
    for (const mode of MODES) {
      const before = c[mode];
      const r = clean({ url: c.url, mode, catalog });
      if ('error' in before) {
        expect(r.ok).toBe(false);
        continue;
      }
      if (!r.ok) throw new Error(`${c.url}: ${r.error.code}`);
      if (CHANGED_BY_018.includes(id)) continue;
      expect(r.value.output).toBe(before.output);
      expect(withoutLocation(r.value.removed)).toEqual(before.removed);
      expect(r.value.removed.some((i) => i.location === 'fragment')).toBe(false);
    }
  });
});

describe('SC-005: Explain URL and URL Diff agree with Smart Cleaner on the fragment', () => {
  it.each(tracking.cases.map((c) => [c.id, c] as const))('%s', (_, c) => {
    const r = cleaned(c.url, 'safe');
    const fromFragment = r.removed.filter((i) => i.location === 'fragment').map((i) => i.name);
    const explained = explain({ url: c.url, catalog });
    if (!explained.ok) throw new Error(explained.error.code);
    // An unwrapped destination is explained apart: Explain URL describes the link as it came.
    if (r.unwrapped.length === 0 && fragmentParams(new URL(c.url).hash.slice(1)) !== null) {
      expect(
        explained.value.parts
          .filter((p) => p.component === 'fragment-param')
          .filter((p) => p.message.code === 'explain.part.param.tracking')
          .map((p) => p.message.params?.name),
      ).toEqual(fromFragment);
    }
    const compared = diff({ a: c.url, b: r.output, options: { ignoreTracking: true }, catalog });
    if (!compared.ok) throw new Error(compared.error.code);
    if (r.unwrapped.length === 0) expect(compared.value.equivalent).toBe(true);
  });
});

/**
 * SC-004: cleaning stays within the 100 ms of 001 with a fragment. The limit here is per URL and
 * generous, so that CI noise does not fail it; the p95 measured is recorded in
 * specs/018-fragment-tracking/validation/quality-gates.md.
 */
describe('SC-004: time to clean a URL with a fragment', () => {
  it('stays under 100 ms per URL at the 95th percentile', () => {
    const urls = [...tracking.cases, ...legit.cases].map((c) => c.url);
    for (const url of urls) clean({ url, catalog }); // warm-up
    const times = urls
      .map((url) => {
        const start = performance.now();
        clean({ url, catalog });
        return performance.now() - start;
      })
      .sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)] ?? Infinity;
    expect(p95).toBeLessThan(100);
  });
});
