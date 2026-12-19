/** Redirect Inspector model (data-model.md, RedirectChain/Hop). Pure: no network here. */
import type { MessageCode } from '../../codes.ts';
import type { MessageRef } from '../../types.ts';

export type HopType =
  | 'permanent'
  | 'temporary'
  | 'meta-refresh'
  | 'refresh-header'
  | 'javascript'
  | 'interstitial'
  // 017: a form the page submits on load, reported and never submitted.
  | 'form-submit'
  | 'final';
export type HopFlag = 'https-downgrade' | 'domain-change';
export type StopReason =
  | 'final'
  | 'loop'
  | 'max-hops'
  | 'blocked'
  | 'error'
  | 'timeout'
  | 'challenge'
  | 'computed-redirect'
  // 016 FR-010: a loop in which some response set a cookie; the destination was not seen.
  | 'cookie-loop'
  // 017 FR-010: the page submits a form on load; the analyzer never submits it.
  | 'form-submit';

export interface Hop {
  index: number;
  url: string;
  status: number | null;
  type: HopType;
  location: string | null;
  durationMs: number;
  flags: HopFlag[];
  error?: MessageRef;
  /** Catalog rule that decided this hop: a cloaked link (FR-037a) or a challenge marker (013). */
  rule?: string;
  /** Only on a `form-submit` hop whose form is known (017): how the browser would send it. */
  method?: 'GET' | 'POST';
}

export interface RedirectChain {
  input: string;
  hops: Hop[];
  final: string | null;
  stopReason: StopReason;
  totalMs: number;
  /**
   * Distinct registrable domains of the hops (the host when there is none), the same rule as the
   * `domain-change` flag: 1 when the chain never leaves its site (016 FR-001, research R2).
   */
  domains: number;
  /** Catalog the chain was resolved with (FR-037a); only when one was injected. */
  catalogVersion?: string;
}

/** What the network adapter observed for one request. The core decides what it means. */
export type HopResponse =
  | {
      kind: 'response';
      status: number;
      /** Raw `Location` header, unresolved. */
      location: string | null;
      /** First bytes of the body, only for HTML responses (≤ 256 KB). */
      html: string | null;
      /** Response headers as received: order, casing and repetitions (013 research R4). */
      headers: Array<[string, string]>;
      durationMs: number;
    }
  | { kind: 'blocked'; code: MessageCode; durationMs: number }
  | {
      kind: 'error';
      code: 'inspect.timeout' | 'inspect.tls' | 'inspect.network';
      durationMs: number;
    };

export type FetchHop = (url: string) => Promise<HopResponse>;
