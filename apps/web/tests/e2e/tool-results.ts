/**
 * The 200 responses of the network tools, copied from their own e2e specs (007/T017), so the
 * history tests can save a realistic result of each one. A spec cannot import another without
 * running its tests twice.
 */

const inspect = (() => {
  const CHAIN = {
    input: 'https://bit.example/x',
    hops: [
      {
        index: 0,
        url: 'https://bit.example/x',
        status: 301,
        type: 'permanent',
        location: 'https://t.example/y',
        durationMs: 40,
        flags: ['domain-change'],
      },
      {
        index: 1,
        url: 'https://t.example/y',
        status: 302,
        type: 'temporary',
        location: 'https://destino.example/a?utm_source=x',
        durationMs: 30,
        flags: ['domain-change'],
      },
      {
        index: 2,
        url: 'https://destino.example/a?utm_source=x',
        status: 200,
        type: 'final',
        location: null,
        durationMs: 50,
        flags: [],
      },
    ],
    final: 'https://destino.example/a?utm_source=x',
    stopReason: 'final',
    totalMs: 120,
  };
  return CHAIN;
})();

const headers = (() => {
  const URL_IN = 'https://bit.example/secret-path?token=abc';

  const ANALYSIS = {
    input: URL_IN,
    finalUrl: 'https://destino.example/',
    hops: 1,
    stopReason: 'final',
    status: 200,
    headers: [
      { name: 'Content-Type', value: 'text/html' },
      { name: 'Set-Cookie', value: '<omitido>' },
      { name: 'X-Script', value: '<script>alert(1)</script>' },
    ],
    security: [
      {
        header: 'strict-transport-security',
        state: 'missing',
        findings: [{ code: 'headers.hsts.missing' }],
      },
      { header: 'content-security-policy', state: 'present', findings: [] },
      { header: 'x-content-type-options', state: 'present', findings: [] },
      { header: 'x-frame-options', state: 'present', findings: [] },
      { header: 'referrer-policy', state: 'present', findings: [] },
      {
        header: 'permissions-policy',
        state: 'missing',
        findings: [{ code: 'headers.permissions.missing' }],
      },
    ],
    cookies: [
      {
        name: 'sid',
        secure: false,
        httpOnly: true,
        sameSite: 'lax',
        findings: [{ code: 'headers.cookie.not-secure', params: { name: 'sid' } }],
      },
    ],
    catalogVersion: '1.3.0',
  };
  return ANALYSIS;
})();

const metadata = (() => {
  const URL_IN = 'https://example.com/post?ref=secret-ref';
  const IMAGE = 'https://cdn.third-party.example/og-image.png';
  const ICON = 'https://cdn.third-party.example/favicon.ico';

  const METADATA = {
    input: URL_IN,
    finalUrl: URL_IN,
    hops: 0,
    stopReason: 'final',
    contentType: 'text/html; charset=utf-8',
    encoding: { label: 'utf-8', source: 'header' },
    truncated: false,
    sources: {
      basic: { title: 'Título básico', description: 'Descripción básica' },
      openGraph: { title: ['Título OG'], image: [IMAGE], site_name: ['Ejemplo'] },
      twitter: { card: ['summary'] },
      links: { canonical: 'https://example.com/post', icon: [ICON] },
      lang: 'es',
    },
    effective: {
      title: { value: 'Título OG', from: 'openGraph' },
      description: { value: 'Descripción básica', from: 'basic' },
      image: { value: IMAGE, from: 'openGraph' },
      siteName: { value: 'Ejemplo', from: 'openGraph' },
    },
    warnings: [],
    catalogVersion: '1.3.0',
  };
  return METADATA;
})();

const tls = (() => {
  const ANALYSIS = {
    input: 'example.com',
    host: { unicode: 'example.com', ascii: 'example.com' },
    port: 443,
    protocol: 'TLSv1.3',
    cipher: 'TLS_AES_256_GCM_SHA384',
    alpn: 'h2',
    sniSent: true,
    trust: 'untrusted',
    chain: [
      {
        subject: 'CN=example.com',
        issuer: 'CN=Example CA',
        subjectAltNames: ['DNS:example.com', 'DNS:www.example.com'],
        serialNumber: '0A1B',
        validFrom: '2025-01-01T00:00:00.000Z',
        validTo: '2026-01-01T00:00:00.000Z',
        daysRemaining: -315,
        signatureAlgorithm: 'ecdsa-with-SHA256',
        fingerprint256: 'AB:CD:EF',
        isCa: false,
      },
      {
        subject: 'CN=Example CA',
        issuer: 'CN=Example Root',
        subjectAltNames: [],
        serialNumber: '02',
        validFrom: '2020-01-01T00:00:00.000Z',
        validTo: '2030-01-01T00:00:00.000Z',
        daysRemaining: 1146,
        signatureAlgorithm: 'ecdsa-with-SHA384',
        fingerprint256: '12:34',
        isCa: true,
      },
    ],
    problems: [{ code: 'tls.expired', params: { date: '2026-01-01T00:00:00.000Z' } }],
    transparency: { status: 'embedded', count: 2 },
    catalogVersion: '1.3.0',
  };
  return ANALYSIS;
})();

