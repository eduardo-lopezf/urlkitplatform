/**
 * URL Reputation through the real chain probe (010/T028, US2): a local server that redirects, the
 * same safeFetch and SSRF policy as Redirect Inspector, and the real adapter with a list holding
 * the destination. A shortener hides a listed destination; a private destination is blocked and
 * never looked up; a loop stops the chain and keeps what it reached.
 */
import { createServer, type Server } from 'node:http';
import type { ReputationSource } from '@urlkit/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSafeFetch } from '../../src/inspect/safe-fetch.ts';
import { createFetchChain } from '../../src/probes/chain.ts';
import { createReputationAdapter } from '../../src/probes/reputation/refresh.ts';
import { post, testApp } from '../helpers.ts';

let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    const to = (location: string) => void res.writeHead(302, { location }).end();
    if (req.url === '/short') return to('/phish');
    if (req.url === '/loop') return to('/loop');
    if (req.url === '/to-internal') return to(`http://internal.example.org:${port}/x`);
    res.writeHead(200, { 'content-type': 'text/html' }).end('<p>ok</p>');
  });
  port = await new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const a = server.address();
      resolve(typeof a === 'object' && a ? a.port : 0);
    }),
  );
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const SOURCE: ReputationSource = {
  id: 'local-list',
  name: 'Local list',
  homepage: 'https://fixtures.urlkit.invalid/',
  license: 'CC0-1.0',
  files: [{ url: 'https://fixtures.urlkit.invalid/l.txt', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 15,
  removal: null,
};

async function api() {
  const listed = `http://site.example.org:${port}/phish\nhttp://internal.example.org:${port}/x\n`;
  const looked: string[] = [];
  const adapter = createReputationAdapter({
    sources: [SOURCE],
    fetchFile: async () => ({
      kind: 'ok',
      body: listed,
      // The app runs on the real clock: a fixed date would go stale after 24 hours.
      lastModified: new Date().toUTCString(),
      etag: null,
    }),
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  });
  await adapter.refresh();
  const safeFetch = createSafeFetch({
    // site.example.org is public for the test; internal.example.org resolves to a private address.
    resolve: async (host) =>
      host === 'site.example.org'
        ? ['127.0.0.1']
        : host === 'internal.example.org'
          ? ['10.0.0.1']
          : [],
    policy: { allowedPorts: null, isBlocked: (address) => address.startsWith('10.') },
  });
  const { app } = testApp({
    chainFetcher: () => createFetchChain({ safeFetch }),
    reputation: {
      lookup: (keys) => (looked.push(...keys.map((k) => k.url)), adapter.lookup(keys)),
    },
  });
  return { app, looked };
}

type Check = {
  finalUrl: string | null;
  chain: { state: string; stopReason: string; reason?: { code: string } };
  hops: Array<{ url: string; sources: Array<{ state: string }> }>;
  findings: Array<{ code: string; params: { hop: number } }>;
};

describe('POST /v1/reputation through the chain probe', () => {
  it('finds the listed destination behind a shortener', async () => {
    const { app } = await api();
    const res = await post(app, '/v1/reputation', { url: `http://site.example.org:${port}/short` });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Check;
    expect(body.hops.map((h) => [h.url, h.sources[0]?.state])).toEqual([
      [`http://site.example.org:${port}/short`, 'not-listed'],
      [`http://site.example.org:${port}/phish`, 'listed'],
    ]);
    expect(body.findings[0]).toMatchObject({ code: 'reputation.listed.url', params: { hop: 1 } });
    expect(body.chain).toEqual({ state: 'complete', stopReason: 'final' });
  });

  it('never looks up a destination the SSRF protection blocked, even if it is listed', async () => {
    const { app, looked } = await api();
    const res = await post(app, '/v1/reputation', {
      url: `http://site.example.org:${port}/to-internal`,
    });
    const body = (await res.json()) as Check;
    expect(body.hops.map((h) => h.url)).toEqual([`http://site.example.org:${port}/to-internal`]);
    expect(looked).not.toContain(`internal.example.org:${port}/x`);
    expect(body.chain).toMatchObject({
      state: 'incomplete',
      stopReason: 'blocked',
      reason: { code: 'inspect.blocked.private-address' },
    });
    expect(body.findings).toEqual([]);
  });

  it('stops a loop and keeps the reputation of what it reached', async () => {
    const { app } = await api();
    const res = await post(app, '/v1/reputation', { url: `http://site.example.org:${port}/loop` });
    const body = (await res.json()) as Check;
    expect(body.chain).toMatchObject({ state: 'incomplete', stopReason: 'loop' });
    expect(body.hops[0]?.sources[0]?.state).toBe('not-listed');
  });
});
