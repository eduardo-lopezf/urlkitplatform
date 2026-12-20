/**
 * BillingProvider over Stripe's REST API (009, research R2, contracts/stripe.md). No SDK: six calls
 * with `fetch`, form-encoded bodies, the API version pinned in STRIPE_VERSION and an Idempotency-Key
 * on creations. Only the account e-mail and the organization id ever leave for Stripe (FR-061).
 * Errors become ProviderError, whose message never carries the key nor the body sent.
 */
import {
  ProviderError,
  type BillingProvider,
  type CheckoutRequest,
  type ProviderSubscription,
} from './provider.ts';

/** Pinned: a new Stripe API version is adopted on purpose, with its tests (research R2). */
export const STRIPE_VERSION = '2025-03-31.basil';

const STATES = new Set([
  'incomplete',
  'active',
  'trialing',
  'past_due',
  'canceled',
  'unpaid',
  'incomplete_expired',
]);

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The text of Checkout's terms checkbox, which replaces Stripe's own and carries the link (009
 * research R13). It is shown on Stripe's page, so it lives here, like the mails in their templates.
 */
const termsMessage = (locale: 'es' | 'en', url: string) =>
  locale === 'es'
    ? `Acepto las [condiciones del servicio](${url}) de URL Pocket Knife.`
    : `I agree to the URL Pocket Knife [terms of service](${url}).`;

const date = (seconds: unknown) => (typeof seconds === 'number' ? new Date(seconds * 1000) : null);

function subscriptionOf(s: Json): ProviderSubscription {
  // Since the 2025-03-31 API version the period lives on the subscription's item.
  const periodEnd = s.items?.data?.[0]?.current_period_end ?? s.current_period_end;
  // Canceled after the last retry failed: «unpaid» is how URLkit tells it from a cancellation (FR-031).
  const lost = s.status === 'canceled' && s.cancellation_details?.reason === 'payment_failed';
  const invoice = typeof s.latest_invoice === 'object' ? s.latest_invoice : null;
  return {
    id: String(s.id),
    customerId: typeof s.customer === 'string' ? s.customer : String(s.customer?.id ?? ''),
    status: lost ? 'unpaid' : STATES.has(s.status) ? s.status : 'incomplete',
    cancelAtPeriodEnd: s.cancel_at_period_end === true,
    currentPeriodEnd: date(s.ended_at ?? periodEnd),
    nextRetryAt: date(invoice?.next_payment_attempt),
    organizationId:
      typeof s.metadata?.organization_id === 'string' ? s.metadata.organization_id : null,
  };
}

export function createStripeProvider({
  secretKey,
  priceId,
  baseUrl = 'https://api.stripe.com/v1',
  timeoutMs = 10_000,
  fetch: doFetch = fetch,
}: {
  secretKey: string;
  priceId: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}): BillingProvider {
  async function call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    form?: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<Json | null> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${secretKey}`,
      'stripe-version': STRIPE_VERSION,
    };
    if (form) headers['content-type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(form ? { body: new URLSearchParams(form).toString() } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timeout = (error as Error).name === 'TimeoutError';
      throw new ProviderError(
        timeout ? 'timeout' : 'network',
        `stripe ${method} ${path.split('?')[0]}: ${timeout ? 'timeout' : 'network'}`,
      );
    }
    let body: Json;
    try {
      body = (await res.json()) as Json;
    } catch {
      throw new ProviderError('invalid', `stripe ${method}: invalid response`, res.status);
    }
    if (res.status === 404 && method === 'GET') return null;
    if (!res.ok)
      // Stripe's message can echo the key; only the type and code are kept.
      throw new ProviderError(
        'http',
        `stripe ${method}: ${res.status} ${body.error?.type ?? ''} ${body.error?.code ?? ''}`.trim(),
        res.status,
      );
    return body;
  }

  const required = (body: Json | null): Json => {
    if (!body) throw new ProviderError('invalid', 'stripe: empty response');
    return body;
  };

  return {
    async createCustomer({ email, organizationId }, idempotencyKey) {
      const body = required(
        await call(
          'POST',
          '/customers',
          { email, 'metadata[organization_id]': organizationId },
          idempotencyKey,
        ),
      );
      return { id: String(body.id) };
    },

    async createCheckout(input: CheckoutRequest, idempotencyKey) {
      const body = required(
        await call(
          'POST',
          '/checkout/sessions',
          {
            mode: 'subscription',
            customer: input.customerId,
            'line_items[0][price]': priceId,
            'line_items[0][quantity]': '1',
            success_url: input.successUrl,
            cancel_url: input.cancelUrl,
            locale: input.locale,
            'automatic_tax[enabled]': 'true',
            // 009 FR-002, research R6: Stripe would convert the price to the customer's currency and
            // add a fee, so they would pay something other than the price the web shows.
            'adaptive_pricing[enabled]': 'false',
            'customer_update[address]': 'auto',
            'customer_update[name]': 'auto',
            'tax_id_collection[enabled]': 'true',
            client_reference_id: input.organizationId,
            'subscription_data[metadata][organization_id]': input.organizationId,
            // 009 FR-015, research R13: Stripe asks to accept the terms and records it with the
            // payment; it needs the terms URL in the account's public details, or it refuses this.
            'consent_collection[terms_of_service]': 'required',
            'custom_text[terms_of_service_acceptance][message]': termsMessage(
              input.locale,
              input.termsUrl,
            ),
          },
          idempotencyKey,
        ),
      );
      return {
        id: String(body.id),
        url: String(body.url),
        expiresAt: date(body.expires_at) ?? new Date(Date.now() + 24 * 3600_000),
      };
    },

    async getCheckout(id) {
      const body = await call('GET', `/checkout/sessions/${encodeURIComponent(id)}`);
      return body?.status === 'open' && typeof body.url === 'string' ? { url: body.url } : null;
    },

    async expireCheckout(id) {
      await call('POST', `/checkout/sessions/${encodeURIComponent(id)}/expire`);
    },

    async createPortal({ customerId, returnUrl, locale }) {
      const body = required(
        await call('POST', '/billing_portal/sessions', {
          customer: customerId,
          return_url: returnUrl,
          locale,
        }),
      );
      return { url: String(body.url) };
    },

    async getSubscription(id) {
      const body = await call(
        'GET',
        `/subscriptions/${encodeURIComponent(id)}?${new URLSearchParams({ 'expand[]': 'latest_invoice' })}`,
      );
      return body ? subscriptionOf(body) : null;
    },

    async latestSubscriptionOf(customerId) {
      const query = new URLSearchParams({
        customer: customerId,
        status: 'all',
        limit: '1',
        'expand[]': 'data.latest_invoice',
      });
      const body = await call('GET', `/subscriptions?${query}`);
      const first = body?.data?.[0];
      return first ? subscriptionOf(first) : null;
    },

    async cancelNow(id) {
      await call('DELETE', `/subscriptions/${encodeURIComponent(id)}`);
    },

    async cancelAtPeriodEnd(id) {
      await call('POST', `/subscriptions/${encodeURIComponent(id)}`, {
        cancel_at_period_end: 'true',
      });
    },

    async getPrice() {
      const body = required(await call('GET', `/prices/${encodeURIComponent(priceId)}`));
      return {
        amount: Number(body.unit_amount),
        currency: String(body.currency),
        interval: typeof body.recurring?.interval === 'string' ? body.recurring.interval : null,
        taxIncluded: body.tax_behavior === 'inclusive',
      };
    },
  };
}
