/** Security Analysis: findings from synthetic part results (002/T076). */
import { describe, expect, it } from 'vitest';
import {
  review,
  securityTool,
  type ChainObservation,
  type DnsLookup,
  type Explanation,
  type HeadersAnalysis,
  type RedirectChain,
  type ReviewParts,
  type TlsAnalysis,
} from '../../src/index.ts';
import { checkReputation } from '../../src/tools/reputation/check.ts';
import type { ReputationCheck, ReputationSource } from '../../src/tools/reputation/types.ts';
import { catalog, criteria } from '../fixtures/catalog.ts';

const CATALOG = catalog({
  version: '2.2.2-test',
  security: criteria({
    severities: {
      'tls.expired': 'high',
      'headers.hsts.missing': 'medium',
      'security.hop.https-downgrade': 'high',
      'dns.no-caa': 'low',
    },
  }),
  metadata: {
    precedence: {
      title: ['basic'],
      description: ['basic'],
      image: ['openGraph'],
      url: ['basic'],
      siteName: ['openGraph'],
      type: ['openGraph'],
    },
  },
});

const explanation = (signals: Explanation['signals'] = []): Explanation =>
  ({ url: {} as Explanation['url'], parts: [], signals, catalogVersion: 'x' }) as Explanation;

const redirects = (flags: RedirectChain['hops'][number]['flags'] = []): RedirectChain => ({
  input: 'https://bit.example/x',
  hops: [
    {
      index: 0,
      url: 'https://bit.example/x',
      status: 301,
      type: 'permanent',
      location: null,
      durationMs: 1,
      flags,
    },
    {
      index: 1,
      url: 'http://shop.example/',
      status: 200,
      type: 'final',
      location: null,
      durationMs: 1,
      flags: [],
    },
  ],
  final: 'http://shop.example/',
  stopReason: 'final',
  totalMs: 2,
  domains: 1,
});

const headers = {
  security: [
    {
      header: 'strict-transport-security',
      state: 'missing',
      findings: [{ code: 'headers.hsts.missing' }],
    },
  ],
  cookies: [],
} as unknown as HeadersAnalysis;
const tls = {
  problems: [{ code: 'tls.expired', params: { date: '2026-01-01' } }],
} as unknown as TlsAnalysis;
const dns = { warnings: [{ code: 'dns.no-caa' }] } as unknown as DnsLookup;

function parts(over: Partial<ReviewParts> = {}): ReviewParts {
  return {
    input: 'https://bit.example/x',
    explain: { state: 'complete', value: explanation() },
    redirects: { state: 'complete', value: redirects(['https-downgrade', 'domain-change']) },
    headers: { state: 'complete', value: headers },
    tls: { state: 'complete', value: tls },
    dns: { state: 'complete', value: dns },
    ...over,
  };
}

