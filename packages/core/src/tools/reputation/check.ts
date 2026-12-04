/**
 * URL Reputation result (010 research R6, data-model.md «Resultado»). Pure: it turns what the
 * active sources hold for each hop into per-hop states, findings graded with the catalog and the
 * declared scope. It never computes a verdict (FR-004), and a source that was not consulted is
 * never «not listed» (FR-003).
 */
import type { MessageRef } from '../../types.ts';
import type { RuleCatalog, Severity } from '../clean/catalog.ts';
import type {
  HopReputation,
  HopSourceState,
  ReputationCheck,
  ReputationFinding,
  ReputationLookup,
  ReputationObservation,
  SourceState,
} from './types.ts';

const SEVERITY_ORDER: Severity[] = ['high', 'medium', 'low', 'info'];
const FALLBACK: Record<'reputation.listed.url' | 'reputation.listed.domain', Severity> = {
  'reputation.listed.url': 'high',
  'reputation.listed.domain': 'medium',
};
const HOUR_MS = 3_600_000;

export interface CheckInput {
  input: string;
  /** The URLs of the hops reached, in order; the first is the input. */
  hops: string[];
  chain: ReputationCheck['chain'];
  lookup: ReputationLookup;
  catalog: RuleCatalog;
}

export function checkReputation({
  input,
  hops,
  chain,
  lookup,
  catalog,
}: CheckInput): ReputationCheck {
  const severities = catalog.security?.severities ?? {};
  const staleAfterMs = (catalog.reputation?.criteria.staleAfterHours ?? 24) * HOUR_MS;
  const observedAt = Date.parse(lookup.observedAt);
  const findings: Array<{ finding: ReputationFinding; hop: number; source: number }> = [];

  const result: HopReputation[] = hops.map((url, hop) => ({
    url,
    sources: lookup.sources.map((obs, s) => {
      const state = hopState(obs, hop, url);
      if (state.state === 'listed') {
        const code = state.match === 'url' ? 'reputation.listed.url' : 'reputation.listed.domain';
        findings.push({
          hop,
          source: s,
          finding: {
            code,
            severity: severities[code] ?? FALLBACK[code],
            tool: 'reputation',
            params: {
              source: obs.source.id,
              sourceName: obs.source.name,
              category: state.category,
              originalCategory: state.originalCategory,
              hop,
              ...(state.match === 'domain' ? { domain: state.matchedDomain } : {}),
            },
          },
        });
      }
      return state;
    }),
  }));

  const sources: SourceState[] = lookup.sources.map((obs, s) => {
    const base = {
      sourceId: obs.source.id,
      name: obs.source.name,
      homepage: obs.source.homepage,
      license: obs.source.license,
      removal: obs.source.removal,
    };
    if (obs.state === 'not-loaded')
      return { ...base, state: 'not-loaded', dataAsOf: null, version: null, stale: false };
    const stale = observedAt - Date.parse(obs.dataAsOf) > staleAfterMs;
    if (stale)
      findings.push({
        hop: Number.POSITIVE_INFINITY,
        source: s,
        finding: {
          code: 'reputation.stale',
          severity: severities['reputation.stale'] ?? 'info',
          tool: 'reputation',
          params: { source: obs.source.id, sourceName: obs.source.name, dataAsOf: obs.dataAsOf },
        },
      });
    return { ...base, state: 'loaded', dataAsOf: obs.dataAsOf, version: obs.version, stale };
  });

  const consulted = lookup.sources.filter((o) => o.state === 'loaded').map((o) => o.source.id);
  const notConsulted = lookup.sources
    .filter((o) => o.state === 'not-loaded')
    .map((o) => ({
      sourceId: o.source.id,
      reason: {
        code: 'reputation.source.not-loaded',
        params: { source: o.source.id },
      } as MessageRef,
    }));
  const anyListed = result.some((h) => h.sources.some((s) => s.state === 'listed'));

  findings.sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.finding.severity) - SEVERITY_ORDER.indexOf(b.finding.severity) ||
      a.hop - b.hop ||
      a.source - b.source,
  );

  return {
    input,
    finalUrl: hops.at(-1) ?? null,
    chain,
    hops: result,
    sources,
    // A loaded source is not a consulted one: with no hop to look up (the SSRF protection blocked
    // the first destination) nothing was searched, and «not listed» about a URL nobody searched
    // for would be a verdict. Reputation never gives one.
    summary:
      consulted.length > 0 && result.length > 0 && !anyListed
        ? { code: 'reputation.not-listed', params: { sources: consulted.length } }
        : null,
    findings: findings.map((f) => f.finding),
    scope: { consulted, notConsulted },
    catalogVersion: catalog.version,
    observedAt: lookup.observedAt,
  };
}

function hopState(obs: ReputationObservation, hop: number, url: string): HopSourceState {
  const sourceId = obs.source.id;
  if (obs.state === 'not-loaded') return { sourceId, state: 'not-consulted' };
  const target = obs.targets[hop] ?? { url: null, domain: null };
  if (target.url) return { sourceId, state: 'listed', match: 'url', ...target.url };
  const isIp = isIpUrl(url);
  if (target.domain && (!isIp || obs.source.matchesIp)) {
    const { domain, ...hit } = target.domain;
    return { sourceId, state: 'listed', match: 'domain', matchedDomain: domain, ...hit };
  }
  const urlCapable = obs.source.files.some((f) => f.format !== 'domain-lines');
  if (isIp && !obs.source.matchesIp && !urlCapable)
    return {
      sourceId,
      state: 'not-applicable',
      reason: { code: 'reputation.ip-not-supported', params: { source: sourceId } },
    };
  return { sourceId, state: 'not-listed' };
}

/** IPv4 or IPv6 literal host: the same test the keys make, without parsing twice. */
function isIpUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  } catch {
    return false;
  }
}
