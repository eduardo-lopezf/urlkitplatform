/**
 * Smart Check types (011, data-model.md). The level table and the shared platforms are catalog
 * data (research R5); the core only applies them. No field is a verdict: no level means «safe».
 */
import type { ToolId } from '../../registry.ts';
import type { MessageRef } from '../../types.ts';
import type { StopReason } from '../inspect/types.ts';
import type { ReputationCheck } from '../reputation/types.ts';

export interface CheckInput {
  url: string;
  /** `true` asks for phase 2 (011 research R1). Absent means `false`. */
  follow?: boolean;
}

export interface Link {
  url: string;
  /** `https://` was added to a `www.` link. */
  schemeAssumed: boolean;
}

export type ExtractedLinks =
  | { kind: 'none' }
  | { kind: 'one'; link: Link }
  | { kind: 'pair'; a: string; b: string }
  | { kind: 'many'; links: Link[]; truncated: boolean };

export type CheckEffect = 'red' | 'yellow' | 'incomplete' | 'info';

export type CheckItemId =
  | 'real-domain'
  | 'deception'
  | 'tracking'
  | 'hidden-destination'
  | 'destination'
  | 'encryption'
  | 'reputation';

export const CHECK_ITEM_IDS: readonly CheckItemId[] = [
  'real-domain',
  'deception',
  'tracking',
  'hidden-destination',
  'destination',
  'encryption',
  'reputation',
];

export type LocalCondition = 'shortener' | 'wrapper' | 'tracking';

export type ChainCondition =
  | 'final-http'
  | 'https-downgrade'
  | 'tls-invalid'
  | 'blocked'
  | 'loop'
  | 'max-hops'
  | 'timeout'
  | 'network'
  | 'unresolvable'
  | 'challenge'
  | 'computed-redirect'
  | 'cookie-loop'
  | 'form-submit';

export type ReputationCondition = 'url' | 'domain' | 'domain-shared' | 'not-consulted';

/** A row of `packages/rules/data/check/levels.json` (contracts/levels-catalog.md). */
export interface LevelRule {
  id: string;
  when:
    | { finding: string }
    | { local: LocalCondition }
    | { chain: ChainCondition }
    | { reputation: ReputationCondition };
  effect: CheckEffect;
  item: CheckItemId;
  tool: ToolId | null;
  phase: 1 | 2;
}

export interface SharedPlatform {
  /** Registrable domain, lower-case ASCII. */
  domain: string;
  reason: string;
  /**
   * 012 FR-024: where third parties publish, the only places where Explain URL names the platform.
   * `at` is a host, maybe `*.` (a subdomain, never the domain alone) and a path prefix.
   */
  publishedAt?: Array<{ at: string; name: string }>;
}

export interface CheckCatalog {
  levels: LevelRule[];
  sharedPlatforms: SharedPlatform[];
}

/** An observed fact the level table knows, with what the table says about it. */
export interface CheckCondition {
  id: string;
  effect: CheckEffect;
  item: CheckItemId;
  tool: ToolId | null;
  /** In the pasted link, or in the destination its pass-through link carries (FR-015, R11). */
  where: 'link' | 'destination';
  /** `check.reason.<id>`; `params.finding` carries the original technical code, if any. */
  reason: MessageRef;
}

export type CheckItemState = 'ok' | 'warn' | 'problem' | 'not-checked';

export interface CheckItem {
  id: CheckItemId;
  state: CheckItemState;
  message: MessageRef;
}

export type CheckLevel = 'red' | 'yellow' | 'pending' | 'incomplete' | 'no-signals';

export type CheckPhase = 'local' | 'full';

export interface SmartCheck {
  input: string;
  phase: CheckPhase;
  level: CheckLevel;
  /** Every red, yellow and incomplete condition, in effect order (FR-035). */
  reasons: CheckCondition[];
  /** The informational conditions. */
  info: CheckCondition[];
  /** Always the seven items, in fixed order. */
  items: CheckItem[];
  /** The destination's, when `wrapped` is set (FR-011, research R11). */
  realDomain: string | null;
  apparentDomain: string | null;
  tracking: { removed: number; platforms: string[]; cleaned: string } | null;
  /** The destination a catalog wrapper carries, without network (FR-013). */
  wrapped: { destination: string; domain: string | null; platform: string } | null;
  destination: {
    final: string | null;
    finalDomain: string | null;
    /** The last address of the chain, arrived or not, and its registrable domain (FR-027a). */
    last: string;
    lastDomain: string | null;
    /** The final address without tracking (catalog, safe mode), or null if nothing to remove (FR-045). */
    cleaned: string | null;
    hops: number;
    stopReason: StopReason;
    /** The chain's distinct domains; context only, it never changes the level (016 FR-003). */
    domains: number;
    /**
     * Only when the chain ends in `form-submit` (017 FR-021): where the form would send the browser
     * and its registrable domain, or null if the form cannot be told.
     */
    formAction?: string | null;
    formDomain?: string | null;
  } | null;
  reputation: ReputationCheck | null;
  recommendations: Array<{ tool: ToolId; reason: MessageRef }>;
  advice: MessageRef[];
  disclaimer: MessageRef | null;
  catalogVersion: string;
}
