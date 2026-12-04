/**
 * Interpretation of URL Reputation (010/T013, research R6, data-model.md «Resultado»): synthetic
 * observations and a fixed `observedAt`, no clock and no network.
 */
import { describe, expect, it } from 'vitest';
import { checkReputation } from '../../../src/tools/reputation/check.ts';
import type {
  ReputationLookup,
  ReputationObservation,
  ReputationSource,
  TargetLookup,
} from '../../../src/tools/reputation/types.ts';
import { catalog, criteria } from '../../fixtures/catalog.ts';

const CATALOG = catalog({
  version: '9.9.9-test',
  security: criteria({
    severities: {
      'reputation.listed.url': 'high',
      'reputation.listed.domain': 'medium',
      'reputation.stale': 'info',
    },
  }),
  reputation: { sources: [], criteria: { staleAfterHours: 24 } },
});

const OBSERVED_AT = '2026-11-27T12:00:00.000Z';

function source(id: string, overrides: Partial<ReputationSource> = {}): ReputationSource {
  return {
    id,
    name: `List ${id}`,
    homepage: `https://${id}.example.com/`,
    license: 'CC0-1.0',
    files: [{ url: `https://${id}.example.com/list`, format: 'url-lines' }],
    categoryMap: { '*': 'phishing' },
    matchesIp: false,
    refreshMinutes: 30,
    removal: `https://${id}.example.com/removal`,
    ...overrides,
  };
}

const MISS: TargetLookup = { url: null, domain: null };
const loaded = (
  src: ReputationSource,
  targets: TargetLookup[],
  dataAsOf = '2026-11-27T10:00:00.000Z',
): ReputationObservation => ({
  source: src,
  state: 'loaded',
  dataAsOf,
  version: `${dataAsOf}/abcdef012345`,
  targets,
});
const lookup = (...sources: ReputationObservation[]): ReputationLookup => ({
  observedAt: OBSERVED_AT,
  sources,
});

const run = (
  hops: string[],
  found: ReputationLookup,
  chain: {
    state: 'complete' | 'incomplete';
    stopReason: 'final' | 'blocked';
    reason?: { code: 'inspect.blocked.private-address' };
  } = { state: 'complete', stopReason: 'final' },
) =>
  checkReputation({
    input: hops[0] ?? 'https://x.example.com/',
    hops,
    chain,
    lookup: found,
    catalog: CATALOG,
  });

