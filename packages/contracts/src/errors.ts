/**
 * Codes owned by the contract, not by the core: authenticating, limiting and validating the
 * request are the adapter's job (Principio VIII, research R20). The core owns URL semantics.
 */
import { CODES, ERROR_CODES } from '@urlkit/core/codes';

export const CONTRACT_CODES = [
  'quota.exceeded',
  /** No `Authorization` header on an operation that requires a key: `/v1/batches` (005, R11). */
  'auth.missing',
  /**
   * An `Authorization` header that is present but not a valid key: empty, another scheme,
   * malformed, unknown, revoked, or of an inactive organization. Same body in every case (003).
   */
  'auth.invalid',
  /** The key could not be checked because its storage does not answer; retry later (003). */
  'auth.unavailable',
  /** The request body does not match the contract (wrong JSON, missing or mistyped field). */
  'request.invalid',
  /** The request body is larger than the accepted size. */
  'request.too-large',
  /** Unexpected server failure. The response never contains the input. */
  'internal.error',
  /** The batch does not exist for this organization: never did, deleted, expired or another's (005). */
  'batch.not-found',
  /** The batch already completed or was cancelled; the operation changes nothing (005). */
  'batch.finished',
  /** The batch store does not answer; retry later. Individual tools are not affected (005). */
  'batch.unavailable',
  /** Wrong sign-in code; `message.params.attemptsLeft` says how many remain (006). */
  'account.code-invalid',
  /** The challenge expired, was used or ran out of attempts: ask for another (006). */
  'account.challenge-expired',
  /** The organization already has the most active keys its plan allows (006). */
  'account.key-limit',
  /** The key does not exist for this organization (006). */
  'account.key-not-found',
  /** The organization is inactive: the account can be seen, no key can be created (006). */
  'account.organization-inactive',
  /** The confirmation of the deletion does not match the address of the account (006). */
  'account.confirm-mismatch',
  /** The account store does not answer; retry later (006). */
  'account.unavailable',
  /** The mail could not be sent; retry later. Tools and open sessions are not affected (006). */
  'mail.unavailable',
  /** The history has the most entries its plan allows; delete some first. `message.params.max` (007). */
  'history.full',
  /** The entry is larger than its plan allows; it is never truncated. `message.params.max` (007). */
  'history.entry-too-large',
  /** The entry id is already in use by another entry (007). */
  'history.id-conflict',
  /** No entry with that id in this account: never was, deleted, or another's (007). */
  'history.not-found',
  /** The plan of the organization has no history (007). */
  'history.unavailable',
  /** The selection of the report has no entries (008). */
  'report.empty',
  /** The selection has more entries than one report may hold. `message.params.max` and `count` (008). */
  'report.too-many-entries',
  /** The plan of the organization has no reports (008). */
  'report.unavailable',
  /** The batch is still queued or running; its report waits until it ends (008). */
  'batch.not-finished',
  /** Payments are off or the payment provider does not answer; retry later (009). */
  'billing.unavailable',
  /** The organization is inactive and cannot buy a plan (009). */
  'billing.organization-inactive',
  /** The webhook is not signed by the payment provider; nothing changed (009). */
  'billing.signature-invalid',
  /** The organization never started a payment (009). */
  'billing.no-subscription',
] as const;

export type ContractCode = (typeof CONTRACT_CODES)[number];

/** Every code published in the OpenAPI `MessageCode` enum. */
export const MESSAGE_CODES = [...CODES, ...CONTRACT_CODES] as const;

/** Codes allowed in `ToolError.code`. */
export const TOOL_ERROR_CODES = [...ERROR_CODES, ...CONTRACT_CODES] as const;
