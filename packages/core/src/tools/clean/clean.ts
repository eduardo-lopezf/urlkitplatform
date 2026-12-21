/**
 * Smart Cleaner (FR-010–FR-015). Safe mode applies only catalogued tracking params and redirect
 * wrappers; max mode adds per-site rules (canonical product URLs, functional-looking params).
 * The catalog is injected: the core never imports packages/rules (Principio X).
 */
import type { MessageRef, ParsedUrl, QueryParam, Result } from '../../types.ts';
import { toolError } from '../../types.ts';
import { fragmentParams } from '../../url/fragment.ts';
import { parseUrl } from '../../url/parse.ts';
import { serializeUrl, toParts } from '../../url/serialize.ts';
import type { RuleCatalog, RuleMode } from './catalog.ts';
import { matchCloakedLink } from '../inspect/cloaked.ts';
import { matchDomainRules, matchParamRule } from './match.ts';
import { readWrapper } from './wrapper.ts';

export interface CleanInput {
  url: string;
  mode?: RuleMode;
  /** Param names to keep even if a rule matches them (FR-014). */
  keep?: string[];
}

export interface RemovedItem {
  kind: 'param' | 'wrapper' | 'path';
  name: string;
  value?: string;
  /** 018 research R5: only on `param`, where it was. */
  location?: 'query' | 'fragment';
  ruleId: string;
  platform?: string;
  reason: MessageRef;
}

export interface CleanResult {
  input: string;
  output: string;
  mode: RuleMode;
  changed: boolean;
  removed: RemovedItem[];
  /** Wrapper URLs that were peeled off, outermost first. */
  unwrapped: string[];
  /** In safe mode, what "limpieza máxima" would add; `null` otherwise or when it adds nothing. */
  maxPreview: { output: string; extra: RemovedItem[] } | null;
  /** FR-015a: the destination is hidden in a cloaked link; only following it reveals it. */
  notice?: MessageRef;
  catalogVersion: string;
}

const MAX_WRAPPER_DEPTH = 10;

type Tagged = RemovedItem & { mode: RuleMode };

export function clean(input: CleanInput & { catalog: RuleCatalog }): Result<CleanResult> {
  const { catalog, mode = 'safe' } = input;
  const keep = new Set((input.keep ?? []).map((k) => k.toLowerCase()));

  const parsed = parseUrl(input.url);
  if (!parsed.ok) return parsed;
  if (parsed.value.scheme !== 'http' && parsed.value.scheme !== 'https') {
    return { ok: false, error: toolError('url.unsupported-scheme', 'scheme') };
  }

  const unwrapped: string[] = [];
  const wrappers: Tagged[] = [];
  let current = parsed.value;
  for (let depth = 0; depth < MAX_WRAPPER_DEPTH; depth++) {
    const next = unwrapOnce(current, catalog);
    if (!next) break;
    // FR-011 (015): an encoded destination that cannot be read leaves the link as it came. Its
    // params may be part of the encoded text, so removing any could change what it says.
    if (next === 'unreadable') {
      return {
        ok: true,
        value: {
          input: input.url,
          output: current.input,
          mode,
          changed: wrappers.length > 0,
          removed: wrappers.map(untag),
          unwrapped,
          maxPreview: null,
          catalogVersion: catalog.version,
        },
      };
    }
    unwrapped.push(current.href);
    wrappers.push(next.item);
    current = next.url;
  }

  const result = cleanParams(current, catalog, mode, keep);
  if (!result.ok) return result;
  const removed = [...wrappers, ...result.value.removed];

  let maxPreview: CleanResult['maxPreview'] = null;
  if (mode === 'safe') {
    const max = cleanParams(current, catalog, 'max', keep);
    if (!max.ok) return max;
    const extra = max.value.removed.filter((item) => item.mode === 'max');
    if (extra.length > 0) maxPreview = { output: max.value.output, extra: extra.map(untag) };
  }

  const cloaked =
    current.host.kind === 'domain' ? matchCloakedLink(current.href, catalog.cloaked ?? []) : null;

  return {
    ok: true,
    value: {
      input: input.url,
      output: result.value.output,
      mode,
      changed: removed.length > 0,
      removed: removed.map(untag),
      unwrapped,
      maxPreview,
      ...(cloaked
        ? {
            notice: {
              code: 'clean.notice.cloaked-link',
              params: { platform: cloaked.rule.platform },
            },
          }
        : {}),
      catalogVersion: catalog.version,
    },
  };
}

