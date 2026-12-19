/**
 * 011/T031: phase 2 of Smart Check with synthetic chains and observations (research R4, the table
 * «Cómo se interpreta la cadena»; FR-020–FR-027, FR-032, FR-037). No network, synthetic catalog.
 */
import { describe, expect, it } from 'vitest';
import { checkTool } from '../../../src/tools/check/index.ts';
import type { CheckLevel, SmartCheck } from '../../../src/tools/check/types.ts';
import type { ChainObservation, FetchChain } from '../../../src/tools/headers/types.ts';
import type { Hop, RedirectChain } from '../../../src/tools/inspect/types.ts';
import type {
  LookupReputation,
  ReputationSource,
  TargetLookup,
} from '../../../src/tools/reputation/types.ts';
import type { MessageCode } from '../../../src/codes.ts';
import type { RuleCatalog } from '../../../src/index.ts';
import { catalog, checkTable, param, proofpointWrappers } from '../../fixtures/catalog.ts';

const rules: RuleCatalog = catalog({
  version: '7.0.0-test',
  prefixes: [{ prefix: 'utm_', rule: param('t.utm', { platform: 'UTM' }) }],
  check: checkTable(),
  shorteners: ['bit.ly'],
  reputation: { sources: [], criteria: { staleAfterHours: 24 } },
});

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
const redirect = (index: number, url: string, extra: Partial<Hop> = {}) =>
  hop(index, url, { status: 301, type: 'permanent', ...extra });
const failed = (index: number, url: string, code: MessageCode) =>
  hop(index, url, { status: null, error: { code } });
const challenged = (index: number, url: string) =>
  hop(index, url, {
    status: 403,
    error: { code: 'inspect.challenge', params: { provider: 'Cloudflare' } },
    rule: 'challenge.cloudflare',
  });

function chainOf(hops: Hop[], stopReason: RedirectChain['stopReason'] = 'final', domains = 1) {
  const seen: string[] = [];
  const fetchChain: FetchChain = async (input, opts) => {
    seen.push(`${input} ${opts.body}`);
    return {
      ok: true,
      value: {
        chain: {
          input,
          hops,
          final: stopReason === 'final' ? (hops.at(-1)?.url ?? null) : null,
          stopReason,
          totalMs: 1,
          domains,
        },
        finalResponse: null,
      } as ChainObservation,
    };
  };
  return { fetchChain, seen };
}

/** One loaded source; `listed` maps a lookup URL key to a URL match, `domains` to a domain match. */
function lists(
  listed: { urls?: string[]; domains?: string[] } = {},
  state: 'loaded' | 'not-loaded' = 'loaded',
): LookupReputation {
  return (keys) => ({
    observedAt: '2026-12-10T12:00:00.000Z',
    sources: [
      state === 'not-loaded'
        ? { source: SOURCE, state }
        : {
            source: SOURCE,
            state,
            dataAsOf: '2026-12-10T11:00:00.000Z',
            version: 'v',
            targets: keys.map((k): TargetLookup => {
              const domain = k.domains.find((d) => listed.domains?.includes(d));
              return {
                url: listed.urls?.includes(k.url)
                  ? { category: 'phishing', originalCategory: '*' }
                  : null,
                domain: domain ? { domain, category: 'phishing', originalCategory: '*' } : null,
              };
            }),
          },
    ],
  });
}
const DISABLED: LookupReputation = () => ({ kind: 'disabled' });

