/**
 * Behaviour every AccountStore must have (006/T014). Run against MemoryAccountStore in the unit suite
 * and against PostgreSQL in the integration suite, so both stay interchangeable.
 */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  DuplicateEmailError,
  OrganizationTakenError,
  type AccountStore,
} from '../src/account/store.ts';

export interface AccountFixture {
  store: AccountStore;
  /** Creates an organization in the KeyStore of the 003 and returns its id. */
  organization(name: string): Promise<string>;
}

const T0 = new Date('2026-11-19T10:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const hash = (value: string) => createHash('sha256').update(value).digest();
const MIN = 60_000;

export function accountStoreBehaviour(make: () => Promise<AccountFixture>) {
  it('creates one account per address and per organization, and finds it both ways', async () => {
    const f = await make();
    const org = await f.organization('cuenta-aaaaaaaa');
    const account = await f.store.createAccount({
      email: 'ana@example.com',
      organizationId: org,
      now: T0,
    });
    expect(account).toMatchObject({
      email: 'ana@example.com',
      organizationId: org,
      createdAt: T0,
      lastActiveAt: T0,
      deletionWarnedAt: null,
    });
    expect(await f.store.getAccount(account.id)).toEqual(account);
    expect(await f.store.findAccountByEmail('ana@example.com')).toEqual(account);
    expect(await f.store.findAccountByOrganization(org)).toEqual(account);
    expect(await f.store.findAccountByEmail('nadie@example.com')).toBeNull();
    const other = await f.organization('cuenta-bbbbbbbb');
    await expect(
      f.store.createAccount({ email: 'ana@example.com', organizationId: other, now: T0 }),
    ).rejects.toBeInstanceOf(DuplicateEmailError);
    await expect(
      f.store.createAccount({ email: 'otra@example.com', organizationId: org, now: T0 }),
    ).rejects.toBeInstanceOf(OrganizationTakenError);
    expect((await f.store.listAccounts()).map((a) => a.id)).toEqual([account.id]);
  });

  it('records activity and clears an inactivity warning', async () => {
    const f = await make();
    const account = await f.store.createAccount({
      email: 'a@example.com',
      organizationId: await f.organization('o1'),
      now: T0,
    });
    await f.store.markWarned(account.id, at(1));
    expect((await f.store.getAccount(account.id))?.deletionWarnedAt).toEqual(at(1));
    await f.store.touchAccount(account.id, at(MIN));
    expect(await f.store.getAccount(account.id)).toMatchObject({
      lastActiveAt: at(MIN),
      deletionWarnedAt: null,
    });
  });

  it('hands a challenge out once, by id or by link, and counts failed attempts', async () => {
    const f = await make();
    const challenge = await f.store.createChallenge({
      purpose: 'sign-in',
      email: 'a@example.com',
      accountId: null,
      codeHash: hash('123456'),
      linkHash: hash('link'),
      createdAt: T0,
      expiresAt: at(15 * MIN),
    });
    expect(challenge.failedAttempts).toBe(0);
    expect((await f.store.findChallengeByLink(hash('link')))?.id).toBe(challenge.id);
    expect(await f.store.findChallengeByLink(hash('other'))).toBeNull();
    expect(await f.store.failChallenge(challenge.id)).toBe(1);
    expect(await f.store.failChallenge(challenge.id)).toBe(2);
    expect((await f.store.getChallenge(challenge.id))?.failedAttempts).toBe(2);
    const taken = await Promise.all([
      f.store.takeChallenge(challenge.id),
      f.store.takeChallenge(challenge.id),
    ]);
    expect(taken.filter((t) => t !== null)).toHaveLength(1);
    expect(taken.find((t) => t !== null)?.codeHash.equals(hash('123456'))).toBe(true);
    expect(await f.store.getChallenge(challenge.id)).toBeNull();
  });

  it('deletes expired challenges only', async () => {
    const f = await make();
    const make1 = (expiresAt: Date) =>
      f.store.createChallenge({
        purpose: 'sign-in',
        email: 'a@example.com',
        accountId: null,
        codeHash: hash('1'),
        linkHash: hash(String(expiresAt.getTime())),
        createdAt: T0,
        expiresAt,
      });
    const old = await make1(at(MIN));
    const fresh = await make1(at(20 * MIN));
    expect(await f.store.deleteExpiredChallenges(at(15 * MIN))).toBe(1);
    expect(await f.store.getChallenge(old.id)).toBeNull();
    expect(await f.store.getChallenge(fresh.id)).not.toBeNull();
  });

  it('keeps sessions as hashes, touches them and ends them one by one or all at once', async () => {
    const f = await make();
    const account = await f.store.createAccount({
      email: 's@example.com',
      organizationId: await f.organization('o2'),
      now: T0,
    });
    const one = await f.store.createSession({
      id: 'abcdefghjkmn',
      accountId: account.id,
      secretHash: hash('x'),
      createdAt: T0,
    });
    await f.store.createSession({
      id: 'bcdefghjkmnp',
      accountId: account.id,
      secretHash: hash('y'),
      createdAt: T0,
    });
    expect(one.lastUsedAt).toEqual(T0);
    expect((await f.store.getSession('abcdefghjkmn'))?.secretHash.equals(hash('x'))).toBe(true);
    await f.store.touchSession('abcdefghjkmn', at(MIN));
    expect((await f.store.getSession('abcdefghjkmn'))?.lastUsedAt).toEqual(at(MIN));
    await f.store.deleteSession('abcdefghjkmn');
    expect(await f.store.getSession('abcdefghjkmn')).toBeNull();
    expect(await f.store.getSession('bcdefghjkmnp')).not.toBeNull();
    await f.store.deleteSessionsOf(account.id);
    expect(await f.store.getSession('bcdefghjkmnp')).toBeNull();
  });

  it('changes the address, ending every session, and refuses one already in use', async () => {
    const f = await make();
    const account = await f.store.createAccount({
      email: 'old@example.com',
      organizationId: await f.organization('o3'),
      now: T0,
    });
    await f.store.createAccount({
      email: 'taken@example.com',
      organizationId: await f.organization('o4'),
      now: T0,
    });
    await f.store.createSession({
      id: 'cdefghjkmnpq',
      accountId: account.id,
      secretHash: hash('z'),
      createdAt: T0,
    });
    await expect(f.store.changeEmail(account.id, 'taken@example.com')).rejects.toBeInstanceOf(
      DuplicateEmailError,
    );
    expect(await f.store.getSession('cdefghjkmnpq')).not.toBeNull();
    // A pending sign-in to the old address must not keep it (FR-050).
    const pending = await f.store.createChallenge({
      purpose: 'sign-in',
      email: 'old@example.com',
      accountId: null,
      codeHash: hash('9'),
      linkHash: hash('pending'),
      createdAt: T0,
      expiresAt: at(15 * MIN),
    });
    await f.store.changeEmail(account.id, 'new@example.com');
    expect(await f.store.getChallenge(pending.id)).toBeNull();
    expect(await f.store.findAccountByEmail('old@example.com')).toBeNull();
    expect((await f.store.findAccountByEmail('new@example.com'))?.id).toBe(account.id);
    expect(await f.store.getSession('cdefghjkmnpq')).toBeNull();
  });

  it('deletes an account with its sessions and every challenge for its address (FR-040)', async () => {
    const f = await make();
    const org = await f.organization('o5');
    const account = await f.store.createAccount({
      email: 'gone@example.com',
      organizationId: org,
      now: T0,
    });
    await f.store.createSession({
      id: 'defghjkmnpqr',
      accountId: account.id,
      secretHash: hash('s'),
      createdAt: T0,
    });
    const signIn = await f.store.createChallenge({
      purpose: 'sign-in',
      email: 'gone@example.com',
      accountId: null,
      codeHash: hash('1'),
      linkHash: hash('l1'),
      createdAt: T0,
      expiresAt: at(15 * MIN),
    });
    const change = await f.store.createChallenge({
      purpose: 'email-change',
      email: 'next@example.com',
      accountId: account.id,
      codeHash: hash('2'),
      linkHash: null,
      createdAt: T0,
      expiresAt: at(15 * MIN),
    });
    expect(await f.store.deleteAccount(account.id)).toBe(org);
    expect(await f.store.getAccount(account.id)).toBeNull();
    expect(await f.store.findAccountByEmail('gone@example.com')).toBeNull();
    expect(await f.store.getSession('defghjkmnpqr')).toBeNull();
    expect(await f.store.getChallenge(signIn.id)).toBeNull();
    expect(await f.store.getChallenge(change.id)).toBeNull();
    expect(await f.store.deleteAccount(account.id)).toBeNull();
    // The address is free again: a new account starts from nothing (US3, scenario 4).
    const again = await f.store.createAccount({
      email: 'gone@example.com',
      organizationId: await f.organization('o6'),
      now: T0,
    });
    expect(again.id).not.toBe(account.id);
  });
}
