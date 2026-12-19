import { MessageRefSchema, StopReasonSchema, UrlInputSchema, z } from './common.ts';

export const HopSchema = z
  .object({
    index: z.number().int(),
    url: z.string(),
    status: z.number().int().nullable(),
    type: z.enum([
      'permanent',
      'temporary',
      'meta-refresh',
      'refresh-header',
      'javascript',
      'interstitial',
      // 1.22.0 (017): a form the page submits on load, reported and never submitted.
      'form-submit',
      'final',
    ]),
    location: z.string().nullable().optional(),
    durationMs: z.number().int(),
    flags: z.array(z.enum(['https-downgrade', 'domain-change'])),
    error: MessageRefSchema.optional(),
    /** Catalog rule that decided the hop: a cloaked link (001 FR-037a) or a challenge (013). */
    rule: z.string().optional(),
    /** 1.22.0 (017): only on a `form-submit` hop whose form is known. */
    method: z.enum(['GET', 'POST']).optional(),
  })
  .openapi('Hop');

export const RedirectChainSchema = z
  .object({
    input: z.string(),
    hops: z.array(HopSchema).max(21),
    final: z.string().nullable(),
    stopReason: StopReasonSchema,
    totalMs: z.number().int(),
    /** 1.20.0 (016): distinct registrable domains of the hops, the host when there is none. */
    domains: z.number().int().min(1),
    /** Catalog the chain was resolved with (001 FR-037a, research R23). */
    catalogVersion: z.string().optional(),
  })
  .openapi('RedirectChain');

export const InspectRequest = z.object({ url: UrlInputSchema });
