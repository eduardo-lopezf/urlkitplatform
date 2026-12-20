/**
 * Paid plans (009, contracts/api-billing.md). Platform logic, outside the core (Principio IV). The
 * plan of an organization follows the **current** state of its subscription in the provider, read
 * when a signed event arrives, when the person comes back from paying and in an hourly sweep
 * (research R3, R5): an event's content is never applied, so repeated, reversed or lost events
 * cannot leave a stale plan. URLkit keeps no payment data (FR-060).
 */
import type { Account } from '../account/store.ts';
import type { KeyStore } from '../auth/key-store.ts';
import type { Logger } from '../privacy/logger.ts';
import { selfServiceFor } from '../quota/plans.ts';
import { ProviderError, type BillingProvider, type ProviderSubscription } from './provider.ts';
import { verifyStripeSignature } from './signature.ts';
import type { SubscriptionRecord, SubscriptionStatus, SubscriptionStore } from './store.ts';

/** The plan that can be bought in this part (spec, Clarifications). */
export const PAID_PLAN = 'organization';
/** The plan an organization goes back to (006, FR-011). */
export const FREE_PLAN = 'trial';

/** States that keep the paid plan (data-model.md «Plan de la organización»). */
const KEEPS: readonly SubscriptionStatus[] = ['active', 'trialing', 'past_due'];
/** States that end it. `none` and `incomplete` change nothing. */
const ENDS: readonly SubscriptionStatus[] = ['canceled', 'unpaid', 'incomplete_expired'];
/** Events that make the service read the subscription (contracts/stripe.md «Avisos aceptados»). */
const EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);
/** How long a price check holds before it is repeated (research R6). */
const PRICE_CHECK_MS = 10 * 60 * 1000;
/** How long after its Checkout expired an ended subscription is still swept: two sweeps. */
const PENDING_CHECKOUT_MS = 2 * 60 * 60 * 1000;
/** Concurrent Checkout requests of one organization within this window share one session. */
const CHECKOUT_WINDOW_MS = 10 * 60 * 1000;

type Lang = 'es' | 'en';

export interface BillingState {
  available: boolean;
  plan: string;
  offer?: { plan: string; monthlyPrice: number; currency: string };
  subscription?: {
    status: 'active' | 'past_due' | 'canceling' | 'incomplete';
    currentPeriodEnd?: string;
    nextRetryAt?: string;
  };
  endedAt?: string;
  endedReason?: 'payment-failed';
  organizationActive: boolean;
}

export type CheckoutOutcome =
  | { kind: 'checkout' | 'portal'; url: string }
  | { kind: 'organization-inactive' }
  | { kind: 'unavailable' };

