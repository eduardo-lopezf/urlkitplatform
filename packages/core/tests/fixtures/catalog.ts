/** Synthetic catalogs written for each test: the core never imports the real one. */
import type {
  CheckCatalog,
  DomainRule,
  LevelRule,
  ParamRule,
  RuleCatalog,
  SecurityCriteria,
  WrapperRule,
} from '../../src/index.ts';

export function param(id: string, overrides: Partial<ParamRule> = {}): ParamRule {
  return {
    id,
    kind: 'tracking-param',
    mode: 'safe',
    platform: 'Test',
    reason: 'clean.reason.campaign',
    domains: null,
    exceptions: [],
    ...overrides,
  };
}

export function wrapper(id: string, overrides: Partial<WrapperRule> = {}): WrapperRule {
  return {
    id,
    kind: 'wrapper',
    mode: 'safe',
    platform: 'Search',
    reason: 'clean.reason.wrapper',
    subdomains: false,
    path: '/url',
    params: ['q', 'url'],
    ...overrides,
  };
}

/** The three Proofpoint URL Defense rules of the catalog (015, contracts/catalog-data.md). */
export function proofpointWrappers(): Record<string, WrapperRule[]> {
  const platform = 'Proofpoint URL Defense';
  const rules = [
    wrapper('wrapper.proofpoint-v1', {
      platform,
      path: '/v1/url',
      params: ['u'],
      encoding: 'proofpoint-v1',
    }),
    wrapper('wrapper.proofpoint-v2', {
      platform,
      path: '/v2/url',
      params: ['u'],
      encoding: 'proofpoint-v2',
    }),
    wrapper('wrapper.proofpoint-v3', {
      platform,
      path: '/v3/*',
      params: [],
      encoding: 'proofpoint-v3',
    }),
  ];
  return { 'urldefense.com': rules, 'urldefense.proofpoint.com': rules };
}

export function domainRule(id: string, overrides: Partial<DomainRule> = {}): DomainRule {
  return {
    id,
    kind: 'domain-rule',
    mode: 'max',
    platform: 'Store',
    reason: 'clean.reason.canonical',
    pathPattern: '^/(?:[^/]+/)?dp/([A-Z0-9]{10})',
    canonicalPath: '/dp/$1',
    query: 'drop',
    ...overrides,
  };
}

export function catalog(parts: Partial<RuleCatalog> = {}): RuleCatalog {
  return {
    version: '0.0.0-test',
    exact: {},
    prefixes: [],
    wrappers: {},
    domains: {},
    abuseTlds: [],
    ...parts,
  };
}

/** Synthetic v2 criteria (002 research R8). Values are deliberately not the real ones. */
export function criteria(overrides: Partial<SecurityCriteria> = {}): SecurityCriteria {
  return {
    headers: {
      hsts: { minMaxAge: 1000 },
      csp: { unsafeScriptSources: ["'unsafe-inline'", "'unsafe-eval'", '*', 'data:'] },
      frameOptions: { valid: ['DENY', 'SAMEORIGIN'] },
      referrerPolicy: {
        valid: ['no-referrer', 'strict-origin-when-cross-origin', 'unsafe-url'],
        unsafe: ['unsafe-url'],
      },
    },
    tls: { expiringSoonDays: 10, weakSignatures: ['sha1'], legacyProtocols: ['TLSv1.1'] },
    severities: {},
    ...overrides,
  };
}

/**
 * Synthetic Smart Check table (011): the same shape as packages/rules/data/check/levels.json, but
 * written here, so a change to the real table never changes what these tests prove.
 */
export function checkTable(): CheckCatalog {
  const row = (
    id: string,
    when: LevelRule['when'],
    effect: LevelRule['effect'],
    item: LevelRule['item'],
    tool: LevelRule['tool'],
    phase: LevelRule['phase'] = 1,
  ): LevelRule => ({ id, when, effect, item, tool, phase });
  const signal = (id: string) => ({ finding: `explain.signal.${id}` });
  return {
    levels: [
      row('dangerous-scheme', signal('dangerous-scheme'), 'red', 'deception', 'explain'),
      row('homograph', signal('homograph'), 'red', 'deception', 'explain'),
      row('mixed-scripts', signal('mixed-scripts'), 'red', 'deception', 'explain'),
      row('userinfo-deception', signal('userinfo-deception'), 'red', 'deception', 'explain'),
      row('ip-host', signal('ip-host'), 'yellow', 'deception', 'explain'),
      row('excessive-encoding', signal('excessive-encoding'), 'yellow', 'deception', 'explain'),
      row('double-encoding', signal('double-encoding'), 'yellow', 'deception', 'explain'),
      row('abuse-tld', signal('abuse-tld'), 'yellow', 'deception', 'explain'),
      row('unusual-port', signal('unusual-port'), 'info', 'deception', 'explain'),
      row('nested-url', signal('nested-url'), 'info', 'hidden-destination', 'inspect'),
      row('shortener', { local: 'shortener' }, 'info', 'hidden-destination', 'inspect'),
      row('wrapper', { local: 'wrapper' }, 'info', 'hidden-destination', 'inspect'),
      row(
        'wrapper-unreadable',
        signal('wrapper-unreadable'),
        'info',
        'hidden-destination',
        'inspect',
      ),
      row('cloaked-link', signal('cloaked-link'), 'info', 'hidden-destination', 'inspect'),
      row('tracking', { local: 'tracking' }, 'info', 'tracking', 'clean'),
      // Phase-2 rows: phase 1 must never apply them.
      row('listed-url', { reputation: 'url' }, 'red', 'reputation', 'reputation', 2),
      row('listed-domain', { reputation: 'domain' }, 'red', 'reputation', 'reputation', 2),
      row(
        'listed-domain-shared',
        { reputation: 'domain-shared' },
        'yellow',
        'reputation',
        'reputation',
        2,
      ),
      row(
        'reputation-not-consulted',
        { reputation: 'not-consulted' },
        'incomplete',
        'reputation',
        null,
        2,
      ),
      row('final-http', { chain: 'final-http' }, 'yellow', 'encryption', 'inspect', 2),
      row('https-downgrade', { chain: 'https-downgrade' }, 'yellow', 'encryption', 'inspect', 2),
      row('tls-invalid', { chain: 'tls-invalid' }, 'yellow', 'encryption', 'inspect', 2),
      row('chain-blocked', { chain: 'blocked' }, 'yellow', 'destination', 'inspect', 2),
      row('chain-loop', { chain: 'loop' }, 'yellow', 'destination', 'inspect', 2),
      row('chain-max-hops', { chain: 'max-hops' }, 'yellow', 'destination', 'inspect', 2),
      row('chain-timeout', { chain: 'timeout' }, 'incomplete', 'destination', 'inspect', 2),
      row('chain-network', { chain: 'network' }, 'incomplete', 'destination', 'inspect', 2),
      row(
        'chain-unresolvable',
        { chain: 'unresolvable' },
        'incomplete',
        'destination',
        'inspect',
        2,
      ),
      row('chain-challenge', { chain: 'challenge' }, 'incomplete', 'destination', 'inspect', 2),
      row('chain-cookie-loop', { chain: 'cookie-loop' }, 'incomplete', 'destination', 'inspect', 2),
      row('chain-form-submit', { chain: 'form-submit' }, 'incomplete', 'destination', 'inspect', 2),
      row(
        'chain-computed-redirect',
        { chain: 'computed-redirect' },
        'incomplete',
        'destination',
        'inspect',
        2,
      ),
    ],
    sharedPlatforms: [{ domain: 'forms.example', reason: 'Anyone publishes forms here' }],
  };
}
