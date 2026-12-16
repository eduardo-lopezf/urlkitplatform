/**
 * What a wrapper link carries (015, research R5): its destination, the fact that it cannot be read,
 * or nothing. Smart Cleaner, Explain URL and Smart Check translate it into their own results.
 */
import type { ParsedUrl } from '../../types.ts';
import { parseUrl } from '../../url/parse.ts';
import type { RuleCatalog, WrapperRule } from './catalog.ts';
import { matchWrapperRules } from './match.ts';
import { decodeProofpoint } from './proofpoint.ts';

export type WrapperReading =
  | { readable: true; rule: WrapperRule; destination: string; parsed: ParsedUrl }
  | { readable: false; rule: WrapperRule };

const HTTP = /^https?:\/\//i;

export function readWrapper(url: ParsedUrl, catalog: RuleCatalog): WrapperReading | null {
  for (const rule of matchWrapperRules(url.host.ascii, url.path.raw, catalog)) {
    // An encoded destination is read from the text as it came, never from the normalised URL.
    if (rule.encoding) {
      const destination = decodeProofpoint(rule.encoding, url.input);
      const parsed = destination === null ? null : parseUrl(destination);
      return parsed?.ok && destination !== null
        ? { readable: true, rule, destination, parsed: parsed.value }
        : { readable: false, rule };
    }
    for (const name of rule.params) {
      const value = url.query.find((p) => p.name === name)?.value;
      if (!value || !HTTP.test(value)) continue;
      const inner = parseUrl(value);
      if (!inner.ok || (inner.value.scheme !== 'http' && inner.value.scheme !== 'https')) continue;
      return { readable: true, rule, destination: value, parsed: inner.value };
    }
  }
  return null;
}
