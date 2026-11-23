/**
 * Storage of accounts, their sessions and the one-time challenges (006, data-model.md). The account
 * service depends on this interface; production uses PostgreSQL (`db/account-store.ts`), tests use
 * `MemoryAccountStore`. Both pass `tests/account-store-behaviour.ts`.
 *
 * Organizations stay in the KeyStore of the 003: the service creates and deactivates them there.
 * Secrets are stored only as SHA-256 hashes; addresses arrive already normalized.
 */

export interface Account {
  id: string;
  email: string;
  organizationId: string;
  createdAt: Date;
  lastActiveAt: Date;
  deletionWarnedAt: Date | null;
}

export interface Session {
  id: string;
  accountId: string;
  secretHash: Buffer;
  createdAt: Date;
  lastUsedAt: Date;
}

export type ChallengePurpose = 'sign-in' | 'email-change';

export interface Challenge {
  id: string;
  purpose: ChallengePurpose;
  email: string;
  /** Only for `email-change`: the account that changes its address. */
  accountId: string | null;
  codeHash: Buffer;
  /** Only for `sign-in`. */
  linkHash: Buffer | null;
  failedAttempts: number;
  createdAt: Date;
  expiresAt: Date;
}

/** An address already used by another account. */
export class DuplicateEmailError extends Error {
  constructor() {
    super('email already has an account');
  }
}

/** An organization already linked to an account (one account per organization, FR-010). */
export class OrganizationTakenError extends Error {
  constructor() {
    super('organization already has an account');
  }
}

export interface AccountStore {
  /** Throws DuplicateEmailError or OrganizationTakenError, creating nothing. */
  createAccount(input: { email: string; organizationId: string; now: Date }): Promise<Account>;
  getAccount(id: string): Promise<Account | null>;
  findAccountByEmail(email: string): Promise<Account | null>;
  findAccountByOrganization(organizationId: string): Promise<Account | null>;
  listAccounts(): Promise<Account[]>;
  /** A sign-in or a key use: `last_active_at = now` and any inactivity warning is cleared. */
  touchAccount(id: string, now: Date): Promise<void>;
  /** The inactivity warning was sent, or tried (FR-042). */
  markWarned(id: string, now: Date): Promise<void>;
  /**
   * Changes the address, ends every session of the account (FR-007) and deletes the pending
   * sign-ins to the old address, which must not be kept (FR-050).
   */
  changeEmail(id: string, email: string): Promise<void>;
  /**
   * Deletes the account, its sessions and every challenge for its address (FR-040). Returns its
   * organization id, or null if there was no such account.
   */
  deleteAccount(id: string): Promise<string | null>;

  createChallenge(input: Omit<Challenge, 'id' | 'failedAttempts'>): Promise<Challenge>;
  getChallenge(id: string): Promise<Challenge | null>;
  findChallengeByLink(linkHash: Buffer): Promise<Challenge | null>;
  /**
   * Deletes and returns a challenge in one step, so that only one use can win: the code and the
   * link of a challenge cancel each other (FR-002). Null if it was already gone.
   */
  takeChallenge(id: string): Promise<Challenge | null>;
  /** Adds one failed attempt and returns the new count. */
  failChallenge(id: string): Promise<number>;
  deleteExpiredChallenges(now: Date): Promise<number>;

  createSession(input: Omit<Session, 'lastUsedAt'>): Promise<Session>;
  getSession(id: string): Promise<Session | null>;
  touchSession(id: string, now: Date): Promise<void>;
  deleteSession(id: string): Promise<void>;
  deleteSessionsOf(accountId: string): Promise<void>;
}

/** In-memory store for tests. `failing` makes every call fail, as an unreachable database would. */
export class MemoryAccountStore implements AccountStore {
  private readonly accounts = new Map<string, Account>();
  private readonly sessions = new Map<string, Session>();
  private readonly challenges = new Map<string, Challenge>();
  private sequence = 0;
  failing = false;

  private check() {
    if (this.failing) throw new Error('store unavailable');
  }

  private nextId() {
    return `00000000-0000-4000-9000-${String(++this.sequence).padStart(12, '0')}`;
  }

