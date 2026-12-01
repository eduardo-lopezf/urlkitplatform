/**
 * The account service (006/T020 and later), on MemoryAccountStore, MemoryKeyStore and MemoryMailer
 * with a fixed clock. Codes are read from the mails kept in memory, never from a log.
 */
import { describe, expect, it } from 'vitest';
import { createAccountService, normalizeEmail } from '../../../src/account/service.ts';
import { MemoryAccountStore } from '../../../src/account/store.ts';
import { MemoryMailer } from '../../../src/account/mail/mailer.ts';
import { CHALLENGE_TTL_MS } from '../../../src/account/challenge.ts';
import { SESSION_IDLE_MS } from '../../../src/account/session.ts';
import { MemoryKeyStore } from '../../../src/auth/key-store.ts';
import { createLimiter } from '../../../src/quota/limiter.ts';
import { MemoryStore } from '../../../src/quota/store.ts';
import { MemoryUsageStore } from '../../../src/usage/record.ts';

const T0 = Date.UTC(2026, 10, 19, 10, 0, 0);
const WEB = 'http://localhost:4321';

export function setup() {
  let now = T0;
  const clock = () => now;
  const store = new MemoryAccountStore();
  const keys = new MemoryKeyStore(clock);
  const mailer = new MemoryMailer();
  const limiter = createLimiter({ store: new MemoryStore(clock), now: clock });
  const usage = new MemoryUsageStore();
  const service = createAccountService({
    store,
    keys,
    mailer,
    limiter,
    usage,
    now: clock,
    webOrigin: WEB,
  });
  const codeOf = (to: string) => /\b(\d{6})\b/.exec(mailer.last(to)?.text ?? '')?.[1] ?? '';
  const linkOf = (to: string) => /#t=([A-Za-z0-9_-]+)/.exec(mailer.last(to)?.text ?? '')?.[1] ?? '';
  /** Signs an address in with its code; returns the session token and the account. */
  const signedIn = async (email: string) => {
    const { challengeId } = await service.signIn(email, 'es');
    const outcome = await service.verify({ challengeId, code: codeOf(normalizeEmail(email)) });
    if (outcome.kind !== 'session') throw new Error(outcome.kind);
    return outcome;
  };
  return {
    store,
    keys,
    usage,
    mailer,
    limiter,
    service,
    codeOf,
    linkOf,
    signedIn,
    advance: (ms: number) => (now += ms),
  };
}