const LIST: ReputationSource = {
  id: 'list',
  name: 'List',
  homepage: 'https://list.example/',
  license: 'CC0-1.0',
  files: [{ url: 'https://list.example/l', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 30,
  removal: null,
};

/** A reputation check of the `redirects()` chain whose final hop is listed, or nothing listed. */
function reputationCheck(listed: boolean): ReputationCheck {
  return checkReputation({
    input: 'https://bit.example/x',
    hops: ['https://bit.example/x', 'http://shop.example/'],
    chain: { state: 'complete', stopReason: 'final' },
    lookup: {
      observedAt: '2026-11-27T12:00:00.000Z',
      sources: [
        {
          source: LIST,
          state: 'loaded',
          dataAsOf: '2026-11-27T11:00:00.000Z',
          version: 'v',
          targets: [
            { url: null, domain: null },
            { url: listed ? { category: 'phishing', originalCategory: '*' } : null, domain: null },
          ],
        },
      ],
    },
    catalog: CATALOG,
  });
}

describe('review', () => {
  it('turns every part into findings with code, severity, tool and params', () => {
    const r = review(parts(), CATALOG);
    expect(r.findings).toEqual([
      {
        code: 'security.hop.https-downgrade',
        severity: 'high',
        tool: 'inspect',
        params: { host: 'bit.example' },
      },
      { code: 'tls.expired', severity: 'high', tool: 'tls', params: { date: '2026-01-01' } },
      { code: 'headers.hsts.missing', severity: 'medium', tool: 'headers' },
      { code: 'dns.no-caa', severity: 'low', tool: 'dns' },
      // No severity in the catalog: informational by default.
      {
        code: 'security.hop.domain-change',
        severity: 'info',
        tool: 'inspect',
        params: { host: 'bit.example' },
      },
    ]);
    expect(r).toMatchObject({
      input: 'https://bit.example/x',
      finalUrl: 'http://shop.example/',
      catalogVersion: '2.2.2-test',
    });
  });

  it('orders by severity and, at equal severity, by tool', () => {
    const r = review(
      parts({
        explain: {
          state: 'complete',
          value: explanation([
            {
              id: 'userinfo-deception',
              severity: 'caution',
              message: { code: 'explain.signal.userinfo-deception' },
              evidence: 'x',
            },
          ]),
        },
        dns: {
          state: 'complete',
          value: { warnings: [{ code: 'dns.bogus' }] } as unknown as DnsLookup,
        },
      }),
      catalog({
        security: criteria({
          severities: { 'dns.bogus': 'medium', 'headers.hsts.missing': 'medium' },
        }),
      }),
    );
    const medium = r.findings.filter((f) => f.severity === 'medium').map((f) => f.tool);
    expect(medium).toEqual(['explain', 'headers', 'dns']);
  });

  it('maps Explain URL caution to medium and info to info unless the catalog says otherwise', () => {
    const r = review(
      parts({
        explain: {
          state: 'complete',
          value: explanation([
            {
              id: 'ip-host',
              severity: 'caution',
              message: { code: 'explain.signal.ip-host' },
              evidence: '1.2.3.4',
            },
            {
              id: 'abuse-tld',
              severity: 'info',
              message: { code: 'explain.signal.abuse-tld', params: { tld: 'zip' } },
              evidence: 'zip',
            },
          ]),
        },
      }),
      CATALOG,
    );
    expect(r.findings.filter((f) => f.tool === 'explain')).toEqual([
      { code: 'explain.signal.ip-host', severity: 'medium', tool: 'explain' },
      {
        code: 'explain.signal.abuse-tld',
        severity: 'info',
        tool: 'explain',
        params: { tld: 'zip' },
      },
    ]);
  });

  it('words the cloaked-link notice for this review, not for Explain URL (FR-054a)', () => {
    const r = review(
      parts({
        explain: {
          state: 'complete',
          value: explanation([
            {
              id: 'cloaked-link',
              severity: 'info',
              message: {
                code: 'explain.signal.cloaked-link',
                params: { platform: 'Brave Search' },
              },
              evidence: 'search.example/go/v1',
            },
          ]),
        },
      }),
      CATALOG,
    );
    const notice = r.findings.filter((f) => f.tool === 'explain');
    expect(notice).toEqual([
      {
        code: 'security.cloaked-link',
        severity: 'info',
        tool: 'explain',
        params: { platform: 'Brave Search' },
      },
    ]);
  });

  it('reports incomplete and skipped parts and still reviews the rest', () => {
    const r = review(
      parts({
        tls: { state: 'incomplete', reason: { code: 'tls.timeout' } },
        dns: {
          state: 'skipped',
          reason: { code: 'security.part-skipped', params: { part: 'dns' } },
        },
      }),
      CATALOG,
    );
    expect(r.parts.tls).toEqual({ state: 'incomplete', reason: { code: 'tls.timeout' } });
    expect(r.parts.dns.state).toBe('skipped');
    expect(r.parts.headers).toEqual({ state: 'complete' });
    expect(r.findings.some((f) => f.tool === 'headers')).toBe(true);
    expect(r.scope.checked).toEqual(['explain', 'inspect', 'headers']);
  });

  it('keeps the findings of the hops seen before a chain timed out (FR-062)', () => {
    const partial = redirects(['https-downgrade']);
    partial.stopReason = 'timeout';
    const r = review(
      parts({
        redirects: { state: 'incomplete', reason: { code: 'inspect.timeout' }, value: partial },
      }),
      CATALOG,
    );
    expect(r.parts.redirects).toEqual({ state: 'incomplete', reason: { code: 'inspect.timeout' } });
    expect(r.findings).toContainEqual({
      code: 'security.hop.https-downgrade',
      severity: 'high',
      tool: 'inspect',
      params: { host: 'bit.example' },
    });
  });

  it('always declares what is not checked', () => {
    expect(review(parts(), CATALOG).scope.notChecked).toEqual(['reputation', 'content']);
  });

  it('adds the reputation findings, last on ties, and checks reputation when a list was consulted (010/T031)', () => {
    const r = review(
      parts({ reputation: { state: 'complete', value: reputationCheck(true) } }),
      CATALOG,
    );
    expect(r.findings).toContainEqual({
      code: 'reputation.listed.url',
      severity: 'high',
      tool: 'reputation',
      params: {
        source: 'list',
        sourceName: 'List',
        category: 'phishing',
        originalCategory: '*',
        hop: 1,
      },
    });
    const high = r.findings.filter((f) => f.severity === 'high').map((f) => f.tool);
    expect(high.at(-1)).toBe('reputation');
    expect(r.parts.reputation).toEqual({ state: 'complete' });
    expect(r.scope.checked).toContain('reputation');
    expect(r.scope.notChecked).toEqual(['content']);
  });

  it('keeps reputation as not checked when it was skipped or not given (010/T031)', () => {
    const skipped = review(
      parts({ reputation: { state: 'skipped', reason: { code: 'reputation.disabled' } } }),
      CATALOG,
    );
    expect(skipped.parts.reputation).toEqual({
      state: 'skipped',
      reason: { code: 'reputation.disabled' },
    });
    expect(skipped.scope.notChecked).toEqual(['reputation', 'content']);
    expect(skipped.scope.checked).not.toContain('reputation');
    const absent = review(parts(), CATALOG);
    expect(absent.parts.reputation).toEqual({
      state: 'skipped',
      reason: { code: 'reputation.disabled' },
    });
    expect(absent.findings.some((f) => f.tool === 'reputation')).toBe(false);
  });

  it('has no score, grade, rating or verdict (FR-064)', () => {
    const keys: string[] = [];
    JSON.stringify(review(parts(), CATALOG), (key, value: unknown) => (keys.push(key), value));
    for (const word of ['score', 'grade', 'rating', 'verdict'])
      expect(keys.filter((k) => k.toLowerCase().includes(word))).toEqual([]);
  });

  it('is deterministic', () => {
    expect(review(parts(), CATALOG)).toEqual(review(parts(), CATALOG));
  });
});

describe('securityTool', () => {
  const observation = (url: string): ChainObservation => ({
    chain: {
      input: url,
      hops: [
        { index: 0, url, status: 200, type: 'final', location: null, durationMs: 1, flags: [] },
      ],
      final: url,
      stopReason: 'final',
      totalMs: 1,
      domains: 1,
    },
    finalResponse: {
      status: 200,
      rawHeaders: [],
      contentType: 'text/html',
      body: null,
      bodyTruncated: false,
    },
  });

  it('runs explain, the chain, then TLS and DNS of the destination, through the adapters', async () => {
    const calls: string[] = [];
    const r = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async (url, opts) => (
          calls.push(`chain ${opts.body}`),
          { ok: true, value: observation(url) }
        ),
        probeTls: async (t) => (
          calls.push(`tls ${t.host}`),
          { kind: 'error', code: 'tls.timeout' }
        ),
        queryDns: async (name) => (calls.push(`dns ${name}`), { kind: 'unavailable' }),
      },
    );
    expect(calls).toEqual(['chain none', 'tls www.example.com', 'dns example.com']);
    expect(r).toMatchObject({
      ok: true,
      value: {
        parts: {
          explain: { state: 'complete' },
          redirects: { state: 'complete' },
          headers: { state: 'complete' },
          tls: { state: 'incomplete', reason: { code: 'tls.timeout' } },
          dns: { state: 'incomplete', reason: { code: 'dns.unavailable' } },
        },
      },
    });
  });

  it('opens no connection after a blocked chain, keeping Explain URL and the block finding', async () => {
    let probes = 0;
    const blocked: ChainObservation = {
      chain: {
        input: 'http://user@10.0.0.1/',
        hops: [
          {
            index: 0,
            url: 'http://user@10.0.0.1/',
            status: null,
            type: 'final',
            location: null,
            durationMs: 0,
            flags: [],
            error: { code: 'inspect.blocked.private-address' },
          },
        ],
        final: null,
        stopReason: 'blocked',
        totalMs: 0,
        domains: 1,
      },
      finalResponse: null,
    };
    const r = await securityTool.run(
      { url: 'http://user@10.0.0.1/' },
      {
        catalog: CATALOG,
        fetchChain: async () => ({ ok: true, value: blocked }),
        probeTls: async () => (probes++, { kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => (probes++, { kind: 'unavailable' }),
      },
    );
    expect(probes).toBe(0);
    if (!r.ok) throw new Error('expected ok');
    expect(new Set(r.value.findings.map((f) => f.tool))).toEqual(new Set(['explain', 'inspect']));
    expect(r.value.findings.find((f) => f.tool === 'inspect')?.code).toBe(
      'inspect.blocked.private-address',
    );
    for (const part of ['redirects', 'headers', 'tls', 'dns'] as const)
      expect(r.value.parts[part]).toEqual({
        state: 'skipped',
        reason: { code: 'inspect.blocked.private-address' },
      });
  });

  it('marks the redirects incomplete when the site asks for cookies (016 FR-010)', async () => {
    const reason = { code: 'inspect.cookie-loop' } as const;
    const looped: ChainObservation = {
      chain: {
        input: 'https://shop.example.com/',
        hops: [
          {
            index: 0,
            url: 'https://shop.example.com/',
            status: 302,
            type: 'temporary',
            location: 'https://shop.example.com/',
            durationMs: 1,
            flags: [],
            error: reason,
          },
        ],
        final: null,
        stopReason: 'cookie-loop',
        totalMs: 1,
        domains: 1,
      },
      finalResponse: null,
    };
    const r = await securityTool.run(
      { url: 'https://shop.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async () => ({ ok: true, value: looped }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
      },
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.parts.redirects).toEqual({ state: 'incomplete', reason });
  });

  it('marks the redirects incomplete when the page submits a form on load (017 FR-023)', async () => {
    const reason = { code: 'inspect.form-submit', params: { method: 'POST' } } as const;
    const submitted: ChainObservation = {
      chain: {
        input: 'https://shop.example.com/',
        hops: [
          {
            index: 0,
            url: 'https://shop.example.com/',
            status: 200,
            type: 'form-submit',
            method: 'POST',
            location: 'https://collect.example.net/recoger',
            durationMs: 1,
            flags: ['domain-change'],
            error: reason,
          },
        ],
        final: null,
        stopReason: 'form-submit',
        totalMs: 1,
        domains: 1,
      },
      finalResponse: null,
    };
    const r = await securityTool.run(
      { url: 'https://shop.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async () => ({ ok: true, value: submitted }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
      },
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.parts.redirects).toEqual({ state: 'incomplete', reason });
    // The page that submits the form is not the destination: its headers are not the site's.
    expect(r.value.parts.headers.state).not.toBe('complete');
  });

  it('marks the redirects incomplete when the chain ends on a challenge page (013 FR-027)', async () => {
    const reason = { code: 'inspect.challenge', params: { provider: 'Cloudflare' } } as const;
    const challenged: ChainObservation = {
      chain: {
        input: 'https://www.example.com/',
        hops: [
          {
            index: 0,
            url: 'https://www.example.com/',
            status: 403,
            type: 'final',
            location: null,
            durationMs: 1,
            flags: [],
            error: reason,
            rule: 'challenge.cloudflare',
          },
        ],
        final: null,
        stopReason: 'challenge',
        totalMs: 1,
        domains: 1,
      },
      finalResponse: null,
    };
    const hosts: string[] = [];
    const r = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async () => ({ ok: true, value: challenged }),
        probeTls: async (t) => (hosts.push(t.host), { kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
      },
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.parts.redirects).toEqual({ state: 'incomplete', reason });
    // The challenge page's headers are not the site's: the part is not reviewed.
    expect(r.value.parts.headers).toEqual({ state: 'incomplete', reason });
    // TLS looks at the host where the chain stopped, as with a failed certificate.
    expect(hosts).toEqual(['www.example.com']);
  });

  it('marks the redirects incomplete after a computed JavaScript redirect (013 FR-030)', async () => {
    const reason = { code: 'inspect.computed-redirect' } as const;
    const computed: ChainObservation = {
      chain: {
        input: 'https://www.example.com/',
        hops: [
          {
            index: 0,
            url: 'https://www.example.com/',
            status: 200,
            type: 'javascript',
            location: null,
            durationMs: 1,
            flags: [],
            error: reason,
          },
        ],
        final: null,
        stopReason: 'computed-redirect',
        totalMs: 1,
        domains: 1,
      },
      finalResponse: null,
    };
    const r = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async () => ({ ok: true, value: computed }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
      },
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.parts.redirects).toEqual({ state: 'incomplete', reason });
    expect(r.value.parts.headers).toEqual({ state: 'incomplete', reason });
  });

  it('looks up the chain it already has, with no second fetch (010/T031)', async () => {
    const calls: string[] = [];
    const asked: string[][] = [];
    const r = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async (url) => (calls.push('chain'), { ok: true, value: observation(url) }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
        lookupReputation: (keys) => {
          asked.push(keys.map((k) => k.url));
          return {
            observedAt: '2026-11-27T12:00:00.000Z',
            sources: [
              {
                source: LIST,
                state: 'loaded',
                dataAsOf: '2026-11-27T11:00:00.000Z',
                version: 'v',
                targets: keys.map(() => ({
                  url: { category: 'phishing', originalCategory: '*' },
                  domain: null,
                })),
              },
            ],
          };
        },
      },
    );
    expect(calls).toEqual(['chain']);
    expect(asked.at(-1)).toEqual(['www.example.com/']);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.parts.reputation).toEqual({ state: 'complete' });
    expect(r.value.findings[0]).toMatchObject({
      code: 'reputation.listed.url',
      tool: 'reputation',
    });
    expect(r.value.scope.notChecked).toEqual(['content']);
  });

  it('skips reputation when it is off or the chain was blocked (010/T031)', async () => {
    const off = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async (url) => ({ ok: true, value: observation(url) }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
        lookupReputation: () => ({ kind: 'disabled' }),
      },
    );
    expect(off.ok && off.value.parts.reputation).toEqual({
      state: 'skipped',
      reason: { code: 'reputation.disabled' },
    });
    const notLoaded = await securityTool.run(
      { url: 'https://www.example.com/' },
      {
        catalog: CATALOG,
        fetchChain: async (url) => ({ ok: true, value: observation(url) }),
        probeTls: async () => ({ kind: 'error', code: 'tls.timeout' }),
        queryDns: async () => ({ kind: 'unavailable' }),
        lookupReputation: () => ({
          observedAt: '2026-11-27T12:00:00.000Z',
          sources: [{ source: LIST, state: 'not-loaded' }],
        }),
      },
    );
    expect(notLoaded.ok && notLoaded.value.parts.reputation).toEqual({
      state: 'skipped',
      reason: { code: 'reputation.source.not-loaded', params: { source: 'list' } },
    });
    expect(notLoaded.ok && notLoaded.value.scope.notChecked).toEqual(['reputation', 'content']);
  });

  it('declares its registry entry', () => {
    expect(securityTool).toMatchObject({
      id: 'security',
      runsOn: 'server',
      sendTo: ['explain', 'inspect', 'headers', 'tls', 'dns', 'reputation'],
    });
  });
});
