/**
 * POST /v1/reputation (010/T008), as in specs/010-url-reputation/contracts/api-reputation.md and the
 * core's ReputationCheck. There is no verdict field: not being listed never means «safe» (FR-004).
 */
import {
  CatalogVersionSchema,
  MessageRefSchema,
  StopReasonSchema,
  UrlInputSchema,
  z,
} from './common.ts';
import { FindingSchema } from './security.ts';

const CATEGORIES = ['phishing', 'malware', 'scam', 'unwanted', 'other'] as const;

export const ReputationCategorySchema = z.enum(CATEGORIES).openapi('ReputationCategory', {
  description:
    'Categoría propia de URL Pocket Knife. La de la lista va en originalCategory. Se añaden categorías en versiones menores: los clientes MUST aceptar valores que no conozcan.',
});

const hit = {
  category: ReputationCategorySchema,
  originalCategory: z.string(),
};

export const HopSourceStateSchema = z
  .union([
    z.strictObject({ sourceId: z.string(), state: z.literal('not-listed') }),
    z.strictObject({ sourceId: z.string(), state: z.literal('not-consulted') }),
    z.strictObject({
      sourceId: z.string(),
      state: z.literal('not-applicable'),
      reason: MessageRefSchema,
    }),
    z.strictObject({
      sourceId: z.string(),
      state: z.literal('listed'),
      match: z.literal('url'),
      ...hit,
    }),
    z.strictObject({
      sourceId: z.string(),
      state: z.literal('listed'),
      match: z.literal('domain'),
      matchedDomain: z.string(),
      ...hit,
    }),
  ])
  .openapi('HopSourceState', {
    description:
      'Lo que dice una lista de un salto. not-consulted nunca equivale a not-listed (FR-003): el motivo está en scope.notConsulted.',
  });

export const HopReputationSchema = z
  .strictObject({ url: z.string(), sources: z.array(HopSourceStateSchema) })
  .openapi('HopReputation');

export const ReputationSourceStateSchema = z
  .strictObject({
    sourceId: z.string(),
    name: z.string(),
    homepage: z.string(),
    license: z.string(),
    removal: z.string().nullable().openapi({ description: 'Dónde pedir la retirada (FR-052)' }),
    state: z.enum(['loaded', 'not-loaded']),
    dataAsOf: z
      .string()
      .nullable()
      .openapi({ description: 'Last-Modified de los datos (ISO 8601)' }),
    version: z.string().nullable(),
    stale: z.boolean(),
  })
  .openapi('ReputationSourceState');

export const ReputationCheckSchema = z
  .strictObject({
    input: z.string(),
    finalUrl: z.string().nullable(),
    chain: z.strictObject({
      state: z.enum(['complete', 'incomplete']),
      stopReason: StopReasonSchema,
      reason: MessageRefSchema.optional(),
    }),
    hops: z.array(HopReputationSchema).openapi({
      description:
        'En orden; el primero es la entrada, salvo en un enlace encubierto que el catálogo resuelve (001 FR-037a): entonces es la URL que el servidor pidió de verdad, p. ej. con el fragmento pasado a la ruta, y la entrada literal sigue en `input`. Un destino bloqueado por la protección SSRF no tiene salto: el bloqueo está en chain.reason.',
    }),
    sources: z.array(ReputationSourceStateSchema),
    // A union, not .nullable(): on a $ref the generator writes an allOf that rejects null.
    summary: z.union([MessageRefSchema, z.null()]).openapi({
      description:
        'reputation.not-listed si se consultó al menos una lista y ningún salto aparece en ellas; si no, null. Su texto dice siempre que no estar en las listas no garantiza que el enlace sea seguro.',
    }),
    findings: z.array(FindingSchema),
    scope: z.strictObject({
      consulted: z.array(z.string()),
      notConsulted: z.array(z.strictObject({ sourceId: z.string(), reason: MessageRefSchema })),
    }),
    catalogVersion: CatalogVersionSchema,
    observedAt: z.string(),
  })
  .openapi('ReputationCheck', {
    description: 'Sin campo de nota, puntuación ni veredicto (FR-004).',
  });

export const ReputationRequest = z.object({ url: UrlInputSchema });
