/**
 * The URL Reputation tool (010/T020, T027): it follows the chain with the inspector's rules, looks up
 * every reached hop and never looks up a destination the SSRF protection blocked.
 */
import { describe, expect, it } from 'vitest';
import type { ChainObservation, FetchChain } from '../../../src/tools/headers/types.ts';
import type { Hop, RedirectChain } from '../../../src/tools/inspect/types.ts';
import { reputationTool } from '../../../src/tools/reputation/index.ts';
import type {
  LookupReputation,
  ReputationKeys,
  ReputationSource,
} from '../../../src/tools/reputation/types.ts';
import { catalog } from '../../fixtures/catalog.ts';

const SOURCE: ReputationSource = {
  id: 'a',
  name: 'A',
  homepage: 'https://a.example.com/',
  license: 'CC0-1.0',
  files: [{ url: 'https://a.example.com/l', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 30,
  removal: null,
};
const LISTED = 'phish.example.com/login';

function hop(index: number, url: string, extra: Partial<Hop> = {}): Hop {
  return {
    index,
    url,
    status: 200,
    type: 'final',
    location: null,
    durationMs: 1,
    flags: [],
    ...extra,
  };
}
function chainOf(hops: Hop[], stopReason: RedirectChain['stopReason'] = 'final'): FetchChain {
  return async (input) => ({
    ok: true,
    value: {
      chain: {
        input,
        hops,
        final: stopReason === 'final' ? (hops.at(-1)?.url ?? null) : null,
        stopReason,
        totalMs: 1,
      },
      finalResponse: null,
    } as unknown as ChainObservation,
  });
}

function recorder() {
  const asked: ReputationKeys[][] = [];
  const lookup: LookupReputation = (keys) => {
    asked.push(keys);
    return {
      observedAt: '2026-11-27T12:00:00.000Z',
      sources: [
        {
          source: SOURCE,
          state: 'loaded',
          dataAsOf: '2026-11-27T11:00:00.000Z',
          version: 'v',
          targets: keys.map((k) => ({
            url: k.url === LISTED ? { category: 'phishing', originalCategory: '*' } : null,
            domain: null,
          })),
        },
      ],
    };
  };
  return { asked, lookup };
}

const CATALOG = catalog({ reputation: { sources: [], criteria: { staleAfterHours: 24 } } });

describe('reputationTool', () => {
  it('looks up every reached hop and finds the listed destination behind a redirect', async () => {
    const { asked, lookup } = recorder();
    const r = await reputationTool.run(
      { url: 'sho.rt.example.net/abc' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf([
          hop(0, 'https://sho.rt.example.net/abc', { status: 301, type: 'permanent' }),
          hop(1, 'https://phish.example.com/login'),
        ]),
      },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(asked.at(-1)?.map((k) => k.url)).toEqual(['sho.rt.example.net/abc', LISTED]);
    expect(r.value.hops.map((h) => h.sources[0]?.state)).toEqual(['not-listed', 'listed']);
    expect(r.value.findings[0]).toMatchObject({
      code: 'reputation.listed.url',
      params: { hop: 1 },
    });
    expect(r.value).toMatchObject({
      finalUrl: 'https://phish.example.com/login',
      chain: { state: 'complete', stopReason: 'final' },
    });
  });

  it('never looks up a hop the SSRF protection blocked, and says why the chain stopped', async () => {
    const { asked, lookup } = recorder();
    const r = await reputationTool.run(
      { url: 'https://go.example.net/' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf(
          [
            hop(0, 'https://go.example.net/', { status: 302, type: 'temporary' }),
            hop(1, 'http://127.0.0.1/', {
              status: null,
              error: { code: 'inspect.blocked.private-address' },
            }),
          ],
          'blocked',
        ),
      },
    );
    expect(r.ok && r.value.hops.map((h) => h.url)).toEqual(['https://go.example.net/']);
    expect(asked.at(-1)?.map((k) => k.url)).toEqual(['go.example.net/']);
    expect(r.ok && r.value.chain).toEqual({
      state: 'incomplete',
      stopReason: 'blocked',
      reason: { code: 'inspect.blocked.private-address' },
    });
  });

  it('still looks up a destination that no longer resolves: the lookup is local', async () => {
    const { asked, lookup } = recorder();
    const r = await reputationTool.run(
      { url: 'https://phish.example.com/login' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf(
          [
            hop(0, 'https://phish.example.com/login', {
              status: null,
              error: { code: 'inspect.blocked.unresolvable' },
            }),
          ],
          'blocked',
        ),
      },
    );
    expect(asked.at(-1)?.map((k) => k.url)).toEqual([LISTED]);
    expect(r.ok && r.value.hops[0]?.sources[0]?.state).toBe('listed');
  });

  it('still looks up the hops before a timeout or a loop', async () => {
    for (const stop of ['timeout', 'loop'] as const) {
      const { lookup } = recorder();
      const hops =
        stop === 'timeout'
          ? [
              hop(0, 'https://phish.example.com/login', {
                status: null,
                error: { code: 'inspect.timeout' },
              }),
            ]
          : [hop(0, 'https://phish.example.com/login', { status: 302, type: 'temporary' })];
      const r = await reputationTool.run(
        { url: 'https://phish.example.com/login' },
        { catalog: CATALOG, lookupReputation: lookup, fetchChain: chainOf(hops, stop) },
      );
      expect(r.ok && r.value.hops[0]?.sources[0]?.state).toBe('listed');
      expect(r.ok && r.value.chain).toMatchObject({ state: 'incomplete', stopReason: stop });
    }
  });

  it('rejects other schemes and invalid input like the other network tools', async () => {
    const { lookup } = recorder();
    const ctx = { catalog: CATALOG, lookupReputation: lookup, fetchChain: chainOf([]) };
    expect(await reputationTool.run({ url: 'ftp://example.com/x' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'url.unsupported-scheme' },
    });
    expect(await reputationTool.run({ url: '' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'url.invalid' },
    });
  });

  it('answers reputation.disabled without following anything when no source is active', async () => {
    let fetched = false;
    const r = await reputationTool.run(
      { url: 'https://example.com/' },
      {
        catalog: CATALOG,
        lookupReputation: () => ({ kind: 'disabled' }),
        fetchChain: async (...args) => {
          fetched = true;
          return chainOf([])(...args);
        },
      },
    );
    expect(r).toMatchObject({ ok: false, error: { code: 'reputation.disabled' } });
    expect(fetched).toBe(false);
  });

  it('shares its input in the fragment and sends to the tools of contracts/tool-registry.md', () => {
    const fragment = reputationTool.share.encode({ url: 'https://example.com/a' });
    expect(reputationTool.share.decode(fragment)).toEqual({ url: 'https://example.com/a' });
    expect(reputationTool.sendTo).toEqual(['inspect', 'security', 'explain', 'headers']);
    expect(reputationTool).toMatchObject({ id: 'reputation', runsOn: 'server' });
  });
});

describe('the address of a form submitted on load (017 FR-022, research R7)', () => {
  const formHop = (location: string | null) =>
    hop(0, 'https://go.example.net/aviso', {
      type: 'form-submit',
      location,
      ...(location ? { method: 'POST' as const } : {}),
      error: { code: 'inspect.form-submit', ...(location ? { params: { method: 'POST' } } : {}) },
    });

  it('is looked up too, last, and its listing is reported; the chain stays incomplete', async () => {
    const { asked, lookup } = recorder();
    const r = await reputationTool.run(
      { url: 'https://go.example.net/aviso' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf([formHop('https://phish.example.com/login')], 'form-submit'),
      },
    );
    expect(asked.at(-1)?.map((k) => k.url)).toEqual(['go.example.net/aviso', LISTED]);
    expect(r.ok && r.value.hops.map((h) => [h.url, h.sources[0]?.state])).toEqual([
      ['https://go.example.net/aviso', 'not-listed'],
      ['https://phish.example.com/login', 'listed'],
    ]);
    expect(r.ok && r.value.chain).toMatchObject({ state: 'incomplete', stopReason: 'form-submit' });
  });

  it('without an address, nothing more is looked up', async () => {
    const { asked, lookup } = recorder();
    await reputationTool.run(
      { url: 'https://go.example.net/aviso' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf([formHop(null)], 'form-submit'),
      },
    );
    expect(asked.at(-1)?.map((k) => k.url)).toEqual(['go.example.net/aviso']);
  });

  it('the location of the last hop is not looked up for any other ending', async () => {
    const { asked, lookup } = recorder();
    await reputationTool.run(
      { url: 'https://go.example.net/aviso' },
      {
        catalog: CATALOG,
        lookupReputation: lookup,
        fetchChain: chainOf(
          [
            hop(0, 'https://go.example.net/aviso', {
              type: 'javascript',
              location: 'https://phish.example.com/login',
              error: { code: 'inspect.computed-redirect' },
            }),
          ],
          'computed-redirect',
        ),
      },
    );
    expect(asked.at(-1)?.map((k) => k.url)).toEqual(['go.example.net/aviso']);
  });
});