describe('signing in (006/T020)', () => {
  it('normalizes addresses', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com');
  });

  it('answers the same for an address with and without an account, and mails a code and a link', async () => {
    const t = setup();
    await t.signedIn('ana@example.com');
    const known = await t.service.signIn('ana@example.com', 'es');
    const unknown = await t.service.signIn('nadie@example.com', 'en');
    expect(Object.keys(known).sort()).toEqual(Object.keys(unknown).sort());
    expect(known.expiresAt).toBe(new Date(T0 + CHALLENGE_TTL_MS).toISOString());
    const mail = t.mailer.last('nadie@example.com');
    expect(mail?.text).toMatch(/\b\d{6}\b/);
    expect(mail?.text).toContain(`${WEB}/en/account/sign-in#t=`);
  });

  it('creates the account, its organization on trial, and a session, on the first verification', async () => {
    const t = setup();
    const outcome = await t.signedIn(' Ana@Example.com');
    expect(outcome.token).toMatch(/^uks_/);
    expect(outcome.account).toMatchObject({
      email: 'ana@example.com',
      organization: { status: 'active', plan: 'trial' },
      maxActiveKeys: 5,
    });
    expect(outcome.account.organization.name).toMatch(/^cuenta-[0-9a-hjkmnp-tv-z]{8}$/);
    expect(await t.store.listAccounts()).toHaveLength(1);
    // A second sign-in opens a session on the same account and creates nothing.
    const again = await t.signedIn('ana@example.com');
    expect(again.account.organization.id).toBe(outcome.account.organization.id);
    expect(await t.store.listAccounts()).toHaveLength(1);
  });

  it('signs in with the link too, and the code and the link cancel each other', async () => {
    const t = setup();
    const { challengeId } = await t.service.signIn('b@example.com', 'es');
    const code = t.codeOf('b@example.com');
    const viaLink = await t.service.verify({ link: t.linkOf('b@example.com') });
    expect(viaLink.kind).toBe('session');
    expect(await t.service.verify({ challengeId, code })).toEqual({ kind: 'expired' });
    // And the other way round.
    const second = await t.service.signIn('b@example.com', 'es');
    const link = t.linkOf('b@example.com');
    expect(
      (await t.service.verify({ challengeId: second.challengeId, code: t.codeOf('b@example.com') }))
        .kind,
    ).toBe('session');
    expect(await t.service.verify({ link })).toEqual({ kind: 'expired' });
  });

  it('counts wrong codes and cancels the challenge at the fifth', async () => {
    const t = setup();
    const { challengeId } = await t.service.signIn('c@example.com', 'es');
    const right = t.codeOf('c@example.com');
    const wrong = right === '000000' ? '111111' : '000000';
    for (const left of [4, 3, 2, 1])
      expect(await t.service.verify({ challengeId, code: wrong })).toEqual({
        kind: 'invalid-code',
        attemptsLeft: left,
      });
    expect(await t.service.verify({ challengeId, code: wrong })).toEqual({ kind: 'expired' });
    expect(await t.service.verify({ challengeId, code: right })).toEqual({ kind: 'expired' });
  });

  it('refuses a challenge after 15 minutes', async () => {
    const t = setup();
    const { challengeId } = await t.service.signIn('d@example.com', 'es');
    t.advance(CHALLENGE_TTL_MS);
    expect(await t.service.verify({ challengeId, code: t.codeOf('d@example.com') })).toEqual({
      kind: 'expired',
    });
    expect(await t.service.verify({ link: t.linkOf('d@example.com') })).toEqual({
      kind: 'expired',
    });
  });

  it('stores the challenge before mailing, and deletes it if the mail does not leave', async () => {
    const t = setup();
    t.mailer.failing = true;
    await expect(t.service.signIn('e@example.com', 'es')).rejects.toThrow('mail.unavailable');
    expect(await t.store.deleteExpiredChallenges(new Date(T0 + CHALLENGE_TTL_MS))).toBe(0);
  });
});

describe('sessions (006/T020)', () => {
  it('authenticates a session until it is closed, alone or with every other one', async () => {
    const t = setup();
    const one = await t.signedIn('s@example.com');
    const two = await t.signedIn('s@example.com');
    expect((await t.service.authenticate(`Bearer ${one.token}`)).kind).toBe('valid');
    const first = await t.service.authenticate(`Bearer ${one.token}`);
    if (first.kind !== 'valid') throw new Error('invalid');
    await t.service.signOut(first.sessionId);
    expect(await t.service.authenticate(`Bearer ${one.token}`)).toEqual({ kind: 'invalid' });
    const second = await t.service.authenticate(`Bearer ${two.token}`);
    if (second.kind !== 'valid') throw new Error('invalid');
    await t.service.signOutAll(second.account.id);
    expect(await t.service.authenticate(`Bearer ${two.token}`)).toEqual({ kind: 'invalid' });
  });

  it('gives the same answer to a malformed, unknown, tampered or expired token', async () => {
    const t = setup();
    const { token } = await t.signedIn('x@example.com');
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    for (const header of [
      '',
      'Bearer',
      'Basic x',
      'Bearer uks_x',
      `Bearer ${tampered}`,
      'Bearer uk_abcdefghjkmn_' + 'a'.repeat(43),
    ])
      expect(await t.service.authenticate(header), header).toEqual({ kind: 'invalid' });
    t.advance(SESSION_IDLE_MS);
    expect(await t.service.authenticate(`Bearer ${token}`)).toEqual({ kind: 'invalid' });
  });

  it('reports a store that does not answer as unavailable', async () => {
    const t = setup();
    const { token } = await t.signedIn('y@example.com');
    t.store.failing = true;
    expect(await t.service.authenticate(`Bearer ${token}`)).toEqual({ kind: 'unavailable' });
  });
});

