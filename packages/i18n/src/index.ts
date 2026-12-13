/**
 * Texts for people, indexed by message code (Principio X). The core and the API return codes;
 * presentation layers look them up here. A text can be rewritten at any time; a code cannot.
 */
import type { MessageRef } from '@urlkit/core';
import de from './de.json' with { type: 'json' };
import en from './en.json' with { type: 'json' };
import es from './es.json' with { type: 'json' };

import { format, type Lang, type TextKey } from './runtime.ts';

export {
  FLAG_ORDER,
  format,
  isLang,
  LANG_NAMES,
  LANGS,
  LOCALE,
  toApiLang,
  type ApiLang,
  type Lang,
  type TextKey,
} from './runtime.ts';

const catalogs: Record<Lang, Record<string, string>> = { es, en, de };

/** The catalog a page carries (014, research R1): its language, with English as fallback. */
export function catalogFor(lang: Lang): Record<string, string> {
  return { ...catalogs.en, ...catalogs[lang] };
}

/**
 * Text for a code or MessageRef in the given language, with `{param}` interpolation.
 * Falls back to English, then to the code itself, so a missing text is visible but never fatal.
 * `extra` lets callers supply texts that are not in the catalogs (tests only).
 */
export function t(ref: MessageRef | TextKey, lang: Lang, extra?: Record<string, string>): string;
export function t(
  ref: MessageRef | string,
  lang: Lang,
  extra: Record<string, string> = {},
): string {
  const { code, params = {} } = typeof ref === 'string' ? { code: ref, params: {} } : ref;
  const template = catalogs[lang][code] ?? catalogs.en[code] ?? extra[code] ?? code;
  return format(template, params);
}
