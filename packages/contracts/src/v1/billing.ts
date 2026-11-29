/**
 * Paid plans (009, contracts/api-billing.md). The account's billing operations take the account
 * session (`accountSession`), never an API key. Payment itself happens on Stripe's own pages: these
 * schemas carry no payment, tax or invoice data.
 */
import { z } from './common.ts';

const Iso = z.iso.datetime();

export const BillingStateSchema = z
  .object({
    available: z.boolean().openapi({
      description: 'false si los pagos no están configurados o el precio no coincide.',
    }),
    plan: z.string().openapi({ description: 'El plan vigente de la organización.' }),
    offer: z
      .object({
        plan: z.string(),
        monthlyPrice: z.number().int().openapi({ description: 'En céntimos, sin impuestos.' }),
        currency: z.string(),
      })
      .optional()
      .openapi({ description: 'El plan de pago que puede contratar, si no lo tiene ya.' }),
    subscription: z
      .object({
        status: z.enum(['active', 'past_due', 'canceling', 'incomplete']),
        currentPeriodEnd: Iso.optional(),
        nextRetryAt: Iso.optional(),
      })
      .optional(),
    endedAt: Iso.optional().openapi({
      description:
        'Si la organización tuvo una suscripción que terminó (cancelada o sin cobrar), cuándo: la cuenta explica que volvió al plan de prueba sin perder nada.',
    }),
    endedReason: z.enum(['payment-failed']).optional().openapi({
      description:
        'Por qué terminó, si fue porque el cobro falló y el proveedor la dio por perdida. Sin este campo, se canceló.',
    }),
    organizationActive: z.boolean(),
  })
  .openapi('BillingState');

export const BillingSessionRequest = z
  .object({ lang: z.enum(['es', 'en']) })
  .openapi('BillingSessionRequest');

export const CheckoutSchema = z
  .object({
    kind: z.enum(['checkout', 'portal']).openapi({
      description:
        '`portal` si la organización ya tiene una suscripción: nunca se cobra dos veces.',
    }),
    url: z.url(),
  })
  .openapi('Checkout');

export const PortalSchema = z.object({ url: z.url() }).openapi('Portal');

export const WebhookReceivedSchema = z
  .object({ received: z.literal(true) })
  .openapi('WebhookReceived');
