/**
 * Usage, address change and deletion on /v1/account (006/T045, contracts/api-account.md).
 */
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from '../../src/account/store.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { createLogger } from '../../src/privacy/logger.ts';
import { createUsageRecorder, MemoryUsageStore } from '../../src/usage/record.ts';
import { post, T0, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

const err = (code: string) => ({ code, message: { code } });

async function setup(email = 'me@example.com') {
  const keyStore = new MemoryKeyStore(() => T0);
  const mailer = new MemoryMailer();
  const usageStore = new MemoryUsageStore();
  const harness = testApp({
    keyStore,
    accountStore: new MemoryAccountStore(),
    mailer,
    usageStore,
    usageRecorder: createUsageRecorder({
      store: usageStore,
      logger: createLogger(() => undefined),
      now: () => T0,
    }),
    keyVerifier: createKeyVerifier({ store: keyStore, now: () => T0 }),
  });
  const codeOf = (to: string) => /\b(\d{6})\b/.exec(mailer.last(to)?.text ?? '')?.[1] ?? '';
  const asked = await post(harness.app, '/v1/account/sign-in', { email, lang: 'es' });
  const { challengeId } = (await asked.json()) as { challengeId: string };
  const verified = await post(harness.app, '/v1/account/verify', {
    challengeId,
    code: codeOf(email),
  });
  const { session } = (await verified.json()) as { session: string };
  const auth = { authorization: `Bearer ${session}` };
  const call = (method: string, path: string, body?: unknown, token = session) =>
    harness.app.request(path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  return { ...harness, keyStore, mailer, codeOf, session, auth, call };
}

describe('usage (006)', () => {
  it('counts the requests made with the account keys, by day, key and tool', async () => {
    const t = await setup();
    const key = (await (await t.call('POST', '/v1/account/keys')).json()) as {
      id: string;
      key: string;
    };
    for (let i = 0; i < 3; i += 1)
      await post(
        t.app,
        '/v1/clean',
        { url: 'https://a.example/' },
        { authorization: `Bearer ${key.key}` },
      );
    await new Promise((resolve) => setTimeout(resolve, 10));
    const res = await t.call('GET', '/v1/account/usage');
    expect(res.status).toBe(200);
    expect(await conforms(res, 'get', '/account/usage')).toEqual({
      rows: [{ day: '2026-11-06', keyId: key.id, bucket: 'local', count: 3 }],
      total: 3,
    });
    expect((await t.call('GET', '/v1/account/usage?from=2030-01-01')).status).toBe(200);
    expect((await t.call('GET', '/v1/account/usage?from=ayer')).status).toBe(400);
  });
});

describe('changing the address (006)', () => {
  it('sends a code to the new address, changes it and closes every other session', async () => {
    const t = await setup();
    const asked = await t.call('POST', '/v1/account/email', {
      email: 'new@example.com',
      lang: 'es',
    });
    expect(asked.status).toBe(202);
    const { challengeId } = (await conforms(asked, 'post', '/account/email')) as {
      challengeId: string;
    };
    const wrong = t.codeOf('new@example.com') === '000000' ? '111111' : '000000';
    const bad = await t.call('POST', '/v1/account/email/verify', { challengeId, code: wrong });
    expect(bad.status).toBe(400);
    expect(await conforms(bad, 'post', '/account/email/verify')).toMatchObject(
      err('account.code-invalid'),
    );
    const done = await t.call('POST', '/v1/account/email/verify', {
      challengeId,
      code: t.codeOf('new@example.com'),
    });
    expect(done.status).toBe(200);
    const body = await conforms(done, 'post', '/account/email/verify');
    expect(body).toMatchObject({ account: { email: 'new@example.com' } });
    expect((await t.call('GET', '/v1/account')).status).toBe(401);
    expect((await t.call('GET', '/v1/account', undefined, String(body?.session))).status).toBe(200);
    expect(t.mailer.last('me@example.com')?.text).toContain('ha cambiado');
  });
});

describe('deleting the account (006)', () => {
  it('refuses a wrong confirmation, then deletes, and its keys stop working', async () => {
    const t = await setup();
    const key = (await (await t.call('POST', '/v1/account/keys')).json()) as { key: string };
    const wrong = await t.call('DELETE', '/v1/account', { confirm: 'other@example.com' });
    expect(wrong.status).toBe(400);
    expect(await conforms(wrong, 'delete', '/account')).toEqual(err('account.confirm-mismatch'));
    const deleted = await t.call('DELETE', '/v1/account', { confirm: 'ME@example.com' });
    expect(deleted.status).toBe(204);
    expect((await t.call('GET', '/v1/account')).status).toBe(401);
    // The organization is inactive: its key is refused (in under a minute; here the cache is cold).
    const used = await post(
      t.app,
      '/v1/clean',
      { url: 'https://a.example/' },
      { authorization: `Bearer ${key.key}` },
    );
    expect(used.status).toBe(401);
  });
});
