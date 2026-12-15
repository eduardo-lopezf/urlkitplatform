/**
 * 012 FR-010, research R2: invisible characters that IDNA removes from the host. After parsing the
 * character is gone, so the host is read as written, like the parse.warning.numeric-ipv4 warning.
 * The set is a property of Unicode, not product policy: it lives in code, not in the catalog.
 */
import type { ParsedUrl } from '../../types.ts';
import { codePointLabel } from '../../url/parse.ts';
import { splitRaw } from '../../url/raw.ts';

const INVISIBLE: ReadonlyMap<number, string> = new Map([
  [0x200b, 'ZERO WIDTH SPACE'],
  [0x00ad, 'SOFT HYPHEN'],
  [0x2060, 'WORD JOINER'],
  [0xfeff, 'ZERO WIDTH NO-BREAK SPACE'],
]);

export interface InvisibleChar {
  codePoint: string;
  name: string;
  /** The host as written, with the character. */
  rawHost: string;
}

/** The first invisible character of the host as written, or `null`. */
export function invisibleChar(url: ParsedUrl): InvisibleChar | null {
  const text = url.schemeAssumed ? `https://${url.input}` : url.input;
  const rawHost = splitRaw(text).host ?? '';
  for (const ch of rawHost) {
    const code = ch.codePointAt(0) ?? 0;
    const name = INVISIBLE.get(code);
    if (name) return { codePoint: codePointLabel(code), name, rawHost };
  }
  return null;
}
