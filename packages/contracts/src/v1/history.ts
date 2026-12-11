/**
 * Personal history (007, contracts/api-history.md). Part of the web's own API: it takes the account
 * session (`accountSession`), never an API key. An entry is what the person sent to a tool and the
 * 200 response it gave, validated with that tool's own schemas.
 */
import { TOOL_REQUESTS, TOOL_RESULTS } from './batches.ts';
import { StorableToolIdSchema, z } from './common.ts';

type ToolKey = keyof typeof TOOL_REQUESTS;
const TOOLS = Object.keys(TOOL_REQUESTS) as ToolKey[];

/** One object per tool: `tool` decides which schemas `input` and `result` must meet. */
const byTool = <S extends z.ZodRawShape>(extra: S) =>
  TOOLS.map((tool) =>
    z.object({
      ...extra,
      tool: z.literal(tool),
      input: TOOL_REQUESTS[tool],
      result: TOOL_RESULTS[tool],
    }),
  ) as unknown as [z.ZodObject, ...z.ZodObject[]];

export const HistorySaveRequest = z
  .discriminatedUnion('tool', byTool({ id: z.uuid() }))
  .openapi('HistorySaveRequest', {
    description:
      'La entrada de la herramienta (su cuerpo de petición) y su respuesta 200, tal como la página las tiene. `id` lo genera la página: repetirlo no crea otra entrada.',
  });

const SummaryShape = {
  id: z.uuid(),
  tool: StorableToolIdSchema,
  domain: z.string().nullable().openapi({
    description:
      'Dominio registrable de la URL principal, o su host si no tiene; null si la URL no se puede analizar.',
  }),
  primaryUrl: z.string().openapi({
    description: 'La URL principal de la entrada: `url`; `a` en diff; `target` en tls y dns.',
  }),
  savedAt: z.iso.datetime(),
};

export const HistoryEntrySummarySchema = z.object(SummaryShape).openapi('HistoryEntrySummary');

export const HistoryEntrySchema = z
  .discriminatedUnion(
    'tool',
    byTool({
      id: SummaryShape.id,
      domain: SummaryShape.domain,
      primaryUrl: SummaryShape.primaryUrl,
      savedAt: SummaryShape.savedAt,
    }),
  )
  .openapi('HistoryEntry', {
    description:
      'Una entrada guardada. `result` es la respuesta de la herramienta el día que se guardó, con sus versiones; leerla no vuelve a ejecutar el análisis.',
  });

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const HistoryListQuery = z.object({
  tool: StorableToolIdSchema.optional(),
  domain: z.string().trim().min(1).max(2048).optional().openapi({
    description: 'Un dominio o una URL; se compara por su dominio registrable.',
  }),
  from: Day.optional().openapi({ description: 'Primer día, incluido (UTC).' }),
  to: Day.optional().openapi({ description: 'Último día, incluido (UTC).' }),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const HistoryListSchema = z
  .object({
    items: z.array(HistoryEntrySummarySchema),
    nextCursor: z.string().optional(),
    total: z
      .number()
      .int()
      .openapi({ description: 'Entradas que tiene el historial, sin filtros.' }),
    max: z.number().int().openapi({ description: 'Entradas que admite el plan.' }),
  })
  .openapi('HistoryList');

export const HistoryExportSchema = z
  .object({ exportedAt: z.iso.datetime(), entries: z.array(HistoryEntrySchema) })
  .openapi('HistoryExport');

export const HistoryIdParamSchema = z.object({ id: z.string().min(1).max(64) });

export const HistoryDeleteAllRequest = z
  .object({ confirm: z.string().max(32) })
  .openapi('HistoryDeleteAllRequest', {
    description: '`delete-all`, escrito como confirmación.',
  });

export const HistoryDeletedSchema = z
  .object({ deleted: z.number().int() })
  .openapi('HistoryDeleted');
