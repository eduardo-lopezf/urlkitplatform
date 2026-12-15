/**
 * URL analysis on top of the native WHATWG `URL` (research R2), validated against the Web
 * Platform Tests vectors. The query is read from the serialised URL without URLSearchParams so
 * order, repeated names and original percent-encodings are preserved.
 */
import { toUnicode } from './punycode.ts';
import { parse as parseDomain } from 'tldts';
import type { MessageCode } from '../codes.ts';
import type { HostKind, MessageRef, ParsedUrl, QueryParam, Result } from '../types.ts';
import { toolError } from '../types.ts';
import { formDecode, isValidEncoding, percentDecode } from './encoding.ts';
import { SPECIAL_SCHEMES, splitRaw } from './raw.ts';

export const MAX_INPUT_LENGTH = 32_000;

export const DEFAULT_PORTS: Readonly<Record<string, number>> = {
  http: 80,
  https: 443,
  ws: 80,
  wss: 443,
  ftp: 21,
};

export interface ParseOptions {
  /** Resolve relative input against this base (implies `standard`). */
  base?: string;
  /**
   * Pure WHATWG behaviour: no trimming beyond the standard, no `https://` assumption and no
   * multiple-URL detection. Used by the WPT conformance suite.
   */
  standard?: boolean;
}

const KNOWN_SCHEME =
  /^(https?|wss?|ftp|file|mailto|tel|sms|data|javascript|vbscript|blob|about|urn|news|irc|ssh|git|magnet|geo|market|intent|view-source)$/i;

