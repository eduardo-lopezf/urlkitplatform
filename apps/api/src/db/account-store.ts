/**
 * PostgreSQL AccountStore (006, data-model.md). Same behaviour as MemoryAccountStore
 * (tests/account-store-behaviour.ts). `takeChallenge()` is a single `DELETE … RETURNING`, so of two
 * uses of one challenge (its code and its link, or two tabs) only one can win.
 */
import { sql, type Kysely } from 'kysely';
import {
  DuplicateEmailError,
  OrganizationTakenError,
  type Account,
  type AccountStore,
  type Challenge,
  type Session,
} from '../account/store.ts';
import type { Database } from './schema.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = '23505';

const ACCOUNT = [
  'id',
  'email',
  'organization_id',
  'created_at',
  'last_active_at',
  'deletion_warned_at',
] as const;
const CHALLENGE = [
  'id',
  'purpose',
  'email',
  'account_id',
  'code_hash',
  'link_hash',
  'failed_attempts',
  'created_at',
  'expires_at',
] as const;
const SESSION = ['id', 'account_id', 'secret_hash', 'created_at', 'last_used_at'] as const;

type AccountRow = {
  id: string;
  email: string;
  organization_id: string;
  created_at: Date;
  last_active_at: Date;
  deletion_warned_at: Date | null;
};
type ChallengeRow = {
  id: string;
  purpose: Challenge['purpose'];
  email: string;
  account_id: string | null;
  code_hash: Buffer;
  link_hash: Buffer | null;
  failed_attempts: number;
  created_at: Date;
  expires_at: Date;
};
type SessionRow = {
  id: string;
  account_id: string;
  secret_hash: Buffer;
  created_at: Date;
  last_used_at: Date;
};

const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  email: r.email,
  organizationId: r.organization_id,
  createdAt: r.created_at,
  lastActiveAt: r.last_active_at,
  deletionWarnedAt: r.deletion_warned_at,
});
const toChallenge = (r: ChallengeRow): Challenge => ({
  id: r.id,
  purpose: r.purpose,
  email: r.email,
  accountId: r.account_id,
  codeHash: r.code_hash,
  linkHash: r.link_hash,
  failedAttempts: r.failed_attempts,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
});
const toSession = (r: SessionRow): Session => ({
  id: r.id,
  accountId: r.account_id,
  secretHash: r.secret_hash,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
});

/** Which unique constraint a violation broke, as an error the service understands. */
function uniqueError(error: unknown): Error | undefined {
  const e = error as { code?: string; constraint?: string };
  if (e.code !== UNIQUE_VIOLATION) return undefined;
  return e.constraint?.includes('organization')
    ? new OrganizationTakenError()
    : new DuplicateEmailError();
}

