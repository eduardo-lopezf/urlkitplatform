/**
 * Pure Redirect Inspector logic (research R13): deciding whether a hop is a redirect, whether
 * there is a loop, whether the hop limit is reached and what the final destination is happens
 * here, never in the API. The network adapter (`fetchHop`) only reports what it observed.
 */
import type { Result } from '../../types.ts';
import type { CloakedLinkRule, RuleCatalog } from '../clean/catalog.ts';
import { cloakedRequestUrl, cloakedRuleFor } from './cloaked.ts';
import { findChallenge } from './challenge.ts';

export { cloakedRequestUrl } from './cloaked.ts';
export { findChallenge } from './challenge.ts';
import { toolError } from '../../types.ts';
import { loopKey } from '../../url/normalize.ts';
import { parseUrl } from '../../url/parse.ts';
import type { FetchHop, Hop, HopFlag, HopType, RedirectChain, StopReason } from './types.ts';

/** FR-031: at most 20 redirects, so at most 21 hops including the origin. */
export const MAX_HOPS = 20;

export function classifyStatus(status: number): HopType {
  if (status === 301 || status === 308) return 'permanent';
  if (status === 302 || status === 303 || status === 307) return 'temporary';
  return 'final';
}

const META_TAG = /<meta\b[^>]*>/gi;
const ATTR = (name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');

/** `<noscript>` content: a browser with scripts enabled, as the person's is, never applies it. */
const NOSCRIPT = /<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi;

/** A refresh that names an address: its delay in seconds and its target, unresolved. */
interface Refresh {
  delay: number;
  url: string;
}

/** First `<meta http-equiv="refresh" content="N; url=…">` that names an address, or `null`. */
function metaRefresh(html: string | null): Refresh | null {
  if (!html) return null;
  for (const [tag] of html.replace(NOSCRIPT, '').matchAll(META_TAG)) {
    const equiv = ATTR('http-equiv').exec(tag);
    if ((equiv?.[1] ?? equiv?.[2] ?? equiv?.[3] ?? '').toLowerCase() !== 'refresh') continue;
    const content = ATTR('content').exec(tag);
    // Attribute values may carry entities (`url=&quot;…&quot;`, `&amp;` in the query).
    const refresh = refreshValue(
      decodeEntities(content?.[1] ?? content?.[2] ?? content?.[3] ?? ''),
    );
    if (refresh) return refresh;
  }
  return null;
}

/** Target of `<meta http-equiv="refresh" content="N; url=…">`, unresolved, or `null`. */
export function parseMetaRefresh(html: string | null): string | null {
  return metaRefresh(html)?.url ?? null;
}

/**
 * A refresh value, `N; url=…`, or `null` when it names no address. The same syntax serves
 * `meta refresh` and the `Refresh` header (013 research R1). A missing delay counts as 0.
 */
function refreshValue(value: string): Refresh | null {
  const m = /^\s*(\d*(?:\.\d*)?)\s*[;,]\s*url\s*=\s*(.+?)\s*$/i.exec(value);
  if (!m?.[2]) return null;
  return { delay: Number(m[1]) || 0, url: m[2].replace(/^(['"])(.*)\1$/, '$2') };
}

/**
 * Target of a refresh value, `N; url=…`, unresolved, or `null` when it names none. The same
 * syntax serves `meta refresh` and the `Refresh` header (013 research R1).
 */
export function parseRefreshValue(value: string): string | null {
  return refreshValue(value)?.url ?? null;
}

/** The first `Refresh` header (013 FR-010), or `null` when it names no address. */
function refreshHeader(headers: ReadonlyArray<readonly [string, string]>): Refresh | null {
  const header = headers.find(([name]) => name.toLowerCase() === 'refresh');
  return header ? refreshValue(header[1]) : null;
}

// A whole identifier: `geolocation`, `_location` or `a.location` are not `location`.
const LOCATION = String.raw`(?<![\w$.])(?:(?:window|document|top|self|parent)\.)?location(?![\w$])`;
const LITERAL_ASSIGN = new RegExp(
  String.raw`${LOCATION}(?:\.href)?\s*=\s*(["'\x60])([^"'\x60]+)\1\s*(?:[;)<\n]|$)`,
  'g',
);
const LITERAL_CALL = new RegExp(
  String.raw`${LOCATION}\.(?:replace|assign)\(\s*(["'\x60])([^"'\x60]+)\1\s*\)`,
  'g',
);
const ANY_REDIRECT = new RegExp(
  String.raw`${LOCATION}(?:\.href)?\s*=(?!=)|${LOCATION}\.(?:replace|assign)\(`,
  'g',
);
/**
 * The start of a function body registered as an event handler: `x.onclick = function () {`,
 * `addEventListener("click", () => {` or jQuery's `.on("click", function () {`.
 */
const HANDLER_START =
  /(?:\.on[a-z]+\s*=|(?:addEventListener|\.on)\(\s*(["'\x60])[\w:. -]+\1\s*,)\s*(?:async\s+)?(?:function\b[^{}]*|(?:\([^()]*\)|[\w$]+)\s*=>\s*)$/;

/**
 * The start of the body of a function that is only defined there: a declaration `function f() {`,
 * a function or an arrow assigned with `=` or as a property with `:`, or a method `m() {`. It runs
 * when something calls it, which only executing the script would tell (013 FR-030, precised on
 * 2026-12-12). An IIFE or a function passed as an argument (a timer, a promise) is not one.
 */
const DEFINITION_START = new RegExp(
  [
    String.raw`(?:^|[;{}\n])\s*(?:async\s+)?function\b\s*\*?\s*[\w$]+\s*\([^()]*\)\s*$`,
    String.raw`(?<![=!<>])[=:]\s*(?:async\s+)?(?:function\b\s*\*?\s*[\w$]*\s*\([^()]*\)|(?:\([^()]*\)|[\w$]+)\s*=>)\s*$`,
    String.raw`(?:^|[,{;}\n])\s*(?:(?:async|static|get|set)\s+)*(?!(?:if|for|while|switch|catch|with|function|return)\b)[\w$]+\s*\([^()]*\)\s*$`,
  ].join('|'),
);

/**
 * Whether the code at `index` is inside a block that `start` opens: walking back, some block that
 * is still open there begins with it.
 */
function inBlock(code: string, index: number, start: RegExp): boolean {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (code[i] === '}') depth++;
    else if (code[i] === '{') {
      if (depth > 0) depth--;
      else if (start.test(code.slice(Math.max(0, i - 200), i))) return true;
    }
  }
  return false;
}

/**
 * First match of a global pattern that runs on load: outside any event handler, whose code runs
 * on a click, and, with `definitions`, outside any function that is only defined.
 */
const onLoad = (code: string, pattern: RegExp, definitions = false) =>
  [...code.matchAll(pattern)].find(
    (m) =>
      !inBlock(code, m.index, HANDLER_START) &&
      !(definitions && inBlock(code, m.index, DEFINITION_START)),
  );

/** Script elements, including one left open by the read limit. */
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)(?:<\/script\s*>|$)/gi;
const SCRIPT_TYPE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const JS_TYPE = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i;

/** The JavaScript of a document: the content of its executable `<script>` elements only. */
function scriptText(html: string): string {
  const parts: string[] = [];
  for (const [, attributes = '', body = ''] of html.matchAll(SCRIPT)) {
    const type = SCRIPT_TYPE.exec(attributes);
    if (JS_TYPE.test((type?.[1] ?? type?.[2] ?? type?.[3] ?? '').trim())) parts.push(body);
  }
  return parts.join('\n');
}

/**
 * Detects a JavaScript redirect without executing anything (FR-033). Only a literal string
 * assigned to `location` is followable (data-model.md); anything computed is reported only.
 * Only script content counts: an HTML attribute such as `data-form-location="…"` is not code,
 * and an assignment inside an event handler only runs on a click.
 */
export function detectJsRedirect(
  html: string | null,
): { url: string | null; literal: boolean } | null {
  if (!html) return null;
  const code = scriptText(html);
  if (!code) return null;
  const literal = onLoad(code, LITERAL_ASSIGN) ?? onLoad(code, LITERAL_CALL);
  if (literal?.[2] && !literal[2].includes('${')) return { url: literal[2], literal: true };
  // Only for what is computed: a literal one is followed as since 001 (013 FR-030).
  return onLoad(code, ANY_REDIRECT, true) ? { url: null, literal: false } : null;
}

const ANCHOR_HREF = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const NAMED_ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|(amp|quot|apos|lt|gt));/gi,
    (match, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? match;
      const code = dec ? Number(dec) : parseInt(hex ?? '', 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    },
  );
}

/** Serialised absolute `http(s)` URL, or `null` for anything else (relative, other schemes). */
function absoluteHttp(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** `<a …>text</a>`: its attributes and its content. */
const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const CLASS = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

const attr = (attributes: string, pattern: RegExp): string | null => {
  const m = pattern.exec(attributes);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null;
};

/** `href` resolved against the page, only if the result is `http(s)` and another page. */
function resolvedHttp(href: string | null, pageUrl: string): string | null {
  if (href === null) return null;
  try {
    const url = new URL(href.trim(), pageUrl);
    const page = new URL(pageUrl);
    url.hash = page.hash = '';
    return url.href === page.href ? null : absoluteHttp(new URL(href.trim(), pageUrl).href);
  } catch {
    return null;
  }
}

/**
 * Exit link of an interstitial page (FR-037, research R22): an `<a href>` identical to a URL that
 * one of the page's own query parameters names or, failing that, an `<a>` whose visible text is
 * that URL, followed through its own `href` (amended 2026-12-08, Google's `/goto?url=…`).
 * Generic on purpose: no list of sites.
 */
export function findInterstitialLink(pageUrl: string, html: string | null): string | null {
  if (!html) return null;
  let params: URLSearchParams;
  try {
    params = new URL(pageUrl).searchParams;
  } catch {
    return null;
  }
  const named = new Set<string>();
  for (const [, value] of params) {
    const url = absoluteHttp(value);
    if (url) named.add(url);
  }
  if (named.size === 0) return null;
  for (const match of html.matchAll(ANCHOR_HREF)) {
    const url = absoluteHttp(decodeEntities(match[1] ?? match[2] ?? match[3] ?? ''));
    if (url && named.has(url)) return url;
  }
  for (const [, attributes = '', content = ''] of html.matchAll(ANCHOR)) {
    const text = absoluteHttp(decodeEntities(content.replace(/<[^>]*>/g, '')));
    if (!text || !named.has(text)) continue;
    const href = resolvedHttp(attr(attributes, HREF), pageUrl);
    if (href) return href;
  }
  return null;
}

/** Exit link of a cloaked-link exit page: its single `<a>` with the rule's class, if `http(s)`. */
export function findCloakedExit(
  pageUrl: string,
  html: string | null,
  rule: CloakedLinkRule,
): string | null {
  if (!html || !new RegExp(rule.pagePattern).test(new URL(pageUrl).pathname)) return null;
  const exits = [...html.matchAll(ANCHOR)].filter(([, attributes = '']) =>
    (attr(attributes, CLASS) ?? '').split(/\s+/).includes(rule.exitClass),
  );
  if (exits.length !== 1) return null;
  return resolvedHttp(attr(exits[0]?.[1] ?? '', HREF), pageUrl);
}

function siteOf(href: string): string | null {
  const parsed = parseUrl(href, { standard: true });
  return parsed.ok ? (parsed.value.registrableDomain ?? parsed.value.host.ascii) : null;
}

function flagsFor(from: string, to: string): HopFlag[] {
  const flags: HopFlag[] = [];
  if (from.startsWith('https:') && to.startsWith('http:')) flags.push('https-downgrade');
  if (siteOf(from) !== siteOf(to)) flags.push('domain-change');
  return flags;
}

export async function inspect(
  input: string,
  fetchHop: FetchHop,
  catalog?: RuleCatalog,
): Promise<Result<RedirectChain>> {
  const start = parseUrl(input);
  if (!start.ok) return start;
  if (start.value.scheme !== 'http' && start.value.scheme !== 'https') {
    return { ok: false, error: toolError('url.unsupported-scheme', 'scheme') };
  }

  const hops: Hop[] = [];
  // Loop key → index of the first hop that requested it, and, per hop, whether its response set
  // any cookie (016 research R5). Only the presence of the header counts: its value is never read.
  const seen = new Map<string, number>();
  const setCookie: boolean[] = [];
  let url = start.value.href;
  let lastReached: string | null = null;
  const done = (stopReason: StopReason, final: string | null): Result<RedirectChain> => ({
    ok: true,
    value: {
      input,
      hops,
      final,
      stopReason,
      totalMs: hops.reduce((sum, h) => sum + h.durationMs, 0),
      domains: new Set(hops.map((h) => siteOf(h.url))).size,
      ...(catalog ? { catalogVersion: catalog.version } : {}),
    },
  });

  for (;;) {
    const rule = cloakedRuleFor(url, catalog?.cloaked ?? []);
    const rewritten = rule ? cloakedRequestUrl(url, rule) : null;
    if (rewritten) url = rewritten;
    if (!seen.has(loopKey(url))) seen.set(loopKey(url), hops.length);
    const response = await fetchHop(url);
    const hop: Hop = {
      index: hops.length,
      url,
      status: null,
      type: 'final',
      location: null,
      durationMs: Math.round(response.durationMs),
      flags: [],
      ...(rewritten && rule ? { rule: rule.id } : {}),
    };
    hops.push(hop);
    setCookie.push(
      response.kind === 'response' &&
        response.headers.some(([name]) => name.toLowerCase() === 'set-cookie'),
    );

    if (response.kind === 'blocked') {
      hop.error = { code: response.code };
      return done('blocked', lastReached);
    }
    if (response.kind === 'error') {
      hop.error = { code: response.code };
      return done(response.code === 'inspect.timeout' ? 'timeout' : 'error', lastReached);
    }

    hop.status = response.status;
    lastReached = url;
    let next: string | null = null;
    const statusType = classifyStatus(response.status);
    // 013 research R5: a redirect goes first; a challenge mark stops the chain ahead of anything
    // read from its page, whose scripts would otherwise give the wrong reason.
    const challenge =
      statusType !== 'final' && response.location
        ? null
        : findChallenge(response.headers, catalog?.challenges ?? []);
    if (statusType !== 'final' && response.location) {
      hop.type = statusType;
      next = response.location;
    } else if (challenge) {
      hop.error = { code: 'inspect.challenge', params: { provider: challenge.provider } };
      hop.rule = challenge.id;
      return done('challenge', null);
    } else {
      // The page is only read on a 2xx. A catalog rule names the exit of its own pages, ahead
      // of everything else (FR-037a); the Refresh header acts as the document is created, so it
      // goes before what the page says, on any status that creates one (013 research R1, R5).
      const page = response.status >= 200 && response.status < 300;
      const exit = page && rule ? findCloakedExit(url, response.html, rule) : null;
      const refresh =
        exit || response.status === 204 || response.status === 205
          ? null
          : refreshHeader(response.headers);
      const metaTag = !page || exit ? null : metaRefresh(response.html);
      // Browsers schedule both and the earlier runs; on a tie, the meta, scheduled after the
      // header (013 T039, validation/refresh.md).
      const header = refresh && (!metaTag || refresh.delay < metaTag.delay) ? refresh.url : null;
      const meta = header ? null : (metaTag?.url ?? null);
      const js = !page || exit || header || meta ? null : detectJsRedirect(response.html);
      if (exit && rule) {
        hop.type = 'interstitial';
        hop.rule = rule.id;
        next = exit;
      } else if (header) {
        hop.type = 'refresh-header';
        next = header;
      } else if (meta) {
        hop.type = 'meta-refresh';
        next = meta;
      } else if (js) {
        hop.type = 'javascript';
        next = js.url;
        // 013 FR-030: a redirect only running the script would reveal is not the destination.
        if (next === null) {
          hop.error = { code: 'inspect.computed-redirect' };
          return done('computed-redirect', null);
        }
      } else if (page) {
        next = findInterstitialLink(url, response.html);
        if (next) hop.type = 'interstitial';
      }
    }
    if (next === null) return done('final', url);

    let resolved: string;
    try {
      const target = new URL(next, url);
      // RFC 9110 §10.2.2 and Fetch: a 3xx Location without a fragment keeps the request's.
      if (hop.type === 'permanent' || hop.type === 'temporary') {
        if (!next.includes('#')) target.hash = new URL(url).hash;
      }
      resolved = target.href;
    } catch {
      hop.error = { code: 'inspect.invalid-location' };
      return done('error', lastReached);
    }
    hop.location = resolved;
    hop.flags = flagsFor(url, resolved);
    const first = seen.get(loopKey(resolved));
    if (first !== undefined) {
      // 016 FR-010: a cookie set inside a loop of HTTP redirects means the site waits for it to be
      // sent back. A script hop in the loop says more about the scripts than about the cookie.
      const http = hops
        .slice(first)
        .every(
          (h) => h.type === 'permanent' || h.type === 'temporary' || h.type === 'refresh-header',
        );
      if (http && setCookie.slice(first).some(Boolean)) {
        hop.error = { code: 'inspect.cookie-loop' };
        return done('cookie-loop', null);
      }
      return done('loop', url);
    }
    if (hops.length > MAX_HOPS) return done('max-hops', url);
    url = resolved;
  }
}
