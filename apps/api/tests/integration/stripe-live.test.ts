/**
 * The Stripe provider against Stripe's **test mode** (009/T042, contracts/stripe.md). Runs only with
 * STRIPE_TEST_SECRET_KEY and STRIPE_TEST_PRICE (a monthly test price), and is skipped otherwise,
 * **also in CI**. It is the one exception to tests/requires.ts: CI has no Stripe account, and making
 * one is the decision of the person responsible, not of the pipeline. Every other billing test runs
 * everywhere, against MemoryBillingProvider or a local server that plays Stripe.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createStripeProvider } from '../../src/billing/stripe.ts';

const KEY = process.env.STRIPE_TEST_SECRET_KEY ?? '';
const PRICE = process.env.STRIPE_TEST_PRICE ?? '';

describe.skipIf(!KEY.startsWith('sk_test_') || !PRICE)('Stripe test mode (009, optional)', () => {
  it('creates a customer, a Checkout session and a portal session, and reads the price', async () => {
    const stripe = createStripeProvider({ secretKey: KEY, priceId: PRICE });
    const org = randomUUID();
    const price = await stripe.getPrice();
    expect(price).toMatchObject({ interval: 'month', taxIncluded: true });
    expect(price.amount).toBeGreaterThan(0);

    const customer = await stripe.createCustomer(
      { email: `prueba+${org.slice(0, 8)}@example.com`, organizationId: org },
      `test-customer-${org}`,
    );
    expect(customer.id).toMatch(/^cus_/);

    const session = await stripe.createCheckout(
      {
        customerId: customer.id,
        organizationId: org,
        successUrl: 'http://localhost:4321/es/account?billing=done',
        cancelUrl: 'http://localhost:4321/es/account?billing=cancelled',
        // The test account needs a terms URL in its public details, or Stripe refuses the
        // terms checkbox (009 research R13).
        termsUrl: 'http://localhost:4321/es/terms',
        locale: 'es',
      },
      `test-checkout-${org}`,
    );
    expect(session.url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(await stripe.getCheckout(session.id)).toEqual({ url: session.url });
    expect(await stripe.latestSubscriptionOf(customer.id)).toBeNull();

    // Needs the Customer Portal configured in test mode (contracts/stripe.md).
    const portal = await stripe.createPortal({
      customerId: customer.id,
      returnUrl: 'http://localhost:4321/es/account',
      locale: 'es',
    });
    expect(portal.url).toMatch(/^https:\/\/billing\.stripe\.com\//);

    // Leaves nothing behind in the test account.
    await fetch(`https://api.stripe.com/v1/customers/${customer.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${KEY}` },
    });
  });
});
