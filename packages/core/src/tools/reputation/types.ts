/**
 * URL Reputation types (010, data-model.md). The sources are catalog data; the observations are
 * what the adapter's snapshots hold, uninterpreted. The core turns them into a result (research R6).
 */
import type { MessageCode } from '../../codes.ts';
import type { MessageRef } from '../../types.ts';
import type { Severity } from '../clean/catalog.ts';
import type { StopReason } from '../inspect/types.ts';

/** URLkit's own categories (FR-011): adding one is MINOR, changing one's meaning is MAJOR. */
export type ReputationCategory = 'phishing' | 'malware' | 'scam' | 'unwanted' | 'other';

export const REPUTATION_CATEGORIES: readonly ReputationCategory[] = [
  'phishing',
  'malware',
  'scam',
  'unwanted',
  'other',
];

export type ReputationFormat = 'url-lines' | 'domain-lines' | 'tweetfeed-json';

/** A source of the catalog (`packages/rules/data/reputation/sources.json`). */
export interface ReputationSource {
  id: string;
  name: string;
  homepage: string;
  /** SPDX identifier; only licences that allow commercial use (FR-031). */
  license: string;
  files: Array<{ url: string; format: ReputationFormat }>;
  /** Source category (a `tweetfeed-json` tag without `#`) → URLkit category; `*` is the default. */
  categoryMap: Record<string, ReputationCategory>;
  matchesIp: boolean;
  refreshMinutes: number;
  removal: string | null;
}

export interface ReputationCriteria {
  /** Data older than this, measured from its `dataAsOf`, is shown as stale. */
  staleAfterHours: number;
}

export interface ReputationCatalog {
  sources: ReputationSource[];
  criteria: ReputationCriteria;
}

/** What a target (the input or a hop) is looked up by (research R5). */
export interface ReputationKeys {
  /** Lower-case ASCII host, non-default port, path (`/` when empty) and query. */
  url: string;
  /** From the host up to the registrable domain; never the public suffix. */
  domains: string[];
  isIp: boolean;
}

export interface ReputationHit {
  category: ReputationCategory;
  /** The category as the source gives it (`*` when it gives none). */
  originalCategory: string;
}

/** What one loaded source holds for one target, in the order of the keys asked. */
export interface TargetLookup {
  url: ReputationHit | null;
  /** The most specific listed domain of `keys.domains`, if any. */
  domain: (ReputationHit & { domain: string }) | null;
}

/**
 * What one active source holds. It carries the whole source because the active sources may come
 * from a fixture directory instead of the catalog (research R8).
 */
export type ReputationObservation =
  | { source: ReputationSource; state: 'not-loaded' }
  | {
      source: ReputationSource;
      state: 'loaded';
      /** `Last-Modified` of the data (ISO 8601). */
      dataAsOf: string;
      version: string;
      /** One per target, in the order of the keys passed to `lookupReputation`. */
      targets: TargetLookup[];
    };

/** What the active sources hold for some keys, and when it was asked: the core never reads the clock. */
export interface ReputationLookup {
  observedAt: string;
  sources: ReputationObservation[];
}

/** The adapter of the active sources (010 contracts/tool-registry.md). Never fetches. */
export type LookupReputation = (keys: ReputationKeys[]) => ReputationLookup | { kind: 'disabled' };

/** Result of URL Reputation (010 data-model.md «Resultado»). No verdict field exists (FR-004). */
export type HopSourceState =
  | { sourceId: string; state: 'not-listed' }
  | { sourceId: string; state: 'not-consulted' }
  | { sourceId: string; state: 'not-applicable'; reason: MessageRef }
  | ({ sourceId: string; state: 'listed' } & (
      | ({ match: 'url' } & ReputationHit)
      | ({ match: 'domain'; matchedDomain: string } & ReputationHit)
    ));

export interface HopReputation {
  url: string;
  sources: HopSourceState[];
}

export interface SourceState {
  sourceId: string;
  name: string;
  homepage: string;
  license: string;
  removal: string | null;
  state: 'loaded' | 'not-loaded';
  dataAsOf: string | null;
  version: string | null;
  stale: boolean;
}

/** The same shape as a Security Analysis finding, so both can be ordered together (research R7). */
export interface ReputationFinding {
  code: MessageCode;
  severity: Severity;
  tool: 'reputation';
  params?: Record<string, string | number>;
}

export interface ReputationCheck {
  input: string;
  finalUrl: string | null;
  /** How the redirect chain ended, as Redirect Inspector says it; `reason` when a hop failed. */
  chain: { state: 'complete' | 'incomplete'; stopReason: StopReason; reason?: MessageRef };
  hops: HopReputation[];
  sources: SourceState[];
  /**
   * `reputation.not-listed` when a source was consulted, at least one hop was looked up and
   * nothing is listed; else null. With no hop looked up there is no summary.
   */
  summary: MessageRef | null;
  findings: ReputationFinding[];
  scope: { consulted: string[]; notConsulted: Array<{ sourceId: string; reason: MessageRef }> };
  catalogVersion: string;
  observedAt: string;
}
