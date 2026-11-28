/**
 * Billing (009, contracts/api-billing.md). The account operations read as validate, identify (a
 * session, never a key), limit, invoke the billing service, measure, respond. The webhook is public:
 * its only credential is the provider's signature, checked on the raw body before it is parsed
 * (research R4). No payment data passes through here: payment happens on the provider's pages.
 */
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  BillingSessionRequest,
  BillingStateSchema,
  CheckoutSchema,
  PortalSchema,
  ToolErrorSchema,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { createBillingService } from '../../billing/service.ts';
import { MemorySubscriptionStore } from '../../billing/store.ts';
import { accountAccess, body, subjectOf } from './account.ts';
import { identifyAnonymous, quotaExceeded } from './shared.ts';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const error = (description: string) => ({ description, content: json(ToolErrorSchema) });
const COMMON = {
  401: error('Sin sesión (auth.missing) o sesión no válida (auth.invalid)'),
  429: error('Límite de uso alcanzado (quota.exceeded)'),
  503: error('Pagos no disponibles (billing.unavailable) o almacén no disponible'),
};

const stateRoute = createRoute({
  method: 'get',
  path: '/account/billing',
  responses: { 200: { description: 'Estado', content: json(BillingStateSchema) }, ...COMMON },
});
const checkoutRoute = createRoute({
  method: 'post',
  path: '/account/billing/checkout',
  request: { body: { required: true, content: json(BillingSessionRequest) } },
  responses: {
    200: { description: 'Página del proveedor', content: json(CheckoutSchema) },
    400: error('request.invalid'),
    403: error('billing.organization-inactive'),
    ...COMMON,
  },
});
const portalRoute = createRoute({
  method: 'post',
  path: '/account/billing/portal',
  request: { body: { required: true, content: json(BillingSessionRequest) } },
  responses: {
    200: { description: 'Página de gestión', content: json(PortalSchema) },
    400: error('request.invalid'),
    404: error('billing.no-subscription'),
    ...COMMON,
  },
});
const syncRoute = createRoute({
  method: 'post',
  path: '/account/billing/sync',
  responses: { 200: { description: 'Estado', content: json(BillingStateSchema) }, ...COMMON },
});

/** The webhook's body limit (research R4); larger bodies never reach the signature check. */
export const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;

export function registerBilling(app: OpenAPIHono, deps: AppDeps): void {
  const { unavailable, limit, identifyAccount } = accountAccess(deps);
  // Without billing (no database), the account still sees its plan and that payments are off.
  const service =
    deps.billing?.service ??
    createBillingService({
      store: new MemorySubscriptionStore(),
      provider: null,
      keys: deps.keyStore,
      now: deps.now,
      webOrigin: deps.webOrigin,
      logger: deps.logger,
    });
  const billingUnavailable = (c: Context) => {
    c.header('Retry-After', '60');
    return c.json(body('billing.unavailable'), 503);
  };

  app.openapi(stateRoute, async (c) => {
    const w = await identifyAccount(c);
    if (!('account' in w)) return w;
    try {
      return c.json(await service.state(w.account), 200);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
  });

  app.openapi(checkoutRoute, async (c) => {
    const { lang } = c.req.valid('json'); // 1. validate
    const w = await identifyAccount(c); // 2. identify
    if (!('account' in w)) return w;
    const refused = await limit(c, subjectOf(w.account), 'billing'); // 3. limit
    if (refused) return refused;
    const outcome = await service.checkout(w.account, lang); // 4. invoke
    deps.logger.info('billing.checkout', { outcome: outcome.kind }); // 5. measure
    switch (outcome.kind) {
      case 'checkout':
      case 'portal':
        return c.json({ kind: outcome.kind, url: outcome.url }, 200); // 6. respond
      case 'organization-inactive':
        return c.json(body('billing.organization-inactive'), 403);
      case 'unavailable':
        return billingUnavailable(c);
    }
  });

  app.openapi(portalRoute, async (c) => {
    const { lang } = c.req.valid('json');
    const w = await identifyAccount(c);
    if (!('account' in w)) return w;
    const refused = await limit(c, subjectOf(w.account), 'billing');
    if (refused) return refused;
    const outcome = await service.portal(w.account, lang);
    deps.logger.info('billing.portal', { outcome: outcome.kind });
    if (outcome.kind === 'ok') return c.json({ url: outcome.url }, 200);
    if (outcome.kind === 'no-subscription') return c.json(body('billing.no-subscription'), 404);
    return billingUnavailable(c);
  });

  app.openapi(syncRoute, async (c) => {
    const w = await identifyAccount(c);
    if (!('account' in w)) return w;
    try {
      await service.syncOrganization(w.account.organizationId);
      return c.json(await service.state(w.account), 200);
    } catch {
      deps.logger.warn('billing.unavailable', { code: 'billing.unavailable' });
      return billingUnavailable(c);
    }
  });

  // A plain route: the signature is checked on the raw body, before any parsing (research R4).
  app.post('/billing/webhook', async (c) => {
    const subject = identifyAnonymous(c, deps);
    const decision = await deps.limiter.consume(subject, 'billing-webhook');
    if (!decision.allowed) return quotaExceeded(c, deps, 'account', decision, subject.type);
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_WEBHOOK_BODY_BYTES)
      return c.json(body('request.too-large'), 413);
    const secret = deps.billing?.webhookSecret ?? '';
    const outcome = await service.handleEvent(raw, c.req.header('stripe-signature'), secret);
    switch (outcome.kind) {
      case 'invalid':
        deps.logger.warn('billing.signature-invalid', { code: 'billing.signature-invalid' });
        return c.json(body('billing.signature-invalid'), 400);
      case 'unavailable':
        return billingUnavailable(c);
      default:
        return c.json({ received: true as const }, 200);
    }
  });
}
