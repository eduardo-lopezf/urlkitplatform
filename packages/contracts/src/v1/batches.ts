/**
 * Batch analysis (005, contracts/api-batches.md). A batch applies one tool to a list of items; each
 * item is the tool's request body without its common options, and its result is exactly the 200
 * response (or the error) of that tool's endpoint.
 */
import { CleanRequest, CleanResultSchema } from './clean.ts';
import { ToolErrorSchema, StorableToolIdSchema, z } from './common.ts';
import { DiffRequest, UrlComparisonSchema } from './diff.ts';
import { DnsLookupSchema, DnsRequest } from './dns.ts';
import { ExplainRequest, ExplanationSchema } from './explain.ts';
import { HeadersAnalysisSchema, HeadersRequest } from './headers.ts';
import { InspectRequest, RedirectChainSchema } from './inspect.ts';
import { MetadataRequest, PageMetadataSchema } from './metadata.ts';
import { ParseRequest, ParsedUrlSchema } from './parse.ts';
import { SecurityRequest, SecurityReviewSchema } from './security.ts';
import { ReputationCheckSchema, ReputationRequest } from './reputation.ts';
import { TlsAnalysisSchema, TlsRequest } from './tls.ts';

/** Request schema of each tool's endpoint: the same validation applies to every batch item. */
export const TOOL_REQUESTS = {
  clean: CleanRequest,
  parse: ParseRequest,
  inspect: InspectRequest,
  diff: DiffRequest,
  explain: ExplainRequest,
  headers: HeadersRequest,
  metadata: MetadataRequest,
  tls: TlsRequest,
  dns: DnsRequest,
  security: SecurityRequest,
  reputation: ReputationRequest,
} as const;

/**
 * The 200 response schema of each tool's endpoint (007, research R1): what a batch item's result
 * and a saved history entry's result must be.
 */
export const TOOL_RESULTS = {
  clean: CleanResultSchema,
  parse: ParsedUrlSchema,
  inspect: RedirectChainSchema,
  diff: UrlComparisonSchema,
  explain: ExplanationSchema,
  headers: HeadersAnalysisSchema,
  metadata: PageMetadataSchema,
  tls: TlsAnalysisSchema,
  dns: DnsLookupSchema,
  security: SecurityReviewSchema,
  reputation: ReputationCheckSchema,
} as const satisfies Record<keyof typeof TOOL_REQUESTS, unknown>;

/** Fields of each request that belong to one item; the rest are the batch's common `options`. */
export const ITEM_FIELDS = {
  clean: ['url'],
  parse: ['url'],
  inspect: ['url'],
  diff: ['a', 'b'],
  explain: ['url'],
  headers: ['url'],
  metadata: ['url'],
  tls: ['target'],
  dns: ['target'],
  security: ['url'],
  reputation: ['url'],
} as const satisfies Record<keyof typeof TOOL_REQUESTS, readonly string[]>;

export const BatchCreateRequest = z
  .object({
    tool: StorableToolIdSchema,
    options: z.record(z.string(), z.unknown()).optional().openapi({
      description:
        'Campos de la herramienta que no son de cada entrada, comunes a todo el lote: `mode` y `keep` en clean, `options` en diff, `scope` en dns. Se validan con el esquema de petición de la herramienta.',
    }),
    items: z.array(z.record(z.string(), z.unknown())).min(1).openapi({
      description:
        'De 1 al máximo de entradas por lote del plan. Cada elemento lleva los campos propios de la entrada: `url`; `a` y `b` en diff; `target` en tls y dns. La entrada efectiva es `{ ...options, ...item }` y se valida con el esquema del endpoint de la herramienta; si no lo cumple, esa entrada termina con `request.invalid` y el lote sigue.',
    }),
  })
  .openapi('BatchCreateRequest');

export const BatchStatusSchema = z
  .enum(['queued', 'running', 'completed', 'cancelled'])
  .openapi('BatchStatus');

export const BatchSchema = z
  .object({
    id: z.uuid(),
    tool: StorableToolIdSchema,
    status: BatchStatusSchema,
    counts: z.object({
      total: z.number().int(),
      done: z.number().int(),
      error: z.number().int(),
      pending: z.number().int(),
    }),
    createdAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().optional(),
    expiresAt: z.iso.datetime().openapi({
      description:
        'Cuándo se borrará solo el lote con sus entradas y resultados. Al crearlo, 48 horas después como mucho; al terminar o cancelarse, 24 horas después. Solo puede adelantarse.',
    }),
  })
  .openapi('Batch');

export const BatchListSchema = z
  .object({ batches: z.array(BatchSchema), nextCursor: z.string().optional() })
  .openapi('BatchList');

/** The 200 response of any tool's endpoint. */
export const ToolResultSchema = z
  .union([
    CleanResultSchema,
    ParsedUrlSchema,
    RedirectChainSchema,
    UrlComparisonSchema,
    ExplanationSchema,
    HeadersAnalysisSchema,
    PageMetadataSchema,
    TlsAnalysisSchema,
    DnsLookupSchema,
    SecurityReviewSchema,
  ])
  .openapi('ToolResult', {
    description: 'Exactamente la respuesta 200 del endpoint de la herramienta del lote.',
  });

export const BatchItemSchema = z
  .object({
    position: z.number().int().min(0),
    status: z.enum(['done', 'error', 'pending', 'skipped']).openapi({
      description:
        '`pending`: todavía no terminada. `skipped`: el lote se canceló antes de analizarla.',
    }),
    result: ToolResultSchema.optional(),
    error: ToolErrorSchema.optional(),
  })
  .openapi('BatchItem');

export const BatchResultsSchema = z
  .object({
    batch: BatchSchema,
    items: z.array(BatchItemSchema),
    nextCursor: z.number().int().min(0).optional(),
  })
  .openapi('BatchResults');

/** Any id that is not a batch of the organization is a 404, never a 400 (FR-025). */
export const BatchIdParamSchema = z.object({ id: z.string().min(1).max(64) });

export const BatchListQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const BatchResultsQuerySchema = z.object({
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  lang: z.enum(['es', 'en']).optional(),
});
