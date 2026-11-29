/**
 * Accounts and self-service (006, contracts/api-account.md). Platform logic, like keys and quotas:
 * no URL rule lives here (Principio VIII), and the core knows nothing of accounts (FR-056).
 *
 * Addresses are normalized before anything else. Signing in answers the same whether the address
 * has an account or not (FR-004); the account and its organization are created at the first
 * verification, on the plan `trial` (FR-011).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { KeyStore } from '../auth/key-store.ts';
import { ProviderError } from '../billing/provider.ts';
import { generateKey, hashSecret } from '../auth/key-format.ts';
import type { Limiter } from '../quota/limiter.ts';
import { batchLimitsFor, maxActiveKeysFor, planFor } from '../quota/plans.ts';
import type { LimitBucket } from '../quota/types.ts';
import {
  CHALLENGE_TTL_MS,
  MAX_FAILED_ATTEMPTS,
  codeMatches,
  generateCode,
  generateLinkToken,
  hashValue,
} from './challenge.ts';
import type { Mailer } from './mail/mailer.ts';
import { emailChangeMail, emailChangedMail, signInMail, type MailLang } from './mail/templates.ts';
import type { UsageStore } from '../usage/record.ts';
import { usageCutoff } from '../usage/prune.ts';
import {
  TOUCH_EVERY_MS,
  generateSessionToken,
  parseSessionToken,
  sessionAlive,
} from './session.ts';
import { DuplicateEmailError, type Account, type AccountStore } from './store.ts';

/** The plan of organizations created with an account (FR-011). */
export const TRIAL_PLAN = 'trial';

/** The buckets shown with what is left of them (FR-031): the tools and the batch operations. */
const SHOWN_BUCKETS: LimitBucket[] = [
  'local',
  'inspect',
  'headers',
  'metadata',
  'tls',
  'dns',
  'security',
  'reputation',
  'batches',
];

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const BEARER = /^bearer +(\S+)$/i;

/** Lower case and trimmed; aliases are not guessed (research R4). */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Thrown when a mail could not leave; the route answers 503 `mail.unavailable`. */
export class MailUnavailableError extends Error {
  constructor() {
    super('mail.unavailable');
  }
}

export type VerifyInput = { challengeId: string; code: string } | { link: string };

export type Authentication =
  | { kind: 'valid'; account: Account; sessionId: string }
  | { kind: 'invalid' }
  | { kind: 'unavailable' };

const organizationName = () =>
  `cuenta-${Array.from(randomBytes(8), (b) => ALPHABET[b & 31]).join('')}`;