describe('self-service keys (006/T035)', () => {
  it('creates a key once, stores only its hash, and lists it without the secret', async () => {
    const t = setup();
    const { account } = await t.signedIn('k@example.com');
    const me = await t.store.findAccountByEmail('k@example.com');
    if (!me) throw new Error('no account');
    const created = await t.service.createKey(me);
    if (created.kind !== 'created') throw new Error(created.kind);
    expect(created.key.key).toMatch(/^uk_[0-9a-hjkmnp-tv-z]{12}_[A-Za-z0-9_-]{43}$/);
    const stored = await t.keys.findKey(created.key.id);
    expect(stored?.organizationId).toBe(account.organization.id);
    expect(stored?.secretHash).toHaveLength(32);
    const listed = await t.service.listKeys(me);
    expect(listed).toEqual([{ id: created.key.id, createdAt: created.key.createdAt }]);
    // Not split on `_`: the secret is base64url and may contain it.
    expect(JSON.stringify(listed)).not.toContain(created.key.key.slice(-43));
  });

  it('stops at maxActiveKeys, counting only active keys', async () => {
    const t = setup();
    await t.signedIn('max@example.com');
    const me = (await t.store.findAccountByEmail('max@example.com'))!;
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const created = await t.service.createKey(me);
      if (created.kind !== 'created') throw new Error(created.kind);
      ids.push(created.key.id);
    }
    expect(await t.service.createKey(me)).toEqual({ kind: 'key-limit' });
    await t.service.revokeKey(me, ids[0]!);
    expect((await t.service.createKey(me)).kind).toBe('created');
  });

  it('refuses to create keys for an inactive organization', async () => {
    const t = setup();
    const { account } = await t.signedIn('off@example.com');
    await t.keys.setStatus(account.organization.id, 'inactive');
    const me = (await t.store.findAccountByEmail('off@example.com'))!;
    expect(await t.service.createKey(me)).toEqual({ kind: 'organization-inactive' });
  });

  it('revokes its own keys only, and revoking twice changes nothing', async () => {
    const t = setup();
    await t.signedIn('mine@example.com');
    await t.signedIn('theirs@example.com');
    const mine = (await t.store.findAccountByEmail('mine@example.com'))!;
    const theirs = (await t.store.findAccountByEmail('theirs@example.com'))!;
    const created = await t.service.createKey(theirs);
    if (created.kind !== 'created') throw new Error(created.kind);
    expect(await t.service.revokeKey(mine, created.key.id)).toEqual({ kind: 'not-found' });
    expect((await t.keys.findKey(created.key.id))?.revokedAt).toBeNull();
    const first = await t.service.revokeKey(theirs, created.key.id);
    const again = await t.service.revokeKey(theirs, created.key.id);
    expect(first).toMatchObject({ kind: 'revoked', key: { id: created.key.id } });
    expect(again).toEqual(first);
    expect(await t.service.revokeKey(theirs, 'no-such-key')).toEqual({ kind: 'not-found' });
  });
});

