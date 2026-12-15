/**
 * URLs nested in another URL: nested-url (001 FR-052) in the path and the query; since 012
 * FR-013, nested-url-fragment in the fragment, which the server never receives; and since 012
 * FR-031, encoded-destination, a destination written in base64 or as `//host`.
 */
import type { ParsedUrl } from '../../types.ts';
import { percentDecode } from '../../url/encoding.ts';
import { parseUrl } from '../../url/parse.ts';

const NESTED = /\bhttps?:\/\/[^\s"'<>]+|\bwww\.[^\s"'<>/]+\.[a-z]{2,}[^\s"'<>]*/i;

/** The first URL nested in the path or in a query value, or `null`. */
export function nestedUrl(url: ParsedUrl): string | null {
  return (
    [url.path.decoded, ...url.query.map((p) => p.value ?? '')]
      .map((v) => NESTED.exec(v)?.[0])
      .find(Boolean) ?? null
  );
}

/** The first URL nested in the fragment, or `null` (012 FR-013). */
export function nestedUrlInFragment(url: ParsedUrl): string | null {
  return url.fragment ? (NESTED.exec(url.fragment)?.[0] ?? null) : null;
}

export interface EncodedDestination {
  evidence: string;
  nested: string;
  encoding: 'base64' | 'base64url' | 'relative';
}

const BASE64 = /^[A-Za-z0-9+/_-]{16,}={0,2}$/;

/** Standard base64 or base64url, padded or not, as UTF-8; `null` when it is neither. */
function decodeBase64(value: string): string | null {
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, ''));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** An absolute http(s) URL with a host, as the decoded value must be (FR-031). */
function isAbsoluteWebUrl(text: string): boolean {
  if (!/^https?:\/\/[^/?#\s]/i.test(text)) return false;
  const parsed = parseUrl(text);
  return parsed.ok && !parsed.value.schemeAssumed && parsed.value.host.kind !== 'none';
}

/** The absolute http(s) URL a base64 or base64url value decodes to, or `null` (research R5). */
export function base64Destination(value: string): string | null {
  if (!BASE64.test(value) || (/[-_]/.test(value) && /[+/]/.test(value))) return null;
  const decoded = decodeBase64(value);
  return decoded !== null && isAbsoluteWebUrl(decoded) ? decoded : null;
}

/**
 * 012 FR-031, research R5: the first query value that hides an address on another site, written
 * in base64 or as `//host`. Parameters a catalog wrapper carries are left to the wrapper.
 */
export function encodedDestination(
  url: ParsedUrl,
  wrapperParams: ReadonlySet<string>,
): EncodedDestination | null {
  for (const p of url.query) {
    if (p.rawValue === null || wrapperParams.has(p.name)) continue;
    const value = percentDecode(p.rawValue);
    const evidence = `${p.rawName}=${p.rawValue}`;
    if (value.startsWith('//') && !value.startsWith('///')) {
      const target = parseUrl(`https:${value}`);
      const host = target.ok ? target.value.host.kind : 'none';
      const known = target.ok && target.value.registrableDomain !== null;
      if (host === 'ipv4' || host === 'ipv6' || (host === 'domain' && known))
        return { evidence, nested: value, encoding: 'relative' };
      continue;
    }
    const decoded = base64Destination(value);
    if (decoded !== null)
      return { evidence, nested: decoded, encoding: /[-_]/.test(value) ? 'base64url' : 'base64' };
  }
  return null;
}
