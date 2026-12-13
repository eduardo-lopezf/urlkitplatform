/**
 * Message and error codes emitted by the core: the single source of truth (Principio X).
 *
 * Codes are part of the public contract. A published code never changes meaning and is never
 * removed without an announced deprecation; texts for people live in packages/i18n.
 * Structure: `<tool>.<category>.<case>` (docs/arquitectura.md §8).
 *
 * Quota and authentication codes are not here: they belong to the adapter and are declared in
 * packages/contracts/src/errors.ts.
 */
export const CODES = [
  // Errors returned as ToolError.code
  'url.invalid',
  'url.too-long',
  'url.unsupported-scheme',
  // v2: host input of TLS and DNS (002/T016)
  'host.invalid',
  'dns.ip-literal',
  'dns.special-use',

  // Inspector hop errors (Hop.error). `inspect.blocked` is the generic block; the sub-codes say why.
  'inspect.blocked',
  'inspect.blocked.private-address',
  'inspect.blocked.scheme',
  'inspect.blocked.credentials',
  'inspect.blocked.port',
  'inspect.blocked.unresolvable',
  'inspect.timeout',
  'inspect.tls',
  'inspect.network',
  'inspect.invalid-location',
  // 013: the chain stopped on a page that is not the destination ({provider})
  'inspect.challenge',
  'inspect.computed-redirect',

  // Input and parser warnings (ParsedUrl.warnings)
  'input.multiple-urls',
  'input.scheme-assumed',
  'parse.warning.backslash',
  'parse.warning.control-chars',
  'parse.warning.numeric-ipv4',
  'parse.warning.invalid-encoding',
  'parse.warning.non-special-scheme',

  // Reasons for removing something in Smart Cleaner (CleaningRule.reason)
  'clean.reason.campaign',
  'clean.reason.ad-click',
  'clean.reason.email',
  'clean.reason.analytics',
  'clean.reason.social',
  'clean.reason.affiliate',
  'clean.reason.wrapper',
  'clean.reason.canonical',
  'clean.notice.cloaked-link',

  // Explain URL: one code per explained part
  'explain.part.scheme.https',
  'explain.part.scheme.http',
  'explain.part.scheme.dangerous',
  'explain.part.scheme.other',
  'explain.part.userinfo',
  'explain.part.host',
  'explain.part.registrable-domain',
  'explain.part.subdomain',
  'explain.part.port',
  'explain.part.path',
  'explain.part.param.tracking',
  'explain.part.param.functional',
  'explain.part.param.wrapper-destination',
  'explain.part.fragment',
  'explain.part.fragment.cloaked',

  // Explain URL: signals (informational notices, never a verdict)
  'explain.signal.userinfo-deception',
  'explain.signal.ip-host',
  'explain.signal.homograph',
  'explain.signal.mixed-scripts',
  'explain.signal.excessive-encoding',
  'explain.signal.double-encoding',
  'explain.signal.dangerous-scheme',
  'explain.signal.unusual-port',
  'explain.signal.nested-url',
  'explain.signal.abuse-tld',
  'explain.signal.cloaked-link',

  // HTTP Headers (002/T029): one code per finding about a security header or a cookie
  'headers.hsts.missing',
  'headers.hsts.short-max-age',
  'headers.hsts.invalid',
  'headers.csp.missing',
  'headers.csp.report-only',
  'headers.csp.unsafe-inline',
  'headers.csp.unsafe-eval',
  'headers.csp.unsafe-source',
  'headers.csp.no-script-restriction',
  'headers.framing.missing',
  'headers.framing.invalid',
  'headers.nosniff.missing',
  'headers.nosniff.invalid',
  'headers.referrer.missing',
  'headers.referrer.unsafe-url',
  'headers.referrer.invalid',
  'headers.permissions.missing',
  'headers.cookie.not-secure',
  'headers.cookie.not-httponly',
  'headers.cookie.samesite-none-insecure',

  // Metadata (002/T041): warnings about what a link preview would show
  'metadata.missing-title',
  'metadata.missing-description',
  'metadata.missing-image',
  'metadata.canonical-cross-domain',
  'metadata.image-relative',
  'metadata.image-invalid-host',
  'metadata.truncated',
  'metadata.not-html',
  'metadata.unknown-encoding',

  // TLS (002/T054): certificate problems and connection failures
  'tls.expired',
  'tls.not-yet-valid',
  'tls.self-signed',
  'tls.name-mismatch',
  'tls.incomplete-chain',
  'tls.untrusted-root',
  'tls.expiring-soon',
  'tls.weak-signature',
  'tls.legacy-protocol',
  'tls.timeout',
  'tls.refused',
  'tls.no-tls',
  'tls.handshake-failed',

  // DNS (002/T067): outcome, DNSSEC state and configuration warnings
  'dns.unavailable',
  'dns.nxdomain',
  'dns.failed',
  'dns.bogus',
  'dns.unsigned',
  'dns.no-caa',
  'dns.no-spf',
  'dns.no-dmarc',

  // Security Analysis (002/T080): findings of its own and how the review is scoped
  'security.part-skipped',
  'security.hop.https-downgrade',
  'security.hop.domain-change',
  'security.cloaked-link',
  'security.not-checked.reputation',
  'security.not-checked.content',

  // URL Reputation (010): what the lists say, never a verdict (FR-004)
  'reputation.listed.url',
  'reputation.listed.domain',
  'reputation.not-listed',
  'reputation.stale',
  'reputation.source.not-loaded',
  'reputation.ip-not-supported',
  'reputation.disabled',
  'reputation.category.phishing',
  'reputation.category.malware',
  'reputation.category.scam',
  'reputation.category.unwanted',
  'reputation.category.other',

  // Smart Check (011): levels, reasons, items, recommendations and advice. No code means «safe» (FR-036)
  'check.level.red',
  'check.level.yellow',
  'check.level.pending',
  'check.level.incomplete',
  'check.level.no-signals',
  'check.reason.dangerous-scheme',
  'check.reason.homograph',
  'check.reason.mixed-scripts',
  'check.reason.userinfo-deception',
  'check.reason.ip-host',
  'check.reason.excessive-encoding',
  'check.reason.double-encoding',
  'check.reason.abuse-tld',
  'check.reason.unusual-port',
  'check.reason.nested-url',
  'check.reason.shortener',
  'check.reason.wrapper',
  'check.reason.cloaked-link',
  'check.reason.tracking',
  'check.reason.listed-url',
  'check.reason.listed-domain',
  'check.reason.listed-domain-shared',
  'check.reason.reputation-not-consulted',
  'check.reason.final-http',
  'check.reason.https-downgrade',
  'check.reason.tls-invalid',
  'check.reason.chain-blocked',
  'check.reason.chain-loop',
  'check.reason.chain-max-hops',
  'check.reason.chain-timeout',
  'check.reason.chain-network',
  'check.reason.chain-unresolvable',
  'check.reason.chain-challenge',
  'check.reason.chain-computed-redirect',
  'check.item.real-domain.ok',
  'check.item.real-domain.warn',
  'check.item.real-domain.problem',
  'check.item.real-domain.not-checked',
  'check.item.real-domain.wrapped',
  'check.item.deception.ok',
  'check.item.deception.warn',
  'check.item.deception.problem',
  'check.item.deception.not-checked',
  'check.item.tracking.ok',
  'check.item.tracking.warn',
  'check.item.tracking.problem',
  'check.item.tracking.not-checked',
  'check.item.hidden-destination.ok',
  'check.item.hidden-destination.warn',
  'check.item.hidden-destination.problem',
  'check.item.hidden-destination.not-checked',
  'check.item.destination.ok',
  'check.item.destination.warn',
  'check.item.destination.problem',
  'check.item.destination.not-checked',
  'check.item.encryption.ok',
  'check.item.encryption.warn',
  'check.item.encryption.problem',
  'check.item.encryption.not-checked',
  'check.item.reputation.ok',
  'check.item.reputation.warn',
  'check.item.reputation.problem',
  'check.item.reputation.not-checked',
  'check.recommend.clean',
  'check.recommend.inspect',
  'check.recommend.explain',
  'check.recommend.reputation',
  'check.recommend.security',
  'check.recommend.diff',
  'check.advice.red.1',
  'check.advice.red.2',
  'check.advice.red.3',
  'check.advice.red.4',
  'check.advice.yellow.1',
  'check.advice.yellow.2',
  'check.advice.yellow.3',
  'check.advice.pending.1',
  'check.advice.pending.2',
  'check.advice.pending.3',
  'check.advice.incomplete.1',
  'check.advice.incomplete.2',
  'check.advice.incomplete.3',
  'check.advice.no-signals.1',
  'check.advice.no-signals.2',
  'check.disclaimer.no-signals',
  'check.no-links',
  'check.follow-unavailable',
] as const;

Object.freeze(CODES);

export type MessageCode = (typeof CODES)[number];

/** Codes the core may return as `ToolError.code`. */
export const ERROR_CODES = [
  'url.invalid',
  'url.too-long',
  'url.unsupported-scheme',
  'host.invalid',
  'dns.ip-literal',
  'dns.special-use',
  'dns.unavailable',
  'reputation.disabled',
  'check.follow-unavailable',
] as const;
export type CoreErrorCode = (typeof ERROR_CODES)[number];

/** Codes a rule may use as its `reason`. */
export const CLEAN_REASON_CODES = CODES.filter((c) => c.startsWith('clean.reason.'));

export function isMessageCode(value: string): value is MessageCode {
  return (CODES as readonly string[]).includes(value);
}
