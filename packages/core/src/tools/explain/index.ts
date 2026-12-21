/**
 * Explain URL (FR-050–FR-054): fixed, deterministic rules, no AI. Every part and signal is a
 * message code; texts live in packages/i18n. Signals are informational notices, never a verdict.
 */
import type { Schema, ToolDefinition } from '../../registry.ts';
import type { MessageRef, ParsedUrl, Result } from '../../types.ts';
import { fragmentParams } from '../../url/fragment.ts';
import { hostToUnicode, parseUrl } from '../../url/parse.ts';
import { splitRaw } from '../../url/raw.ts';
import type { RuleCatalog } from '../clean/catalog.ts';
import { matchParamRule, matchWrapperRules } from '../clean/match.ts';
import { readWrapper, type WrapperReading } from '../clean/wrapper.ts';
import { matchCloakedLink } from '../inspect/cloaked.ts';
import { decodeFragment, encodeFragment, isRecord } from '../share.ts';
import { invisibleChar } from './invisible.ts';
import { encodedDestination, nestedUrl, nestedUrlInFragment } from './nested.ts';
import { payloadShapes } from './payload.ts';
import { appScheme, publishedSite } from './platform.ts';
import { isMixedScript, isWholeScriptConfusable } from './scripts.ts';
import { secrets } from './secrets.ts';
import { separatorsIn } from './separators.ts';

export const SIGNAL_IDS = [
  'userinfo-deception',
  'backslash',
  'ip-host',
  'homograph',
  'mixed-scripts',
  'invisible-char',
  'unicode-separator-absorbed',
  'unicode-separator-mapped',
  'excessive-encoding',
  'double-encoding',
  'dangerous-scheme',
  'app-scheme',
  'unusual-port',
  'nested-url',
  'nested-url-fragment',
  'wrapper-unreadable',
  'encoded-destination',
  'abuse-tld',
  'shared-platform',
  'cloaked-link',
  'payload-traversal',
  'payload-crlf',
  'payload-repeated-param',
  'payload-internal-target',
  'secret-jwt',
  'secret-token',
  'secret-email',
] as const;
export type SignalId = (typeof SIGNAL_IDS)[number];

export interface Signal {
  id: SignalId;
  severity: 'info' | 'caution';
  message: MessageRef;
  evidence: string;
}

export interface ExplainedPart {
  component: string;
  value: string;
  message: MessageRef;
  platform?: string;
}

export interface Explanation {
  url: ParsedUrl;
  parts: ExplainedPart[];
  signals: Signal[];
  catalogVersion: string;
}

