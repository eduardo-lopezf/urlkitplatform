/**
 * Reads the destination of a Proofpoint URL Defense link without network (015, research R1–R3).
 * The format is the one of Proofpoint's own decoder, checked against real links (T004): the
 * `**X` runs count UTF-8 bytes, and the final `$` of version 3 is not required. Its code is GPL v3
 * and is not copied. `null` means the decoding is not coherent (research R2): an unreadable link
 * is said as such, never shown with a partial destination.
 */
import { parseUrl } from '../../url/parse.ts';
import type { WrapperEncoding } from './catalog.ts';

/** `**X`: how many substituted bytes the run takes (research R1). */
const RUN_LENGTH = new Map(
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].map((c, i) => [c, i + 2]),
);
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const HTTP = /^https?:\/\//i;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const encoder = new TextEncoder();
const utf8 = new TextDecoder('utf-8', { fatal: true });

export function decodeProofpoint(encoding: WrapperEncoding, link: string): string | null {
  const destination = encoding === 'proofpoint-v3' ? version3(link) : version1or2(encoding, link);
  return destination !== null && HTTP.test(destination) && parseUrl(destination).ok
    ? destination
    : null;
}

/** Versions 1 and 2: the raw value of `u`, as it came (research R3). */
function version1or2(encoding: WrapperEncoding, link: string): string | null {
  const query = /\?([^#]*)/.exec(link)?.[1] ?? '';
  const raw = query
    .split('&')
    .find((pair) => pair.startsWith('u='))
    ?.slice(2);
  if (!raw) return null;
  const text = encoding === 'proofpoint-v2' ? raw.replace(/-/g, '%').replace(/_/g, '/') : raw;
  const decoded = percentDecode(text);
  return decoded === null ? null : unescapeHtml(decoded);
}

/** Version 3: `__<URL>__;<substituted bytes>!<service data>[$]`, from `/v3/` to the end. */
function version3(link: string): string | null {
  const start = link.indexOf('/v3/__');
  if (start < 0) return null;
  const form = /^__(.+?)__;(.*?)!/s.exec(link.slice(start + 4));
  if (!form) return null;
  const [, mangled = '', encoded = ''] = form;
  const bytes = base64url(encoded);
  if (bytes === null) return null;

  // Real links lose the second slash after the scheme (`https:/host`).
  const repaired = mangled.replace(/^([a-z0-9+.-]+:\/)(?=[^/])/i, '$1/');
  const text = percentDecode(repaired);
  if (text === null) return null;

  const out: number[] = [];
  let used = 0;
  let literal = '';
  const take = (count: number) => {
    if (used + count > bytes.length) return false;
    out.push(...encoder.encode(literal), ...bytes.subarray(used, used + count));
    literal = '';
    used += count;
    return true;
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '*') {
      literal += text[i];
      continue;
    }
    if (text[i + 1] !== '*') {
      if (!take(1)) return null;
      continue;
    }
    const run = RUN_LENGTH.get(text[i + 2] ?? '');
    if (run === undefined || !take(run)) return null;
    i += 2;
  }
  if (used !== bytes.length) return null;
  out.push(...encoder.encode(literal));
  try {
    // Together, not run by run: a run of 65 bytes may split a two-byte character.
    return utf8.decode(new Uint8Array(out));
  } catch {
    return null;
  }
}

function base64url(text: string): Uint8Array | null {
  if (!BASE64URL.test(text) || text.length % 4 === 1) return null;
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function percentDecode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

function unescapeHtml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name.startsWith('#')) {
      const code =
        name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return ENTITIES[name.toLowerCase()] ?? entity;
  });
}
