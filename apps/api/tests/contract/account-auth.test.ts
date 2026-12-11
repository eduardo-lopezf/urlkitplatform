/**
 * Signing in and the session on /v1/account (006/T021, contracts/api-account.md). Runs on the memory
 * stores and MemoryMailer; every response is validated against packages/contracts/openapi.json.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import { MemoryAccountStore } from '../../src/account/store.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import type { AppDeps } from '../../src/app.ts';
import { bucketOf } from '../../src/tools/invoke.ts';
import { post, T0, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

const err = (code: string) => ({ code, message: { code } });
const WEB = 'http://localhost:4321';

function setup(overrides: Partial<AppDeps> = {}) {
  const keyStore = new MemoryKeyStore(() => T0);
  const accountStore = new MemoryAccountStore();
  const mailer = new MemoryMailer();
  const harness = testApp({
    keyStore,
    accountStore,
    mailer,
    keyVerifier: createKeyVerifier({ store: keyStore, now: () => T0 }),
    ...overrides,
  });
  const codeOf = (to: string) => /\b(\d{6})\b/.exec(mailer.last(to)?.text ?? '')?.[1] ?? '';
  const linkOf = (to: string) => /#t=([A-Za-z0-9_-]+)/.exec(mailer.last(to)?.text ?? '')?.[1] ?? '';
  const signIn = (email: string, ip = '198.51.100.9') =>
    post(harness.app, '/v1/account/sign-in', { email, lang: 'es' }, { 'x-test-ip': ip });
  const session = async (email: string) => {
    const { challengeId } = (await (await signIn(email)).json()) as { challengeId: string };
    const res = await post(harness.app, '/v1/account/verify', { challengeId, code: codeOf(email) });
    return ((await res.json()) as { session: string }).session;
  };
  const call = (method: string, path: string, token?: string, extra: Record<string, string> = {}) =>
    harness.app.request(path, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
    });
  return { ...harness, keyStore, accountStore, mailer, codeOf, linkOf, signIn, session, call };
}

describe('asking for access (006)', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('answers 202 with a challenge, the same with and without an account', async () => {
    await t.session('ana@example.com');
    const known = await t.signIn('ana@example.com');
    const unknown = await t.signIn('nadie@example.com');
    expect([known.status, unknown.status]).toEqual([202, 202]);
    const a = await conforms(known, 'post', '/account/sign-in');
    const b = await conforms(unknown, 'post', '/account/sign-in');
    expect(Object.keys(a ?? {}).sort()).toEqual(Object.keys(b ?? {}).sort());
    expect(t.mailer.last('nadie@example.com')?.text).toContain(`${WEB}/es/account/sign-in#t=`);
  });

  it('refuses a malformed address with 400 request.invalid', async () => {
    const res = await t.signIn('not an address');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(err('request.invalid'));
  });

  it('limits requests by visitor and mails by address (research R9)', async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await t.signIn('one@example.com', `198.51.100.${i + 20}`)).status).toBe(202);
    const sixth = await t.signIn('one@example.com', '198.51.100.40');
    expect(sixth.status).toBe(429);
    expect(await conforms(sixth, 'post', '/account/sign-in')).toMatchObject(err('quota.exceeded'));
    // Ten requests from one visitor, to different addresses, then the eleventh is refused.
    for (let i = 0; i < 10; i += 1)
      expect((await t.signIn(`v${i}@example.com`, '198.51.100.60')).status).toBe(202);
    expect((await t.signIn('v10@example.com', '198.51.100.60')).status).toBe(429);
  });

  it('answers 503 mail.unavailable when the mail does not leave, and when mail is not configured', async () => {
    t.mailer.failing = true;
    const failing = await t.signIn('m@example.com');
    expect(failing.status).toBe(503);
    expect(await conforms(failing, 'post', '/account/sign-in')).toEqual(err('mail.unavailable'));
    expect(failing.headers.get('Retry-After')).toBe('60');
    const off = setup({ mailer: null });
    const disabled = await off.signIn('m@example.com');
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual(err('mail.unavailable'));
    // The tools do not care.
    expect((await post(off.app, '/v1/clean', { url: 'https://a.example/' })).status).toBe(200);
  });
});

describe('verifying (006)', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('opens a session with the code, and with the link', async () => {
    const { challengeId } = (await (await t.signIn('a@example.com')).json()) as {
      challengeId: string;
    };
    const byCode = await post(t.app, '/v1/account/verify', {
      challengeId,
      code: t.codeOf('a@example.com'),
    });
    expect(byCode.status).toBe(200);
    const body = await conforms(byCode, 'post', '/account/verify');
    expect(String(body?.session)).toMatch(/^uks_/);
    expect(body?.account).toMatchObject({
      email: 'a@example.com',
      organization: { plan: 'trial' },
    });
    await t.signIn('a@example.com');
    const byLink = await post(t.app, '/v1/account/verify', { link: t.linkOf('a@example.com') });
    expect(byLink.status).toBe(200);
  });

  it('answers a wrong code with 400 and the attempts left, then 410', async () => {
    const { challengeId } = (await (await t.signIn('b@example.com')).json()) as {
      challengeId: string;
    };
    const wrong = t.codeOf('b@example.com') === '000000' ? '111111' : '000000';
    const first = await post(t.app, '/v1/account/verify', { challengeId, code: wrong });
    expect(first.status).toBe(400);
    expect(await conforms(first, 'post', '/account/verify')).toEqual({
      code: 'account.code-invalid',
      message: { code: 'account.code-invalid', params: { attemptsLeft: 4 } },
    });
    for (let i = 0; i < 3; i += 1)
      await post(t.app, '/v1/account/verify', { challengeId, code: wrong });
    const last = await post(t.app, '/v1/account/verify', { challengeId, code: wrong });
    expect(last.status).toBe(410);
    expect(await conforms(last, 'post', '/account/verify')).toEqual(
      err('account.challenge-expired'),
    );
  });
});

describe('the session (006)', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('shows the account with what is left of each limit', async () => {
    const token = await t.session('c@example.com');
    const res = await t.call('GET', '/v1/account', token);
    expect(res.status).toBe(200);
    const account = await conforms(res, 'get', '/account');
    expect(account).toMatchObject({ email: 'c@example.com', maxActiveKeys: 5 });
    expect(account?.limits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bucket: 'headers', hour: 30, day: 150, remaining: 30 }),
      ]),
    );
    expect(account?.limits).toContainEqual(
      expect.objectContaining({ bucket: 'reputation', hour: 30, day: 150, remaining: 30 }),
    );
    expect(account?.batch).toMatchObject({ itemsPerBatch: 50, remainingToday: 200 });
  });

  it('shows what is left of the bucket of every tool, so a new tool cannot be left off', async () => {
    const token = await t.session('d@example.com');
    const account = await conforms(await t.call('GET', '/v1/account', token), 'get', '/account');
    for (const tool of STORABLE_TOOL_IDS)
      expect(account?.limits, tool).toContainEqual(
        expect.objectContaining({ bucket: bucketOf(tool) }),
      );
  });

  it('requires a session: 401 auth.missing without one, auth.invalid with a bad one or an API key', async () => {
    const missing = await t.call('GET', '/v1/account');
    expect(missing.status).toBe(401);
    expect(await conforms(missing, 'get', '/account')).toEqual(err('auth.missing'));
    expect(missing.headers.get('WWW-Authenticate')).toBe('Bearer');
    const org = await t.keyStore.createOrganization({ name: 'K', planId: 'organization' });
    const key = generateKey();
    await t.keyStore.createKey(org.id, key.id, hashSecret(key.secret));
    for (const token of ['nope', key.key, `uks_abcdefghjkmn_${'a'.repeat(43)}`]) {
      const res = await t.call('GET', '/v1/account', token);
      expect(res.status, token).toBe(401);
      expect(await res.json()).toEqual(err('auth.invalid'));
    }
  });

  it('is never valid on the tools: a session there is auth.invalid', async () => {
    const token = await t.session('d@example.com');
    const res = await post(
      t.app,
      '/v1/clean',
      { url: 'https://a.example/' },
      { authorization: `Bearer ${token}` },
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(err('auth.invalid'));
  });

  it('signs out one session, or all of them', async () => {
    const one = await t.session('e@example.com');
    const two = await t.session('e@example.com');
    expect((await t.call('POST', '/v1/account/sign-out', one)).status).toBe(204);
    expect((await t.call('GET', '/v1/account', one)).status).toBe(401);
    expect((await t.call('GET', '/v1/account', two)).status).toBe(200);
    expect((await t.call('POST', '/v1/account/sign-out-all', two)).status).toBe(204);
    expect((await t.call('GET', '/v1/account', two)).status).toBe(401);
  });

  it('answers 503 account.unavailable when the store does not answer', async () => {
    const token = await t.session('f@example.com');
    t.accountStore.failing = true;
    const res = await t.call('GET', '/v1/account', token);
    expect(res.status).toBe(503);
    expect(await conforms(res, 'get', '/account')).toEqual(err('account.unavailable'));
  });
});

describe('CORS (006, research R6)', () => {
  it('allows Authorization and DELETE from the web on /v1/account only', async () => {
    const t = setup();
    const preflight = (path: string) =>
      t.app.request(path, {
        method: 'OPTIONS',
        headers: {
          origin: WEB,
          'access-control-request-method': 'DELETE',
          'access-control-request-headers': 'authorization',
        },
      });
    const account = await preflight('/v1/account');
    expect(account.headers.get('access-control-allow-headers')?.toLowerCase()).toContain(
      'authorization',
    );
    expect(account.headers.get('access-control-allow-methods')).toContain('DELETE');
    const tools = await preflight('/v1/clean');
    expect(tools.headers.get('access-control-allow-headers')?.toLowerCase() ?? '').not.toContain(
      'authorization',
    );
    expect(tools.headers.get('access-control-allow-methods') ?? '').not.toContain('DELETE');
  });

  it('lets the web read the quota headers, which a browser hides from another origin otherwise', async () => {
    const t = setup();
    for (const path of ['/v1/account', '/v1/clean']) {
      const res = await t.app.request(path, { headers: { origin: WEB } });
      const exposed = (res.headers.get('access-control-expose-headers') ?? '').toLowerCase();
      for (const name of [
        'ratelimit-limit',
        'ratelimit-remaining',
        'ratelimit-reset',
        'retry-after',
      ])
        expect(exposed, `${path} ${name}`).toContain(name);
    }
  });
});