const dns = (() => {
  const set = (records: Array<{ name: string; ttl: number; data: unknown }>) => ({
    state: records.length ? 'ok' : 'empty',
    records,
  });

  const LONG_TXT = `v=spf1 ${'include:_spf.very-long-provider-name.example.com '.repeat(8)}-all`;

  const LOOKUP = {
    input: 'https://www.example.com/x',
    name: { unicode: 'www.example.com', ascii: 'www.example.com' },
    alternative: { unicode: 'example.com', ascii: 'example.com', kind: 'registrable' },
    outcome: 'exists',
    dnssec: 'validated',
    resolver: 'cloudflare',
    records: {
      A: set([{ name: 'www.example.com', ttl: 300, data: '93.184.215.14' }]),
      AAAA: set([]),
      CNAME: set([]),
      MX: set([
        { name: 'www.example.com', ttl: 3600, data: { priority: 10, exchange: 'mx.example.com' } },
      ]),
      NS: set([]),
      TXT: set([{ name: 'www.example.com', ttl: 300, data: LONG_TXT }]),
      CAA: set([]),
      SOA: set([]),
    },
    warnings: [],
  };
  return LOOKUP;
})();

const security = (() => {
  const URL_IN = 'https://bit.example/x';

  const REVIEW = {
    input: URL_IN,
    finalUrl: 'http://plain.example.com/',
    findings: [
      {
        code: 'security.hop.https-downgrade',
        severity: 'high',
        tool: 'inspect',
        params: { host: 'bit.example' },
      },
      { code: 'tls.expiring-soon', severity: 'low', tool: 'tls', params: { days: 5 } },
      { code: 'headers.hsts.missing', severity: 'medium', tool: 'headers' },
      {
        code: 'explain.signal.abuse-tld',
        severity: 'info',
        tool: 'explain',
        params: { tld: 'example' },
      },
    ],
    parts: {
      explain: { state: 'complete' },
      redirects: { state: 'complete' },
      headers: { state: 'complete' },
      tls: { state: 'complete' },
      dns: { state: 'incomplete', reason: { code: 'dns.unavailable' } },
      reputation: { state: 'skipped', reason: { code: 'reputation.disabled' } },
    },
    scope: {
      checked: ['explain', 'inspect', 'headers', 'tls'],
      notChecked: ['reputation', 'content'],
    },
    catalogVersion: '1.3.0',
  };
  return REVIEW;
})();

/** A URL Reputation check (010/T040): a redirect whose destination is listed. */
const reputation = {
  input: 'https://sho.rt.example/abc',
  finalUrl: 'https://login.example-bank.example/verify',
  chain: { state: 'complete', stopReason: 'final' },
  hops: [
    {
      url: 'https://sho.rt.example/abc',
      sources: [{ sourceId: 'tweetfeed', state: 'not-listed' }],
    },
    {
      url: 'https://login.example-bank.example/verify',
      sources: [
        {
          sourceId: 'tweetfeed',
          state: 'listed',
          match: 'url',
          category: 'phishing',
          originalCategory: 'phishing',
        },
      ],
    },
  ],
  sources: [
    {
      sourceId: 'tweetfeed',
      name: 'TweetFeed',
      homepage: 'https://tweetfeed.live/',
      license: 'CC0-1.0',
      removal: null,
      state: 'loaded',
      dataAsOf: '2026-11-27T09:45:00.000Z',
      version: '2026-11-27T09:45:00.000Z/3f9a1c0b7d2e',
      stale: false,
    },
  ],
  summary: null,
  findings: [
    {
      code: 'reputation.listed.url',
      severity: 'high',
      tool: 'reputation',
      params: {
        source: 'tweetfeed',
        sourceName: 'TweetFeed',
        category: 'phishing',
        originalCategory: 'phishing',
        hop: 1,
      },
    },
  ],
  scope: { consulted: ['tweetfeed'], notConsulted: [] },
  catalogVersion: '1.4.0',
  observedAt: '2026-11-27T10:02:11.000Z',
};

export const NETWORK_RESULTS = { inspect, headers, metadata, tls, dns, security, reputation };
