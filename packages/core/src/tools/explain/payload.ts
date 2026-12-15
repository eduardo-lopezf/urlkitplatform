/**
 * 012 FR-032, research R6: shapes used against servers, in the query or the path. They describe a
 * shape and judge nothing. Without the network (Principio I): an address is internal only when the
 * URL writes it, in any of the forms the URL parser normalises, or names one of a few known hosts.
 */
import type { ParsedUrl } from '../../types.ts';
import { percentDecode } from '../../url/encoding.ts';
import { parseUrl } from '../../url/parse.ts';

export interface PayloadShapes {
  traversal?: { where: 'path' | 'query'; evidence: string };
  crlf?: { where: 'path' | 'query'; evidence: string };
  repeated?: { name: string; evidence: string };
  internal?: { name: string; target: string; evidence: string };
}

/** `../` or `..\` as a whole segment. */
const TRAVERSAL = /(?:^|[/\\])\.\.(?:[/\\]|$)/;
/**
 * A line break followed by something shaped like a header (`Set-Cookie:`). A line break alone is
 * ordinary in a text to share, and is not the shape (research R6, precisado en la etapa C).
 */
const HEADER_LINE = /[\r\n]+[A-Za-z][\w-]*:/;

/** Names that only exist inside a network or a cloud (research R6). */
const INTERNAL_NAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

/** Once and twice decoded, for the double-encoded forms. */
function decodings(raw: string): string[] {
  const once = percentDecode(raw);
  return [once, percentDecode(once)];
}

const IPV4_INTERNAL: Array<[number, number]> = [
  [0x00000000, 8], // this host
  [0x0a000000, 8], // private
  [0x7f000000, 8], // loopback
  [0xa9fe0000, 16], // link-local, cloud metadata
  [0xac100000, 12], // private
  [0xc0a80000, 16], // private
];

function internalIpv4(dotted: string): boolean {
  const n = dotted.split('.').reduce((acc, part) => acc * 256 + Number(part), 0);
  return IPV4_INTERNAL.some(
    ([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === base / 2 ** (32 - bits),
  );
}

function internalIpv6(bracketed: string): boolean {
  const ip = bracketed.slice(1, -1).toLowerCase();
  if (ip === '::1' || ip === '::') return true;
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mapped) {
    const [hi, lo] = [parseInt(mapped[1] ?? '0', 16), parseInt(mapped[2] ?? '0', 16)];
    return internalIpv4([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  }
  const first = ip.startsWith('::') ? 0 : parseInt(ip.split(':')[0] ?? '0', 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80; // unique local, link-local
}

/** The internal host a value points at, normalised by the URL parser, or `null`. */
function internalTarget(value: string): string | null {
  if (!/^(?:https?:)?\/\//i.test(value)) return null;
  const parsed = parseUrl(value.startsWith('//') ? `http:${value}` : value);
  if (!parsed.ok) return null;
  const { host } = parsed.value;
  if (host.kind === 'ipv4') return internalIpv4(host.ascii) ? host.ascii : null;
  if (host.kind === 'ipv6') return internalIpv6(host.ascii) ? host.ascii : null;
  if (host.kind !== 'domain') return null;
  const name = host.ascii.toLowerCase().replace(/\.$/, '');
  return INTERNAL_NAMES.has(name) || name.endsWith('.localhost') ? name : null;
}

export function payloadShapes(url: ParsedUrl): PayloadShapes {
  const found: PayloadShapes = {};
  const pieces = [
    { where: 'path' as const, raw: url.path.raw, evidence: url.path.raw },
    ...url.query.map((p) => ({
      where: 'query' as const,
      raw: p.rawValue ?? '',
      evidence: p.rawValue === null ? p.rawName : `${p.rawName}=${p.rawValue}`,
    })),
  ];
  for (const { where, raw, evidence } of pieces) {
    const texts = decodings(raw);
    if (!found.traversal && texts.some((t) => TRAVERSAL.test(t)))
      found.traversal = { where, evidence };
    if (!found.crlf && texts.some((t) => HEADER_LINE.test(t))) found.crlf = { where, evidence };
  }

  const values = new Map<string, Set<string>>();
  for (const p of url.query) {
    if (p.name.endsWith('[]')) continue; // the array notation of PHP and Rails
    values.set(p.name, (values.get(p.name) ?? new Set()).add(p.value ?? ''));
  }
  const repeated = [...values].find(([, set]) => set.size > 1)?.[0];
  if (repeated !== undefined)
    found.repeated = {
      name: repeated,
      evidence: url.query
        .filter((p) => p.name === repeated)
        .map((p) => (p.rawValue === null ? p.rawName : `${p.rawName}=${p.rawValue}`))
        .join('&'),
    };

  for (const p of url.query) {
    const target = p.value === null ? null : internalTarget(p.value);
    if (target) {
      found.internal = { name: p.name, target, evidence: `${p.rawName}=${p.rawValue ?? ''}` };
      break;
    }
  }
  return found;
}
