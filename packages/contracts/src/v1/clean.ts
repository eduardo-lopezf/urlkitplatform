import { CatalogVersionSchema, MessageRefSchema, UrlInputSchema, z } from './common.ts';

export const RemovedItemSchema = z
  .object({
    kind: z.enum(['param', 'wrapper', 'path']),
    name: z.string(),
    value: z.string().optional(),
    location: z.enum(['query', 'fragment']).optional().openapi({
      description:
        'Only on `kind: param`: where the removed param was. `fragment` when it was in a query-shaped fragment (018 FR-001). Absent on `wrapper` and `path`, and in responses older than 1.23.0.',
    }),
    ruleId: z.string(),
    platform: z.string().optional(),
    reason: MessageRefSchema,
  })
  .openapi('RemovedItem');

export const CleanResultSchema = z
  .object({
    catalogVersion: CatalogVersionSchema,
    input: z.string(),
    output: z.string(),
    mode: z.enum(['safe', 'max']),
    changed: z.boolean(),
    removed: z.array(RemovedItemSchema),
    unwrapped: z.array(z.string()),
    maxPreview: z
      .object({ output: z.string(), extra: z.array(RemovedItemSchema) })
      .nullable()
      .optional(),
    notice: MessageRefSchema.optional().openapi({
      description:
        'Present when a cloaked-link rule of the catalog matches the URL left after unwrapping (FR-015a): its destination is hidden and only following it (Redirect Inspector) reveals it. `output` is unchanged.',
    }),
  })
  .openapi('CleanResult');

export const CleanRequest = z.object({
  url: UrlInputSchema,
  mode: z.enum(['safe', 'max']).optional().default('safe'),
  keep: z.array(z.string()).optional().default([]),
});
