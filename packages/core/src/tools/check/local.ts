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
import { readWrapper } from '../clean/wrapper.ts';
import { signals } from '../explain/index.ts';
import { isShortener } from '../suggest.ts';
import type { CheckCondition, LevelRule, LocalCondition, SmartCheck } from './types.ts';

export interface LocalCheck {
  url: ParsedUrl;
  /** In the order of the level table. */
  conditions: CheckCondition[];
  realDomain: string | null;
  apparentDomain: string | null;
  tracking: SmartCheck['tracking'];
  wrapped: SmartCheck['wrapped'];
  /** 015 FR-011: a pass-through link whose encoded destination cannot be read. */
  unreadable: { platform: string } | null;
}

export function conditionOf(
  rule: LevelRule,
  where: CheckCondition['where'] = 'link',
): CheckCondition {
  const code = `check.reason.${rule.id}` as MessageCode;
  return {
    id: rule.id,
    effect: rule.effect,
    item: rule.item,
    tool: rule.tool,
    where,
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

/** What one URL says by itself: the Explain URL findings and the shortener (phase-1 rows). */
function findingsOf(url: ParsedUrl, catalog: RuleCatalog) {
  const findings = new Set<string>(signals(url, catalog).map((s) => s.message.code));
  const local = new Set<LocalCondition>();
  if (isShortener(url, catalog)) local.add('shortener');
  return { findings, local };
}

const matches = (rule: LevelRule, found: ReturnType<typeof findingsOf>) =>
  'finding' in rule.when
    ? found.findings.has(rule.when.finding)
    : 'local' in rule.when && found.local.has(rule.when.local);

export function checkLocal(input: string, catalog: RuleCatalog): Result<LocalCheck> {
  if (!catalog.check) throw new Error('check needs the level table in its catalog');
  const parsed = parseUrl(input);
  if (!parsed.ok) return parsed;
  const url = parsed.value;

  const link = findingsOf(url, catalog);
  const cleaned = clean({ url: input, mode: 'safe', catalog });
  const removed = cleaned.ok ? cleaned.value.removed : [];
  const params = removed.filter((r) => r.kind === 'param');
  const wrapperItem = removed.find((r) => r.kind === 'wrapper');

  if (wrapperItem) link.local.add('wrapper');
  if (params.length > 0) link.local.add('tracking');
  // The wrapper explains the address it carries: «another address inside» would say it twice.
  if (wrapperItem) link.findings.delete('explain.signal.nested-url');

  // FR-015 (research R11): the destination a pass-through link carries (the innermost, as the
  // clean unwraps it) goes through the same phase-1 rows. Without it, wrapping a bad link in a
  // Google one hid every signal.
  const parsedDestination = wrapperItem && cleaned.ok ? parseUrl(cleaned.value.output) : null;
  const destinationUrl = parsedDestination?.ok ? parsedDestination.value : null;
  const there = destinationUrl ? findingsOf(destinationUrl, catalog) : null;

  const conditions = catalog.check.levels
    .filter((rule) => rule.phase === 1)
    .flatMap((rule) => [
      ...(matches(rule, link) ? [conditionOf(rule, 'link')] : []),
      ...(there && matches(rule, there) ? [conditionOf(rule, 'destination')] : []),
    ]);

  let wrapped: SmartCheck['wrapped'] = null;
  if (wrapperItem && cleaned.ok) {
    const domain = destinationUrl?.registrableDomain ?? null;
    wrapped = {
      destination: cleaned.value.output,
      domain: domain ? hostToUnicode(domain) : null,
      platform: wrapperItem.platform ?? '',
    };
  }

  // FR-011: with a pass-through link, the real site is where it leads.
  const site = destinationUrl && there ? { url: destinationUrl, ...there } : { url, ...link };
  // 015 FR-011: where a link leads that cannot be read is not known, and never the wrapper's host.
  const reading = site.url.host.kind === 'domain' ? readWrapper(site.url, catalog) : null;
  const unreadable = reading && !reading.readable ? { platform: reading.rule.platform } : null;

  return {
    ok: true,
    value: {
      url,
      conditions,
      realDomain: unreadable ? null : realDomainOf(site.url, site.findings),
      apparentDomain: site.url.username ? decode(site.url.username) : null,
      tracking:
        params.length > 0 && cleaned.ok
          ? {
              removed: params.length,
              platforms: [...new Set(params.map((p) => p.platform ?? ''))].filter(Boolean),
              cleaned: cleaned.value.output,
            }
          : null,
      wrapped,
      unreadable,
    },
  };
}
