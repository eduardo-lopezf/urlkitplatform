/**
 * 011/T016, T033: POST /v1/check against the published contract. Phase 1 never reaches an adapter;
 * phase 2 (`follow: true`) gets a synthetic chain and the real reputation adapter loaded from the
 * fixture lists of 010.
 */
import { readFileSync } from 'node:fs';
import { SmartCheckSchema } from '@urlkit/contracts';
import type { FetchChain, Hop, MessageCode, RedirectChain, ReputationSource } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createDirFileReader,
  createReputationAdapter,
} from '../../src/probes/reputation/refresh.ts';
import { DISABLED_REPUTATION, post, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

type Body = {
  phase: string;
  level: string;
  catalogVersion: string;
  reasons: Array<{ id: string; where: string; reason: { code: string; text?: string } }>;
  info: Array<{ id: string; where: string }>;
  items: Array<{ message: { code: string; text?: string } }>;
  realDomain: string | null;
};

/** An app whose network adapters fail the test if anything calls them. */
function offlineApp() {
  const calls: string[] = [];
  const { app } = testApp({
    inspectFetcher: () => async () => {
      calls.push('inspect');
      throw new Error('no network in phase 1');
    },
    chainFetcher: () => async () => {
      calls.push('chain');
      throw new Error('no network in phase 1');
    },
  });
  return { app, calls };
}

describe('POST /v1/check contract', () => {
  it.each([[{ url: 'https://bit.ly/abc' }], [{ url: 'https://bit.ly/abc', follow: false }]])(
    '200 phase local for %j, charged to the local group',
    async (body) => {
      const { app, calls } = offlineApp();
      const res = await post(app, '/v1/check', body);
      expect(res.status).toBe(200);
      expect(res.headers.get('RateLimit-Limit')).toBe('600');
      const result = (await conforms(res, 'post', '/check')) as Body;
      expect(SmartCheckSchema.safeParse(result).success).toBe(true);
      expect(result).toMatchObject({ phase: 'local', level: 'pending' });
      expect(calls).toEqual([]);
    },
  );

  it('echoes the version of the compiled catalog', async () => {
    const { app } = offlineApp();
    const res = await post(app, '/v1/check', { url: 'https://a.example/' });
    expect(((await res.json()) as Body).catalogVersion).toBe(catalog.version);
  });

  it.each([
    ['https://', 'url.invalid'],
    [`https://a.example/${'x'.repeat(32_001)}`, 'request.invalid'],
  ])('400 for %s', async (url, code) => {
    const { app } = offlineApp();
    const res = await post(app, '/v1/check', { url: url.slice(0, 40_000) });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code });
  });

  it('accepts javascript:alert(1) and gives red', async () => {
    const { app } = offlineApp();
    const res = await post(app, '/v1/check', { url: 'javascript:alert(1)' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      level: 'red',
      reasons: [{ id: 'dangerous-scheme' }],
    });
  });

  it('?lang=es adds text and keeps the codes', async () => {
    const { app } = offlineApp();
    const res = await post(app, '/v1/check?lang=es', { url: 'https://paypal.com@pagos.example/' });
    const body = (await conforms(res, 'post', '/check')) as Body;
    expect(body.reasons[0]?.reason).toMatchObject({
      code: 'check.reason.userinfo-deception',
      text: expect.any(String),
    });
    for (const { message } of body.items) expect(message.text).toEqual(expect.any(String));
  });

  const WRAPPED =
    'https://www.google.com/url?q=https%3A%2F%2Fcorreos-entrega.xyz%2Fpago%3Fref%3D123&sa=D';

  it('every condition says where it is (research R11)', async () => {
    const { app } = offlineApp();
    for (const url of [WRAPPED, 'https://paypal.com@pagos.example/?utm_source=x']) {
      const body = (await (await post(app, '/v1/check', { url })).json()) as Body;
      for (const c of [...body.reasons, ...body.info])
        expect(['link', 'destination']).toContain(c.where);
    }
  });

  it('a pass-through link gives the level and the real site of its destination (FR-011, FR-015)', async () => {
    const { app, calls } = offlineApp();
    const res = await post(app, '/v1/check?lang=es', { url: WRAPPED });
    expect(res.status).toBe(200);
    const body = (await conforms(res, 'post', '/check')) as Body;
    expect(SmartCheckSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ level: 'yellow', realDomain: 'correos-entrega.xyz' });
    expect(body.reasons).toMatchObject([{ id: 'abuse-tld', where: 'destination' }]);
    expect(body.items[0]?.message).toMatchObject({
      code: 'check.item.real-domain.wrapped',
      text: expect.stringContaining('correos-entrega.xyz'),
    });
    expect(calls).toEqual([]);
  });
});

