/** Requests of the account pages (006): an answer that is not the API's never breaks the island. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountFetch } from '../../src/lib/account-session.ts';

function answer(status: number, body: string | null, type = 'text/html') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status, headers: { 'content-type': type } })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('accountFetch', () => {
  it('treats a page that is not JSON as no connection (a captive portal, a proxy)', async () => {
    answer(200, '<!doctype html><title>Wi-Fi</title>');
    expect(await accountFetch('')).toEqual({ kind: 'network' });
  });

  it('keeps the status of an error page that is not JSON', async () => {
    answer(502, '<html>Bad gateway</html>');
    expect(await accountFetch('')).toMatchObject({
      kind: 'error',
      status: 502,
      code: 'internal.error',
    });
  });

  it('still reads an empty answer and the JSON of an error', async () => {
    answer(204, null);
    expect(await accountFetch('/sign-out', { method: 'POST' })).toEqual({
      kind: 'ok',
      status: 204,
      value: undefined,
    });
    answer(
      429,
      JSON.stringify({ code: 'quota.exceeded', message: { params: { minutes: 5 } } }),
      'application/json',
    );
    expect(await accountFetch('/sign-in', { method: 'POST', body: {} })).toMatchObject({
      kind: 'error',
      status: 429,
      code: 'quota.exceeded',
      params: { minutes: 5 },
    });
  });

  it('reads the wait from the body when the header is not readable (another origin)', async () => {
    answer(
      429,
      JSON.stringify({
        code: 'quota.exceeded',
        message: { code: 'quota.exceeded' },
        retryAfterSeconds: 3000,
      }),
      'application/json',
    );
    expect(await accountFetch('/sign-in', { method: 'POST', body: {} })).toMatchObject({
      retryAfter: 3000,
    });
  });
});
