/**
 * Kysely view of the schema owned by the API (003, data-model.md). It is written next to the
 * migrations, in the same service; tests/integration/db.test.ts checks that both agree.
 * Nothing here can hold a URL, a query, an IP, a secret or personal data (FR-040, FR-041), except
 * where a data model says so: batch_items (005), accounts.email (006) and history_entries (007).
 */
import type { ColumnType, Generated } from 'kysely';

type CreatedAt = ColumnType<Date, Date | undefined, never>;

export interface OrganizationsTable {
  id: Generated<string>;
  name: string;
  note: string | null;
  plan_id: string;
  status: Generated<'active' | 'inactive'>;
  created_at: CreatedAt;
  deactivated_at: Date | null;
}

export interface ApiKeysTable {
  /** The short, public id of the key (research R2). */
  id: string;
  organization_id: string;
  /** SHA-256 of the secret, 32 bytes. Never the secret (FR-003). */
  secret_hash: Buffer;
  created_at: CreatedAt;
  revoked_at: Date | null;
}

export interface UsageDailyTable {
  /** UTC day, `YYYY-MM-DD`. Read as text so no time zone ever shifts it. */
  day: string;
  organization_id: string;
  key_id: string;
  bucket: string;
  count: number;
}

export type BatchStatus = 'queued' | 'running' | 'completed' | 'cancelled';
export type BatchItemStatus = 'pending' | 'running' | 'done' | 'error';

/** A batch of one organization (005). No column here can hold a URL (data-model.md). */
export interface BatchesTable {
  id: Generated<string>;
  organization_id: string;
  /** The key that created the batch, for usage counts (005, research R8). */
  key_id: string;
  tool: string;
  /** The common options, validated by the tool's request schema. Never URLs. */
  options: ColumnType<Record<string, unknown>, string | undefined, string>;
  status: Generated<BatchStatus>;
  item_count: number;
  done_count: Generated<number>;
  error_count: Generated<number>;
  created_at: CreatedAt;
  started_at: Date | null;
  finished_at: Date | null;
  expires_at: Date;
  last_claimed_at: Date | null;
}

/**
 * One item of a batch, and the queue (005, research R1, R5). `input` and `result` are the only
 * columns of the product that can hold a URL; they go with their batch.
 */
export interface BatchItemsTable {
  batch_id: string;
  position: number;
  input: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  status: Generated<BatchItemStatus>;
  result: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  attempt: Generated<number>;
  lease_until: Date | null;
  finished_at: Date | null;
}

/** An account (006): one per organization. `email` is the only personal datum (FR-050). */
export interface AccountsTable {
  id: Generated<string>;
  /** Normalized: lower case, trimmed (research R4). */
  email: string;
  organization_id: string;
  created_at: CreatedAt;
  last_active_at: Generated<Date>;
  deletion_warned_at: Date | null;
}

/** A session of an account: the token `uks_<id>_<secret>`, stored as id and SHA-256 (R1). */
export interface AccountSessionsTable {
  id: string;
  account_id: string;
  secret_hash: Buffer;
  created_at: CreatedAt;
  last_used_at: Generated<Date>;
}

/** A one-time challenge, of signing in or of changing the address (research R2, R10). */
export interface SignInChallengesTable {
  id: Generated<string>;
  purpose: 'sign-in' | 'email-change';
  /** The address the mail went to; lives 15 minutes at most. */
  email: string;
  account_id: string | null;
  code_hash: Buffer;
  link_hash: Buffer | null;
  failed_attempts: Generated<number>;
  created_at: CreatedAt;
  expires_at: Date;
}

/**
 * An entry of a personal history (007, data-model.md): what the person sent to a tool and the
 * result it gave, kept until deleted. Never updated.
 */
export interface HistoryEntriesTable {
  id: string;
  account_id: string;
  tool: string;
  /** Registrable domain of the primary URL, or its ASCII host; null if the URL does not parse. */
  domain: string | null;
  /** `url`; `a` in diff; `target` in tls and dns. */
  primary_url: string;
  input: ColumnType<Record<string, unknown>, string, never>;
  result: ColumnType<Record<string, unknown>, string, never>;
  size_bytes: number;
  saved_at: ColumnType<Date, Date | undefined, never>;
}

/** States of a subscription, as Stripe names them, plus `none` before Checkout completes (009). */
export type SubscriptionStatus =
  | 'none'
  | 'incomplete'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'incomplete_expired';

/**
 * The paid subscription of an organization (009, data-model.md). Identifiers in Stripe, state and
 * dates only: no payment, tax, address, amount or invoice data (FR-060).
 */
export interface SubscriptionsTable {
  organization_id: string;
  customer_id: string;
  subscription_id: string | null;
  status: SubscriptionStatus;
  plan_id: string;
  current_period_end: Date | null;
  cancel_at_period_end: Generated<boolean>;
  next_retry_at: Date | null;
  checkout_session_id: string | null;
  checkout_expires_at: Date | null;
  synced_at: Date;
}

export interface Database {
  organizations: OrganizationsTable;
  api_keys: ApiKeysTable;
  usage_daily: UsageDailyTable;
  batches: BatchesTable;
  batch_items: BatchItemsTable;
  accounts: AccountsTable;
  account_sessions: AccountSessionsTable;
  sign_in_challenges: SignInChallengesTable;
  history_entries: HistoryEntriesTable;
  subscriptions: SubscriptionsTable;
}
