/**
 * 016 FR-013, SC-003: a loop caused by a cookie, through the real HTTP client and the API routes.
 * Neither the name nor the value of the cookie reaches a response body or the log, and no request
 * of the chain carries a Cookie header.
 */
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFetchHop } from '../../src/inspect/fetch-hop.ts';
import { createSafeFetch } from '../../src/inspect/safe-fetch.ts';
import { createFetchChain } from '../../src/probes/chain.ts';
import { post, testApp } from '../helpers.ts';

const NAME = 'uk_cookie_name_5d1e';
const VALUE = 'uk-cookie-value-b72f';

let server: Server;
let base = '';
const seen: IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(req.headers);
    res.writeHead(302, { location: '/gate', 'set-cookie': `${NAME}=${VALUE}; Path=/` }).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('a cookie loop leaks nothing of the cookie (016 FR-013)', () => {
  it('keeps the cookie out of /v1/inspect, /v1/security, /v1/check and the log', async () => {
    const safeFetch = createSafeFetch({ policy: { allowedPorts: null, isBlocked: () => false } });
    const { app, lines } = testApp({
      inspectFetcher: () => createFetchHop({ safeFetch }),
      chainFetcher: () => createFetchChain({ safeFetch }),
    });
    const url = `${base}/gate`;
    const inspect = await post(app, '/v1/inspect', { url });
    const inspected = await inspect.text();
    expect(inspect.status).toBe(200);
    expect(JSON.parse(inspected)).toMatchObject({ stopReason: 'cookie-loop', final: null });
    const bodies = [
      inspected,
      await (await post(app, '/v1/security', { url })).text(),
      await (await post(app, '/v1/check', { url, follow: true })).text(),
    ];
    // The fixture is a bare IP over http, a yellow signal of its own; the chain adds its reason.
    const checked = JSON.parse(bodies[2] ?? '{}') as { reasons: Array<{ id: string }> };
    expect(checked.reasons.map((r) => r.id)).toContain('chain-cookie-loop');
    for (const text of [...bodies, lines.join('\n')]) {
      expect(text).not.toContain(NAME);
      expect(text).not.toContain(VALUE);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((h) => h.cookie === undefined)).toBe(true);
  });
});
