import { describe, expect, it } from 'vitest';
import type { FetchHop, HopResponse } from '@urlkit/core';
import { post, testApp } from '../helpers.ts';
import { expectContract } from './harness.ts';
import { conforms } from './published.ts';

const fake =
  (map: Record<string, HopResponse>): (() => FetchHop) =>
  () =>
  async (url) =>
    map[url] ?? {
      kind: 'response',
      status: 200,
      location: null,
      html: null,
      headers: [],
      durationMs: 7,
    };

describe('POST /v1/inspect contract', () => {
  it('200 returns a RedirectChain', async () => {
    const { app } = testApp({
      inspectFetcher: fake({
        'https://bit.example/x': {
          kind: 'response',
          status: 301,
          location: 'https://ejemplo.com/',
          html: null,
          headers: [],
          durationMs: 12,
        },
      }),
    });
    const res = await post(app, '/v1/inspect', { url: 'https://bit.example/x' });
    expect(res.status).toBe(200);
    expect(await expectContract(res, 'post', '/inspect')).toMatchObject({
      stopReason: 'final',
      final: 'https://ejemplo.com/',
      hops: [{ status: 301 }, { status: 200 }],
      domains: 2,
    });
  });

  it('declares domains as an integer from 1 in the published contract (1.20.0, 016 US1)', async () => {
    const { app } = testApp({ inspectFetcher: fake({}) });
    const res = await post(app, '/v1/inspect', { url: 'https://a.example/' });
    expect(await conforms(res, 'post', '/inspect')).toMatchObject({ domains: 1 });
  });

  it('200 returns a chain that stops on a challenge page (1.14.0, 013 US1)', async () => {
    const { app } = testApp({
      inspectFetcher: fake({
        'https://bit.example/x': {
          kind: 'response',
          status: 403,
          location: null,
          html: null,
          headers: [['cf-mitigated', 'challenge']],
          durationMs: 12,
        },
      }),
    });
    const res = await post(app, '/v1/inspect', { url: 'https://bit.example/x' });
    expect(res.status).toBe(200);
    expect(await expectContract(res, 'post', '/inspect')).toMatchObject({
      stopReason: 'challenge',
      final: null,
      hops: [
        {
          status: 403,
          error: { code: 'inspect.challenge', params: { provider: 'Cloudflare' } },
          rule: 'challenge.cloudflare',
        },
      ],
    });
  });

  it('200 returns a chain that stops on a form submitted on load (1.22.0, 017 US1)', async () => {
    const { app } = testApp({
      inspectFetcher: fake({
        'https://example.com/aviso': {
          kind: 'response',
          status: 200,
          location: null,
          html: '<form id="f" method="post" action="https://example.net/recoger"></form><script>document.getElementById("f").submit()</script>',
          headers: [],
          durationMs: 12,
        },
      }),
    });
    const res = await post(app, '/v1/inspect', { url: 'https://example.com/aviso' });
    expect(res.status).toBe(200);
    const body = await expectContract(res, 'post', '/inspect');
    expect(body).toMatchObject({
      stopReason: 'form-submit',
      final: null,
      hops: [
        {
          status: 200,
          type: 'form-submit',
          method: 'POST',
          location: 'https://example.net/recoger',
          error: { code: 'inspect.form-submit', params: { method: 'POST' } },
        },
      ],
    });
  });

  it('declares form-submit and the hop method in the published contract (1.22.0, 017)', async () => {
    const { app } = testApp({
      inspectFetcher: fake({
        'https://example.com/aviso': {
          kind: 'response',
          status: 200,
          location: null,
          html: '<form action="/a"></form><script>document.forms[0].submit()</script>',
          headers: [],
          durationMs: 12,
        },
      }),
    });
    const res = await post(app, '/v1/inspect', { url: 'https://example.com/aviso' });
    expect(await conforms(res, 'post', '/inspect')).toMatchObject({
      stopReason: 'form-submit',
      hops: [{ type: 'form-submit', method: 'GET', location: 'https://example.com/a' }],
    });
  });

  it('never returns more than 21 hops', async () => {
    const map: Record<string, HopResponse> = {};
    for (let i = 0; i < 30; i++)
      map[`https://a.example/${i}`] = {
        kind: 'response',
        status: 302,
        location: `/${i + 1}`,
        html: null,
        headers: [],
        durationMs: 1,
      };
    const { app } = testApp({ inspectFetcher: fake(map) });
    const body = (await expectContract(
      await post(app, '/v1/inspect', { url: 'https://a.example/0' }),
      'post',
      '/inspect',
    )) as { hops: unknown[]; stopReason: string };
    expect(body.hops).toHaveLength(21);
    expect(body.stopReason).toBe('max-hops');
  });

  it('reports blocked, loop and timeout through stopReason with HTTP 200', async () => {
    const cases: Array<[Record<string, HopResponse>, string, string]> = [
      [
        {
          'https://a.example/': {
            kind: 'blocked',
            code: 'inspect.blocked.private-address',
            durationMs: 0,
          },
        },
        'https://a.example/',
        'blocked',
      ],
      [
        {
          'https://a.example/1': {
            kind: 'response',
            status: 302,
            location: '/2',
            html: null,
            headers: [],
            durationMs: 1,
          },
          'https://a.example/2': {
            kind: 'response',
            status: 302,
            location: '/1',
            html: null,
            headers: [],
            durationMs: 1,
          },
        },
        'https://a.example/1',
        'loop',
      ],
      [
        { 'https://a.example/': { kind: 'error', code: 'inspect.timeout', durationMs: 5000 } },
        'https://a.example/',
        'timeout',
      ],
    ];
    for (const [map, url, stopReason] of cases) {
      const { app } = testApp({ inspectFetcher: fake(map) });
      const res = await post(app, '/v1/inspect', { url });
      expect(res.status).toBe(200);
      expect(await expectContract(res, 'post', '/inspect')).toMatchObject({ stopReason });
    }
  });

  it('429 after 10 requests in an hour, with Retry-After', async () => {
    const { app } = testApp();
    for (let i = 0; i < 10; i++) await post(app, '/v1/inspect', { url: 'https://a.example/' });
    const res = await post(app, '/v1/inspect', { url: 'https://a.example/' });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await expectContract(res, 'post', '/inspect')).toMatchObject({ code: 'quota.exceeded' });
  });

  it('400 for a non-http(s) URL', async () => {
    const { app } = testApp();
    const res = await post(app, '/v1/inspect', { url: 'ftp://a.example/' });
    expect(res.status).toBe(400);
    expect(await expectContract(res, 'post', '/inspect')).toMatchObject({
      code: 'url.unsupported-scheme',
    });
  });
});
