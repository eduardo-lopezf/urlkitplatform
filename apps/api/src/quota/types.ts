/**
 * Quota subject: a discriminated type declared in full from the MVP (Principio IV, R20).
 * Only `anon-ip` is produced in the MVP; `api-key` and `organization` go through the same
 * limiter so that v3 changes which subject is resolved, not how quotas work.
 */
export type Subject =
  | { type: 'anon-ip'; hash: string }
  | { type: 'api-key'; keyId: string; organizationId: string }
  | { type: 'organization'; organizationId: string };

/**
 * `local` = API endpoints of the tools that run in the browser; the web never calls them.
 * The v2 network tools each have their own bucket, so exhausting one never blocks another
 * (002 FR-005, research R9).
 */
export type LimitBucket =
  | 'inspect'
  | 'local'
  | 'metrics'
  | 'headers'
  | 'metadata'
  | 'tls'
  | 'dns'
  | 'security'
  /** URL Reputation (010, research R10), with the limits of `inspect`. */
  | 'reputation'
  /** Phase 2 of Smart Check (011, research R7), with the limits of `inspect`. */
  | 'check'
  /**
   * Requests to /v1/batches other than creating one (reading, collecting, cancelling, deleting),
   * and the anonymous charge of a bad key there (005, research R7; Principio V).
   */
  | 'batches'
  /** Requests of a signed-in account to /v1/account (006, research R9). */
  | 'account'
  /** Asking for access to an account, by visitor pseudonym (006, research R9). */
  | 'account-sign-in'
  /** Mails to one address, counted with a daily HMAC of the address (006, research R9). */
  | 'account-sign-in-email'
  /** Saving to the personal history, per account (007, research R5). */
  | 'history-save'
  /** Generating a report, per account (history) or organization (batch) (008, research R7). */
  | 'reports'
  /** Opening Checkout or the Customer Portal, per organization (009, research R11). */
  | 'billing'
  /** The payment provider's webhook, per IP (009, research R4): public, signed, generous. */
  | 'billing-webhook';

/**
 * `batch` counts the items of API batches per organization and day (005, research R7). Its limit
 * is `itemsPerDay` of the plan's `batch` section, not a per-bucket limit: a plan without that
 * section allows no batches at all.
 */
export type QuotaBucket = LimitBucket | 'batch';

export type QuotaWindow = 'hour' | 'day';

export const WINDOW_SECONDS: Record<QuotaWindow, number> = { hour: 3600, day: 86_400 };

export interface Plan {
  id: string;
  limits: Record<LimitBucket, Partial<Record<QuotaWindow, number>>>;
}

/** The `batch` section of a plan (005, data-model.md). */
export interface BatchLimits {
  itemsPerDay: number;
  itemsPerBatch: number;
  concurrentBatches: number;
}

/** The `history` section of a plan (007, data-model.md). */
export interface HistoryLimits {
  maxEntries: number;
  maxEntryBytes: number;
}

/** The `report` section of a plan (008, data-model.md). */
export interface ReportLimits {
  maxEntries: number;
}

/** The `selfService` section of a plan (009, data-model.md). */
export interface SelfServiceOffer {
  /** Minor units (cents). */
  monthlyPrice: number;
  currency: string;
}

export interface QuotaDecision {
  allowed: boolean;
  /** Limit of the most restrictive window. */
  limit: number;
  remaining: number;
  /** Seconds until that window resets. */
  resetSeconds: number;
  /** Only when denied: seconds until the exhausted window resets. */
  retryAfterSeconds?: number;
}
