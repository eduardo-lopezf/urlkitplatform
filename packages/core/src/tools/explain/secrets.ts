/**
 * 012 FR-033, research R7: a token or personal datum that the URL seems to carry, by its shape.
 * Evidence keeps the name and the start of the value, never the whole value (data-model).
 */
import type { ParsedUrl } from '../../types.ts';
import { parseQuery } from '../../url/parse.ts';
import type { RuleCatalog } from '../clean/catalog.ts';
import { base64Destination } from './nested.ts';

export interface Secrets {
  jwt?: { name: string; evidence: string };
  token?: { name: string; evidence: string };
  email?: { where: 'query' | 'path' | 'fragment'; evidence: string };
}

/**
 * Bits per character above which a long value reads as a token (research R7). Decided by the
 * person on 2026-12-14 (012/T062) with the false positives measured on the legitimate URLs: it keeps
 * hexadecimal tokens, which never pass 4 bits per character.
 */
export const TOKEN_ENTROPY = 3.5;
export const TOKEN_MIN_LENGTH = 24;
const TOKEN_CHARS = /^[A-Za-z0-9._~+/=-]+$/;
const JWT = /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![A-Za-z0-9-])/;
const SHOWN = 4;

/** Shannon entropy, in bits per character. */
export function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / text.length) * Math.log2(n / text.length);
  return bits;
}

const start = (value: string) => `${value.slice(0, SHOWN)}…`;

function isJwt(value: string): boolean {
  if (!JWT.test(value)) return false;
  try {
    const header: unknown = JSON.parse(
      atob((value.split('.')[0] ?? '').replace(/-/g, '+').replace(/_/g, '/')),
    );
    return typeof header === 'object' && header !== null && 'alg' in header;
  } catch {
    return false;
  }
}

/**
 * A tracking parameter or a functional exception of the catalog on this site (research R7): a rule
 * that names it and applies here, global or scoped to this domain. Its exceptions do not matter, as
 * they mark the name as functional. A rule scoped to other sites does not count, so `t` of
 * `tracking.x-share` (catalog 1.11.0) stays a possible token everywhere but on X.
 */
function knownParam(name: string, domain: string | null, catalog: RuleCatalog): boolean {
  const lower = name.toLowerCase();
  const rules = [
    ...(Object.hasOwn(catalog.exact, lower) ? (catalog.exact[lower] ?? []) : []),
    ...catalog.prefixes.filter((p) => lower.startsWith(p.prefix)).map((p) => p.rule),
  ];
  return rules.some(
    (rule) => rule.domains === null || (domain !== null && rule.domains.includes(domain)),
  );
}

export function secrets(url: ParsedUrl, catalog: RuleCatalog): Secrets {
  const found: Secrets = {};
  const fragment = url.fragment?.includes('=')
    ? url.fragment.slice(url.fragment.lastIndexOf('?') + 1)
    : '';
  const params = [
    ...url.query.map((p) => ({ p, where: 'query' as const })),
    ...parseQuery(fragment ? `?${fragment}` : '').map((p) => ({ p, where: 'fragment' as const })),
  ];
  for (const { p, where } of params) {
    // Form decoding: in a query `+` is a space, so a sentence never reads as a token.
    const value = p.value;
    if (value === null) continue;
    const evidence = `${p.rawName}=${start(value)}`;
    if (isJwt(value)) {
      found.jwt ??= { name: p.name, evidence };
    } else if (
      value.length >= TOKEN_MIN_LENGTH &&
      TOKEN_CHARS.test(value) &&
      entropy(value) > TOKEN_ENTROPY &&
      !knownParam(p.name, url.registrableDomain, catalog) &&
      base64Destination(value) === null // a destination, encoded-destination's (FR-031)
    ) {
      found.token ??= { name: p.name, evidence };
    }
    if (!found.email && EMAIL.test(value)) found.email = { where, evidence };
  }
  const inPath = found.email ? null : EMAIL.exec(url.path.decoded)?.[0];
  if (inPath) found.email = { where: 'path', evidence: start(inPath) };
  return found;
}