function untag({ mode: _mode, ...item }: Tagged): RemovedItem {
  return item;
}

function unwrapOnce(
  url: ParsedUrl,
  catalog: RuleCatalog,
): { url: ParsedUrl; item: Tagged } | 'unreadable' | null {
  const reading = readWrapper(url, catalog);
  if (!reading) return null;
  if (!reading.readable) return 'unreadable';
  const { rule } = reading;
  return {
    url: reading.parsed,
    item: {
      kind: 'wrapper',
      name: url.host.ascii,
      ruleId: rule.id,
      platform: rule.platform,
      reason: { code: rule.reason, params: { platform: rule.platform } },
      mode: rule.mode,
    },
  };
}

function cleanParams(
  url: ParsedUrl,
  catalog: RuleCatalog,
  mode: RuleMode,
  keep: Set<string>,
): Result<{ output: string; removed: Tagged[] }> {
  const removed: Tagged[] = [];
  const parts = toParts(url);
  const kept = (param: QueryParam) => keep.has(param.name.toLowerCase());
  const removeParam = (
    param: QueryParam,
    location: 'query' | 'fragment',
    meta: Omit<Tagged, 'kind' | 'name' | 'value' | 'location'>,
  ) =>
    removed.push({
      kind: 'param',
      name: param.name,
      ...(param.value === null ? {} : { value: param.value }),
      location,
      ...meta,
    });
  // 018 research R2: the query and a query-shaped fragment go through the same filter.
  const filterParams = (params: QueryParam[], location: 'query' | 'fragment') =>
    params.filter((param) => {
      const rule = kept(param) ? null : matchParamRule(param.name, url.registrableDomain, catalog);
      if (!rule || (rule.mode === 'max' && mode === 'safe')) return true;
      removeParam(param, location, {
        ruleId: rule.id,
        platform: rule.platform,
        reason: { code: rule.reason },
        mode: rule.mode,
      });
      return false;
    });

  let query = filterParams(url.query, 'query');
  const inFragment = fragmentParams(url.fragment);
  const fragment = inFragment ? filterParams(inFragment, 'fragment') : null;

  if (mode === 'max') {
    for (const rule of matchDomainRules(url.registrableDomain, catalog)) {
      const match = new RegExp(rule.pathPattern).exec(url.path.raw);
      if (!match) continue;
      const meta = {
        ruleId: rule.id,
        platform: rule.platform,
        reason: { code: rule.reason },
        mode: rule.mode,
      };
      const canonical = rule.canonicalPath.replace(
        /\$(\d)/g,
        (_, n: string) => match[Number(n)] ?? '',
      );
      if (canonical !== url.path.raw) {
        removed.push({ kind: 'path', name: url.path.raw, value: canonical, ...meta });
        parts.path = canonical;
      }
      if (rule.query === 'drop') {
        query = query.filter((param) => {
          if (kept(param)) return true;
          removeParam(param, 'query', meta);
          return false;
        });
      }
      break;
    }
  }

  // Without params left, the `?` goes too; a URL that had a bare `?` and lost nothing keeps it.
  if (parts.query !== null) {
    const lostParams = removed.some((r) => r.location === 'query');
    parts.query =
      query.length === 0 && lostParams
        ? null
        : query.map(({ rawName, rawValue }) => ({ rawName, rawValue }));
  }
  // 018 FR-011: what is left of the fragment keeps its raw text; without anything left, no `#`. A
  // site rule never looks at the fragment (research R3), and a fragment that lost nothing is untouched.
  if (inFragment && fragment && fragment.length < inFragment.length) {
    parts.fragment =
      fragment.length === 0
        ? null
        : fragment.map(({ rawName, rawValue }) => `${rawName}=${rawValue ?? ''}`).join('&');
  }
  const output = serializeUrl(parts);
  if (!output.ok) return output;
  return { ok: true, value: { output: output.value, removed } };
}
