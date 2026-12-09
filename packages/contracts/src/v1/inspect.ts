import { MessageRefSchema, StopReasonSchema, UrlInputSchema, z } from './common.ts';

export const HopSchema = z
  .object({
    index: z.number().int(),
    url: z.string(),
    status: z.number().int().nullable(),
    type: z.enum(['permanent', 'temporary', 'meta-refresh', 'javascript', 'interstitial', 'final']),
    location: z.string().nullable().optional(),
    durationMs: z.number().int(),
    flags: z.array(z.enum(['https-downgrade', 'domain-change'])),
    error: MessageRefSchema.optional(),
    /** Cloaked-link rule of the catalog that decided the hop (001 FR-037a). */
    rule: z.string().optional(),
  })
  .openapi('Hop');

export const RedirectChainSchema = z
  .object({
    input: z.string(),
    hops: z.array(HopSchema).max(21),
    final: z.string().nullable(),
    stopReason: StopReasonSchema,
    totalMs: z.number().int(),
    /** Catalog the chain was resolved with (001 FR-037a, research R23). */
    catalogVersion: z.string().optional(),
  })
  .openapi('RedirectChain');

export const InspectRequest = z.object({ url: UrlInputSchema });
