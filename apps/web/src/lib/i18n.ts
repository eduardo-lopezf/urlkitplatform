/**
 * Presentation helpers for the islands: text lookup bound to a language.
 *
 * In the browser the texts come from the page's `uk-texts` block, written by `Base.astro`: each page
 * carries only its own language, as data and not as JavaScript (014, research R1). Only the server
 * render, at build time, reads the catalogs of `@urlkit/i18n`; `import.meta.env.SSR` is a constant
 * in the client build, so the catalogs never reach the bundle.
 */
import { catalogFor } from '@urlkit/i18n';
import { format, type Lang, type TextKey } from '@urlkit/i18n/runtime';

export type { Lang };
export { LOCALE, toApiLang } from '@urlkit/i18n/runtime';

/** A message from the core or from the API contract (whose codes include quota and auth). */
type Message = { code: string; params?: Record<string, string | number> | undefined };

let pageTexts: Record<string, string> | undefined;

function catalog(lang: Lang): Record<string, string> {
  if (import.meta.env.SSR) return catalogFor(lang);
  pageTexts ??= JSON.parse(document.getElementById('uk-texts')?.textContent ?? '{}') as Record<
    string,
    string
  >;
  return pageTexts;
}

/** Text of a key or message in the given language; the key itself when there is none. */
export function text(
  lang: Lang,
  key: TextKey | Message,
  params?: Record<string, string | number>,
): string {
  const ref = typeof key === 'string' ? { code: key, params } : key;
  return format(catalog(lang)[ref.code] ?? ref.code, ref.params ?? {});
}

export function useText(lang: Lang) {
  /** Label for the `part` of an error (`host`, `a.port`…). */
  const part = (value: string | undefined) =>
    value === undefined
      ? undefined
      : value
          .split('.')
          .map((p) => text(lang, `ui.part.${p}` as TextKey))
          .join(' · ');
  return {
    text: (key: TextKey | Message, params?: Record<string, string | number>) =>
      text(lang, key, params),
    part,
  };
}
