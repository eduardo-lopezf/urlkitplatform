/**
 * Real undici against a local fixture server (T066). A relaxed policy lets the client reach
 * 127.0.0.1 on a random port; the default policy is asserted to block it.
 */
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inspect } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import {
  createFetchHop,
  HOP_TIMEOUT_MS,
  MAX_BODY_BYTES,
  TOTAL_TIMEOUT_MS,
} from '../../src/inspect/fetch-hop.ts';
import {
  createSafeFetch,
  createUndiciTransport,
  USER_AGENT,
  userAgentFor,
} from '../../src/inspect/safe-fetch.ts';

let server: Server;
let base = '';
const seen: Array<{ path: string; headers: IncomingHttpHeaders }> = [];
let bytesSent = 0;
// Far above the 256 KB cap and above what loopback socket buffers absorb (Linux takes several
// MB), so the server only finishes if the client never stops reading.
const HUGE_BYTES = 64 * 1024 * 1024;

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push({ path: req.url ?? '', headers: req.headers });
    const path = req.url ?? '/';
    if (path === '/r1')
      return void res.writeHead(301, { location: '/r2', 'set-cookie': 'track=1' }).end();
    if (path === '/r2') return void res.writeHead(302, { location: `${base}/end` }).end();
    if (path === '/end')
      return void res.writeHead(200, { 'content-type': 'text/html' }).end('<p>ok</p>');
    if (path === '/slow') return void setTimeout(() => res.writeHead(200).end(), 1500);
    if (path.startsWith('/step')) {
      const n = Number(path.slice(5));
      return void setTimeout(() => res.writeHead(302, { location: `/step${n + 1}` }).end(), 120);
    }
    if (path === '/meta')
      return void res
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<meta http-equiv="refresh" content="0;url=/end">');
    if (path === '/json-meta')
      return void res
        .writeHead(200, { 'content-type': 'application/json' })
        .end('"<meta http-equiv=\\"refresh\\" content=\\"0;url=/end\\">"');
    if (path === '/huge') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      const chunk = 'x'.repeat(64 * 1024);
      let sent = 0;
      const pump = () => {
        while (sent < HUGE_BYTES) {
          sent += chunk.length;
          bytesSent = sent;
          if (!res.write(chunk)) return void res.once('drain', pump);
        }
        res.end('<meta http-equiv="refresh" content="0;url=/end">');
      };
      res.on('close', () => undefined);
      return pump();
    }
    if (path === '/headers') {
      res.setHeader('X-Twice', ['a', 'b']);
      res.setHeader('X-Case', 'Value');
      return void res.writeHead(200).end();
    }
    if (path === '/refresh') return void res.writeHead(200, { refresh: '0; url=/end' }).end();
    if (path === '/refresh-private')
      return void res.writeHead(200, { refresh: '0; url=http://10.0.0.1/' }).end();
    if (path === '/refresh-js')
      return void res.writeHead(200, { refresh: '0; url=javascript:alert(1)' }).end();
    if (path === '/302-private')
      return void res.writeHead(302, { location: 'http://10.0.0.1/' }).end();
    if (path === '/challenge')
      return void res
        .writeHead(403, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' })
        .end('<script>location.href = "/end";</script>');
    // 016 US2: a cookie check that redirects to itself, and the same loop without a cookie.
    if (path === '/cookie-check')
      return void res
        .writeHead(302, { location: '/cookie-check', 'set-cookie': 'ok=1; Path=/' })
        .end();
    if (path === '/plain-loop') return void res.writeHead(302, { location: '/plain-loop' }).end();
    // 017 US1: a page that submits a form on load to another route, which must never be asked.
    if (path === '/form-post')
      return void res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(
          '<form id="f" method="post" action="/recoger"><input type="hidden" name="t" value="x"></form>' +
            '<script>document.getElementById("f").submit()</script>',
        );
    if (path === '/404') return void res.writeHead(404).end();
    if (path === '/500') return void res.writeHead(500).end();
    res.writeHead(200).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const relaxed = { allowedPorts: null, isBlocked: () => false } as const;
const hop = (overrides: Partial<Parameters<typeof createFetchHop>[0]> = {}) =>
  createFetchHop({ safeFetch: createSafeFetch({ policy: relaxed }), ...overrides });

describe('fetchHop with real undici', () => {
  it('uses the documented limits by default', () => {
    expect([HOP_TIMEOUT_MS, TOTAL_TIMEOUT_MS, MAX_BODY_BYTES]).toEqual([5000, 15_000, 256 * 1024]);
  });

  it('follows a real chain hop by hop, without cookies, with an identifiable User-Agent', async () => {
    seen.length = 0;
    const r = await inspect(`${base}/r1`, hop());
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: `${base}/end` } });
    expect(r.ok && r.value.hops.map((h) => h.status)).toEqual([301, 302, 200]);
    expect(seen.map((s) => s.path)).toEqual(['/r1', '/r2', '/end']);
    for (const s of seen) {
      expect(s.headers.cookie).toBeUndefined();
      expect(s.headers['user-agent']).toBe(USER_AGENT);
    }
  });

  it('sends the User-Agent of its transport, with the configured web (T110a)', async () => {
    seen.length = 0;
    const transport = createUndiciTransport({ userAgent: userAgentFor('https://web.example') });
    await inspect(
      `${base}/end`,
      hop({ safeFetch: createSafeFetch({ policy: relaxed, transport }) }),
    );
    expect(seen.map((s) => s.headers['user-agent'])).toEqual([
      `${USER_AGENT} (+https://web.example/en/about)`,
    ]);
  });

  it('names no address without a public web (T110a)', () => {
    expect(userAgentFor(undefined)).toBe(USER_AGENT);
    expect(userAgentFor('')).toBe(USER_AGENT);
    expect(userAgentFor('http://localhost:4321')).toBe(USER_AGENT);
    expect(USER_AGENT).not.toContain('+');
  });

  it('times out a slow hop', async () => {
    const r = await inspect(`${base}/slow`, hop({ hopTimeoutMs: 200 }));
    expect(r).toMatchObject({
      ok: true,
      value: { stopReason: 'timeout', hops: [{ error: { code: 'inspect.timeout' } }] },
    });
  });

  it('enforces the total deadline of the chain', async () => {
    const started = Date.now();
    const r = await inspect(`${base}/step0`, hop({ totalTimeoutMs: 400 }));
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'timeout' } });
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('reads at most 256 KB and only from HTML responses', async () => {
    const meta = await inspect(`${base}/meta`, hop());
    expect(meta.ok && meta.value.hops[0]?.type).toBe('meta-refresh');
    const json = await inspect(`${base}/json-meta`, hop());
    expect(json.ok && json.value.hops[0]?.type).toBe('final');
    const huge = await inspect(`${base}/huge`, hop());
    expect(huge.ok && huge.value.hops[0]?.type).toBe('final'); // the refresh sits after the cap
    expect(bytesSent).toBeLessThan(HUGE_BYTES);
  });

  it('hands the core the response headers as received, and returns none (013 research R4)', async () => {
    const r = await hop()(`${base}/headers`);
    if (r.kind !== 'response') throw new Error(r.kind);
    expect(r.headers.filter(([name]) => name.toLowerCase().startsWith('x-'))).toEqual([
      ['X-Twice', 'a'],
      ['X-Twice', 'b'],
      ['X-Case', 'Value'],
    ]);
    const chain = await inspect(`${base}/headers`, hop());
    expect(JSON.stringify(chain)).not.toContain('X-Twice');
  });

  it('stops at a Cloudflare challenge with the real catalog, without running its script (013 US1)', async () => {
    seen.length = 0;
    const r = await inspect(`${base}/challenge`, hop(), catalog);
    expect(seen.map((s) => s.path)).toEqual(['/challenge']);
    expect(r).toMatchObject({
      ok: true,
      value: {
        stopReason: 'challenge',
        final: null,
        catalogVersion: catalog.version,
        hops: [
          {
            status: 403,
            error: { code: 'inspect.challenge', params: { provider: 'Cloudflare' } },
            rule: 'challenge.cloudflare',
          },
        ],
      },
    });
  });

  it('reports a form submitted on load and never asks for its address (017 US1)', async () => {
    seen.length = 0;
    const r = await inspect(`${base}/form-post`, hop(), catalog);
    expect(r).toMatchObject({
      ok: true,
      value: {
        stopReason: 'form-submit',
        final: null,
        catalogVersion: catalog.version,
        hops: [
          {
            status: 200,
            type: 'form-submit',
            method: 'POST',
            location: `${base}/recoger`,
            error: { code: 'inspect.form-submit', params: { method: 'POST' } },
          },
        ],
      },
    });
    expect(seen.map((s) => s.path)).toEqual(['/form-post']);
  });

  it('tells a loop caused by a cookie from a plain loop, with the real catalog (016 US2, SC-003)', async () => {
    seen.length = 0;
    const cookie = await inspect(`${base}/cookie-check`, hop(), catalog);
    expect(cookie).toMatchObject({
      ok: true,
      value: {
        stopReason: 'cookie-loop',
        final: null,
        hops: [{ status: 302, error: { code: 'inspect.cookie-loop' } }],
      },
    });
    // The analyzer keeps no cookies: the request that closes the loop is never made.
    expect(seen.map((s) => s.path)).toEqual(['/cookie-check']);
    expect(seen.every((s) => s.headers.cookie === undefined)).toBe(true);
    const plain = await inspect(`${base}/plain-loop`, hop(), catalog);
    expect(plain).toMatchObject({ ok: true, value: { stopReason: 'loop' } });
  });

  it('follows a Refresh header as its own hop (013 US2)', async () => {
    seen.length = 0;
    const r = await inspect(`${base}/refresh`, hop());
    expect(seen.map((s) => s.path)).toEqual(['/refresh', '/end']);
    expect(r).toMatchObject({
      ok: true,
      value: {
        stopReason: 'final',
        final: `${base}/end`,
        hops: [{ type: 'refresh-header', location: `${base}/end` }, { type: 'final' }],
      },
    });
  });

  it('blocks a Refresh header to a private address exactly as a 302 (013 US2, scenario 3)', async () => {
    const policy = { allowedPorts: null, isBlocked: (a: string) => a.startsWith('10.') } as const;
    const guarded = () => createFetchHop({ safeFetch: createSafeFetch({ policy }) });
    const viaRefresh = await inspect(`${base}/refresh-private`, guarded());
    const via302 = await inspect(`${base}/302-private`, guarded());
    expect(await inspect(`${base}/refresh-js`, hop())).toMatchObject({
      ok: true,
      value: { stopReason: 'blocked', hops: [{}, { error: { code: 'inspect.blocked.scheme' } }] },
    });
    for (const r of [viaRefresh, via302])
      expect(r).toMatchObject({
        ok: true,
        value: {
          stopReason: 'blocked',
          hops: [{}, { error: { code: 'inspect.blocked.private-address' } }],
        },
      });
  });

  it('reports 4xx and 5xx as the final hop', async () => {
    for (const status of [404, 500]) {
      const r = await inspect(`${base}/${status}`, hop());
      expect(r).toMatchObject({
        ok: true,
        value: { stopReason: 'final', hops: [{ status, type: 'final' }] },
      });
    }
  });

  it('stops at a TLS error with inspect.tls', async () => {
    const r = await inspect(base.replace('http:', 'https:') + '/end', hop());
    expect(r).toMatchObject({
      ok: true,
      value: { stopReason: 'error', hops: [{ error: { code: 'inspect.tls' } }] },
    });
  });

  it('ignores proxy environment variables', async () => {
    const saved = { HTTP_PROXY: process.env.HTTP_PROXY, HTTPS_PROXY: process.env.HTTPS_PROXY };
    process.env.HTTP_PROXY = process.env.HTTPS_PROXY = 'http://127.0.0.1:9';
    try {
      const r = await inspect(`${base}/end`, hop());
      expect(r).toMatchObject({ ok: true, value: { stopReason: 'final' } });
    } finally {
      Object.assign(process.env, saved);
      for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k];
    }
  });

  it('blocks the fixture with the default policy without connecting', async () => {
    seen.length = 0;
    const r = await inspect(`${base}/end`, createFetchHop({ safeFetch: createSafeFetch() }));
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'blocked' } });
    expect(seen).toEqual([]);
  });
});
