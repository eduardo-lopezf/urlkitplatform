/**
 * Shape of the compiled rules catalog. The core defines the type and receives an instance; it
 * never imports packages/rules (Principio X, research R18). Whoever injects it knows its version
 * and the result echoes it as `catalogVersion`.
 *
 * Every lookup structure is a plain record so the compiled module is serialisable data.
 */
import type { ReputationCatalog } from '../reputation/types.ts';
import type { CheckCatalog } from '../check/types.ts';
import type { MessageCode } from '../../codes.ts';

export type RuleMode = 'safe' | 'max';

interface RuleBase {
  /** Stable, never reused (e.g. `tracking.utm`). */
  id: string;
  mode: RuleMode;
  platform: string;
  reason: MessageCode;
}

export interface ParamRule extends RuleBase {
  kind: 'tracking-param';
  /** Registrable domains where the rule applies; `null` = global. */
  domains: string[] | null;
  /** Registrable domains where the param is functional and must be kept. */
  exceptions: string[];
}

/** Encodings of a wrapper's destination that the core can read (015, research R4). */
export const WRAPPER_ENCODINGS = ['proofpoint-v1', 'proofpoint-v2', 'proofpoint-v3'] as const;
export type WrapperEncoding = (typeof WRAPPER_ENCODINGS)[number];

export interface WrapperRule extends RuleBase {
  kind: 'wrapper';
  /** The indexed host also matches its subdomains (`*.example.com` in the source rule). */
  subdomains: boolean;
  /** Exact path or path prefix ending in `*`. */
  path: string;
  /** Query params that may carry the destination, in priority order. */
  params: string[];
  /** How the destination is encoded; without it, it travels in clear in one of `params`. */
  encoding?: WrapperEncoding;
}

export interface DomainRule extends RuleBase {
  kind: 'domain-rule';
  /** Regular expression source, matched against the path as written (percent-encoded). */
  pathPattern: string;
  /** Replacement path, with `$1`… for capture groups. */
  canonicalPath: string;
  /** `drop` removes every query param, `keep` leaves them to the param rules. */
  query: 'drop' | 'keep';
}

export interface RuleCatalog {
  /** Semantic version of the catalog, independent of the code. */
  version: string;
  /** Lower-cased param name → rules. */
  exact: Record<string, ParamRule[]>;
  /** Lower-cased prefixes such as `utm_`. */
  prefixes: Array<{ prefix: string; rule: ParamRule }>;
  /** Lower-cased host → wrapper rules. */
  wrappers: Record<string, WrapperRule[]>;
  /** Registrable domain → domain rules. */
  domains: Record<string, DomainRule[]>;
  /** TLDs frequently used for abuse, without the dot (Explain URL). */
  abuseTlds: string[];
  /** v2 criteria (002 research R8). Optional so MVP-only catalogs stay valid. */
  security?: SecurityCriteria;
  metadata?: MetadataCriteria;
  /** 010: reputation sources and criteria (010 research R4). */
  reputation?: ReputationCatalog;
  /** Cloaked-link rules of Redirect Inspector (001 FR-037a, research R23). */
  cloaked?: CloakedLinkRule[];
  /** Challenge-page markers (013 FR-021). Without it, no response is a challenge. */
  challenges?: ChallengeMarker[];
  /** 011: Smart Check level table and shared platforms (011 research R5). */
  check?: CheckCatalog;
  /** Known link shorteners, lower-cased hosts (011 research R12). Without it, none is known. */
  shorteners?: string[];
  /** Unicode look-alikes of a separator (012 research R3). Without it, no separator signal. */
  separators?: UnicodeSeparator[];
  /** App schemes that pass arguments to a program (012 research R4). Without it, no app-scheme. */
  appSchemes?: AppScheme[];
}

/**
 * A Unicode character that looks like a URL separator (012 FR-020, FR-021). `mapped`: the parser
 * turns it into `looksLike`; `absorbed`: it stays inside the label, and the domain is another one.
 */
export interface UnicodeSeparator {
  /** `U+XXXX`. */
  codePoint: string;
  looksLike: '.' | '/' | '@';
  effect: 'mapped' | 'absorbed';
}

/** A scheme that opens an installed program with the arguments of the URL (012 FR-022). */
export interface AppScheme {
  /** Lower case, without `:`. */
  scheme: string;
  /** The program it opens: a proper name, the same in every language. */
  opens: string;
}

/**
 * A site whose links hide their destination (001 FR-037a, research R23). Data, not code: the
 * core applies it in `inspect()` without knowing any site.
 */
export interface CloakedLinkRule {
  id: string;
  platform: string;
  /** Lower-cased hosts, exact. */
  hosts: string[];
  /** A URL with exactly this path and a fragment is requested as `path/fragment`. */
  fragmentPath?: string;
  /** Pattern on the path of the exit pages; also gates the `fragmentPath` rewrite. */
  pagePattern: string;
  /** Class of the single `<a>` that is the exit link of an exit page. */
  exitClass: string;
}

/**
 * A response header a provider documents to mark its anti-bot challenge pages (013 FR-021,
 * research R2). Data, not code: the core recognises it without knowing any provider.
 */
export interface ChallengeMarker {
  id: string;
  /** Name shown to people, the `provider` param of `inspect.challenge`. */
  provider: string;
  /** Lower-cased header name. */
  header: string;
  /** Lower-cased values that mark a challenge. */
  values: string[];
}

export type Severity = 'high' | 'medium' | 'low' | 'info';

export interface HeaderCriteria {
  hsts: { minMaxAge: number };
  /** Lower-cased CSP sources that make `script-src` unsafe. */
  csp: { unsafeScriptSources: string[] };
  frameOptions: { valid: string[] };
  referrerPolicy: { valid: string[]; unsafe: string[] };
}

export interface TlsCriteria {
  expiringSoonDays: number;
  /** Hash names matched inside the signature algorithm (e.g. `sha1`). */
  weakSignatures: string[];
  legacyProtocols: string[];
}

export interface SecurityCriteria {
  headers: HeaderCriteria;
  tls: TlsCriteria;
  /** Message code → severity of the finding it produces. */
  severities: Record<string, Severity>;
}

export type MetadataSource = 'openGraph' | 'twitter' | 'basic';
export type MetadataField = 'title' | 'description' | 'image' | 'url' | 'siteName' | 'type';

export interface MetadataCriteria {
  precedence: Record<MetadataField, MetadataSource[]>;
}
