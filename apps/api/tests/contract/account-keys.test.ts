/**
 * Self-service keys on /v1/account/keys (006/T036, contracts/api-account.md): a key created there is
 * exactly like one the operator creates (FR-021), and a session is never a key.
 */
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from '../../src/account/store.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { post, T0, testApp } from '../helpers.ts';
import { conforms } from './published.ts';

const err = (code: string) => ({ code, message: { code } });

async function setup() {
  let now = T0;
  const keyStore = new MemoryKeyStore(() => now);
  const mailer = new MemoryMailer();
  const harness = testApp({
    keyStore,
    accountStore: new MemoryAccountStore(),
    mailer,
    keyVerifier: createKeyVerifier({ store: keyStore, now: () => now }),
  });
  harness.clock.set(T0);
  const asked = await post(harness.app, '/v1/account/sign-in', {
    email: 'dev@example.com',
    lang: 'es',
  });
  const { challengeId } = (await asked.json()) as { challengeId: string };
  const code = /\b(\d{6})\b/.exec(mailer.last('dev@example.com')?.text ?? '')?.[1] ?? '';
  const verified = await post(harness.app, '/v1/account/verify', { challengeId, code });
  const { session } = (await verified.json()) as { session: string };
  const auth = { authorization: `Bearer ${session}` };
  const call = (method: string, path: string) =>
    harness.app.request(path, { method, headers: auth });
  return {
    ...harness,
    keyStore,
    session,
    auth,
    call,
    tick: (ms: number) => {
      now += ms;
      harness.clock.advance(ms);
    },
  };
}

describe('self-service keys (006)', () => {
  it('creates a key (201, once), lists it without the secret, and revokes it', async () => {
    const t = await setup();
    const created = await t.call('POST', '/v1/account/keys');
    expect(created.status).toBe(201);
    const key = await conforms(created, 'post', '/account/keys');
    expect(String(key?.key)).toMatch(/^uk_/);
    const listed = await t.call('GET', '/v1/account/keys');
    const list = await conforms(listed, 'get', '/account/keys');
    expect(list).toEqual({ keys: [{ id: key?.id, createdAt: key?.createdAt }] });
    expect(JSON.stringify(list)).not.toContain(String(key?.key));
    const revoked = await t.call('POST', `/v1/account/keys/${String(key?.id)}/revoke`);
    expect(revoked.status).toBe(200);
    expect(await conforms(revoked, 'post', '/account/keys/{id}/revoke')).toMatchObject({
      id: key?.id,
    });
    const unknown = await t.call('POST', '/v1/account/keys/abcdefghjkmn/revoke');
    expect(unknown.status).toBe(404);
    expect(await conforms(unknown, 'post', '/account/keys/{id}/revoke')).toEqual(
      err('account.key-not-found'),
    );
  });

  it('answers 409 account.key-limit at the plan maximum, and 403 for an inactive organization', async () => {
    const t = await setup();
    for (let i = 0; i < 5; i += 1)
      expect((await t.call('POST', '/v1/account/keys')).status).toBe(201);
    const sixth = await t.call('POST', '/v1/account/keys');
    expect(sixth.status).toBe(409);
    expect(await conforms(sixth, 'post', '/account/keys')).toEqual(err('account.key-limit'));
    const [org] = await t.keyStore.listOrganizations();
    await t.keyStore.setStatus(org!.id, 'inactive');
    const off = await t.call('POST', '/v1/account/keys');
    expect(off.status).toBe(403);
    expect(await conforms(off, 'post', '/account/keys')).toEqual(
      err('account.organization-inactive'),
    );
  });

  it("gives a key that works like the operator's, with the limits of trial, until revoked", async () => {
    const t = await setup();
    const key = (await (await t.call('POST', '/v1/account/keys')).json()) as {
      id: string;
      key: string;
    };
    const used = await post(
      t.app,
      '/v1/clean',
      { url: 'https://a.example/?utm_source=x' },
      { authorization: `Bearer ${key.key}` },
    );
    expect(used.status).toBe(200);
    expect(used.headers.get('RateLimit-Limit')).toBe('1200');
    await t.call('POST', `/v1/account/keys/${key.id}/revoke`);
    t.tick(31_000); // past the 30 s cache of the verifier (003, research R3)
    const after = await post(
      t.app,
      '/v1/clean',
      { url: 'https://a.example/' },
      { authorization: `Bearer ${key.key}` },
    );
    expect(after.status).toBe(401);
    expect(await after.json()).toEqual(err('auth.invalid'));
  });

  it('never takes a session for a key, on the tools or on the batches', async () => {
    const t = await setup();
    for (const [path, body] of [
      ['/v1/clean', { url: 'https://a.example/' }],
      ['/v1/batches', { tool: 'parse', items: [{ url: 'https://a.example/' }] }],
    ] as const) {
      const res = await post(t.app, path, body, t.auth);
      expect(res.status, path).toBe(401);
      expect(await res.json()).toEqual(err('auth.invalid'));
    }
  });
});
