/**
 * Reports (008, contracts/api-reports.md). Generated on request from what the history or a batch
 * already holds, and never stored. The 200 response is the file itself (`text/html` or
 * `text/csv`); errors keep the usual JSON body.
 */
import { HistoryListQuery } from './history.ts';
import { z } from './common.ts';

/** Version of the report format (research R11): a new column is MINOR, removing one is MAJOR. */
export const REPORT_FORMAT_VERSION = '1.1.0';

export const ReportFormatSchema = z.enum(['html', 'csv']).openapi('ReportFormat', {
  description:
    '`html`: un documento autocontenido, sin scripts ni recursos externos, que se imprime o guarda como PDF desde el navegador. `csv`: una fila por análisis, para hojas de cálculo.',
});

const Lang = z.enum(['es', 'en']);

export const HistoryReportQuery = HistoryListQuery.omit({ cursor: true, limit: true }).extend({
  format: ReportFormatSchema,
  lang: Lang.openapi({ description: 'Idioma del texto del informe; los códigos no cambian.' }),
});

export const BatchReportQuery = z.object({
  format: ReportFormatSchema,
  lang: Lang.optional().openapi({ description: 'Idioma del texto del informe; `en` si falta.' }),
});
