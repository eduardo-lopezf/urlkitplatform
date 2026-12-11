/**
 * Links in a pasted message (011 research R3, FR-001–FR-003): fixed rules, no AI. A link ends at
 * whitespace, `<`, `>` or a quote; trailing punctuation and closing marks without a pair are dropped,
 * so the `)` of a Wikipedia URL survives and the `.` that ends a sentence does not.
 */
import type { Result } from '../../types.ts';
import { toolError } from '../../types.ts';
import { MAX_INPUT_LENGTH } from '../../url/parse.ts';
import type { ExtractedLinks, Link } from './types.ts';

export const MAX_LINKS = 20;

const START = /(?<![\p{L}\p{N}_.@/-])(?:https?:\/\/|www\.)/giu;
const END = /[\s<>"'“”«»]/u;
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', '…']);
const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

const count = (text: string, char: string) => text.split(char).length - 1;

function trim(token: string): string {
  let out = token;
  for (;;) {
    const last = out.at(-1);
    if (last === undefined) return out;
    const opener = PAIRS[last];
    if (TRAILING.has(last) || (opener !== undefined && count(out, last) > count(out, opener))) {
      out = out.slice(0, -1);
    } else {
      return out;
    }
  }
}

function toLink(raw: string): Link | null {
  const url = trim(raw);
  if (/^www\./i.test(url))
    return url.length > 4 ? { url: `https://${url}`, schemeAssumed: true } : null;
  return /^https?:\/\/./i.test(url) ? { url, schemeAssumed: false } : null;
}

function scan(text: string): Link[] {
  const links: Link[] = [];
  for (const match of text.matchAll(START)) {
    const rest = text.slice(match.index);
    const end = rest.search(END);
    const link = toLink(end === -1 ? rest : rest.slice(0, end));
    if (link) links.push(link);
  }
  return links;
}

export function extractLinks(text: string): Result<ExtractedLinks> {
  if (text.length > MAX_INPUT_LENGTH) return { ok: false, error: toolError('url.too-long') };
  const tokens = text.trim().split(/\s+/u).filter(Boolean);
  if (tokens.length === 0) return { ok: true, value: { kind: 'none' } };

  // A single token is the link itself, with or without a scheme (as the home page always did).
  if (tokens.length === 1) {
    const [token] = tokens as [string];
    const [found] = scan(token);
    const link = found ?? { url: token, schemeAssumed: false };
    return { ok: true, value: { kind: 'one', link } };
  }

  // Exactly two URLs and nothing else: a comparison (FR-002).
  if (tokens.length === 2) {
    const [a, b] = tokens.map((t) => scan(t));
    const [first] = a ?? [];
    const [second] = b ?? [];
    if (
      a?.length === 1 &&
      b?.length === 1 &&
      first &&
      second &&
      first.url === tokens[0] &&
      second.url === tokens[1]
    ) {
      return { ok: true, value: { kind: 'pair', a: first.url, b: second.url } };
    }
  }

  const seen = new Set<string>();
  const links = scan(text).filter((l) => !seen.has(l.url) && seen.add(l.url));
  if (links.length === 0) return { ok: true, value: { kind: 'none' } };
  if (links.length === 1) return { ok: true, value: { kind: 'one', link: links[0] as Link } };
  return {
    ok: true,
    value: {
      kind: 'many',
      links: links.slice(0, MAX_LINKS),
      truncated: links.length > MAX_LINKS,
    },
  };
}