describe('usage, address change and deletion (006/T042)', () => {
  it('shows the usage of the organization of the last 13 months, like the operator sees it', async () => {
    const t = setup();
    const { account } = await t.signedIn('u@example.com');
    const me = (await t.store.findAccountByEmail('u@example.com'))!;
    const org = account.organization.id;
    await t.usage.add('2025-10-18', org, 'k1', 'headers'); // older than 13 months
    await t.usage.add('2026-11-18', org, 'k1', 'headers');
    await t.usage.add('2026-11-18', org, 'k1', 'headers');
    await t.usage.add('2026-11-19', org, 'k2', 'local');
    await t.usage.add('2026-11-19', 'other-org', 'k9', 'local');
    expect(await t.service.usage(me, {})).toEqual({
      rows: [
        { day: '2026-11-18', keyId: 'k1', bucket: 'headers', count: 2 },
        { day: '2026-11-19', keyId: 'k2', bucket: 'local', count: 1 },
      ],
      total: 3,
    });
    expect((await t.service.usage(me, { from: '2026-11-19' })).total).toBe(1);
  });

  it('changes the address with a code, ends every session and tells the old address', async () => {
    const t = setup();
    const before = await t.signedIn('old@example.com');
    const me = (await t.store.findAccountByEmail('old@example.com'))!;
    const { challengeId } = await t.service.changeEmail(me, ' New@Example.com ', 'en');
    const code = t.codeOf('new@example.com');
    expect(code).toMatch(/^\d{6}$/);
    const changed = await t.service.verifyEmailChange(me, { challengeId, code });
    if (changed.kind !== 'session') throw new Error(changed.kind);
    expect(changed.account.email).toBe('new@example.com');
    expect(await t.service.authenticate(`Bearer ${before.token}`)).toEqual({ kind: 'invalid' });
    expect((await t.service.authenticate(`Bearer ${changed.token}`)).kind).toBe('valid');
    expect(t.mailer.last('old@example.com')?.subject).toContain('ha cambiado');
    expect(await t.store.findAccountByEmail('old@example.com')).toBeNull();
  });

  it('answers the same for an address that already has an account, whose code never works', async () => {
    const t = setup();
    await t.signedIn('a1@example.com');
    await t.signedIn('taken@example.com');
    const me = (await t.store.findAccountByEmail('a1@example.com'))!;
    const free = await t.service.changeEmail(me, 'free@example.com', 'es');
    const taken = await t.service.changeEmail(me, 'taken@example.com', 'es');
    expect(Object.keys(taken).sort()).toEqual(Object.keys(free).sort());
    const outcome = await t.service.verifyEmailChange(me, {
      challengeId: taken.challengeId,
      code: t.codeOf('taken@example.com'),
    });
    expect(outcome).toEqual({ kind: 'expired' });
    expect((await t.store.getAccount(me.id))?.email).toBe('a1@example.com');
  });

  it('does not let another account use an address-change code', async () => {
    const t = setup();
    await t.signedIn('x1@example.com');
    await t.signedIn('x2@example.com');
    const one = (await t.store.findAccountByEmail('x1@example.com'))!;
    const two = (await t.store.findAccountByEmail('x2@example.com'))!;
    const { challengeId } = await t.service.changeEmail(one, 'x3@example.com', 'es');
    const outcome = await t.service.verifyEmailChange(two, {
      challengeId,
      code: t.codeOf('x3@example.com'),
    });
    expect(outcome).toEqual({ kind: 'expired' });
  });

  it('deletes the account only with the right confirmation, and deactivates its organization', async () => {
    const t = setup();
    const { account, token } = await t.signedIn('bye@example.com');
    const me = (await t.store.findAccountByEmail('bye@example.com'))!;
    expect(await t.service.delete(me, 'other@example.com')).toEqual({ kind: 'confirm-mismatch' });
    expect(await t.store.getAccount(me.id)).not.toBeNull();
    expect(await t.service.delete(me, ' BYE@example.com')).toEqual({ kind: 'deleted' });
    expect(await t.store.findAccountByEmail('bye@example.com')).toBeNull();
    expect(await t.service.authenticate(`Bearer ${token}`)).toEqual({ kind: 'invalid' });
    expect((await t.keys.findOrganization(account.organization.id))?.status).toBe('inactive');
  });
});