const DIR = new URL('../fixtures/reputation/', import.meta.url).pathname;
const SOURCES = (
  JSON.parse(readFileSync(`${DIR}sources.json`, 'utf8')) as { sources: ReputationSource[] }
).sources.filter((s) => ['fixture-urls', 'fixture-domains'].includes(s.id));
const readFixture = createDirFileReader(DIR);
const lists = createReputationAdapter({
  sources: SOURCES,
  // The app runs on the real clock: the age of the files on disk would go stale after 24 hours.
  fetchFile: async (url, etag) => {
    const read = await readFixture(url, etag);
    return read.kind === 'ok' ? { ...read, lastModified: new Date().toUTCString() } : read;
  },
  logger: { info: () => {}, warn: () => {}, error: () => {} },
});
beforeAll(() => lists.refresh());

/** A synthetic chain: every hop but the last redirects; `error` stops it at the last hop. */
function chain(
  urls: string[],
  end: { stop: RedirectChain['stopReason']; error?: MessageCode } = { stop: 'final' },
) {
  const seen: string[] = [];
  const fetcher: FetchChain = async (input, opts) => {
    seen.push(`${input} ${opts.body}`);
    const hops: Hop[] = urls.map((url, index) => {
      const last = index === urls.length - 1;
      return {
        index,
        url,
        status: last && end.error ? null : last ? 200 : 302,
        type: last ? 'final' : 'temporary',
        location: null,
        durationMs: 1,
        flags: [],
        ...(last && end.error ? { error: { code: end.error } } : {}),
      };
    });
    return {
      ok: true,
      value: {
        chain: {
          input,
          hops,
          final: end.stop === 'final' ? (urls.at(-1) ?? null) : null,
          stopReason: end.stop,
          totalMs: 1,
          // 016: the synthetic chain counts its hosts, which here are all of different sites.
          domains: new Set(urls.map((u) => new URL(u).hostname)).size,
        },
        finalResponse: null,
      },
    };
  };
  return { fetcher, seen };
}

function followApp(
  urls: string[],
  end?: Parameters<typeof chain>[1],
  reputation: Pick<typeof lists, 'lookup'> = lists,
) {
  const { fetcher, seen } = chain(urls, end);
  const { app, lines } = testApp({ chainFetcher: () => fetcher, reputation });
  return { app, seen, lines };
}

