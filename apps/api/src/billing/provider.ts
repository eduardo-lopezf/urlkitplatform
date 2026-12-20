/**
 * The payment provider, as URLkit sees it (009, contracts/stripe.md «Llamadas»): exactly the calls it
 * makes, in its own types. `createStripeProvider` (stripe.ts) talks to Stripe; `MemoryBillingProvider`
 * plays it in tests, with states, failures and idempotency under the test's control.
 */
import type { SubscriptionStatus } from './store.ts';

/** A subscription as the provider has it now. */
export interface ProviderSubscription {
  id: string;
  customerId: string;
  status: Exclude<SubscriptionStatus, 'none'>;
  cancelAtPeriodEnd: boolean;
  /** Once it has ended, when it did: not always the end of a period. */
  currentPeriodEnd: Date | null;
  nextRetryAt: Date | null;
  /** From the subscription's metadata, set at Checkout. */
  organizationId: string | null;
}

export interface ProviderPrice {
  /** Minor units. */
  amount: number;
  currency: string;
  /** `month` for a monthly price; null if it is not recurring. */
  interval: string | null;
  /** The amount is what the customer pays: taxes come out of it, never on top (FR-002). */
  taxIncluded: boolean;
}

export interface CheckoutRequest {
  customerId: string;
  organizationId: string;
  successUrl: string;
  cancelUrl: string;
  /** The web page of the terms of service, in the session's language (009 FR-015). */
  termsUrl: string;
  locale: 'es' | 'en';
}

/** A call to the provider that failed: never carries the secret key nor a request body. */
export class ProviderError extends Error {
  readonly kind: 'http' | 'timeout' | 'invalid' | 'network';
  readonly status: number | undefined;
  constructor(kind: ProviderError['kind'], message: string, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.status = status;
  }
}

export interface BillingProvider {
  createCustomer(
    input: { email: string; organizationId: string },
    idempotencyKey: string,
  ): Promise<{ id: string }>;
  createCheckout(
    input: CheckoutRequest,
    idempotencyKey: string,
  ): Promise<{ id: string; url: string; expiresAt: Date }>;
  /** An open Checkout session's URL, to reuse it (SC-006); null if it is no longer open. */
  getCheckout(id: string): Promise<{ url: string } | null>;
  /** Closes an open Checkout session, so it can no longer be paid. */
  expireCheckout(id: string): Promise<void>;
  createPortal(input: {
    customerId: string;
    returnUrl: string;
    locale: 'es' | 'en';
  }): Promise<{ url: string }>;
  getSubscription(id: string): Promise<ProviderSubscription | null>;
  /** The newest subscription of a customer, in any state; null if it has none. */
  latestSubscriptionOf(customerId: string): Promise<ProviderSubscription | null>;
  cancelNow(id: string): Promise<void>;
  cancelAtPeriodEnd(id: string): Promise<void>;
  /** The price of the self-service plan (research R6). */
  getPrice(): Promise<ProviderPrice>;
}

type Operation = keyof BillingProvider;

/** Shared by every instance, so ids stay unique in a database shared by several tests. */
let sequence = 0;

/** The provider in memory, for tests. */
export class MemoryBillingProvider implements BillingProvider {
  readonly calls: Array<{ op: Operation; input?: unknown }> = [];
  readonly customers = new Map<string, { email: string; organizationId: string }>();
  readonly subscriptions = new Map<string, ProviderSubscription>();
  readonly sessions = new Map<
    string,
    { customerId: string; organizationId: string; url: string; open: boolean }
  >();
  price: ProviderPrice = { amount: 2900, currency: 'usd', interval: 'month', taxIncluded: true };
  /** Operations that throw a ProviderError until removed. */
  readonly failing = new Set<Operation>();
  readonly #idempotent = new Map<string, unknown>();
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  #call(op: Operation, input?: unknown) {
    this.calls.push({ op, ...(input === undefined ? {} : { input }) });
    if (this.failing.has(op)) throw new ProviderError('network', `${op} failed`);
  }

  #once<T>(key: string, make: () => T): T {
    if (!this.#idempotent.has(key)) this.#idempotent.set(key, make());
    return this.#idempotent.get(key) as T;
  }

  async createCustomer(input: { email: string; organizationId: string }, key: string) {
    this.#call('createCustomer', input);
    return this.#once(`customer:${key}`, () => {
      const id = `cus_${++sequence}`;
      this.customers.set(id, input);
      return { id };
    });
  }

  async createCheckout(input: CheckoutRequest, key: string) {
    this.#call('createCheckout', input);
    return this.#once(`checkout:${key}`, () => {
      const id = `cs_test_${++sequence}`;
      const url = `https://checkout.stripe.test/c/pay/${id}`;
      this.sessions.set(id, {
        customerId: input.customerId,
        organizationId: input.organizationId,
        url,
        open: true,
      });
      return { id, url, expiresAt: new Date(this.#now() + 24 * 3600_000) };
    });
  }

  async getCheckout(id: string) {
    this.#call('getCheckout', id);
    const session = this.sessions.get(id);
    return session?.open ? { url: session.url } : null;
  }

  async expireCheckout(id: string) {
    this.#call('expireCheckout', id);
    const session = this.sessions.get(id);
    if (!session?.open) throw new ProviderError('http', 'session not open', 400);
    session.open = false;
  }

  async createPortal(input: { customerId: string; returnUrl: string; locale: 'es' | 'en' }) {
    this.#call('createPortal', input);
    return { url: `https://billing.stripe.test/p/session/${input.customerId}` };
  }

  async getSubscription(id: string) {
    this.#call('getSubscription', id);
    const sub = this.subscriptions.get(id);
    return sub ? structuredClone(sub) : null;
  }

  async latestSubscriptionOf(customerId: string) {
    this.#call('latestSubscriptionOf', customerId);
    const all = [...this.subscriptions.values()].filter((s) => s.customerId === customerId);
    const latest = all.at(-1);
    return latest ? structuredClone(latest) : null;
  }

  async cancelNow(id: string) {
    this.#call('cancelNow', id);
    this.setSubscription(id, { status: 'canceled', cancelAtPeriodEnd: false });
  }

  async cancelAtPeriodEnd(id: string) {
    this.#call('cancelAtPeriodEnd', id);
    this.setSubscription(id, { cancelAtPeriodEnd: true });
  }

  async getPrice() {
    this.#call('getPrice');
    return { ...this.price };
  }

  /** Test helper: the person pays in Checkout; returns the new subscription's id. */
  completeCheckout(sessionId: string, status: ProviderSubscription['status'] = 'active'): string {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`unknown session ${sessionId}`);
    session.open = false;
    const id = `sub_${++sequence}`;
    this.subscriptions.set(id, {
      id,
      customerId: session.customerId,
      status,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: new Date(this.#now() + 30 * 24 * 3600_000),
      nextRetryAt: null,
      organizationId: session.organizationId,
    });
    return id;
  }

  /** Test helper: changes a subscription as Stripe would. */
  setSubscription(id: string, patch: Partial<ProviderSubscription>) {
    const sub = this.subscriptions.get(id);
    if (!sub) throw new Error(`unknown subscription ${id}`);
    this.subscriptions.set(id, { ...sub, ...patch });
  }
}