async function full(
  url: string,
  hops: Hop[],
  opts: {
    stop?: RedirectChain['stopReason'];
    domains?: number;
    lookup?: LookupReputation | null;
    catalog?: RuleCatalog;
  } = {},
): Promise<SmartCheck> {
  const { fetchChain } = chainOf(hops, opts.stop, opts.domains);
  const r = await checkTool.run(
    { url, follow: true },
    {
      catalog: opts.catalog ?? rules,
      fetchChain,
      ...(opts.lookup === null ? {} : { lookupReputation: opts.lookup ?? lists() }),
    },
  );
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
const reasons = (r: SmartCheck) => r.reasons.map((c) => c.id);

const OK = 'https://shop.example/';

describe('phase 2: the chain', () => {
  it('a final https page with lists consulted: no signals, with its disclaimer (FR-025)', async () => {
    const r = await full(OK, [hop(0, OK)]);
    expect(r).toMatchObject({ phase: 'full', level: 'no-signals', reasons: [] });
    expect(r.disclaimer).toEqual({ code: 'check.disclaimer.no-signals' });
    expect(r.destination).toEqual({
      final: OK,
      finalDomain: 'shop.example',
      last: OK,
      lastDomain: 'shop.example',
      cleaned: null,
      hops: 0,
      stopReason: 'final',
      domains: 1,
    });
    expect(r.reputation?.scope.consulted).toEqual(['a']);
  });

  it.each<[string, Hop[], RedirectChain['stopReason'], string, CheckLevel]>([
    ['final-http', [hop(0, 'http://shop.example/')], 'final', 'final-http', 'yellow'],
    [
      'https-downgrade',
      [
        redirect(0, 'https://a.example/', { flags: ['https-downgrade'] }),
        hop(1, 'http://b.example/'),
      ],
      'final',
      'https-downgrade',
      'yellow',
    ],
    ['tls', [failed(0, OK, 'inspect.tls')], 'error', 'tls-invalid', 'yellow'],
    [
      'private address',
      [redirect(0, OK), failed(1, 'http://10.0.0.1/', 'inspect.blocked.private-address')],
      'blocked',
      'chain-blocked',
      'yellow',
    ],
    [
      'loop',
      [redirect(0, OK), redirect(1, 'https://shop.example/b')],
      'loop',
      'chain-loop',
      'yellow',
    ],
    ['max-hops', [redirect(0, OK)], 'max-hops', 'chain-max-hops', 'yellow'],
    ['timeout', [failed(0, OK, 'inspect.timeout')], 'timeout', 'chain-timeout', 'incomplete'],
    ['network', [failed(0, OK, 'inspect.network')], 'error', 'chain-network', 'incomplete'],
    [
      'unresolvable',
      [failed(0, OK, 'inspect.blocked.unresolvable')],
      'blocked',
      'chain-unresolvable',
      'incomplete',
    ],
    // 013 FR-025: a challenge page is not the destination, so never «no signals».
    [
      'challenge',
      [redirect(0, OK), challenged(1, 'https://www.other.example/')],
      'challenge',
      'chain-challenge',
      'incomplete',
    ],
    // 013 FR-030: a redirect that only a script would reveal.
    [
      'computed redirect',
      [
        redirect(0, OK),
        hop(1, 'https://www.other.example/', {
          type: 'javascript',
          error: { code: 'inspect.computed-redirect' },
        }),
      ],
      'computed-redirect',
      'chain-computed-redirect',
      'incomplete',
    ],
    // 016 FR-011: the site asks for cookies, so the destination was not seen.
    [
      'cookie loop',
      [
        redirect(0, OK),
        hop(1, 'https://shop.example/b', {
          status: 302,
          type: 'temporary',
          error: { code: 'inspect.cookie-loop' },
        }),
      ],
      'cookie-loop',
      'chain-cookie-loop',
      'incomplete',
    ],
    // 017 FR-021: the page submits a form on load; the analyzer never submits it.
    [
      'form submitted on load',
      [
        redirect(0, OK),
        hop(1, 'https://www.other.example/', {
          type: 'form-submit',
          method: 'POST',
          location: 'https://collect.example.net/recoger',
          error: { code: 'inspect.form-submit', params: { method: 'POST' } },
        }),
      ],
      'form-submit',
      'chain-form-submit',
      'incomplete',
    ],
  ])('%s gives %s', async (_name, hops, stop, id, level) => {
    const r = await full(OK, hops, { stop });
    expect(reasons(r)).toContain(id);
    expect(r.level).toBe(level);
    expect(r.disclaimer).toBeNull();
  });

  it('a redirect to another domain does not change the level; it shows where it goes', async () => {
    const r = await full(OK, [redirect(0, OK), hop(1, 'https://www.other.example/x')]);
    expect(r.level).toBe('no-signals');
    expect(r.destination).toMatchObject({ finalDomain: 'other.example', hops: 1 });
  });

  it('follows the link exactly as received, without a body', async () => {
    const { fetchChain, seen } = chainOf([hop(0, OK)]);
    const url = 'https://shop.example/?utm_source=sms';
    await checkTool.run(
      { url, follow: true },
      { catalog: rules, fetchChain, lookupReputation: lists() },
    );
    expect(seen).toEqual([`${url} none`]);
  });

  it('follows a Proofpoint link as it came, not its destination (015, US2 scenario 3)', async () => {
    const { fetchChain, seen } = chainOf([hop(0, OK)]);
    const url = 'https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$';
    await checkTool.run(
      { url, follow: true },
      {
        catalog: catalog({ ...rules, wrappers: proofpointWrappers() }),
        fetchChain,
        lookupReputation: lists(),
      },
    );
    expect(seen).toEqual([`${url} none`]);
  });

  it('refuses a scheme it cannot follow', async () => {
    const { fetchChain } = chainOf([]);
    const r = await checkTool.run(
      { url: 'javascript:alert(1)', follow: true },
      { catalog: rules, fetchChain, lookupReputation: lists() },
    );
    expect(r).toMatchObject({ ok: false, error: { code: 'url.unsupported-scheme' } });
  });
});

describe('phase 2: the distinct domains of the chain (016 US1, FR-003)', () => {
  it('says how many domains the chain went through, as the chain counted them', async () => {
    const r = await full(
      OK,
      [redirect(0, OK), redirect(1, 'https://t.example/c'), hop(2, 'https://www.other.example/x')],
      { domains: 3 },
    );
    expect(r.destination?.domains).toBe(3);
  });

  it('never changes the level or the conditions', async () => {
    const hops = [redirect(0, OK), hop(1, 'https://www.other.example/x')];
    const one = await full(OK, hops, { domains: 1 });
    const five = await full(OK, hops, { domains: 5 });
    expect(five.level).toBe(one.level);
    expect(five.reasons).toEqual(one.reasons);
    expect(five.items).toEqual(one.items);
  });
});

describe('phase 2: a chain that ends on a challenge (013 US1)', () => {
  it('shows the last address and its domain, not a destination', async () => {
    const r = await full(OK, [redirect(0, OK), challenged(1, 'https://www.other.example/x')], {
      stop: 'challenge',
    });
    expect(r.destination).toMatchObject({
      final: null,
      last: 'https://www.other.example/x',
      lastDomain: 'other.example',
      stopReason: 'challenge',
    });
  });

  it('a red from the reputation of an earlier hop still wins (US1, scenario 4)', async () => {
    const r = await full(
      'https://sho.rt/abc',
      [redirect(0, 'https://sho.rt/abc'), challenged(1, 'https://phish.example/login')],
      { stop: 'challenge', lookup: lists({ urls: ['sho.rt/abc'] }) },
    );
    expect(r.level).toBe('red');
    expect(reasons(r)).toEqual(expect.arrayContaining(['listed-url', 'chain-challenge']));
  });

  it('a red from an earlier hop wins over a cookie loop too (016 US2)', async () => {
    const r = await full(
      'https://sho.rt/abc',
      [
        redirect(0, 'https://sho.rt/abc'),
        hop(1, 'https://phish.example/login', {
          status: 302,
          type: 'temporary',
          error: { code: 'inspect.cookie-loop' },
        }),
      ],
      { stop: 'cookie-loop', lookup: lists({ urls: ['sho.rt/abc'] }) },
    );
    expect(r.level).toBe('red');
    expect(reasons(r)).toEqual(expect.arrayContaining(['listed-url', 'chain-cookie-loop']));
  });
});

describe('phase 2: a form submitted on load (017)', () => {
  const formHop = (location: string | null) =>
    hop(1, 'https://www.other.example/aviso', {
      type: 'form-submit',
      location,
      ...(location ? { method: 'POST' as const } : {}),
      error: { code: 'inspect.form-submit', ...(location ? { params: { method: 'POST' } } : {}) },
    });

  it('the destination says where the form would go (FR-021)', async () => {
    const r = await full(
      OK,
      [redirect(0, OK), formHop('https://www.collect.example.net/recoger')],
      {
        stop: 'form-submit',
      },
    );
    expect(r.destination).toMatchObject({
      formAction: 'https://www.collect.example.net/recoger',
      formDomain: 'example.net',
    });
    expect(r.level).toBe('incomplete');
  });

  it('a form that cannot be told gives null address and domain', async () => {
    const r = await full(OK, [redirect(0, OK), formHop(null)], { stop: 'form-submit' });
    expect(r.destination).toMatchObject({ formAction: null, formDomain: null });
  });

  it('no other ending carries the form fields', async () => {
    const r = await full(OK, [redirect(0, OK), hop(1, 'https://www.other.example/x')]);
    expect(r.destination && 'formAction' in r.destination).toBe(false);
    expect(r.destination && 'formDomain' in r.destination).toBe(false);
  });

  it('a listed form address wins: red over incomplete (US1-5, FR-022)', async () => {
    const r = await full(OK, [redirect(0, OK), formHop('https://phish.example/login')], {
      stop: 'form-submit',
      lookup: lists({ urls: ['phish.example/login'] }),
    });
    expect(r.level).toBe('red');
    expect(reasons(r)).toEqual(expect.arrayContaining(['listed-url', 'chain-form-submit']));
  });
});

describe('phase 2: the reputation', () => {
  it('a URL match on a reached hop is red', async () => {
    const r = await full(
      'https://sho.rt/abc',
      [redirect(0, 'https://sho.rt/abc'), hop(1, 'https://phish.example/login')],
      { lookup: lists({ urls: ['phish.example/login'] }) },
    );
    expect(r.level).toBe('red');
    expect(reasons(r)).toEqual(['listed-url']);
    expect(r.items.find((i) => i.id === 'reputation')?.state).toBe('problem');
  });

  it('a domain match is red, unless the domain is a shared platform (FR-032)', async () => {
    const own = await full(OK, [hop(0, OK)], { lookup: lists({ domains: ['shop.example'] }) });
    expect(own.level).toBe('red');
    expect(reasons(own)).toEqual(['listed-domain']);

    const shared = await full('https://forms.example/f/1', [hop(0, 'https://forms.example/f/1')], {
      lookup: lists({ domains: ['forms.example'] }),
    });
    expect(shared.level).toBe('yellow');
    expect(reasons(shared)).toEqual(['listed-domain-shared']);
  });

  it('the shared-platform signal of Explain URL leaves that role as it was (012 FR-025)', async () => {
    const table = checkTable();
    const withSites: RuleCatalog = {
      ...rules,
      check: {
        ...table,
        sharedPlatforms: table.sharedPlatforms.map((p) => ({
          ...p,
          publishedAt: [{ at: 'forms.example', name: 'Example Forms' }],
        })),
      },
    };
    const shared = await full('https://forms.example/f/1', [hop(0, 'https://forms.example/f/1')], {
      lookup: lists({ domains: ['forms.example'] }),
      catalog: withSites,
    });
    expect(shared.level).toBe('yellow');
    expect(reasons(shared)).toEqual(['listed-domain-shared']);
  });

  it.each([
    ['disabled', DISABLED],
    ['no loaded source', lists({}, 'not-loaded')],
    ['no lookup adapter', null],
  ])('%s: never no-signals, but incomplete', async (_name, lookup) => {
    const r = await full(OK, [hop(0, OK)], { lookup });
    expect(r.level).toBe('incomplete');
    expect(reasons(r)).toEqual(['reputation-not-consulted']);
    expect(r.items.find((i) => i.id === 'reputation')?.state).toBe('not-checked');
    expect(r.disclaimer).toBeNull();
  });

  it('reputation is null when disabled', async () => {
    expect((await full(OK, [hop(0, OK)], { lookup: DISABLED })).reputation).toBeNull();
  });
});

describe('phase 2: the level', () => {
  it('incomplete never replaces a red or a yellow (FR-037)', async () => {
    const red = await full('https://paypal.com@shop.example/', [hop(0, OK)], { lookup: DISABLED });
    expect(red.level).toBe('red');
    expect(reasons(red)).toEqual(['userinfo-deception', 'reputation-not-consulted']);

    const yellow = await full(OK, [failed(0, OK, 'inspect.tls')], {
      stop: 'error',
      lookup: DISABLED,
    });
    expect(yellow.level).toBe('yellow');
  });

  it('keeps every phase-1 condition, and never lowers the phase-1 level', async () => {
    const url = 'https://192.0.2.10/?utm_source=x';
    const local = await checkTool.run({ url }, { catalog: rules });
    const r = await full(url, [hop(0, url)]);
    if (!local.ok) throw new Error('phase 1');
    for (const c of [...local.value.reasons, ...local.value.info])
      expect([...r.reasons, ...r.info].map((x) => x.id)).toContain(c.id);
    expect(local.value.level).toBe('yellow');
    expect(r.level).toBe('yellow');
    expect(r.tracking?.removed).toBe(1);
  });

  it('the network items are checked, and the encryption is not claimed for a chain that stopped', async () => {
    const ok = await full(OK, [hop(0, OK)]);
    expect(
      ok.items.filter((i) => ['destination', 'encryption', 'reputation'].includes(i.id)),
    ).toEqual([
      { id: 'destination', state: 'ok', message: { code: 'check.item.destination.ok' } },
      { id: 'encryption', state: 'ok', message: { code: 'check.item.encryption.ok' } },
      { id: 'reputation', state: 'ok', message: { code: 'check.item.reputation.ok' } },
    ]);
    const timeout = await full(OK, [failed(0, OK, 'inspect.timeout')], { stop: 'timeout' });
    expect(timeout.items.find((i) => i.id === 'destination')?.state).toBe('not-checked');
    expect(timeout.items.find((i) => i.id === 'encryption')?.state).toBe('not-checked');
  });

  it('a shortener alone is no longer pending once followed', async () => {
    const r = await full('https://bit.ly/abc', [redirect(0, 'https://bit.ly/abc'), hop(1, OK)]);
    expect(r.level).toBe('no-signals');
    expect(r.info.map((c) => c.id)).toContain('shortener');
    expect(r.advice.map((a) => a.code)).toEqual([
      'check.advice.no-signals.1',
      'check.advice.no-signals.2',
    ]);
  });

  it('cleans the final address only when it carries tracking (FR-045)', async () => {
    const tracked = 'https://shop.example/p?id=7&utm_source=sms';
    const r = await full('https://bit.ly/abc', [
      redirect(0, 'https://bit.ly/abc'),
      hop(1, tracked),
    ]);
    expect(r.destination?.cleaned).toBe('https://shop.example/p?id=7');
    const plain = await full(OK, [hop(0, OK)]);
    expect(plain.destination?.cleaned).toBeNull();
  });

  it('says the last address of the chain, arrived or not (FR-027a)', async () => {
    const gone = 'https://s.gone.example/MEX?CN=1';
    const stopped = await full(
      'https://bit.ly/abc',
      [redirect(0, 'https://bit.ly/abc'), failed(1, gone, 'inspect.blocked.unresolvable')],
      { stop: 'blocked', domains: 2 },
    );
    expect(stopped.level).toBe('incomplete');
    expect(stopped.destination).toEqual({
      final: null,
      finalDomain: null,
      last: gone,
      lastDomain: 'gone.example',
      cleaned: null,
      hops: 1,
      stopReason: 'blocked',
      domains: 2,
    });
    const arrived = await full(OK, [redirect(0, OK), hop(1, 'https://www.other.example/x')]);
    expect(arrived.destination).toMatchObject({
      final: 'https://www.other.example/x',
      last: 'https://www.other.example/x',
      lastDomain: 'other.example',
    });
  });
});
