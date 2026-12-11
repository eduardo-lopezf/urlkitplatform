/**
 * Phase 1 of Smart Check (011 research R2, FR-010–FR-014): what the link itself says, without
 * network. It composes the existing pure functions (Explain URL's signals, Smart Cleaner in safe
 * mode, the known shorteners) and maps each finding to its row of the catalog's level table.
 */
import type { MessageCode } from '../../codes.ts';
import type { ParsedUrl, Result } from '../../types.ts';
import { hostToUnicode, parseUrl } from '../../url/parse.ts';
import type { RuleCatalog } from '../clean/catalog.ts';
import { clean } from '../clean/clean.ts';
import { signals } from '../explain/index.ts';
import { SHORTENER_HOSTS } from '../suggest.ts';
import type { CheckCondition, LevelRule, LocalCondition, SmartCheck } from './types.ts';

export interface LocalCheck {
  url: ParsedUrl;
  /** In the order of the level table. */
  conditions: CheckCondition[];
  realDomain: string | null;
  apparentDomain: string | null;
  tracking: SmartCheck['tracking'];
  wrapped: SmartCheck['wrapped'];
}

export function conditionOf(rule: LevelRule): CheckCondition {
  const code = `check.reason.${rule.id}` as MessageCode;
  return {
    id: rule.id,
    effect: rule.effect,
    item: rule.item,
    tool: rule.tool,
    reason: 'finding' in rule.when ? { code, params: { finding: rule.when.finding } } : { code },
  };
}

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/**
 * The registrable domain in Unicode, except when its letters imitate others: then the Unicode
 * form reads as the site it imitates, so the ASCII form is the honest one (as Explain URL does).
 */
function realDomainOf(url: ParsedUrl, findings: Set<string>): string | null {
  if (!url.registrableDomain) return null;
  const deceptive =
    findings.has('explain.signal.homograph') || findings.has('explain.signal.mixed-scripts');
  return deceptive ? url.registrableDomain : hostToUnicode(url.registrableDomain);
}

export function checkLocal(input: string, catalog: RuleCatalog): Result<LocalCheck> {
  if (!catalog.check) throw new Error('check needs the level table in its catalog');
  const parsed = parseUrl(input);
  if (!parsed.ok) return parsed;
  const url = parsed.value;

  const findings = new Set<string>(signals(url, catalog).map((s) => s.message.code));
  const cleaned = clean({ url: input, mode: 'safe', catalog });
  const removed = cleaned.ok ? cleaned.value.removed : [];
  const params = removed.filter((r) => r.kind === 'param');
  const wrapperItem = removed.find((r) => r.kind === 'wrapper');

  const local = new Set<LocalCondition>();
  if (SHORTENER_HOSTS.has(url.host.ascii.replace(/^www\./, ''))) local.add('shortener');
  if (wrapperItem) local.add('wrapper');
  if (params.length > 0) local.add('tracking');
  // The wrapper explains the address it carries: «another address inside» would say it twice.
  if (wrapperItem) findings.delete('explain.signal.nested-url');

  const conditions = catalog.check.levels
    .filter((rule) => rule.phase === 1)
    .filter((rule) =>
      'finding' in rule.when
        ? findings.has(rule.when.finding)
        : 'local' in rule.when && local.has(rule.when.local),
    )
    .map(conditionOf);

  let wrapped: SmartCheck['wrapped'] = null;
  if (wrapperItem && cleaned.ok) {
    const destination = parseUrl(cleaned.value.output);
    const domain = destination.ok ? destination.value.registrableDomain : null;
    wrapped = {
      destination: cleaned.value.output,
      domain: domain ? hostToUnicode(domain) : null,
      platform: wrapperItem.platform ?? '',
    };
  }

  return {
    ok: true,
    value: {
      url,
      conditions,
      realDomain: realDomainOf(url, findings),
      apparentDomain: url.username ? decode(url.username) : null,
      tracking:
        params.length > 0 && cleaned.ok
          ? {
              removed: params.length,
              platforms: [...new Set(params.map((p) => p.platform ?? ''))].filter(Boolean),
              cleaned: cleaned.value.output,
            }
          : null,
      wrapped,
    },
  };
}