const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|[^\s/?#:]+\.[a-z]{2,}(?:[/:?#]|$))/i;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export function parseUrl(input: string, options: ParseOptions = {}): Result<ParsedUrl> {
  const standard = options.standard === true || options.base !== undefined;
  const warnings: MessageRef[] = [];
  const warn = (code: MessageCode, params?: MessageRef['params']) => {
    if (!warnings.some((w) => w.code === code))
      warnings.push({ code, ...(params ? { params } : {}) });
  };

  let text = standard ? input : input.trim();
  if (text.length > MAX_INPUT_LENGTH) return { ok: false, error: toolError('url.too-long') };
  if (!standard && text === '') return { ok: false, error: toolError('url.invalid', 'url') };

  if (!standard) {
    // 012 FR-011a: U+FEFF is whitespace for JavaScript but part of the URL for the parser.
    const tokens = text.split(/[^\S\uFEFF]+/);
    if (tokens.length > 1 && tokens.slice(1).some((t) => URL_LIKE.test(t))) {
      text = tokens[0] ?? text;
      warn('input.multiple-urls');
    }
  }
  const original = text;

  let schemeAssumed = false;
  if (!standard) {
    if (/[\t\n\r]/.test(text)) warn('parse.warning.control-chars');
    if (needsScheme(text)) {
      text = (text.startsWith('//') ? 'https:' : 'https://') + text;
      schemeAssumed = true;
      warn('input.scheme-assumed');
    }
  }

  let url: URL;
  try {
    url = options.base === undefined ? new URL(text) : new URL(text, options.base);
  } catch {
    const blocking = blockingChar(text);
    if (blocking) return { ok: false, error: toolError('url.invalid-char', 'host', blocking) };
    return { ok: false, error: toolError('url.invalid', locateInvalidPart(text)) };
  }

  const scheme = url.protocol.slice(0, -1);
  const special = SPECIAL_SCHEMES.has(scheme);
  const raw = splitRaw(text);
  const hostKind = classifyHost(url.hostname, special);

  if (special && /\\/.test(text.split(/[?#]/)[0] ?? '')) warn('parse.warning.backslash');
  if (hostKind === 'ipv4' && raw.host !== null && raw.host !== url.hostname) {
    warn('parse.warning.numeric-ipv4', { host: url.hostname });
  }
  if (!special && url.hostname !== '') warn('parse.warning.non-special-scheme');

  const query = parseQuery(url.search);
  if (query.some((p) => !p.encodingValid) || !isValidEncoding(url.pathname)) {
    warn('parse.warning.invalid-encoding');
  }

  const domain =
    hostKind === 'domain' ? parseDomain(url.hostname, { allowPrivateDomains: true }) : null;

  return ok({
    input: original,
    href: url.href,
    schemeAssumed,
    scheme,
    username: url.username,
    password: url.password,
    host: {
      ascii: url.hostname,
      unicode: hostKind === 'domain' ? hostToUnicode(url.hostname) : url.hostname,
      kind: hostKind,
    },
    registrableDomain: domain?.domain ?? null,
    subdomain: domain?.subdomain ? domain.subdomain : null,
    port:
      url.port === ''
        ? { value: DEFAULT_PORTS[scheme] ?? null, isDefault: true }
        : { value: Number(url.port), isDefault: false },
    path: {
      raw: url.pathname,
      decoded: percentDecode(url.pathname),
      segments:
        url.pathname.startsWith('/') && url.pathname !== '/'
          ? url.pathname.slice(1).split('/').map(percentDecode)
          : [],
    },
    query,
    fragment: url.hash !== '' ? url.hash.slice(1) : url.href.endsWith('#') ? '' : null,
    warnings,
  });
}

/** Unicode form of an ASCII host, label by label; labels that are not valid Punycode stay as is. */
/**
 * Whether a domain ends in a suffix of the Public Suffix List (ICANN or private). One that does
 * not, such as `www.gob.mxhttps` or `printer.local`, cannot be reached on the public internet.
 */
export function hasKnownSuffix(ascii: string): boolean {
  const domain = parseDomain(ascii, { allowPrivateDomains: true });
  return domain.isIcann === true || domain.isPrivate === true;
}

export function hostToUnicode(ascii: string): string {
  return ascii
    .split('.')
    .map((label) => {
      if (!label.toLowerCase().startsWith('xn--')) return label;
      try {
        return toUnicode(label);
      } catch {
        return label;
      }
    })
    .join('.');
}

export function parseQuery(search: string): QueryParam[] {
  if (search === '' || search === '?') return [];
  return search
    .slice(1)
    .split('&')
    .map((piece, index) => {
      const eq = piece.indexOf('=');
      const rawName = eq < 0 ? piece : piece.slice(0, eq);
      const rawValue = eq < 0 ? null : piece.slice(eq + 1);
      return {
        index,
        name: formDecode(rawName),
        value: rawValue === null ? null : formDecode(rawValue),
        rawName,
        rawValue,
        encodingValid: isValidEncoding(rawName) && (rawValue === null || isValidEncoding(rawValue)),
      };
    });
}

function classifyHost(hostname: string, special: boolean): HostKind {
  if (hostname === '') return 'none';
  if (hostname.startsWith('[')) return 'ipv6';
  if (!special) return 'opaque';
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return 'ipv4';
  return 'domain';
}

/** Decides whether input without a recognisable scheme should get `https://`. */
function needsScheme(text: string): boolean {
  if (text.startsWith('//')) return true;
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):(.*)$/s.exec(text);
  if (!match) return true;
  const [, candidate = '', rest = ''] = match;
  if (KNOWN_SCHEME.test(candidate)) return false;
  if (/^\d+(?:[/?#]|$)/.test(rest)) return true; // host:port
  return candidate.includes('.') && !rest.startsWith('//');
}

/**
 * 012 FR-011, research R2: characters that keep a host from being parsed and that a person cannot
 * see, or reads as something else. A property of Unicode and IDNA, not product policy, so it lives
 * in code and not in the catalog. Names are the Unicode character names.
 */
const BLOCKING_CHARS: ReadonlyMap<number, string> = new Map([
  [0x200c, 'ZERO WIDTH NON-JOINER'],
  [0x200d, 'ZERO WIDTH JOINER'],
  [0x202a, 'LEFT-TO-RIGHT EMBEDDING'],
  [0x202b, 'RIGHT-TO-LEFT EMBEDDING'],
  [0x202c, 'POP DIRECTIONAL FORMATTING'],
  [0x202d, 'LEFT-TO-RIGHT OVERRIDE'],
  [0x202e, 'RIGHT-TO-LEFT OVERRIDE'],
  [0x2066, 'LEFT-TO-RIGHT ISOLATE'],
  [0x2067, 'RIGHT-TO-LEFT ISOLATE'],
  [0x2068, 'FIRST STRONG ISOLATE'],
  [0x2069, 'POP DIRECTIONAL ISOLATE'],
  [0xff0f, 'FULLWIDTH SOLIDUS'],
  [0xff20, 'FULLWIDTH COMMERCIAL AT'],
]);

/** The first known blocking character of the raw host, named for url.invalid-char. */
function blockingChar(text: string): { codePoint: string; name: string; part: string } | null {
  for (const ch of splitRaw(text).host ?? '') {
    const code = ch.codePointAt(0) ?? 0;
    const name = BLOCKING_CHARS.get(code);
    if (name) return { codePoint: codePointLabel(code), name, part: 'host' };
  }
  return null;
}

/** `U+200B`: how the errors and signals name a code point. */
export function codePointLabel(code: number): string {
  return `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Best-effort location of the invalid part, so the error can name it (FR-008). */
function locateInvalidPart(text: string): string {
  const raw = splitRaw(text);
  if (raw.scheme === null) return 'scheme';
  if (raw.port !== null && (!/^\d*$/.test(raw.port) || Number(raw.port) > 65_535)) return 'port';
  if (raw.host !== null && (raw.host === '' || /[\s<>^|%"`{}]/.test(raw.host))) return 'host';
  if (raw.host !== null && raw.host.startsWith('[') && !raw.host.endsWith(']')) return 'host';
  return 'url';
}
