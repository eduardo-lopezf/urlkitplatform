/**
 * Texts of the report documents (008, research R4). A catalog of its own, apart from es.json and
 * en.json, because only the API writes reports: the web loads the main catalog in every page and
 * must not carry these texts (plan.md, Performance Goals).
 */
import type { ApiLang } from './runtime.ts';
import en from './report.en.json' with { type: 'json' };
import es from './report.es.json' with { type: 'json' };

export type ReportTextKey = keyof typeof es;

const catalogs: Record<ApiLang, Record<string, string>> = { es, en };

/** Text of a report key in the given language, with `{param}` interpolation; English fallback. */
export function rt(
  key: ReportTextKey,
  lang: ApiLang,
  params: Record<string, string | number> = {},
): string {
  const template = catalogs[lang][key] ?? catalogs.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Whether the catalog has a text for this key (columns and highlights are built from data). */
export function hasReportText(key: string): key is ReportTextKey {
  return key in es && key in en;
}
