/**
 * Subscriptions of organizations to a paid plan (009, data-model.md). One row per organization that
 * ever started a payment; written only from the state read in Stripe (research R3). No payment, tax,
 * address, amount or invoice data (FR-060).
 */
import type { SubscriptionStatus } from '../db/schema.ts';

export type { SubscriptionStatus };

export interface SubscriptionRecord {
  organizationId: string;
  customerId: string;
  subscriptionId: string | null;
  status: SubscriptionStatus;
  planId: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  nextRetryAt: Date | null;
  checkoutSessionId: string | null;
  checkoutExpiresAt: Date | null;
  syncedAt: Date;
}

/** States Stripe never leaves: the hourly sweep skips them, unless a later Checkout is pending (R5). */
export const FINAL_STATES: readonly SubscriptionStatus[] = [
  'canceled',
  'unpaid',
  'incomplete_expired',
];

export interface SubscriptionStore {
  get(organizationId: string): Promise<SubscriptionRecord | null>;
  byCustomer(customerId: string): Promise<SubscriptionRecord | null>;
  /** Inserts or replaces the row of the organization. */
  upsert(record: SubscriptionRecord): Promise<void>;
  saveCheckout(organizationId: string, sessionId: string, expiresAt: Date): Promise<void>;
  /**
   * Rows for the hourly sweep: those not in a final state, and those that are but whose later
   * Checkout expires after `pendingSince`, because it may have been paid.
   */
  sweepable(pendingSince: Date): Promise<SubscriptionRecord[]>;
  delete(organizationId: string): Promise<boolean>;
}

export class MemorySubscriptionStore implements SubscriptionStore {
  readonly #rows = new Map<string, SubscriptionRecord>();

  async get(organizationId: string) {
    const row = this.#rows.get(organizationId);
    return row ? structuredClone(row) : null;
  }

  async byCustomer(customerId: string) {
    const row = [...this.#rows.values()].find((r) => r.customerId === customerId);
    return row ? structuredClone(row) : null;
  }

  async upsert(record: SubscriptionRecord) {
    this.#rows.set(record.organizationId, structuredClone(record));
  }

  async saveCheckout(organizationId: string, sessionId: string, expiresAt: Date) {
    const row = this.#rows.get(organizationId);
    if (row) Object.assign(row, { checkoutSessionId: sessionId, checkoutExpiresAt: expiresAt });
  }

  async sweepable(pendingSince: Date) {
    return [...this.#rows.values()]
      .filter(
        (r) =>
          !FINAL_STATES.includes(r.status) ||
          (r.checkoutExpiresAt !== null && r.checkoutExpiresAt > pendingSince),
      )
      .map((r) => structuredClone(r));
  }

  async delete(organizationId: string) {
    return this.#rows.delete(organizationId);
  }
}
