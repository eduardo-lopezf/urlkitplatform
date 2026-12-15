/**
 * 012 FR-020 and FR-021, research R3: Unicode characters that look like a separator, from the list
 * the catalog injects. The host is read as written, because after parsing a `mapped` one is already
 * the ASCII separator and an `absorbed` one is hidden in Punycode.
 */
import type { RuleCatalog, UnicodeSeparator } from '../clean/catalog.ts';
import type { ParsedUrl } from '../../types.ts';
import { splitRaw } from '../../url/raw.ts';

export interface SeparatorFound {
  separator: UnicodeSeparator;
  /** The host as written, with the character. */
  rawHost: string;
}

/** The first separator of each effect in the host as written. */
export function separatorsIn(
  url: ParsedUrl,
  catalog: RuleCatalog,
): Partial<Record<UnicodeSeparator['effect'], SeparatorFound>> {
  const list = catalog.separators ?? [];
  if (list.length === 0) return {};
  const byCode = new Map(list.map((s) => [parseInt(s.codePoint.slice(2), 16), s]));
  const text = url.schemeAssumed ? `https://${url.input}` : url.input;
  const rawHost = splitRaw(text).host ?? '';
  const found: Partial<Record<UnicodeSeparator['effect'], SeparatorFound>> = {};
  for (const ch of rawHost) {
    const separator = byCode.get(ch.codePointAt(0) ?? 0);
    if (separator && !found[separator.effect]) found[separator.effect] = { separator, rawHost };
  }
  return found;
}
