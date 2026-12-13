/**
 * What the browser needs from the texts, without the catalogs (014, research R1): each page carries
 * only its own catalog as data, so no client module may import the JSON files. Types reach the
 * catalogs only through `import()` types, which leave nothing in the bundle.
 */

/** Languages of the web interface, in URL order. */
export type Lang = 'es' | 'en' | 'de';
export const LANGS: readonly Lang[] = ['es', 'en', 'de'];

/** Languages of the `/v1` contract (`?lang` and `lang` bodies), which this feature does not change. */
export type ApiLang = 'es' | 'en';

export type TextKey = keyof typeof import('./es.json');

/** The language the API is asked for: the web's own, or English when the contract lacks it. */
export function toApiLang(lang: Lang): ApiLang {
  return lang === 'de' ? 'en' : lang;
}

/** BCP 47 tag of each language, for `Intl`, `<html lang>` and `hreflang`. */
export const LOCALE: Record<Lang, string> = { es: 'es', en: 'en', de: 'de-CH' };

/** Each language named in itself, the same on every page: flag `title` and `alt` (014 FR-011). */
export const LANG_NAMES: Record<Lang, string> = {
  es: 'Español',
  en: 'English',
  de: 'Schwiizerdütsch',
};

/** Order of the flags: Switzerland, United Kingdom, Mexico (014, spec Assumptions). */
export const FLAG_ORDER = ['de', 'en', 'es'] as const;

export function isLang(value: string | undefined): value is Lang {
  return value === 'es' || value === 'en' || value === 'de';
}

/** `{param}` interpolation; a placeholder without its parameter stays as it is. */
export function format(template: string, params: Record<string, unknown> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
