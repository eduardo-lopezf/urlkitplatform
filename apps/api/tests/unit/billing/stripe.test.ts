/**
 * The Stripe provider (009/T013, contracts/stripe.md), against a local HTTP server that plays
 * Stripe: no network. Each call sends what the contract says, and nothing more (FR-061).
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../../../src/billing/provider.ts';
import { STRIPE_VERSION, createStripeProvider } from '../../../src/billing/stripe.ts';

const KEY = 'sk_test_secretodeprueba';
interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  form: URLSearchParams;
}
let server: Server;
let base = '';
const seen: Seen[] = [];
let reply: (req: Seen) => {
  status: number;
  body: unknown;
  delayMs?: number;
  raw?: string;
} = () => ({
  status: 200,
  body: {},
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://x');
      const entry: Seen = {
        method: req.method ?? '',
        path: url.pathname + url.search,
        headers: req.headers,
        form: new URLSearchParams(body),
      };
      seen.push(entry);
      const r = reply(entry);
      setTimeout(() => {
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(r.raw ?? JSON.stringify(r.body));
      }, r.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/v1`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  seen.length = 0;
  reply = () => ({ status: 200, body: {} });
});

const provider = (timeoutMs?: number) =>
  createStripeProvider({
    secretKey: KEY,
    priceId: 'price_123',
    baseUrl: base,
    ...(timeoutMs ? { timeoutMs } : {}),
  });

const SUB = {
  id: 'sub_1',
  customer: 'cus_1',
  status: 'past_due',
  cancel_at_period_end: true,
  metadata: { organization_id: 'org-1' },
  items: { data: [{ current_period_end: 1_798_000_000 }] },
  latest_invoice: { id: 'in_1', next_payment_attempt: 1_797_000_000 },
};

describe('Stripe provider (009)', () => {
  it('sends the key, the fixed version and an idempotency key when creating a customer', async () => {
    reply = () => ({ status: 200, body: { id: 'cus_9' } });
    expect(
      await provider().createCustomer({ email: 'a@example.com', organizationId: 'org-1' }, 'k1'),
    ).toEqual({ id: 'cus_9' });
    const [req] = seen;
    expect(req?.method).toBe('POST');
    expect(req?.path).toBe('/v1/customers');
    expect(req?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(req?.headers['stripe-version']).toBe(STRIPE_VERSION);
    expect(req?.headers['idempotency-key']).toBe('k1');
    expect(req?.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect([...(req?.form.keys() ?? [])].sort()).toEqual(['email', 'metadata[organization_id]']);
  });

  it('creates a Checkout session in subscription mode with tax and the price, and nothing else', async () => {
    reply = () => ({
      status: 200,
      body: {
        id: 'cs_1',
        url: 'https://checkout.stripe.com/c/pay/cs_1',
        expires_at: 1_797_100_000,
      },
    });
    const session = await provider().createCheckout(
      {
        customerId: 'cus_1',
        organizationId: 'org-1',
        successUrl: 'http://localhost:4321/es/account?billing=done',
        cancelUrl: 'http://localhost:4321/es/account?billing=cancelled',
        termsUrl: 'http://localhost:4321/es/terms',
        locale: 'es',
      },
      'k2',
    );
    expect(session).toEqual({
      id: 'cs_1',
      url: 'https://checkout.stripe.com/c/pay/cs_1',
      expiresAt: new Date(1_797_100_000_000),
    });
    const form = Object.fromEntries(seen[0]?.form ?? []);
    expect(form).toEqual({
      mode: 'subscription',
      customer: 'cus_1',
      'line_items[0][price]': 'price_123',
      'line_items[0][quantity]': '1',
      success_url: 'http://localhost:4321/es/account?billing=done',
      cancel_url: 'http://localhost:4321/es/account?billing=cancelled',
      locale: 'es',
      'automatic_tax[enabled]': 'true',
      'adaptive_pricing[enabled]': 'false',
      'customer_update[address]': 'auto',
      'customer_update[name]': 'auto',
      'tax_id_collection[enabled]': 'true',
      client_reference_id: 'org-1',
      'subscription_data[metadata][organization_id]': 'org-1',
      'consent_collection[terms_of_service]': 'required',
      'custom_text[terms_of_service_acceptance][message]':
        'Acepto las [condiciones del servicio](http://localhost:4321/es/terms) de URL Pocket Knife.',
    });
    expect(seen[0]?.headers['idempotency-key']).toBe('k2');
  });

  it('asks to accept the terms of service in the language of the session (009 FR-015, SC-009)', async () => {
    reply = () => ({
      status: 200,
      body: {
        id: 'cs_2',
        url: 'https://checkout.stripe.com/c/pay/cs_2',
        expires_at: 1_797_100_000,
      },
    });
    await provider().createCheckout(
      {
        customerId: 'cus_1',
        organizationId: 'org-1',
        successUrl: 'http://localhost:4321/en/account?billing=done',
        cancelUrl: 'http://localhost:4321/en/account?billing=cancelled',
        termsUrl: 'http://localhost:4321/en/terms',
        locale: 'en',
      },
      'k3',
    );
    const form = Object.fromEntries(seen[0]?.form ?? []);
    expect(form['consent_collection[terms_of_service]']).toBe('required');
    expect(form['custom_text[terms_of_service_acceptance][message]']).toBe(
      'I agree to the URL Pocket Knife [terms of service](http://localhost:4321/en/terms).',
    );
  });

  it('reuses a Checkout session only while it is open', async () => {
    reply = () => ({
      status: 200,
      body: { id: 'cs_1', status: 'open', url: 'https://checkout.stripe.com/c/pay/cs_1' },
    });
    expect(await provider().getCheckout('cs_1')).toEqual({
      url: 'https://checkout.stripe.com/c/pay/cs_1',
    });
    expect(seen[0]?.path).toBe('/v1/checkout/sessions/cs_1');
    reply = () => ({ status: 200, body: { id: 'cs_1', status: 'complete', url: null } });
    expect(await provider().getCheckout('cs_1')).toBeNull();
  });

  it('closes a Checkout session', async () => {
    reply = () => ({ status: 200, body: { id: 'cs_1', status: 'expired' } });
    await provider().expireCheckout('cs_1');
    expect(seen[0]).toMatchObject({ method: 'POST', path: '/v1/checkout/sessions/cs_1/expire' });
    expect([...(seen[0]?.form.keys() ?? [])]).toEqual([]);
  });

  it('creates a portal session with its return URL', async () => {
    reply = () => ({ status: 200, body: { url: 'https://billing.stripe.com/p/session/x' } });
    const portal = await provider().createPortal({
      customerId: 'cus_1',
      returnUrl: 'http://w/en/account',
      locale: 'en',
    });
    expect(portal).toEqual({ url: 'https://billing.stripe.com/p/session/x' });
    expect(seen[0]?.path).toBe('/v1/billing_portal/sessions');
    expect(Object.fromEntries(seen[0]?.form ?? [])).toEqual({
      customer: 'cus_1',
      return_url: 'http://w/en/account',
      locale: 'en',
    });
  });

  it('reads a subscription into our own type, with the period end of its item and the next retry', async () => {
    reply = () => ({ status: 200, body: SUB });
    expect(await provider().getSubscription('sub_1')).toEqual({
      id: 'sub_1',
      customerId: 'cus_1',
      status: 'past_due',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(1_798_000_000_000),
      nextRetryAt: new Date(1_797_000_000_000),
      organizationId: 'org-1',
    });
    expect(seen[0]?.method).toBe('GET');
    expect(seen[0]?.path).toBe('/v1/subscriptions/sub_1?expand%5B%5D=latest_invoice');
  });

  it('reads when an ended subscription ended, and whether it was for lack of payment', async () => {
    const ended = {
      ...SUB,
      status: 'canceled',
      cancel_at_period_end: false,
      ended_at: 1_796_500_000,
    };
    for (const [reason, status] of [
      ['payment_failed', 'unpaid'],
      ['cancellation_requested', 'canceled'],
    ] as const) {
      reply = () => ({ status: 200, body: { ...ended, cancellation_details: { reason } } });
      expect(await provider().getSubscription('sub_1'), reason).toMatchObject({
        status,
        currentPeriodEnd: new Date(1_796_500_000_000),
      });
    }
  });

  it('answers null for a subscription Stripe does not have', async () => {
    reply = () => ({
      status: 404,
      body: { error: { type: 'invalid_request_error', code: 'resource_missing' } },
    });
    expect(await provider().getSubscription('sub_x')).toBeNull();
  });

  it('finds the newest subscription of a customer in any state', async () => {
    reply = () => ({ status: 200, body: { data: [SUB] } });
    expect((await provider().latestSubscriptionOf('cus_1'))?.id).toBe('sub_1');
    expect(seen[0]?.path).toBe(
      '/v1/subscriptions?customer=cus_1&status=all&limit=1&expand%5B%5D=data.latest_invoice',
    );
    reply = () => ({ status: 200, body: { data: [] } });
    expect(await provider().latestSubscriptionOf('cus_1')).toBeNull();
  });

  it('cancels now with DELETE and at period end with an update', async () => {
    reply = () => ({ status: 200, body: SUB });
    await provider().cancelNow('sub_1');
    await provider().cancelAtPeriodEnd('sub_1');
    expect(seen.map((s) => [s.method, s.path])).toEqual([
      ['DELETE', '/v1/subscriptions/sub_1'],
      ['POST', '/v1/subscriptions/sub_1'],
    ]);
    expect(Object.fromEntries(seen[1]?.form ?? [])).toEqual({ cancel_at_period_end: 'true' });
  });

  it('reads the price amount, currency and interval, and whether it includes taxes', async () => {
    for (const [behavior, taxIncluded] of [
      ['inclusive', true],
      ['exclusive', false],
      ['unspecified', false],
    ] as const) {
      reply = () => ({
        status: 200,
        body: {
          id: 'price_123',
          unit_amount: 2900,
          currency: 'usd',
          recurring: { interval: 'month' },
          tax_behavior: behavior,
        },
      });
      expect(await provider().getPrice()).toEqual({
        amount: 2900,
        currency: 'usd',
        interval: 'month',
        taxIncluded,
      });
    }
    expect(seen[0]?.path).toBe('/v1/prices/price_123');
  });

  it('turns errors, timeouts and bad JSON into a ProviderError without the key', async () => {
    reply = () => ({
      status: 401,
      body: { error: { message: `Invalid API Key provided: ${KEY}` } },
    });
    const http = await provider()
      .getPrice()
      .catch((e: unknown) => e);
    expect(http).toBeInstanceOf(ProviderError);
    expect(http).toMatchObject({ kind: 'http', status: 401 });
    expect(String((http as Error).message)).not.toContain(KEY);

    reply = () => ({ status: 200, body: {}, raw: '<html>' });
    expect(
      await provider()
        .getPrice()
        .catch((e: unknown) => e),
    ).toMatchObject({ kind: 'invalid' });

    reply = () => ({ status: 200, body: {}, delayMs: 300 });
    expect(
      await provider(50)
        .getPrice()
        .catch((e: unknown) => e),
    ).toMatchObject({ kind: 'timeout' });
  });
});