  async createAccount({
    email,
    organizationId,
    now,
  }: {
    email: string;
    organizationId: string;
    now: Date;
  }) {
    this.check();
    const all = [...this.accounts.values()];
    if (all.some((a) => a.email === email)) throw new DuplicateEmailError();
    if (all.some((a) => a.organizationId === organizationId)) throw new OrganizationTakenError();
    const account: Account = {
      id: this.nextId(),
      email,
      organizationId,
      createdAt: now,
      lastActiveAt: now,
      deletionWarnedAt: null,
    };
    this.accounts.set(account.id, account);
    return { ...account };
  }

  async getAccount(id: string) {
    this.check();
    const account = this.accounts.get(id);
    return account ? { ...account } : null;
  }

  async findAccountByEmail(email: string) {
    this.check();
    const account = [...this.accounts.values()].find((a) => a.email === email);
    return account ? { ...account } : null;
  }

  async findAccountByOrganization(organizationId: string) {
    this.check();
    const account = [...this.accounts.values()].find((a) => a.organizationId === organizationId);
    return account ? { ...account } : null;
  }

  async listAccounts() {
    this.check();
    return [...this.accounts.values()]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((a) => ({ ...a }));
  }

  async touchAccount(id: string, now: Date) {
    this.check();
    const account = this.accounts.get(id);
    if (!account) return;
    account.lastActiveAt = now;
    account.deletionWarnedAt = null;
  }

  async markWarned(id: string, now: Date) {
    this.check();
    const account = this.accounts.get(id);
    if (account) account.deletionWarnedAt = now;
  }

  async changeEmail(id: string, email: string) {
    this.check();
    const account = this.accounts.get(id);
    if (!account) return;
    if ([...this.accounts.values()].some((a) => a.email === email && a.id !== id))
      throw new DuplicateEmailError();
    // A pending sign-in to the old address would keep it (FR-050).
    for (const [key, c] of this.challenges)
      if (c.purpose === 'sign-in' && c.email === account.email) this.challenges.delete(key);
    account.email = email;
    await this.deleteSessionsOf(id);
  }

  async deleteAccount(id: string) {
    this.check();
    const account = this.accounts.get(id);
    if (!account) return null;
    this.accounts.delete(id);
    await this.deleteSessionsOf(id);
    for (const [key, c] of this.challenges)
      if (c.accountId === id || c.email === account.email) this.challenges.delete(key);
    return account.organizationId;
  }

  async createChallenge(input: Omit<Challenge, 'id' | 'failedAttempts'>) {
    this.check();
    const challenge: Challenge = { ...input, id: this.nextId(), failedAttempts: 0 };
    this.challenges.set(challenge.id, challenge);
    return { ...challenge };
  }

  async getChallenge(id: string) {
    this.check();
    const challenge = this.challenges.get(id);
    return challenge ? { ...challenge } : null;
  }

  async findChallengeByLink(linkHash: Buffer) {
    this.check();
    const challenge = [...this.challenges.values()].find((c) => c.linkHash?.equals(linkHash));
    return challenge ? { ...challenge } : null;
  }

  async takeChallenge(id: string) {
    this.check();
    const challenge = this.challenges.get(id);
    if (!challenge) return null;
    this.challenges.delete(id);
    return challenge;
  }

  async failChallenge(id: string) {
    this.check();
    const challenge = this.challenges.get(id);
    if (!challenge) return 0;
    challenge.failedAttempts += 1;
    return challenge.failedAttempts;
  }

  async deleteExpiredChallenges(now: Date) {
    this.check();
    let deleted = 0;
    for (const [id, c] of this.challenges)
      if (c.expiresAt <= now) deleted += Number(this.challenges.delete(id));
    return deleted;
  }

  async createSession(input: Omit<Session, 'lastUsedAt'>) {
    this.check();
    const session: Session = { ...input, lastUsedAt: input.createdAt };
    this.sessions.set(session.id, session);
    return { ...session };
  }

  async getSession(id: string) {
    this.check();
    const session = this.sessions.get(id);
    return session ? { ...session } : null;
  }

  async touchSession(id: string, now: Date) {
    this.check();
    const session = this.sessions.get(id);
    if (session) session.lastUsedAt = now;
  }

  async deleteSession(id: string) {
    this.check();
    this.sessions.delete(id);
  }

  async deleteSessionsOf(accountId: string) {
    this.check();
    for (const [id, s] of this.sessions) if (s.accountId === accountId) this.sessions.delete(id);
  }
}
