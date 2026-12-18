/**
 * 011/T015, SC-003: the reference set against the REAL level table, the one the API loads. It lives
 * here because the core tests only use synthetic catalogs (CLAUDE.md, rule 2). No case touches the
 * network: phase 1 never calls an adapter, and phase 2 (T032) gets synthetic ones built from the case.
 */
import {
  CODES,
  checkTool,
  type ChainObservation,
  type FetchChain,
  type Hop,
  type LookupReputation,
  type MessageCode,
  type RedirectChain,
  type ReputationSource,
  type SmartCheck,
} from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { describe, expect, it } from 'vitest';
import reference from '../fixtures/check/reference.json' with { type: 'json' };

interface CaseHop {
  url: string;
  status?: number | null;
  flags?: Hop['flags'];
  error?: string;
}
interface Case {
  id: string;
  input: string;
  phase: 1 | 2;
  chain?: { hops: CaseHop[]; stop: RedirectChain['stopReason'] };
  reputation?: 'disabled' | 'not-loaded' | { urls?: string[]; domains?: string[] };
  expectedLevel: string;
  expectedReasons: string[];
  expectedInfo: string[];
  /** `where:id` of the reasons, then of the info (research R11). */
  expectedWhere?: string[];
  expectedRealDomain?: string;
  expectedApparentDomain?: string;
}

/** The optional assertions of a wrapped destination (FR-011, FR-015, research R11). */
function expectWrapped(c: Case, value: SmartCheck) {
  if (c.expectedWhere)
    expect([...value.reasons, ...value.info].map((x) => `${x.where}:${x.id}`)).toEqual(
      c.expectedWhere,
    );
  if (c.expectedRealDomain !== undefined) expect(value.realDomain).toBe(c.expectedRealDomain);
  if (c.expectedApparentDomain !== undefined)
    expect(value.apparentDomain).toBe(c.expectedApparentDomain);
}
const cases = reference.cases as Case[];
const phase1 = cases.filter((c) => c.phase === 1);
const phase2 = cases.filter((c) => c.phase === 2);

const SOURCE: ReputationSource = {
  id: 'reference',
  name: 'Reference',
  homepage: 'https://lists.example/',
  license: 'CC0-1.0',
  files: [{ url: 'https://lists.example/l', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 30,
  removal: null,
};

function adapters(c: Case): { fetchChain: FetchChain; lookupReputation: LookupReputation } {
  const { hops, stop } = c.chain ?? { hops: [], stop: 'final' };
  const chain: RedirectChain = {
    input: c.input,
    hops: hops.map((h, index) => ({
      index,
      url: h.url,
      status: h.status === undefined ? 200 : h.status,
      type: index < hops.length - 1 ? 'permanent' : 'final',
      location: null,
      durationMs: 1,
      flags: h.flags ?? [],
      ...(h.error ? { error: { code: h.error as MessageCode } } : {}),
    })),
    final: stop === 'final' ? (hops.at(-1)?.url ?? null) : null,
    stopReason: stop,
    totalMs: 1,
    domains: Math.max(new Set(hops.map((h) => new URL(h.url).hostname)).size, 1),
  };
  const fetchChain: FetchChain = async () => ({
    ok: true,
    value: { chain, finalResponse: null } satisfies ChainObservation,
  });
  const rep = c.reputation ?? {};
  const lookupReputation: LookupReputation = (keys) => {
    if (rep === 'disabled') return { kind: 'disabled' };
    if (rep === 'not-loaded')
      return {
        observedAt: '2026-12-10T12:00:00.000Z',
        sources: [{ source: SOURCE, state: 'not-loaded' }],
      };
    return {
      observedAt: '2026-12-10T12:00:00.000Z',
      sources: [
        {
          source: SOURCE,
          state: 'loaded',
          dataAsOf: '2026-12-10T11:00:00.000Z',
          version: 'v',
          targets: keys.map((k) => {
            const domain = k.domains.find((d) => rep.domains?.includes(d));
            return {
              url: rep.urls?.includes(k.url)
                ? { category: 'phishing', originalCategory: '*' }
                : null,
              domain: domain ? { domain, category: 'phishing', originalCategory: '*' } : null,
            };
          }),
        },
      ],
    };
  };
  return { fetchChain, lookupReputation };
}

describe('Smart Check reference set, phase 1 (SC-003)', () => {
  it('has at least 30 phase-1 cases', () => {
    expect(phase1.length).toBeGreaterThanOrEqual(30);
  });

  it.each(phase1.map((c) => [c.id, c] as const))('%s', async (_id, c) => {
    const r = await checkTool.run({ url: c.input }, { catalog });
    if (!r.ok) throw new Error(r.error.code);
    const value: SmartCheck = r.value;
    expect(value.level).toBe(c.expectedLevel);
    expect(value.reasons.map((x) => x.id)).toEqual(c.expectedReasons);
    expect(value.info.map((x) => x.id)).toEqual(c.expectedInfo);
    expectWrapped(c, value);
  });

  it('has at least six wrapped-destination cases (SC-003, research R11)', () => {
    expect(phase1.filter((c) => c.expectedWhere).length).toBeGreaterThanOrEqual(6);
  });

  it('covers every phase-1 row of the table at least once', () => {
    const seen = new Set(phase1.flatMap((c) => [...c.expectedReasons, ...c.expectedInfo]));
    const rows = (catalog.check?.levels ?? []).filter((r) => r.phase === 1).map((r) => r.id);
    expect(rows.filter((id) => !seen.has(id))).toEqual([]);
  });

  it('every finding of the real table is a published code', () => {
    for (const { when } of catalog.check?.levels ?? [])
      if ('finding' in when) expect(CODES).toContain(when.finding);
  });
});

describe('Smart Check reference set, phase 2 (SC-003, T032)', () => {
  it('has at least 30 phase-2 cases and 60 in total', () => {
    expect(phase2.length).toBeGreaterThanOrEqual(30);
    expect(cases.length).toBeGreaterThanOrEqual(60);
  });

  it.each(phase2.map((c) => [c.id, c] as const))('%s', async (_id, c) => {
    const r = await checkTool.run({ url: c.input, follow: true }, { catalog, ...adapters(c) });
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.phase).toBe('full');
    expect(r.value.level).toBe(c.expectedLevel);
    expect(r.value.reasons.map((x) => x.id)).toEqual(c.expectedReasons);
    expect(r.value.info.map((x) => x.id)).toEqual(c.expectedInfo);
    expectWrapped(c, r.value);
  });

  it('covers every phase-2 row of the table at least once', () => {
    const seen = new Set(phase2.flatMap((c) => [...c.expectedReasons, ...c.expectedInfo]));
    const rows = (catalog.check?.levels ?? []).filter((r) => r.phase === 2).map((r) => r.id);
    expect(rows.filter((id) => !seen.has(id))).toEqual([]);
  });

  it('no case without the lists consulted gets «no signals» (SC-003)', () => {
    const unconsulted = phase2.filter(
      (c) => c.reputation === 'disabled' || c.reputation === 'not-loaded',
    );
    expect(unconsulted.length).toBeGreaterThan(0);
    for (const c of unconsulted) expect(c.expectedLevel).not.toBe('no-signals');
  });
});
