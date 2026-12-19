/**
 * Phase 2 of Smart Check (011 research R4, FR-020–FR-027): follow the link with Redirect
 * Inspector's rules, look the reached hops up in the reputation lists (010) and turn both into
 * conditions of the level table. The adapters observe; every decision is here.
 */
import type { RedirectChain } from '../inspect/types.ts';
import type { ChainObservation } from '../headers/types.ts';
import { reputationOfChain } from '../reputation/index.ts';
import type { LookupReputation, ReputationCheck } from '../reputation/types.ts';
import type { RuleCatalog } from '../clean/catalog.ts';
import { clean } from '../clean/clean.ts';
import { hostToUnicode, parseUrl } from '../../url/parse.ts';
import { conditionOf, type LocalCheck } from './local.ts';
import type { ChainCondition, CheckCondition, ReputationCondition, SmartCheck } from './types.ts';

/** What the chain says, as the conditions of R4's table. */
export function chainConditions(chain: RedirectChain): ChainCondition[] {
  const found = new Set<ChainCondition>();
  if (chain.hops.some((h) => h.flags.includes('https-downgrade'))) found.add('https-downgrade');
  if (chain.stopReason === 'final') {
    const final = chain.final ? parseUrl(chain.final) : null;
    if (final?.ok && final.value.scheme === 'http') found.add('final-http');
    return [...found];
  }
  const code = chain.hops.at(-1)?.error?.code;
  if (chain.stopReason === 'loop') found.add('loop');
  // 016 FR-011: the site asks for cookies, so the destination was not seen.
  else if (chain.stopReason === 'cookie-loop') found.add('cookie-loop');
  else if (chain.stopReason === 'max-hops') found.add('max-hops');
  else if (code === 'inspect.tls') found.add('tls-invalid');
  else if (code === 'inspect.blocked.unresolvable') found.add('unresolvable');
  else if (code?.startsWith('inspect.blocked') || chain.stopReason === 'blocked')
    found.add('blocked');
  else if (code === 'inspect.timeout' || chain.stopReason === 'timeout') found.add('timeout');
  // 013 FR-025: a challenge page was reached, but it is not the destination.
  else if (chain.stopReason === 'challenge') found.add('challenge');
  else if (chain.stopReason === 'computed-redirect') found.add('computed-redirect');
  // 017 FR-021: the page submits a form on load, which is never submitted.
  else if (chain.stopReason === 'form-submit') found.add('form-submit');
  // Any other way of not arriving is a network failure: a chain that did not end on a page can
  // never leave the destination unexplained (FR-025).
  else found.add('network');
  return [...found];
}

/** Where a form submitted on load would go (017 FR-021); nothing for any other ending. */
function formOf(
  chain: RedirectChain,
  domainOf: (url: string | null) => string | null,
): { formAction?: string | null; formDomain?: string | null } {
  if (chain.stopReason !== 'form-submit') return {};
  const formAction = chain.hops.at(-1)?.location ?? null;
  return { formAction, formDomain: domainOf(formAction) };
}

const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** What the lists say (FR-032): the shared-platform test only softens a domain match. */
export function reputationConditions(
  reputation: ReputationCheck | null,
  catalog: RuleCatalog,
): ReputationCondition[] {
  // Nothing consulted, or nothing looked up, is never «not listed» (010 FR-004).
  if (!reputation || reputation.scope.consulted.length === 0 || reputation.hops.length === 0)
    return ['not-consulted'];
  const shared = catalog.check?.sharedPlatforms ?? [];
  const found = new Set<ReputationCondition>();
  for (const hop of reputation.hops)
    for (const state of hop.sources) {
      if (state.state !== 'listed') continue;
      if (state.match === 'url') found.add('url');
      else
        found.add(
          shared.some((p) => onDomain(state.matchedDomain, p.domain)) ? 'domain-shared' : 'domain',
        );
    }
  return [...found];
}

export interface FullCheck {
  conditions: CheckCondition[];
  destination: NonNullable<SmartCheck['destination']>;
  reputation: ReputationCheck | null;
  /** The chain ended on a page: only then can the encryption be said to be fine. */
  arrived: boolean;
}

export function checkFull(
  input: string,
  local: LocalCheck,
  observed: ChainObservation,
  lookupReputation: LookupReputation | undefined,
  catalog: RuleCatalog,
): FullCheck {
  if (!catalog.check) throw new Error('check needs the level table in its catalog');
  const { chain } = observed;
  const found = lookupReputation
    ? reputationOfChain(input, chain, lookupReputation, catalog)
    : 'disabled';
  const reputation = found === 'disabled' ? null : found;

  const chainFound = new Set(chainConditions(chain));
  const reputationFound = new Set(reputationConditions(reputation, catalog));
  const phase2 = catalog.check.levels
    .filter((rule) => rule.phase === 2)
    .filter((rule) =>
      'chain' in rule.when
        ? chainFound.has(rule.when.chain)
        : 'reputation' in rule.when && reputationFound.has(rule.when.reputation),
    )
    .map((rule) => conditionOf(rule));

  const final = chain.stopReason === 'final' ? chain.final : null;
  const last = chain.hops.at(-1)?.url ?? chain.input;
  const domainOf = (url: string | null) => {
    const parsed = url ? parseUrl(url) : null;
    const domain = parsed?.ok ? parsed.value.registrableDomain : null;
    return domain ? hostToUnicode(domain) : null;
  };
  // FR-045: the final address without tracking, only when there was some to remove.
  const cleanedFinal = final ? clean({ url: final, mode: 'safe', catalog }) : null;
  const cleaned =
    cleanedFinal?.ok && cleanedFinal.value.removed.some((r) => r.kind === 'param')
      ? cleanedFinal.value.output
      : null;
  return {
    conditions: [...local.conditions, ...phase2],
    destination: {
      final,
      finalDomain: domainOf(final),
      last,
      lastDomain: domainOf(last),
      cleaned,
      hops: Math.max(chain.hops.length - 1, 0),
      stopReason: chain.stopReason,
      domains: chain.domains,
      ...formOf(chain, domainOf),
    },
    reputation,
    arrived: chain.stopReason === 'final',
  };
}