describe('POST /v1/check with follow: true (phase 2)', () => {
  it('200 phase full, valid, charged to the check group', async () => {
    const url = 'https://shop.example/';
    const { app } = followApp([url]);
    const res = await post(app, '/v1/check', { url, follow: true });
    expect(res.status).toBe(200);
    expect(res.headers.get('RateLimit-Limit')).toBe('10');
    const body = (await conforms(res, 'post', '/check')) as Body & {
      destination: unknown;
      disclaimer: unknown;
      reputation: { scope: { consulted: string[] } } | null;
    };
    expect(SmartCheckSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      phase: 'full',
      level: 'no-signals',
      destination: {
        final: url,
        finalDomain: 'shop.example',
        hops: 0,
        stopReason: 'final',
        domains: 1,
      },
      disclaimer: { code: 'check.disclaimer.no-signals' },
    });
    expect(body.reputation?.scope.consulted.sort()).toEqual(['fixture-domains', 'fixture-urls']);
  });

  it('says where a form submitted on load would go (1.22.0, 017 FR-021)', async () => {
    const url = 'https://shop.example/aviso';
    const fetcher: FetchChain = async (input) => ({
      ok: true,
      value: {
        chain: {
          input,
          hops: [
            {
              index: 0,
              url,
              status: 200,
              type: 'form-submit',
              method: 'POST',
              location: 'https://collect.example.net/recoger',
              durationMs: 1,
              flags: ['domain-change'],
              error: { code: 'inspect.form-submit', params: { method: 'POST' } },
            },
          ],
          final: null,
          stopReason: 'form-submit',
          totalMs: 1,
          domains: 1,
        },
        finalResponse: null,
      },
    });
    const { app } = testApp({ chainFetcher: () => fetcher, reputation: lists });
    const res = await post(app, '/v1/check', { url, follow: true });
    const body = (await conforms(res, 'post', '/check')) as Body & {
      destination: { formAction?: string | null; formDomain?: string | null };
    };
    expect(SmartCheckSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ level: 'incomplete' });
    expect(body.destination).toMatchObject({
      stopReason: 'form-submit',
      formAction: 'https://collect.example.net/recoger',
      formDomain: 'example.net',
    });
  });

  it('a form that cannot be told gives a null address, and no other ending has the fields', async () => {
    const urls = ['https://shop.example/aviso'];
    const { app } = followApp(urls, { stop: 'form-submit', error: 'inspect.form-submit' });
    const res = await post(app, '/v1/check', { url: urls[0], follow: true });
    const body = (await conforms(res, 'post', '/check')) as Body & { destination: object };
    expect(body.destination).toMatchObject({ formAction: null, formDomain: null });
    const plain = followApp(['https://shop.example/']);
    const other = await post(plain.app, '/v1/check', {
      url: 'https://shop.example/',
      follow: true,
    });
    const otherBody = (await conforms(other, 'post', '/check')) as Body & { destination: object };
    expect('formAction' in otherBody.destination).toBe(false);
  });

  it('says how many domains the chain went through (1.20.0, 016 US1)', async () => {
    const urls = ['https://go.example/a', 'https://t.example/c', 'https://shop.example/'];
    const { app } = followApp(urls);
    const res = await post(app, '/v1/check', { url: urls[0], follow: true });
    const body = (await conforms(res, 'post', '/check')) as Body & {
      destination: { domains: number };
    };
    expect(body.destination.domains).toBe(3);
  });

  it.each<[string, string[], Parameters<typeof chain>[1], string, string]>([
    [
      'a redirect to a listed URL',
      ['https://sho.rt.example/a', 'https://phish.example.com/login?session=1'],
      { stop: 'final' },
      'red',
      'listed-url',
    ],
    [
      'a private destination',
      ['https://go.example/', 'http://10.0.0.1/'],
      { stop: 'blocked', error: 'inspect.blocked.private-address' },
      'yellow',
      'chain-blocked',
    ],
    [
      'an unresolvable domain',
      ['https://gone.example/'],
      { stop: 'blocked', error: 'inspect.blocked.unresolvable' },
      'incomplete',
      'chain-unresolvable',
    ],
  ])('%s gives %s', async (_name, urls, end, level, id) => {
    const { app } = followApp(urls, end);
    const res = await post(app, '/v1/check', { url: urls[0], follow: true });
    expect(res.status).toBe(200);
    const body = (await conforms(res, 'post', '/check')) as Body;
    expect(body.level).toBe(level);
    expect(body.reasons.map((r) => r.id)).toContain(id);
  });

  it('with reputation turned off: 200, reputation null and incomplete, never 503 (FR-027)', async () => {
    const { app } = followApp(['https://shop.example/'], undefined, DISABLED_REPUTATION);
    const res = await post(app, '/v1/check', { url: 'https://shop.example/', follow: true });
    expect(res.status).toBe(200);
    expect(await conforms(res, 'post', '/check')).toMatchObject({
      level: 'incomplete',
      reputation: null,
      reasons: [{ id: 'reputation-not-consulted' }],
    });
  });

  it('400 url.unsupported-scheme for javascript: with follow, without following', async () => {
    const { app, seen } = followApp([]);
    const res = await post(app, '/v1/check', { url: 'javascript:alert(1)', follow: true });
    expect(res.status).toBe(400);
    expect(await conforms(res, 'post', '/check')).toMatchObject({ code: 'url.unsupported-scheme' });
    expect(seen).toEqual([]);
  });

  it('follows the link exactly as sent, tracking included, without a body (FR-053)', async () => {
    const url = 'https://shop.example/oferta?utm_source=sms&fbclid=abc';
    const { app, seen } = followApp([url]);
    await post(app, '/v1/check', { url, follow: true });
    expect(seen).toEqual([`${url} none`]);
  });

  it('exhausting the check group gives 429 while phase 1 still answers (FR-026)', async () => {
    const url = 'https://shop.example/';
    const { app } = followApp([url]);
    for (let i = 0; i < 10; i++)
      expect((await post(app, '/v1/check', { url, follow: true })).status).toBe(200);
    expect((await post(app, '/v1/check', { url, follow: true })).status).toBe(429);
    expect((await post(app, '/v1/check', { url })).status).toBe(200);
  });

  it('nothing of the link reaches the logs', async () => {
    const url = 'https://secreto-unico.example/ruta-privada?token=xyz';
    const { app, lines } = followApp([url]);
    await post(app, '/v1/check', { url, follow: true });
    const logged = lines.join('\n');
    for (const part of ['secreto-unico', 'ruta-privada', 'token=xyz'])
      expect(logged).not.toContain(part);
  });
});