export type EventOutcome =
  { kind: 'processed' } | { kind: 'ignored' } | { kind: 'invalid' } | { kind: 'unavailable' };

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function createBillingService({
  store,
  provider,
  keys,
  now,
  webOrigin,
  logger,
}: {
  store: SubscriptionStore;
  /** null: payments are off (research R7). */
  provider: BillingProvider | null;
  keys: Pick<KeyStore, 'findOrganization' | 'setPlan'>;
  now: () => number;
  webOrigin: string;
  logger: Logger;
}) {
  const offer = selfServiceFor(PAID_PLAN);
  let priceCheck: { ok: boolean; at: number } | undefined;
  /** Checkout requests in flight, per organization: two tabs share one (SC-006). */
  const inFlight = new Map<string, Promise<CheckoutOutcome>>();

  /** Payments are on when there is a provider and its price matches plans.json (research R6). */
  async function available(): Promise<boolean> {
    if (!provider || !offer) return false;
    if (priceCheck && now() - priceCheck.at < PRICE_CHECK_MS) return priceCheck.ok;
    try {
      const price = await provider.getPrice();
      const ok =
        price.amount === offer.monthlyPrice &&
        price.currency === offer.currency &&
        price.interval === 'month' &&
        price.taxIncluded;
      if (!ok) logger.warn('billing.price-mismatch', { code: 'billing.unavailable' });
      priceCheck = { ok, at: now() };
      return ok;
    } catch (error) {
      logger.warn('billing.unavailable', { code: kindOf(error) });
      return false;
    }
  }

  const iso = (d: Date | null) => (d ? d.toISOString() : undefined);

  function subscriptionView(row: SubscriptionRecord | null): BillingState['subscription'] {
    if (!row || row.status === 'none' || ENDS.includes(row.status)) return undefined;
    const status =
      row.status === 'past_due'
        ? 'past_due'
        : row.status === 'incomplete'
          ? 'incomplete'
          : row.cancelAtPeriodEnd
            ? 'canceling'
            : 'active';
    const end = iso(row.currentPeriodEnd);
    const retry = row.status === 'past_due' ? iso(row.nextRetryAt) : undefined;
    return {
      status,
      ...(end ? { currentPeriodEnd: end } : {}),
      ...(retry ? { nextRetryAt: retry } : {}),
    };
  }

  /** Applies a state read in the provider: the row, then the plan (data-model.md). */
  async function apply(row: SubscriptionRecord, sub: ProviderSubscription | null) {
    const status: SubscriptionStatus = sub
      ? sub.status
      : row.subscriptionId
        ? 'canceled' // the provider no longer has it
        : row.status;
    const next: SubscriptionRecord = {
      ...row,
      subscriptionId: sub?.id ?? row.subscriptionId,
      status,
      currentPeriodEnd: sub ? sub.currentPeriodEnd : row.currentPeriodEnd,
      cancelAtPeriodEnd: sub ? sub.cancelAtPeriodEnd : row.cancelAtPeriodEnd,
      nextRetryAt: sub ? sub.nextRetryAt : row.nextRetryAt,
      // Paid: what stays in these two is a Checkout opened after the subscription ended.
      ...(KEEPS.includes(status) ? { checkoutSessionId: null, checkoutExpiresAt: null } : {}),
      syncedAt: new Date(now()),
    };
    await store.upsert(next);
    const plan = KEEPS.includes(status) ? row.planId : ENDS.includes(status) ? FREE_PLAN : null;
    if (!plan) return;
    const org = await keys.findOrganization(row.organizationId);
    const from = org?.planId;
    if (org && from !== plan) {
      await keys.setPlan(row.organizationId, plan);
      logger.info('billing.plan-changed', { planFrom: from, planTo: plan, status });
    }
  }

  /**
   * The subscription that counts now. The known one while it keeps the plan; otherwise the customer's
   * newest, because whoever subscribes again gets a new one (T047, finding 1).
   */
  async function currentSubscription(from: BillingProvider, row: SubscriptionRecord) {
    if (row.subscriptionId && KEEPS.includes(row.status)) {
      const known = await from.getSubscription(row.subscriptionId);
      if (known && !ENDS.includes(known.status)) return known;
    }
    return from.latestSubscriptionOf(row.customerId);
  }

  /** Reads the subscription of an organization in the provider and applies it (research R3). */
  async function syncOrganization(organizationId: string): Promise<void> {
    if (!provider) return;
    const row = await store.get(organizationId);
    if (!row) return;
    await apply(row, await currentSubscription(provider, row));
  }

  async function startCheckout(account: Account, lang: Lang): Promise<CheckoutOutcome> {
    const org = await keys.findOrganization(account.organizationId);
    if (!org || org.status !== 'active') return { kind: 'organization-inactive' };
    if (!provider || !(await available())) return { kind: 'unavailable' };
    let row = await store.get(org.id);
    if (row?.checkoutSessionId) {
      const unexpired = row.checkoutExpiresAt && row.checkoutExpiresAt.getTime() > now();
      const open = unexpired ? await provider.getCheckout(row.checkoutSessionId) : null;
      if (open) return { kind: 'checkout', url: open.url };
      // No longer open: it may have been paid, and its event not arrived yet (FR-013).
      await syncOrganization(org.id);
      row = await store.get(org.id);
    }
    if (row && KEEPS.includes(row.status)) {
      const portal = await provider.createPortal({
        customerId: row.customerId,
        returnUrl: `${webOrigin}/${lang}/account`,
        locale: lang,
      });
      return { kind: 'portal', url: portal.url };
    }
    if (!row) {
      const customer = await provider.createCustomer(
        { email: account.email, organizationId: org.id },
        `customer-${org.id}`,
      );
      row = {
        organizationId: org.id,
        customerId: customer.id,
        subscriptionId: null,
        status: 'none',
        planId: PAID_PLAN,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        nextRetryAt: null,
        checkoutSessionId: null,
        checkoutExpiresAt: null,
        syncedAt: new Date(now()),
      };
      await store.upsert(row);
    }
    const session = await provider.createCheckout(
      {
        customerId: row.customerId,
        organizationId: org.id,
        successUrl: `${webOrigin}/${lang}/account?billing=done`,
        cancelUrl: `${webOrigin}/${lang}/account?billing=cancelled`,
        termsUrl: `${webOrigin}/${lang}/terms`,
        locale: lang,
      },
      // With what came before: the same key would get back a session already paid or closed.
      `checkout-${org.id}-${lang}-${Math.floor(now() / CHECKOUT_WINDOW_MS)}-${row.subscriptionId}-${row.checkoutSessionId}`,
    );
    await store.saveCheckout(org.id, session.id, session.expiresAt);
    return { kind: 'checkout', url: session.url };
  }

  return {
    available,
    syncOrganization,

    async state(account: Account): Promise<BillingState> {
      const org = await keys.findOrganization(account.organizationId);
      const row = await store.get(account.organizationId);
      const plan = org?.planId ?? FREE_PLAN;
      const subscription = subscriptionView(row);
      const on = await available();
      const ended =
        row && ENDS.includes(row.status) ? iso(row.currentPeriodEnd ?? row.syncedAt) : undefined;
      return {
        available: on,
        plan,
        ...(on && offer && plan !== PAID_PLAN && !subscription
          ? { offer: { plan: PAID_PLAN, ...offer } }
          : {}),
        ...(subscription ? { subscription } : {}),
        ...(ended ? { endedAt: ended } : {}),
        ...(row?.status === 'unpaid' ? { endedReason: 'payment-failed' as const } : {}),
        organizationActive: org?.status === 'active',
      };
    },

    async checkout(account: Account, lang: Lang): Promise<CheckoutOutcome> {
      const key = account.organizationId;
      const running = inFlight.get(key);
      if (running) return running;
      const started = startCheckout(account, lang)
        .catch((error: unknown) => {
          logger.warn('billing.unavailable', { code: kindOf(error) });
          return { kind: 'unavailable' } as const;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, started);
      return started;
    },

    async portal(account: Account, lang: Lang) {
      if (!provider || !(await available())) return { kind: 'unavailable' as const };
      const row = await store.get(account.organizationId);
      if (!row) return { kind: 'no-subscription' as const };
      try {
        const portal = await provider.createPortal({
          customerId: row.customerId,
          returnUrl: `${webOrigin}/${lang}/account`,
          locale: lang,
        });
        return { kind: 'ok' as const, url: portal.url };
      } catch (error) {
        logger.warn('billing.unavailable', { code: kindOf(error) });
        return { kind: 'unavailable' as const };
      }
    },

    /** A webhook: verify, find the organization, read its subscription (research R3, R4). */
    async handleEvent(
      rawBody: string,
      signature: string | undefined,
      secret: string,
    ): Promise<EventOutcome> {
      if (!verifyStripeSignature(rawBody, signature, secret, now())) return { kind: 'invalid' };
      let event: Json;
      try {
        event = JSON.parse(rawBody) as Json;
      } catch {
        return { kind: 'invalid' };
      }
      const type = String(event.type ?? '');
      if (!EVENTS.has(type)) return { kind: 'ignored' };
      const object: Json = event.data?.object ?? {};
      const customerId = typeof object.customer === 'string' ? object.customer : null;
      const row = customerId ? await store.byCustomer(customerId) : null;
      if (!row) {
        logger.info('billing.event-ignored', { eventType: type });
        return { kind: 'ignored' };
      }
      try {
        if (!provider) return { kind: 'unavailable' };
        await apply(row, await currentSubscription(provider, row));
        logger.info('billing.event-processed', { eventType: type, outcome: 'processed' });
        return { kind: 'processed' };
      } catch (error) {
        logger.warn('billing.event-failed', { eventType: type, code: kindOf(error) });
        return { kind: 'unavailable' };
      }
    },

    /**
     * Before an account is deleted (FR-024, research R9): cancels an active subscription at once and
     * deletes the row. It is read in the provider, since a payment's event may not have arrived, after
     * closing the open Checkout, so that it cannot be paid once there is no account.
     * Throws if the provider does not answer, so the account is not deleted.
     */
    async cancelForDeletion(organizationId: string): Promise<void> {
      const row = await store.get(organizationId);
      if (!row) return;
      const ended = ENDS.includes(row.status);
      if (provider && (!ended || row.checkoutSessionId)) {
        if (row.checkoutSessionId && (await provider.getCheckout(row.checkoutSessionId)))
          await provider.expireCheckout(row.checkoutSessionId);
        const sub = await currentSubscription(provider, row);
        if (sub && !ENDS.includes(sub.status)) await provider.cancelNow(sub.id);
      } else if (!provider && row.subscriptionId && !ended) {
        throw new ProviderError('network', 'payments are off');
      }
      await store.delete(organizationId);
    },

    /** When the operator deactivates an organization (FR-051): cancel at period end. */
    async cancelAtPeriodEnd(organizationId: string): Promise<boolean> {
      const row = await store.get(organizationId);
      if (!row?.subscriptionId || !KEEPS.includes(row.status)) return false;
      // Like a deletion: with payments off, nobody is left paying without being told.
      if (!provider) throw new ProviderError('network', 'payments are off');
      await provider.cancelAtPeriodEnd(row.subscriptionId);
      await apply(row, await provider.getSubscription(row.subscriptionId));
      return true;
    },

    /** The operator's view of an organization (FR-050): the state, without provider ids. */
    async statusOf(organizationId: string) {
      const row = await store.get(organizationId);
      if (!row || row.status === 'none') return null;
      return row.status === 'active' && row.cancelAtPeriodEnd ? 'canceling' : row.status;
    },

    /** Hourly sweep (research R5): not in a final state, or with a later Checkout pending. */
    async sweep() {
      let synced = 0;
      let failed = 0;
      for (const row of await store.sweepable(new Date(now() - PENDING_CHECKOUT_MS))) {
        if (!row.subscriptionId && row.status === 'none' && !row.checkoutSessionId) continue;
        try {
          await syncOrganization(row.organizationId);
          synced += 1;
        } catch {
          failed += 1;
        }
      }
      return { synced, failed };
    },
  };
}

function kindOf(error: unknown): string {
  return error instanceof ProviderError ? `provider.${error.kind}` : 'internal.error';
}

export type BillingService = ReturnType<typeof createBillingService>;
