/**
 * Smart Check (011, contracts/api-check.md, data-model.md «Resultado»). No field is a verdict: no
 * value of `level` means «safe» (FR-036).
 */
import {
  CatalogVersionSchema,
  MessageRefSchema,
  StopReasonSchema,
  ToolIdSchema,
  UrlInputSchema,
  z,
} from './common.ts';
import { ReputationCheckSchema } from './reputation.ts';

export const CheckRequest = z.object({
  url: UrlInputSchema,
  follow: z.boolean().optional().default(false).openapi({
    description:
      'true pide la fase 2: seguir el enlace desde el servidor y consultar las listas de reputación. Cuenta en el grupo check.',
  }),
});

export const CheckConditionSchema = z
  .strictObject({
    id: z.string(),
    effect: z.enum(['red', 'yellow', 'incomplete', 'info']),
    item: z.string(),
    tool: z.union([ToolIdSchema, z.null()]),
    where: z.enum(['link', 'destination']),
    reason: MessageRefSchema,
  })
  .openapi('CheckCondition');

export const CheckItemSchema = z
  .strictObject({
    id: z.enum([
      'real-domain',
      'deception',
      'tracking',
      'hidden-destination',
      'destination',
      'encryption',
      'reputation',
    ]),
    state: z.enum(['ok', 'warn', 'problem', 'not-checked']),
    message: MessageRefSchema,
  })
  .openapi('CheckItem');

export const SmartCheckSchema = z
  .strictObject({
    input: z.string(),
    phase: z.enum(['local', 'full']),
    level: z.enum(['red', 'yellow', 'pending', 'incomplete', 'no-signals']).openapi({
      description:
        'pending solo con phase local; incomplete y no-signals solo con full. Ningún valor significa «seguro».',
    }),
    reasons: z.array(CheckConditionSchema),
    info: z.array(CheckConditionSchema),
    items: z.array(CheckItemSchema),
    realDomain: z.string().nullable(),
    apparentDomain: z.string().nullable(),
    tracking: z
      .strictObject({
        removed: z.number().int(),
        platforms: z.array(z.string()),
        cleaned: z.string(),
      })
      .nullable(),
    wrapped: z
      .strictObject({
        destination: z.string(),
        domain: z.string().nullable(),
        platform: z.string(),
      })
      .nullable(),
    destination: z
      .strictObject({
        final: z.string().nullable(),
        finalDomain: z.string().nullable(),
        last: z.string(),
        lastDomain: z.string().nullable(),
        cleaned: z.string().nullable(),
        hops: z.number().int(),
        stopReason: StopReasonSchema,
        // 1.20.0 (016): the chain's distinct domains; it never changes the level.
        domains: z.number().int().min(1),
        // 1.22.0 (017): only when the chain ends in `form-submit`; null if the form is unknown.
        formAction: z.string().nullable().optional(),
        formDomain: z.string().nullable().optional(),
      })
      .nullable(),
    // A union, not .nullable(): on a $ref the generator writes an allOf that rejects null.
    reputation: z.union([ReputationCheckSchema, z.null()]),
    recommendations: z.array(z.strictObject({ tool: ToolIdSchema, reason: MessageRefSchema })),
    advice: z.array(MessageRefSchema),
    disclaimer: z.union([MessageRefSchema, z.null()]),
    catalogVersion: CatalogVersionSchema,
  })
  .openapi('SmartCheck', {
    description: 'Sin campo de veredicto distinto de level (FR-036).',
  });
