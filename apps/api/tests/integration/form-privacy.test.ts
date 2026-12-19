/**
 * 017 FR-015, SC-005: a page that submits a form on load, through the real HTTP client and the API
 * routes. Neither the names nor the values of its fields reach a response body, the history, a
 * report or the log, and the address of the form is never asked for.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFetchHop } from '../../src/inspect/fetch-hop.ts';
import { createSafeFetch } from '../../src/inspect/safe-fetch.ts';
import { createFetchChain } from '../../src/probes/chain.ts';
import { historySetup } from '../contract/history-harness.ts';
import { post, testApp } from '../helpers.ts';

const NAME = 'uk_field_name_9c4a';
const VALUE = 'uk-field-value-3e81';
const TEXT = 'uk-field-text-71d0';

let server: Server;
let base = '';
const seen: string[] = [];

const page = (method: 'post' | 'get') =>
  `<form id="f" method="${method}" action="/recoger">` +
  `<input type="hidden" name="${NAME}" value="${VALUE}">` +
  `<textarea name="otro">${TEXT}</textarea></form>` +
  '<script>document.getElementById("f").submit()</script>';

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url ?? '/';
    seen.push(path);
    if (path === '/post' || path === '/get')
      return void res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(page(path === '/post' ? 'post' : 'get'));
    res.writeHead(200, { 'content-type': 'text/html' }).end('<p>never asked</p>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const safeFetch = () => createSafeFetch({ policy: { allowedPorts: null, isBlocked: () => false } });

const expectNoField = (text: string) => {
  for (const secret of [NAME, VALUE, TEXT]) expect(text).not.toContain(secret);
};

describe('a form submitted on load leaks nothing of its fields (017 FR-015)', () => {
  it.each(['post', 'get'])(
    'keeps the fields out of /v1/inspect, /v1/security, /v1/check and the log (%s)',
    async (method) => {
      const fetch = safeFetch();
      const { app, lines } = testApp({
        inspectFetcher: () => createFetchHop({ safeFetch: fetch }),
        chainFetcher: () => createFetchChain({ safeFetch: fetch }),
      });
      const url = `${base}/${method}`;
      seen.length = 0;
      const inspect = await post(app, '/v1/inspect', { url });
      const inspected = await inspect.text();
      expect(inspect.status).toBe(200);
      expect(JSON.parse(inspected)).toMatchObject({ stopReason: 'form-submit', final: null });
      const bodies = [
        inspected,
        await (await post(app, '/v1/security', { url })).text(),
        await (await post(app, '/v1/check', { url, follow: true })).text(),
      ];
      // The fixture is a bare IP over http, a yellow signal of its own; the chain adds its reason.
      const checked = JSON.parse(bodies[2] ?? '{}') as { reasons: Array<{ id: string }> };
      expect(checked.reasons.map((r) => r.id)).toContain('chain-form-submit');
      for (const text of [...bodies, lines.join('\n')]) expectNoField(text);
      // The form is read, never submitted: its address is never asked for.
      expect(seen.length).toBeGreaterThan(0);
      expect(seen).not.toContain('/recoger');
      expect(seen.some((p) => p.startsWith('/recoger?'))).toBe(false);
    },
  );

  it('keeps the fields out of the history and its reports (US2-2)', async () => {
    const fetch = safeFetch();
    const t = await historySetup({ inspectFetcher: () => createFetchHop({ safeFetch: fetch }) });
    const url = `${base}/post`;
    const result = await post(t.app, '/v1/inspect', { url });
    expect(result.status).toBe(200);
    const saved = await t.save({
      id: randomUUID(),
      tool: 'inspect',
      input: { url },
      result: await result.json(),
    });
    expect(saved.status).toBe(201);
    const list = await (await t.call('GET', '/v1/account/history')).text();
    const html = await (
      await t.call('GET', '/v1/account/history/report?format=html&lang=es')
    ).text();
    const csv = await (await t.call('GET', '/v1/account/history/report?format=csv&lang=en')).text();
    expect(csv).toContain('form-submit');
    for (const text of [list, html, csv, t.lines.join('\n')]) expectNoField(text);
  });
});