export function createAccountService({
  store,
  keys,
  mailer,
  limiter,
  usage,
  now,
  webOrigin,
  billing = null,
}: {
  store: AccountStore;
  keys: KeyStore;
  mailer: Mailer;
  limiter: Limiter;
  /** Usage counts of the 003; null when there is no database (then nothing is counted). */
  usage: UsageStore | null;
  now: () => number;
  webOrigin: string;
  /**
   * 009: paid subscriptions. Deleting an account cancels its subscription first, at once (FR-024);
   * if the provider does not answer, it throws and nothing is deleted.
   */
  billing?: { cancelForDeletion(organizationId: string): Promise<void> } | null;
}) {
  const date = () => new Date(now());

  /** The account and its organization as the contract shows them, with what is left (FR-031). */
  async function view(account: Account) {
    const org = await keys.findOrganization(account.organizationId);
    const planId = org?.planId ?? TRIAL_PLAN;
    const subject = { type: 'organization', organizationId: account.organizationId } as const;
    const limits = [];
    for (const bucket of SHOWN_BUCKETS) {
      const left = await limiter.peek(subject, bucket, planId);
      const windows = windowsOfPlan(planId, bucket);
      limits.push({
        bucket,
        ...windows,
        remaining: left.remaining,
        resetSeconds: left.resetSeconds,
      });
    }
    const batch = batchLimitsFor(planId);
    const batchLeft = batch ? await limiter.peek(subject, 'batch', planId) : undefined;
    return {
      email: account.email,
      createdAt: account.createdAt.toISOString(),
      organization: {
        id: account.organizationId,
        name: org?.name ?? '',
        status: org?.status ?? 'inactive',
        plan: planId,
      },
      limits,
      ...(batch && batchLeft ? { batch: { ...batch, remainingToday: batchLeft.remaining } } : {}),
      maxActiveKeys: maxActiveKeysFor(planId) ?? 0,
    };
  }

  function windowsOfPlan(planId: string, bucket: LimitBucket) {
    const limits = planFor({ type: 'organization', organizationId: '' }, planId).limits[bucket];
    return {
      ...(limits.hour === undefined ? {} : { hour: limits.hour }),
      ...(limits.day === undefined ? {} : { day: limits.day }),
    };
  }

  /** A session for an account that just proved it controls its address. */
  async function openSession(account: Account) {
    const { token, id, secretHash } = generateSessionToken();
    await store.createSession({ id, accountId: account.id, secretHash, createdAt: date() });
    await store.touchAccount(account.id, date());
    return { kind: 'session' as const, token, account: await view(account) };
  }

  /** The account of an address, created with its organization on the plan trial if needed. */
  async function accountFor(email: string): Promise<Account> {
    const existing = await store.findAccountByEmail(email);
    if (existing) return existing;
    const org = await keys.createOrganization({ name: organizationName(), planId: TRIAL_PLAN });
    try {
      return await store.createAccount({ email, organizationId: org.id, now: date() });
    } catch (error) {
      // Two first sign-ins of one address at once: the other one won; this organization is spare.
      if (!(error instanceof DuplicateEmailError)) throw error;
      await keys.setStatus(org.id, 'inactive');
      const winner = await store.findAccountByEmail(email);
      if (!winner) throw error;
      return winner;
    }
  }

  return {
    /** Mails a code and a link (FR-002); the same answer for any valid address (FR-004). */
    async signIn(rawEmail: string, lang: MailLang) {
      const email = normalizeEmail(rawEmail);
      const code = generateCode();
      const link = generateLinkToken();
      const created = date();
      const challenge = await store.createChallenge({
        purpose: 'sign-in',
        email,
        accountId: null,
        codeHash: hashValue(code),
        linkHash: hashValue(link),
        createdAt: created,
        expiresAt: new Date(created.getTime() + CHALLENGE_TTL_MS),
      });
      try {
        await mailer.send(
          signInMail(email, lang, code, `${webOrigin}/${lang}/account/sign-in#t=${link}`),
        );
      } catch {
        await store.takeChallenge(challenge.id);
        throw new MailUnavailableError();
      }
      return { challengeId: challenge.id, expiresAt: challenge.expiresAt.toISOString() };
    },

    /** The code with its challenge, or the link: either opens a session and cancels the other. */
    async verify(input: VerifyInput) {
      const at = date();
      const challenge =
        'link' in input
          ? await store.findChallengeByLink(hashValue(input.link))
          : await store.getChallenge(input.challengeId);
      if (!challenge || challenge.purpose !== 'sign-in' || challenge.expiresAt <= at)
        return { kind: 'expired' as const };
      if ('code' in input && !codeMatches(input.code, challenge.codeHash)) {
        const failed = await store.failChallenge(challenge.id);
        if (failed >= MAX_FAILED_ATTEMPTS) {
          await store.takeChallenge(challenge.id);
          return { kind: 'expired' as const };
        }
        return { kind: 'invalid-code' as const, attemptsLeft: MAX_FAILED_ATTEMPTS - failed };
      }
      // Taking it is the one step only one use can win (code, link, or another tab).
      if (!(await store.takeChallenge(challenge.id))) return { kind: 'expired' as const };
      return openSession(await accountFor(challenge.email));
    },

    /** The `Authorization` header of a request to /v1/account (research R1, R5). */
    async authenticate(authorization: string | undefined): Promise<Authentication> {
      const token = BEARER.exec(authorization ?? '')?.[1];
      const parsed = token === undefined ? null : parseSessionToken(token);
      if (!parsed) return { kind: 'invalid' };
      try {
        const session = await store.getSession(parsed.id);
        if (!session || !timingSafeEqual(hashSecret(parsed.secret), session.secretHash))
          return { kind: 'invalid' };
        const at = date();
        if (!sessionAlive(session.lastUsedAt, at)) {
          await store.deleteSession(session.id);
          return { kind: 'invalid' };
        }
        const account = await store.getAccount(session.accountId);
        if (!account) return { kind: 'invalid' };
        if (at.getTime() - session.lastUsedAt.getTime() >= TOUCH_EVERY_MS)
          await store.touchSession(session.id, at);
        return { kind: 'valid', account, sessionId: session.id };
      } catch {
        return { kind: 'unavailable' };
      }
    },

    /** A key of the account's organization, shown once (FR-020), up to the plan maximum. */
    async createKey(account: Account) {
      const org = await keys.findOrganization(account.organizationId);
      if (!org || org.status !== 'active') return { kind: 'organization-inactive' as const };
      const active = (await keys.listKeys(org.id)).filter((k) => k.revokedAt === null).length;
      if (active >= (maxActiveKeysFor(org.planId) ?? 0)) return { kind: 'key-limit' as const };
      const key = generateKey();
      const created = await keys.createKey(org.id, key.id, hashSecret(key.secret));
      return {
        kind: 'created' as const,
        key: { id: created.id, key: key.key, createdAt: created.createdAt.toISOString() },
      };
    },

    /** The keys of the organization, never their secret. */
    async listKeys(account: Account) {
      return (await keys.listKeys(account.organizationId)).map((k) => ({
        id: k.id,
        createdAt: k.createdAt.toISOString(),
        ...(k.revokedAt ? { revokedAt: k.revokedAt.toISOString() } : {}),
      }));
    },

    /** Revoking is for good and twice changes nothing; a key of another organization is not found. */
    async revokeKey(account: Account, id: string) {
      const own = (await keys.listKeys(account.organizationId)).some((k) => k.id === id);
      if (!own) return { kind: 'not-found' as const };
      const revoked = await keys.revokeKey(id);
      if (!revoked?.revokedAt) return { kind: 'not-found' as const };
      return {
        kind: 'revoked' as const,
        key: { id: revoked.id, revokedAt: revoked.revokedAt.toISOString() },
      };
    },

    /** Usage by day, key and bucket of the last 13 months, as the operator sees it (FR-030). */
    async usage(
      account: Account,
      { from, to }: { from?: string | undefined; to?: string | undefined },
    ) {
      const cutoff = usageCutoff(now());
      const start = from === undefined || from < cutoff ? cutoff : from;
      const rows = usage ? await usage.read(account.organizationId, start, to) : [];
      return { rows, total: rows.reduce((sum, r) => sum + r.count, 0) };
    },

    /**
     * Mails a code to the new address (FR-007). Answers the same when it already has an account,
     * whose code then never works (FR-004).
     */
    async changeEmail(account: Account, rawEmail: string, lang: MailLang) {
      const email = normalizeEmail(rawEmail);
      const code = generateCode();
      const created = date();
      const challenge = await store.createChallenge({
        purpose: 'email-change',
        email,
        accountId: account.id,
        codeHash: hashValue(code),
        linkHash: null,
        createdAt: created,
        expiresAt: new Date(created.getTime() + CHALLENGE_TTL_MS),
      });
      try {
        await mailer.send(emailChangeMail(email, lang, code));
      } catch {
        await store.takeChallenge(challenge.id);
        throw new MailUnavailableError();
      }
      return { challengeId: challenge.id, expiresAt: challenge.expiresAt.toISOString() };
    },

    /** Changes the address, ends every session, opens one for this page and tells the old address. */
    async verifyEmailChange(
      account: Account,
      { challengeId, code }: { challengeId: string; code: string },
    ) {
      const challenge = await store.getChallenge(challengeId);
      if (
        !challenge ||
        challenge.purpose !== 'email-change' ||
        challenge.accountId !== account.id ||
        challenge.expiresAt <= date()
      )
        return { kind: 'expired' as const };
      if (!codeMatches(code, challenge.codeHash)) {
        const failed = await store.failChallenge(challenge.id);
        if (failed >= MAX_FAILED_ATTEMPTS) {
          await store.takeChallenge(challenge.id);
          return { kind: 'expired' as const };
        }
        return { kind: 'invalid-code' as const, attemptsLeft: MAX_FAILED_ATTEMPTS - failed };
      }
      if (!(await store.takeChallenge(challenge.id))) return { kind: 'expired' as const };
      try {
        await store.changeEmail(account.id, challenge.email);
      } catch (error) {
        // The new address already had an account: its code never works (FR-004).
        if (error instanceof DuplicateEmailError) return { kind: 'expired' as const };
        throw error;
      }
      // A notice is a courtesy: a failure to send it does not undo the change.
      await mailer.send(emailChangedMail(account.email)).catch(() => undefined);
      return openSession({ ...account, email: challenge.email });
    },

    /** Deletes the account, without confirmation: the CLI and the inactivity sweep use it. */
    async remove(account: Account) {
      // Before anything is deleted: nobody is left paying without an account (009, research R9).
      if (billing) await billing.cancelForDeletion(account.organizationId);
      const organizationId = await store.deleteAccount(account.id);
      if (organizationId) await keys.setStatus(organizationId, 'inactive');
    },

    /** Deletes the account if `confirm` is its address (FR-040). */
    async delete(account: Account, confirm: string) {
      if (normalizeEmail(confirm) !== account.email) return { kind: 'confirm-mismatch' as const };
      try {
        await this.remove(account);
      } catch (error) {
        if (error instanceof ProviderError) return { kind: 'billing-unavailable' as const };
        throw error;
      }
      return { kind: 'deleted' as const };
    },

    signOut: (sessionId: string) => store.deleteSession(sessionId),
    signOutAll: (accountId: string) => store.deleteSessionsOf(accountId),
    get: (account: Account) => view(account),
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
