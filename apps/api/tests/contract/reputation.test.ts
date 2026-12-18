/**
 * POST /v1/reputation against the published contract (010/T016, contracts/api-reputation.md), with
 * the real adapter loaded from the fixture lists.
 */
import { readFileSync } from 'node:fs';
import type { FetchChain, ReputationSource } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createDirFileReader,
  createReputationAdapter,
} from '../../src/probes/reputation/refresh.ts';
import { DISABLED_REPUTATION, post, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

const DIR = new URL('../fixtures/reputation/', import.meta.url).pathname;
const SOURCES = (
  JSON.parse(readFileSync(`${DIR}sources.json`, 'utf8')) as { sources: ReputationSource[] }
).sources.filter((s) => ['fixture-urls', 'fixture-domains'].includes(s.id));
const silent = { info: () => {}, warn: () => {}, error: () => {} };
const readFixture = createDirFileReader(DIR);
const adapter = createReputationAdapter({
  sources: SOURCES,
  // The app runs on the real clock: the age of the files on disk would go stale after 24 hours.
  fetchFile: async (url, etag) => {
    const read = await readFixture(url, etag);
    return read.kind === 'ok' ? { ...read, lastModified: new Date().toUTCString() } : read;
  },
  logger: silent,
});
beforeAll(() => adapter.refresh());

/** A chain of hops that all answered, ending where `urls` ends; or blocked at `blockedAt`. */
const chain =
  (urls: string[], blockedAt?: string): (() => FetchChain) =>
  () =>
  async (input) => ({
    ok: true,
    value: {
      chain: {
        input,
        hops: [
          ...urls.map((url, index) => ({
            index,
            url,
            status: index < urls.length - 1 || blockedAt ? 302 : 200,
            type:
              index < urls.length - 1 || blockedAt ? ('temporary' as const) : ('final' as const),
            location: null,
            durationMs: 1,
            flags: [],
          })),
          ...(blockedAt
            ? [
                {
                  index: urls.length,
                  url: blockedAt,
                  status: null,
                  type: 'final' as const,
                  location: null,
                  durationMs: 1,
                  flags: [],
                  error: { code: 'inspect.blocked.private-address' as const },
                },
              ]
            : []),
        ],
        final: blockedAt ? null : (urls.at(-1) ?? null),
        stopReason: blockedAt ? ('blocked' as const) : ('final' as const),
        totalMs: 1,
        domains: new Set(
          [...urls, ...(blockedAt ? [blockedAt] : [])].map((u) => new URL(u).hostname),
        ).size,
      },
      finalResponse: null,
    },
  });

const app = (chainFetcher: () => FetchChain, reputation = adapter) =>
  testApp({ chainFetcher, reputation }).app;

describe('POST /v1/reputation contract', () => {
  it('200: a listed URL, with its list, category, date and a high finding', async () => {
    const url = 'https://phish.example.com/login?session=1';
    const res = await post(app(chain([url])), '/v1/reputation', { url });
    expect(res.status).toBe(200);
    expect(res.headers.get('RateLimit-Limit')).toBe('10');
    const body = await conforms(res, 'post', '/reputation');
    expect(body).toMatchObject({
      input: url,
      finalUrl: url,
      chain: { state: 'complete', stopReason: 'final' },
      hops: [
        {
          url,
          sources: [
            { sourceId: 'fixture-urls', state: 'listed', match: 'url', category: 'phishing' },
            { sourceId: 'fixture-domains', state: 'not-listed' },
          ],
        },
      ],
      findings: [{ code: 'reputation.listed.url', severity: 'high', tool: 'reputation' }],
      scope: { consulted: ['fixture-urls', 'fixture-domains'], notConsulted: [] },
      summary: null,
      catalogVersion: catalog.version,
    });
    expect(catalog.version).toBe('1.12.0');
  });

  it('200: a domain match and a link that no list holds', async () => {
    const domain = await post(app(chain(['https://x.bad.example.org/a'])), '/v1/reputation', {
      url: 'https://x.bad.example.org/a',
    });
    expect(await conforms(domain, 'post', '/reputation')).toMatchObject({
      hops: [
        {
          sources: [
            { state: 'not-listed' },
            { state: 'listed', match: 'domain', matchedDomain: 'bad.example.org' },
          ],
        },
      ],
      findings: [{ code: 'reputation.listed.domain', severity: 'medium' }],
    });
    const clean = await post(app(chain(['https://www.example.com/'])), '/v1/reputation?lang=es', {
      url: 'https://www.example.com/',
    });
    const body = (await conforms(clean, 'post', '/reputation')) as {
      summary: { code: string; text?: string };
    };
    expect(body.summary.code).toBe('reputation.not-listed');
    expect(body.summary.text).toMatch(/no garantiza que el enlace sea seguro/);
  });

  it('200 with the chain stopped and no hop looked up for a blocked destination', async () => {
    const res = await post(
      app(chain(['https://go.example.net/'], 'http://127.0.0.1/')),
      '/v1/reputation',
      { url: 'https://go.example.net/' },
    );
    expect(await conforms(res, 'post', '/reputation')).toMatchObject({
      chain: {
        state: 'incomplete',
        stopReason: 'blocked',
        reason: { code: 'inspect.blocked.private-address' },
      },
      hops: [{ url: 'https://go.example.net/' }],
    });
  });

  it('400 for invalid input and other schemes', async () => {
    for (const [url, code] of [
      ['', 'url.invalid'],
      ['ftp://example.com/x', 'url.unsupported-scheme'],
      [`https://example.com/${'a'.repeat(33_000)}`, 'url.too-long'],
    ] as const) {
      const res = await post(app(chain([])), '/v1/reputation', { url });
      expect(res.status, code).toBe(400);
      if (code !== 'url.too-long' || res.headers.get('content-type')?.includes('json'))
        expect(await res.json()).toMatchObject({
          code: expect.stringMatching(/^(url\.|request\.)/),
        });
    }
  });

  it('429 after the anonymous limit, while Redirect Inspector still works', async () => {
    const { app: a } = testApp({
      chainFetcher: chain(['https://www.example.com/']),
      reputation: adapter,
    });
    for (let i = 0; i < 10; i++)
      expect((await post(a, '/v1/reputation', { url: 'https://www.example.com/' })).status).toBe(
        200,
      );
    const over = await post(a, '/v1/reputation', { url: 'https://www.example.com/' });
    expect(over.status).toBe(429);
    await conforms(over, 'post', '/reputation');
    expect((await post(a, '/v1/inspect', { url: 'https://www.example.com/' })).status).toBe(200);
  });

  it('503 reputation.disabled without sources, giving the use back', async () => {
    const { app: a } = testApp({ reputation: DISABLED_REPUTATION });
    const first = await post(a, '/v1/reputation', { url: 'https://www.example.com/' });
    expect(first.status).toBe(503);
    expect(await conforms(first, 'post', '/reputation')).toMatchObject({
      code: 'reputation.disabled',
    });
    for (let i = 0; i < 12; i++)
      expect((await post(a, '/v1/reputation', { url: 'https://www.example.com/' })).status).toBe(
        503,
      );
  });
});