const DANGEROUS = new Set(['javascript', 'data', 'vbscript', 'file']);
const COMMON_PORTS = new Set([80, 443, 8080, 8443]);
const ENCODED_ALNUM = /%(?:3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])/;
const DOUBLE = /%25[0-9A-Fa-f]{2}/;
/** Schemes whose authority a WHATWG parser reads with `\` as `/` (012 FR-012). */
const SPECIAL = new Set(['http', 'https', 'ws', 'wss', 'ftp', 'file']);
/** The authority as a program that does not treat `\` as `/` reads it: up to `/`, `?` or `#`. */
const RAW_AUTHORITY = /^[a-z][a-z0-9+.-]*:[/\\]{2}([^/?#]*)/i;

/**
 * 015: a wrapper whose destination is encoded (Proofpoint URL Defense). Its other params are data of
 * the service (organisation, message, recipient, signature), and in version 3 everything after the
 * path is the encoded text: none of it is shown or read for signals (FR-010).
 */
function encodedWrapper(url: ParsedUrl, catalog: RuleCatalog): WrapperReading | null {
  const reading = url.host.kind === 'domain' ? readWrapper(url, catalog) : null;
  return reading?.rule.encoding ? reading : null;
}

/** As Smart Check names a real site: in ASCII when its letters imitate others. */
function honestDomain(url: ParsedUrl): string {
  const domain = url.registrableDomain ?? url.host.ascii;
  const labels = url.host.unicode.split('.');
  return labels.some(isWholeScriptConfusable) || labels.some(isMixedScript)
    ? domain
    : hostToUnicode(domain);
}

function parts(url: ParsedUrl, catalog: RuleCatalog): ExplainedPart[] {
  const out: ExplainedPart[] = [];
  const wrapped = encodedWrapper(url, catalog);
  const v3 = wrapped?.rule.encoding === 'proofpoint-v3';
  const add = (component: string, value: string, message: MessageRef, platform?: string) =>
    out.push({ component, value, message, ...(platform ? { platform } : {}) });

  const scheme = url.scheme;
  if (scheme === 'https' || scheme === 'http')
    add('scheme', scheme, { code: `explain.part.scheme.${scheme}` });
  else
    add('scheme', scheme, {
      code: DANGEROUS.has(scheme) ? 'explain.part.scheme.dangerous' : 'explain.part.scheme.other',
      params: { scheme },
    });

  if (url.username || url.password) {
    add('userinfo', url.username + (url.password ? `:${url.password}` : ''), {
      code: 'explain.part.userinfo',
    });
  }
  if (url.host.kind !== 'none') add('host', url.host.unicode, { code: 'explain.part.host' });
  const domain = url.registrableDomain ? hostToUnicode(url.registrableDomain) : null;
  if (domain) add('registrable-domain', domain, { code: 'explain.part.registrable-domain' });
  if (url.subdomain && domain)
    add('subdomain', hostToUnicode(url.subdomain), {
      code: 'explain.part.subdomain',
      params: { domain },
    });
  if (!url.port.isDefault && url.port.value !== null) {
    add('port', String(url.port.value), {
      code: 'explain.part.port',
      params: { port: url.port.value },
    });
  }
  const destination = wrapped?.readable
    ? {
        code: 'explain.part.wrapper-encoded' as const,
        params: {
          platform: wrapped.rule.platform,
          destination: wrapped.destination,
          domain: honestDomain(wrapped.parsed),
        },
      }
    : null;
  // Version 3: everything after `/v3/` is one encoded text, shown as its destination or not at all.
  if (v3) {
    if (wrapped.readable && destination)
      add('path', wrapped.destination, destination, wrapped.rule.platform);
    return out;
  }
  if (url.path.raw !== '' && url.path.raw !== '/')
    add('path', url.path.decoded, { code: 'explain.part.path' });
  // FR-051a: the same wrapper rules Smart Cleaner unwraps with.
  const wrappers =
    url.host.kind === 'domain' ? matchWrapperRules(url.host.ascii, url.path.raw, catalog) : [];
  for (const p of url.query) {
    if (wrapped && !wrapped.rule.params.includes(p.name)) continue;
    const value = p.value === null ? p.name : `${p.name}=${p.value}`;
    if (wrapped) {
      if (destination) add('param', value, destination, wrapped.rule.platform);
      else add('param', value, { code: 'explain.part.param.functional', params: { name: p.name } });
      continue;
    }
    const wrapper = /^https?:\/\/[^/]/i.test(p.value ?? '')
      ? wrappers.find((w) => w.params.includes(p.name))
      : undefined;
    const rule = matchParamRule(p.name, url.registrableDomain, catalog);
    if (wrapper)
      add(
        'param',
        value,
        {
          code: 'explain.part.param.wrapper-destination',
          params: { name: p.name, platform: wrapper.platform },
        },
        wrapper.platform,
      );
    else if (rule)
      add(
        'param',
        value,
        { code: 'explain.part.param.tracking', params: { name: p.name, platform: rule.platform } },
        rule.platform,
      );
    else add('param', value, { code: 'explain.part.param.functional', params: { name: p.name } });
  }
  if (url.fragment !== null) {
    const cloaked = matchCloakedLink(url.href, catalog.cloaked ?? []);
    if (cloaked?.form === 'fragment') {
      const { platform } = cloaked.rule;
      add(
        'fragment',
        url.fragment,
        { code: 'explain.part.fragment.cloaked', params: { platform } },
        platform,
      );
    } else {
      add('fragment', url.fragment, { code: 'explain.part.fragment' });
      // 018 FR-020, research R6: each param of a query-shaped fragment, like those of the query.
      for (const p of fragmentParams(url.fragment) ?? []) {
        const value = `${p.name}=${p.value ?? ''}`;
        const rule = matchParamRule(p.name, url.registrableDomain, catalog);
        if (rule)
          add(
            'fragment-param',
            value,
            {
              code: 'explain.part.param.tracking',
              params: { name: p.name, platform: rule.platform },
            },
            rule.platform,
          );
        else
          add('fragment-param', value, {
            code: 'explain.part.fragment.param',
            params: { name: p.name },
          });
      }
    }
  }
  return out;
}

/** Exported for Smart Check (011 research R2): the same signals, never a second implementation. */
export function signals(url: ParsedUrl, catalog: RuleCatalog): Signal[] {
  const found: Signal[] = [];
  const caution = (id: SignalId, evidence: string, params?: MessageRef['params']) =>
    found.push({
      id,
      severity: 'caution',
      message: { code: `explain.signal.${id}`, ...(params ? { params } : {}) },
      evidence,
    });
  const info = (id: SignalId, evidence: string, params?: MessageRef['params']) =>
    found.push({
      id,
      severity: 'info',
      message: { code: `explain.signal.${id}`, ...(params ? { params } : {}) },
      evidence,
    });

  const wrapped = encodedWrapper(url, catalog);
  const v3 = wrapped?.rule.encoding === 'proofpoint-v3';
  if (wrapped && !wrapped.readable)
    info('wrapper-unreadable', url.host.ascii, { platform: wrapped.rule.platform });

  const real = url.registrableDomain ? hostToUnicode(url.registrableDomain) : url.host.unicode;
  if (url.username || url.password) {
    const shown = decodeURIComponentSafe(url.username + (url.password ? `:${url.password}` : ''));
    caution('userinfo-deception', shown, { shown, real });
  }

  // 012 FR-012: a backslash in the authority, deliberate, on top of parse.warning.backslash.
  const authority = SPECIAL.has(url.scheme)
    ? RAW_AUTHORITY.exec(url.schemeAssumed ? `https://${url.input}` : url.input)?.[1]
    : undefined;
  if (authority?.includes('\\')) caution('backslash', authority, { host: url.host.unicode });

  if (url.host.kind === 'ipv4' || url.host.kind === 'ipv6') {
    const text = url.schemeAssumed ? `https://${url.input}` : url.input;
    caution('ip-host', splitRaw(text).host || url.host.ascii);
  }

  if (url.host.kind === 'domain') {
    const labels = url.host.unicode.split('.');
    if (labels.some(isWholeScriptConfusable))
      caution('homograph', url.host.ascii, { ascii: url.host.ascii });
    if (labels.some(isMixedScript))
      caution('mixed-scripts', url.host.ascii, { ascii: url.host.ascii });
  }

  // 012 FR-010: one signal, naming the first invisible character of the host as written.
  const invisible = invisibleChar(url);
  if (invisible)
    caution('invisible-char', invisible.rawHost, {
      codePoint: invisible.codePoint,
      name: invisible.name,
      host: url.host.unicode,
    });

  // 012 FR-020, FR-021: the host is named in ASCII, where an absorbed separator shows the real domain.
  const separators = separatorsIn(url, catalog);
  for (const effect of ['absorbed', 'mapped'] as const) {
    const sep = separators[effect];
    if (!sep) continue;
    const params = {
      codePoint: sep.separator.codePoint,
      looksLike: sep.separator.looksLike,
      host: url.host.ascii,
    };
    if (effect === 'absorbed') caution('unicode-separator-absorbed', sep.rawHost, params);
    else info('unicode-separator-mapped', sep.rawHost, params);
  }

  // 015: the service data and the v3 text are not the link's own (FR-010).
  const ownQuery = v3
    ? []
    : url.query.filter((p) => !wrapped || wrapped.rule.params.includes(p.name));
  const rawPieces = [
    ...(v3 ? [] : [url.path.raw]),
    ...ownQuery.flatMap((p) => [p.rawName, p.rawValue ?? '']),
  ];
  const encoded = rawPieces.find(
    // Only escapes of ASCII count: text in another script always arrives encoded (UTF-8 bytes).
    (piece) => ENCODED_ALNUM.test(piece) || (piece.match(/%[0-7][0-9A-Fa-f]/g)?.length ?? 0) >= 10,
  );
  if (encoded) caution('excessive-encoding', encoded);
  const double = rawPieces.map((piece) => DOUBLE.exec(piece)?.[0]).find(Boolean);
  if (double) caution('double-encoding', double);

  if (DANGEROUS.has(url.scheme))
    caution('dangerous-scheme', `${url.scheme}:`, { scheme: url.scheme });

  // 012 FR-022: a scheme that opens an installed program with the arguments of the URL.
  const app = appScheme(url, catalog);
  if (app) caution('app-scheme', `${url.scheme}:`, { scheme: app.scheme, opens: app.opens });

  if (!url.port.isDefault && url.port.value !== null && !COMMON_PORTS.has(url.port.value)) {
    info('unusual-port', String(url.port.value), { port: url.port.value });
  }

  // An encoded wrapper already says where it leads, or that it cannot be read.
  const nested = wrapped ? null : nestedUrl(url);
  if (nested) info('nested-url', nested, { nested });
  const inFragment = wrapped ? null : nestedUrlInFragment(url);
  if (inFragment) info('nested-url-fragment', inFragment, { nested: inFragment });

  // 012 stage C (FR-030): interpretations of a web address, all informative.
  if (!wrapped && (url.scheme === 'http' || url.scheme === 'https')) {
    const carried = new Set(
      url.host.kind === 'domain'
        ? matchWrapperRules(url.host.ascii, url.path.raw, catalog).flatMap((w) => w.params)
        : [],
    );
    const encoded = encodedDestination(url, carried);
    if (encoded)
      info('encoded-destination', encoded.evidence, {
        nested: encoded.nested,
        encoding: encoded.encoding,
      });
    const shapes = payloadShapes(url);
    if (shapes.traversal) info('payload-traversal', shapes.traversal.evidence, shapes.traversal);
    if (shapes.crlf) info('payload-crlf', shapes.crlf.evidence, shapes.crlf);
    if (shapes.repeated)
      info('payload-repeated-param', shapes.repeated.evidence, { name: shapes.repeated.name });
    if (shapes.internal)
      info('payload-internal-target', shapes.internal.evidence, {
        name: shapes.internal.name,
        target: shapes.internal.target,
      });
    // FR-033, FR-034: the evidence is cut; neither it nor the signal is stored or logged.
    const found = secrets(url, catalog);
    if (found.jwt) info('secret-jwt', found.jwt.evidence, { name: found.jwt.name });
    if (found.token) info('secret-token', found.token.evidence, { name: found.token.name });
    if (found.email) info('secret-email', found.email.evidence, { where: found.email.where });
  }

  // A final dot (`ejemplo.zip.`) names the same domain.
  const tld =
    url.host.kind === 'domain' ? (url.host.ascii.replace(/\.$/, '').split('.').pop() ?? '') : '';
  if (tld && catalog.abuseTlds.includes(tld)) info('abuse-tld', tld, { tld });

  // 012 FR-024: only where third parties publish, never on the whole registrable domain.
  const site = url.host.kind === 'domain' ? publishedSite(url, catalog) : null;
  if (site) info('shared-platform', url.host.ascii, { platform: site.name, domain: site.domain });

  // FR-054a: the destination is not in the URL; only Redirect Inspector can reveal it.
  const cloaked =
    url.host.kind === 'domain' ? matchCloakedLink(url.href, catalog.cloaked ?? []) : null;
  if (cloaked)
    info('cloaked-link', `${url.host.unicode}${url.path.decoded}`.replace(/\/[^/]{40,}$/, ''), {
      platform: cloaked.rule.platform,
    });

  return found.sort((a, b) => SIGNAL_IDS.indexOf(a.id) - SIGNAL_IDS.indexOf(b.id));
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function explain(input: { url: string; catalog: RuleCatalog }): Result<Explanation> {
  const parsed = parseUrl(input.url);
  if (!parsed.ok) return parsed;
  const url = parsed.value;
  return {
    ok: true,
    value: {
      url,
      parts: parts(url, input.catalog),
      signals: signals(url, input.catalog),
      catalogVersion: input.catalog.version,
    },
  };
}

const schemaIn: Schema<{ url: string }> = {
  safeParse: (data) =>
    isRecord(data) && typeof data.url === 'string'
      ? { success: true, data: { url: data.url } }
      : { success: false },
};

const schemaOut: Schema<Explanation> = {
  safeParse: (data) =>
    isRecord(data) && Array.isArray(data.signals)
      ? { success: true, data: data as unknown as Explanation }
      : { success: false },
};

export const explainTool: ToolDefinition<{ url: string }, Explanation> = {
  id: 'explain',
  version: '1.0.0',
  runsOn: 'client',
  input: schemaIn,
  output: schemaOut,
  run({ url }, ctx) {
    if (!ctx.catalog) throw new Error('explain needs the rules catalog in its context');
    return explain({ url, catalog: ctx.catalog });
  },
  sendTo: ['clean', 'parse', 'diff', 'inspect', 'security', 'reputation'],
  share: {
    encode: ({ url }) => encodeFragment([['u', url]]),
    decode(fragment) {
      const url = decodeFragment(fragment).get('u');
      return url ? { url } : null;
    },
  },
};