describe('checkReputation', () => {
  it('gives a URL hit as listed by URL, with category, data date and a high finding', () => {
    const a = source('a');
    const r = run(
      ['https://phish.example.com/login'],
      lookup(loaded(a, [{ url: { category: 'phishing', originalCategory: '*' }, domain: null }])),
    );
    expect(r.hops).toEqual([
      {
        url: 'https://phish.example.com/login',
        sources: [
          {
            sourceId: 'a',
            state: 'listed',
            match: 'url',
            category: 'phishing',
            originalCategory: '*',
          },
        ],
      },
    ]);
    expect(r.findings).toEqual([
      {
        code: 'reputation.listed.url',
        severity: 'high',
        tool: 'reputation',
        params: {
          source: 'a',
          sourceName: 'List a',
          category: 'phishing',
          originalCategory: '*',
          hop: 0,
        },
      },
    ]);
    expect(r.sources).toEqual([
      {
        sourceId: 'a',
        name: 'List a',
        homepage: 'https://a.example.com/',
        license: 'CC0-1.0',
        removal: 'https://a.example.com/removal',
        state: 'loaded',
        dataAsOf: '2026-11-27T10:00:00.000Z',
        version: '2026-11-27T10:00:00.000Z/abcdef012345',
        stale: false,
      },
    ]);
    expect(r.summary).toBeNull();
    expect(r).toMatchObject({
      catalogVersion: '9.9.9-test',
      observedAt: OBSERVED_AT,
      finalUrl: 'https://phish.example.com/login',
      scope: { consulted: ['a'], notConsulted: [] },
    });
  });

  it('gives a domain hit as listed by domain, with matchedDomain and a medium finding', () => {
    const d = source('d', { files: [{ url: 'https://d.example.com/l', format: 'domain-lines' }] });
    const r = run(
      ['https://x.bad.example.org/'],
      lookup(
        loaded(d, [
          {
            url: null,
            domain: { category: 'scam', originalCategory: '*', domain: 'bad.example.org' },
          },
        ]),
      ),
    );
    expect(r.hops[0]?.sources).toEqual([
      {
        sourceId: 'd',
        state: 'listed',
        match: 'domain',
        matchedDomain: 'bad.example.org',
        category: 'scam',
        originalCategory: '*',
      },
    ]);
    expect(r.findings).toEqual([
      {
        code: 'reputation.listed.domain',
        severity: 'medium',
        tool: 'reputation',
        params: {
          source: 'd',
          sourceName: 'List d',
          category: 'scam',
          originalCategory: '*',
          hop: 0,
          domain: 'bad.example.org',
        },
      },
    ]);
  });

  it('prefers a URL hit over a domain hit of the same source', () => {
    const a = source('a');
    const r = run(
      ['https://phish.example.com/'],
      lookup(
        loaded(a, [
          {
            url: { category: 'phishing', originalCategory: 'phishing' },
            domain: { category: 'phishing', originalCategory: 'phishing', domain: 'example.com' },
          },
        ]),
      ),
    );
    expect(r.hops[0]?.sources[0]).toMatchObject({ state: 'listed', match: 'url' });
    expect(r.findings).toHaveLength(1);
  });

  it('never turns a source that is not loaded into not-listed (FR-003)', () => {
    const a = source('a');
    const b = source('b');
    const r = run(
      ['https://ok.example.com/'],
      lookup({ source: a, state: 'not-loaded' }, loaded(b, [MISS])),
    );
    expect(r.hops[0]?.sources).toEqual([
      { sourceId: 'a', state: 'not-consulted' },
      { sourceId: 'b', state: 'not-listed' },
    ]);
    expect(r.scope).toEqual({
      consulted: ['b'],
      notConsulted: [
        {
          sourceId: 'a',
          reason: { code: 'reputation.source.not-loaded', params: { source: 'a' } },
        },
      ],
    });
    expect(r.sources[0]).toMatchObject({
      state: 'not-loaded',
      dataAsOf: null,
      version: null,
      stale: false,
    });
  });

  it('says not-listed in the summary only if a source was consulted and nothing is listed', () => {
    const a = source('a');
    const b = source('b');
    expect(
      run(['https://ok.example.com/'], lookup(loaded(a, [MISS]), loaded(b, [MISS]))).summary,
    ).toEqual({
      code: 'reputation.not-listed',
      params: { sources: 2 },
    });
    expect(
      run(['https://ok.example.com/'], lookup({ source: a, state: 'not-loaded' })).summary,
    ).toBeNull();
    expect(run(['https://ok.example.com/'], lookup()).summary).toBeNull();
  });

  it('gives no summary when no hop was looked up, even with a source loaded', () => {
    // The SSRF protection blocked the first destination, so there is nothing to look up. A
    // loaded source is not a consulted one: «no listado» about a URL nobody searched for would
    // be a verdict, and reputation never gives one (found in production, 001/T113).
    const a = source('a');
    const r = run([], lookup(loaded(a, [MISS])), {
      state: 'incomplete',
      stopReason: 'blocked',
      reason: { code: 'inspect.blocked.private-address' },
    });
    expect(r.hops).toEqual([]);
    expect(r.summary).toBeNull();
    expect(r.scope).toEqual({ consulted: ['a'], notConsulted: [] });
  });

  it('marks an IP target not-applicable on a domain-only source that does not hold IPs', () => {
    const d = source('d', { files: [{ url: 'https://d.example.com/l', format: 'domain-lines' }] });
    const u = source('u');
    const r = run(['http://203.0.113.7/x'], lookup(loaded(d, [MISS]), loaded(u, [MISS])));
    expect(r.hops[0]?.sources).toEqual([
      {
        sourceId: 'd',
        state: 'not-applicable',
        reason: { code: 'reputation.ip-not-supported', params: { source: 'd' } },
      },
      { sourceId: 'u', state: 'not-listed' },
    ]);
    const ipSource = source('i', {
      matchesIp: true,
      files: [{ url: 'https://i.example.com/l', format: 'domain-lines' }],
    });
    expect(
      run(['http://203.0.113.7/x'], lookup(loaded(ipSource, [MISS]))).hops[0]?.sources,
    ).toEqual([{ sourceId: 'i', state: 'not-listed' }]);
  });

  it('marks data older than staleAfterHours as stale, with an info finding', () => {
    const a = source('a');
    const r = run(
      ['https://ok.example.com/'],
      lookup(loaded(a, [MISS], '2026-11-26T11:59:59.000Z')),
    );
    expect(r.sources[0]?.stale).toBe(true);
    expect(r.findings).toEqual([
      {
        code: 'reputation.stale',
        severity: 'info',
        tool: 'reputation',
        params: { source: 'a', sourceName: 'List a', dataAsOf: '2026-11-26T11:59:59.000Z' },
      },
    ]);
    expect(
      run(['https://ok.example.com/'], lookup(loaded(a, [MISS], '2026-11-26T12:00:00.000Z')))
        .sources[0]?.stale,
    ).toBe(false);
  });

  it('shows two sources that disagree as they are', () => {
    const a = source('a');
    const b = source('b');
    const r = run(
      ['https://p.example.com/'],
      lookup(
        loaded(a, [{ url: { category: 'phishing', originalCategory: '*' }, domain: null }]),
        loaded(b, [MISS]),
      ),
    );
    expect(r.hops[0]?.sources.map((s) => s.state)).toEqual(['listed', 'not-listed']);
  });

  it('orders findings by severity, then hop, then source', () => {
    const a = source('a');
    const d = source('d', { files: [{ url: 'https://d.example.com/l', format: 'domain-lines' }] });
    const urlHit: TargetLookup = {
      url: { category: 'malware', originalCategory: 'malware' },
      domain: null,
    };
    const domHit: TargetLookup = {
      url: null,
      domain: { category: 'scam', originalCategory: '*', domain: 'example.net' },
    };
    const r = run(
      ['https://s.example.net/', 'https://m.example.com/'],
      lookup(loaded(d, [domHit, MISS], '2026-11-01T00:00:00.000Z'), loaded(a, [MISS, urlHit])),
    );
    expect(r.findings.map((f) => [f.code, f.params?.hop ?? null, f.params?.source])).toEqual([
      ['reputation.listed.url', 1, 'a'],
      ['reputation.listed.domain', 0, 'd'],
      ['reputation.stale', null, 'd'],
    ]);
    expect(r.finalUrl).toBe('https://m.example.com/');
  });

  it('falls back to high and medium when the catalog has no severities', () => {
    const a = source('a');
    const r = checkReputation({
      input: 'https://p.example.com/',
      hops: ['https://p.example.com/'],
      chain: { state: 'complete', stopReason: 'final' },
      lookup: lookup(
        loaded(a, [{ url: { category: 'phishing', originalCategory: '*' }, domain: null }]),
      ),
      catalog: catalog(),
    });
    expect(r.findings[0]?.severity).toBe('high');
  });

  it('has no verdict field and gives the same output for the same input (FR-004)', () => {
    const a = source('a');
    const found = lookup(loaded(a, [MISS]));
    const r = run(['https://ok.example.com/'], found);
    expect(Object.keys(r).sort()).toEqual(
      [
        'catalogVersion',
        'chain',
        'finalUrl',
        'findings',
        'hops',
        'input',
        'observedAt',
        'scope',
        'sources',
        'summary',
      ].sort(),
    );
    expect(run(['https://ok.example.com/'], found)).toEqual(r);
  });

  it('keeps an incomplete chain and gives finalUrl null without hops', () => {
    const reason = { code: 'inspect.blocked.private-address' as const };
    const r = run([], lookup(), { state: 'incomplete', stopReason: 'blocked', reason });
    expect(r).toMatchObject({
      hops: [],
      finalUrl: null,
      chain: { state: 'incomplete', stopReason: 'blocked', reason },
    });
  });
});