export function createPgAccountStore(db: Kysely<Database>): AccountStore {
  return {
    async createAccount({ email, organizationId, now }) {
      try {
        const row = await db
          .insertInto('accounts')
          .values({ email, organization_id: organizationId, created_at: now, last_active_at: now })
          .returning(ACCOUNT)
          .executeTakeFirstOrThrow();
        return toAccount(row);
      } catch (error) {
        throw uniqueError(error) ?? error;
      }
    },

    async getAccount(id) {
      if (!UUID.test(id)) return null;
      const row = await db
        .selectFrom('accounts')
        .select(ACCOUNT)
        .where('id', '=', id)
        .executeTakeFirst();
      return row ? toAccount(row) : null;
    },

    async findAccountByEmail(email) {
      const row = await db
        .selectFrom('accounts')
        .select(ACCOUNT)
        .where('email', '=', email)
        .executeTakeFirst();
      return row ? toAccount(row) : null;
    },

    async findAccountByOrganization(organizationId) {
      if (!UUID.test(organizationId)) return null;
      const row = await db
        .selectFrom('accounts')
        .select(ACCOUNT)
        .where('organization_id', '=', organizationId)
        .executeTakeFirst();
      return row ? toAccount(row) : null;
    },

    async listAccounts() {
      return (await db.selectFrom('accounts').select(ACCOUNT).orderBy('created_at').execute()).map(
        toAccount,
      );
    },

    async touchAccount(id, now) {
      await db
        .updateTable('accounts')
        .set({ last_active_at: now, deletion_warned_at: null })
        .where('id', '=', id)
        .execute();
    },

    async markWarned(id, now) {
      await db
        .updateTable('accounts')
        .set({ deletion_warned_at: now })
        .where('id', '=', id)
        .execute();
    },

    async changeEmail(id, email) {
      await db.transaction().execute(async (trx) => {
        const before = await trx
          .selectFrom('accounts')
          .select('email')
          .where('id', '=', id)
          .executeTakeFirst();
        try {
          await trx.updateTable('accounts').set({ email }).where('id', '=', id).execute();
        } catch (error) {
          throw uniqueError(error) ?? error;
        }
        await trx.deleteFrom('account_sessions').where('account_id', '=', id).execute();
        // A pending sign-in to the old address would keep it (FR-050).
        if (before)
          await trx
            .deleteFrom('sign_in_challenges')
            .where('purpose', '=', 'sign-in')
            .where('email', '=', before.email)
            .execute();
      });
    },

    async deleteAccount(id) {
      if (!UUID.test(id)) return null;
      return db.transaction().execute(async (trx) => {
        const gone = await trx
          .deleteFrom('accounts')
          .where('id', '=', id)
          .returning(['email', 'organization_id'])
          .executeTakeFirst();
        if (!gone) return null;
        // Sessions and address-change challenges go by cascade; sign-in challenges by address.
        await trx.deleteFrom('sign_in_challenges').where('email', '=', gone.email).execute();
        return gone.organization_id;
      });
    },

    async createChallenge(input) {
      const row = await db
        .insertInto('sign_in_challenges')
        .values({
          purpose: input.purpose,
          email: input.email,
          account_id: input.accountId,
          code_hash: input.codeHash,
          link_hash: input.linkHash,
          created_at: input.createdAt,
          expires_at: input.expiresAt,
        })
        .returning(CHALLENGE)
        .executeTakeFirstOrThrow();
      return toChallenge(row);
    },

    async getChallenge(id) {
      if (!UUID.test(id)) return null;
      const row = await db
        .selectFrom('sign_in_challenges')
        .select(CHALLENGE)
        .where('id', '=', id)
        .executeTakeFirst();
      return row ? toChallenge(row) : null;
    },

    async findChallengeByLink(linkHash) {
      const row = await db
        .selectFrom('sign_in_challenges')
        .select(CHALLENGE)
        .where('link_hash', '=', linkHash)
        .executeTakeFirst();
      return row ? toChallenge(row) : null;
    },

    async takeChallenge(id) {
      if (!UUID.test(id)) return null;
      const row = await db
        .deleteFrom('sign_in_challenges')
        .where('id', '=', id)
        .returning(CHALLENGE)
        .executeTakeFirst();
      return row ? toChallenge(row) : null;
    },

    async failChallenge(id) {
      if (!UUID.test(id)) return 0;
      const row = await db
        .updateTable('sign_in_challenges')
        .set({ failed_attempts: sql`LEAST(failed_attempts + 1, 5)` })
        .where('id', '=', id)
        .returning('failed_attempts')
        .executeTakeFirst();
      return row?.failed_attempts ?? 0;
    },

    async deleteExpiredChallenges(now) {
      const result = await db
        .deleteFrom('sign_in_challenges')
        .where('expires_at', '<=', now)
        .executeTakeFirst();
      return Number(result.numDeletedRows);
    },

    async createSession(input) {
      const row = await db
        .insertInto('account_sessions')
        .values({
          id: input.id,
          account_id: input.accountId,
          secret_hash: input.secretHash,
          created_at: input.createdAt,
          last_used_at: input.createdAt,
        })
        .returning(SESSION)
        .executeTakeFirstOrThrow();
      return toSession(row);
    },

    async getSession(id) {
      const row = await db
        .selectFrom('account_sessions')
        .select(SESSION)
        .where('id', '=', id)
        .executeTakeFirst();
      return row ? toSession(row) : null;
    },

    async touchSession(id, now) {
      await db
        .updateTable('account_sessions')
        .set({ last_used_at: now })
        .where('id', '=', id)
        .execute();
    },

    async deleteSession(id) {
      await db.deleteFrom('account_sessions').where('id', '=', id).execute();
    },

    async deleteSessionsOf(accountId) {
      await db.deleteFrom('account_sessions').where('account_id', '=', accountId).execute();
    },
  };
}
