import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ReputationSource } from '@urlkit/core';
import {
  createDirFileReader,
  createReputationAdapter,
} from '../../src/probes/reputation/refresh.ts';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/privacy/logger.ts';
import { quotaSubjectInput, subjectHash } from '../../src/privacy/subject-hash.ts';
import { post, SECRET, T0, testApp } from '../helpers.ts';
import { generateKey, hashSecret } from '../../src/auth/key-format.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';

const SENSITIVE = ['https://', 'utm_source', 'secret-path', '203.0.113.7', '2001:db8'];

describe('structured logger', () => {
  it('never outputs URL, query or IP fields', () => {
    const lines: string[] = [];
    const log = createLogger((line) => lines.push(line));
    log.info('inspect.done', {
      url: 'https://ejemplo.com/secret-path?utm_source=x',
      query: 'utm_source=x',
      input: 'https://ejemplo.com/',
      ip: '203.0.113.7',
      href: 'https://ejemplo.com/',
      location: 'https://ejemplo.com/',
      tool: 'inspect',
      status: 200,
      domain: 'ejemplo.com',
    });
    const out = lines.join('\n');
    for (const needle of SENSITIVE) expect(out).not.toContain(needle);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      event: 'inspect.done',
      tool: 'inspect',
      status: 200,
      domain: 'ejemplo.com',
    });
  });

  it('redacts URLs and IPs even inside allowed fields', () => {
    const lines: string[] = [];
    createLogger((line) => lines.push(line)).error('oops', {
      code: 'see https://ejemplo.com/secret-path',
      domain: '203.0.113.7',
    });
    const out = lines.join('\n');
    for (const needle of SENSITIVE) expect(out).not.toContain(needle);
  });

  it('logs nothing sensitive while serving the API', async () => {
    const { app, lines } = testApp();
    await post(app, '/v1/clean', { url: 'https://ejemplo.com/secret-path?utm_source=x&id=1' });
    await post(
      app,
      '/v1/inspect',
      { url: 'https://ejemplo.com/secret-path' },
      { 'x-test-ip': '2001:db8::1' },
    );
    await post(app, '/v1/parse', '{not json');
    expect(lines.length).toBeGreaterThan(0);
    const out = lines.join('\n');
    for (const needle of SENSITIVE) expect(out).not.toContain(needle);
  });
});

// 002/T092: the five v2 endpoints, fed with observations full of sensitive values.
describe('v2 network tools', () => {
  const MARKERS = [
    'secret-path',
    'token=abc',
    'SECRET-HEADER',
    'COOKIE-SECRET',
    'CERT-SUBJECT',
    'DNS-DATA',
    'DOC-CONTENT',
  ];
  const url = 'https://ejemplo.com/secret-path?token=abc';
  const final = {
    status: 200,
    rawHeaders: [
      ['X-Private', 'SECRET-HEADER'],
      ['Set-Cookie', 'sid=COOKIE-SECRET'],
      ['Content-Type', 'text/html'],
    ] as Array<[string, string]>,
    contentType: 'text/html',
    body: new TextEncoder().encode('<title>DOC-CONTENT</title>'),
    bodyTruncated: false,
  };
  const chain = {
    input: url,
    hops: [
      {
        index: 0,
        url,
        status: 200,
        type: 'final' as const,
        location: null,
        durationMs: 1,
        flags: [],
      },
    ],
    final: url,
    stopReason: 'final' as const,
    totalMs: 1,
    domains: 1,
  };
  const cert = {
    subject: 'CN=CERT-SUBJECT',
    issuer: 'CN=CERT-SUBJECT',
    subjectAltNames: ['DNS:CERT-SUBJECT'],
    serialNumber: '01',
    validFrom: '2026-01-01T00:00:00.000Z',
    validTo: '2027-01-01T00:00:00.000Z',
    signatureAlgorithm: 'ecdsa-with-SHA256',
    fingerprint256: 'AA',
    isCa: false,
    selfIssued: true,
  };
  const answer = {
    rcode: 'NOERROR',
    ad: true,
    ede: [],
    records: [{ name: 'ejemplo.com', type: 'TXT' as const, ttl: 60, data: ['DNS-DATA'] }],
    retriedWithCd: null,
    transportError: false,
  };
  const fetchChain = async () => ({ ok: true as const, value: { chain, finalResponse: final } });
  const probeTls = async () => ({
    kind: 'handshake' as const,
    observedAt: '2026-11-11T00:00:00.000Z',
    host: 'ejemplo.com',
    port: 443,
    sniSent: true,
    protocol: 'TLSv1.3',
    cipher: null,
    alpn: null,
    authorized: true,
    authorizationError: null,
    hostMatches: true,
    chain: [cert],
  });
  const queryDns = async (name: string) => ({
    observedAt: '2026-11-11T00:00:00.000Z',
    name,
    resolver: 'cloudflare' as const,
    answers: Object.fromEntries(
      ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'CAA', 'SOA'].map((t) => [t, answer]),
    ) as never,
    dmarc: answer,
  });

  it('log no URL, header value, cookie, document, certificate or DNS data', async () => {
    const { app, lines } = testApp({
      chainFetcher: () => fetchChain,
      tlsProber: () => probeTls,
      dnsQuerier: () => queryDns,
      securityAdapters: () => ({ fetchChain, probeTls, queryDns }),
    });
    for (const [path, body] of [
      ['/v1/headers', { url }],
      ['/v1/metadata', { url }],
      ['/v1/tls', { target: url }],
      ['/v1/dns', { target: url }],
      ['/v1/security', { url }],
    ] as const) {
      const res = await post(app, path, body, { 'x-test-ip': '203.0.113.7' });
      expect(res.status, path).toBe(200);
    }
    expect(lines.length).toBeGreaterThan(0);
    const out = lines.join('\n');
    for (const needle of [...MARKERS, ...SENSITIVE]) expect(out).not.toContain(needle);
  });
});

describe('URL Reputation never reaches the logs (010, FR-022, SC-006)', () => {
  it('logs no URL, host, key or list entry while refreshing and checking', async () => {
    const dir = new URL('../fixtures/reputation/', import.meta.url).pathname;
    const sources = (
      JSON.parse(readFileSync(`${dir}sources.json`, 'utf8')) as { sources: ReputationSource[] }
    ).sources;
    const refreshLines: string[] = [];
    const adapter = createReputationAdapter({
      sources,
      fetchFile: createDirFileReader(dir),
      logger: createLogger((line) => refreshLines.push(line)),
    });
    await adapter.refresh();
    const { app, lines } = testApp({ reputation: adapter });
    for (const url of [
      'https://phish.example.com/login?session=1&utm_source=secret-path',
      'https://x.bad.example.org/secret-path',
      'http://203.0.113.7/secret-path',
    ]) {
      const res = await post(app, '/v1/reputation', { url }, { 'x-test-ip': '203.0.113.7' });
      expect(res.status, url).toBe(200);
    }
    expect(refreshLines.length).toBeGreaterThan(0);
    const out = [...refreshLines, ...lines].join('\n');
    for (const needle of [...SENSITIVE, 'phish.example.com', 'bad.example.org', 'session=1'])
      expect(out).not.toContain(needle);
  });
});

describe('Smart Check never reaches the logs (011, FR-051)', () => {
  it('logs no URL, query, IP or result while checking', async () => {
    const { app, lines } = testApp();
    for (const body of [
      { url: 'https://paypal.com@ejemplo.com/secret-path?utm_source=x' },
      { url: 'https://bit.ly/secret-path', follow: false },
      { url: 'https://ejemplo.com/secret-path', follow: true },
    ]) {
      await post(app, '/v1/check', body, { 'x-test-ip': '203.0.113.7' });
    }
    expect(lines.length).toBeGreaterThan(0);
    const out = lines.join('\n');
    for (const needle of [...SENSITIVE, 'paypal.com', 'bit.ly']) expect(out).not.toContain(needle);
  });

  it('caches nothing by URL: the same link gives a fresh result each time', async () => {
    const { app } = testApp();
    const url = 'https://ejemplo.com/secret-path';
    const first = await post(app, '/v1/check', { url });
    const second = await post(app, '/v1/check', { url });
    expect(first.headers.get('etag')).toBeNull();
    expect(second.headers.get('age')).toBeNull();
    expect(await second.json()).toEqual(await first.json());
  });
});

describe('subjectHash', () => {
  const day1 = new Date(T0);
  const day2 = new Date(T0 + 24 * 3600 * 1000);

  it('is an HMAC-SHA256 hex digest that never contains the IP', () => {
    const hash = subjectHash('203.0.113.7', SECRET, day1);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203');
  });

  it('is stable within a UTC day and changes when the day changes', () => {
    const late = new Date(Date.UTC(2026, 10, 6, 23, 59, 59));
    expect(subjectHash('203.0.113.7', SECRET, day1)).toBe(subjectHash('203.0.113.7', SECRET, late));
    expect(subjectHash('203.0.113.7', SECRET, day1)).not.toBe(
      subjectHash('203.0.113.7', SECRET, day2),
    );
  });

  it('depends on the server secret', () => {
    expect(subjectHash('203.0.113.7', SECRET, day1)).not.toBe(
      subjectHash('203.0.113.7', 'another-secret-value-0123456789', day1),
    );
  });

  it('reduces IPv6 to its /64 prefix and unwraps IPv4-mapped addresses', () => {
    expect(quotaSubjectInput('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(quotaSubjectInput('2001:0db8:0001:0002:ffff:0:0:9')).toBe('2001:db8:1:2::/64');
    expect(quotaSubjectInput('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(subjectHash('2001:db8:1:2::1', SECRET, day1)).toBe(
      subjectHash('2001:db8:1:2:ffff::9', SECRET, day1),
    );
    expect(subjectHash('2001:db8:1:2::1', SECRET, day1)).not.toBe(
      subjectHash('2001:db8:1:3::1', SECRET, day1),
    );
  });
});

describe('API keys never reach the logs (003, FR-042)', () => {
  it('redacts a key even inside an allowed field', () => {
    const key = generateKey();
    const lines: string[] = [];
    createLogger((line) => lines.push(line)).error('oops', { code: `bad ${key.key}` });
    const out = lines.join('\n');
    expect(out).not.toContain(key.key);
    expect(out).not.toContain(key.secret);
  });

  it('logs no key or secret while serving valid, invalid and unavailable-store requests', async () => {
    const store = new MemoryKeyStore(() => T0);
    const org = await store.createOrganization({ name: 'Acme', planId: 'organization' });
    const key = generateKey();
    await store.createKey(org.id, key.id, hashSecret(key.secret));
    const forged = generateKey();
    const { app, lines } = testApp({ keyVerifier: createKeyVerifier({ store, now: () => T0 }) });
    const body = { url: 'https://ejemplo.com/secret-path?utm_source=x' };
    await post(app, '/v1/clean', body, { authorization: `Bearer ${key.key}` });
    await post(app, '/v1/inspect', body, { authorization: `Bearer ${forged.key}` });
    await post(app, '/v1/clean', body, { authorization: `Basic ${key.key}` });
    store.failing = true;
    await post(app, '/v1/clean', body, { authorization: `Bearer uk_${forged.id}_${key.secret}` });
    const out = lines.join('\n');
    for (const needle of [key.key, key.secret, forged.key, forged.secret, ...SENSITIVE])
      expect(out).not.toContain(needle);
  });
});

describe('batch items never reach the logs (005, FR-042, SC-005)', () => {
  it('logs no URL, path or query while creating, processing and collecting a batch', async () => {
    const { MemoryBatchStore } = await import('../../src/batch/store.ts');
    const { createWorker } = await import('../../src/batch/worker.ts');
    const { noUsageRecorder } = await import('../../src/usage/record.ts');
    const store = new MemoryKeyStore(() => T0);
    const org = await store.createOrganization({ name: 'Acme', planId: 'organization' });
    const key = generateKey();
    await store.createKey(org.id, key.id, hashSecret(key.secret));
    const auth = { authorization: `Bearer ${key.key}` };
    const batchStore = new MemoryBatchStore();
    let calls = 0;
    const { app, deps, lines } = testApp({
      keyVerifier: createKeyVerifier({ store, now: () => T0 }),
      batchStore,
      // A success, a blocked destination and a failure, as an SSRF block and a crash look.
      inspectFetcher: () => async () => {
        calls += 1;
        if (calls === 2) return { kind: 'blocked', reason: 'private-ip' } as never;
        if (calls === 3) throw new Error('crash on https://ejemplo.com/secret-path?utm_source=x');
        return {
          kind: 'response',
          status: 200,
          location: null,
          html: null,
          headers: [],
          durationMs: 1,
        };
      },
    });
    const items = [
      { url: 'https://ejemplo.com/secret-path?utm_source=x' },
      { url: 'http://203.0.113.7/secret-path' },
      { url: 'https://ejemplo.com/secret-path?utm_source=y' },
      { url: 'not a url secret-path' },
    ];
    const created = await post(app, '/v1/batches', { tool: 'inspect', items }, auth);
    const { id } = (await created.json()) as { id: string };
    await createWorker({
      store: batchStore,
      tools: deps,
      usage: noUsageRecorder,
      logger: deps.logger,
      now: () => T0,
    }).drain();
    await app.request(`/v1/batches/${id}/results?lang=es`, { headers: auth });
    await app.request(`/v1/batches/${id}/cancel`, { method: 'POST', headers: auth });
    await app.request(`/v1/batches/${id}`, { method: 'DELETE', headers: auth });
    const out = lines.join('\n');
    expect(out).toContain('batch.item');
    for (const needle of [...SENSITIVE, key.key]) expect(out).not.toContain(needle);
  });
});

describe('accounts never reach the logs (006, FR-053, SC-006)', () => {
  it('redacts addresses and session tokens even inside an allowed field', () => {
    const lines: string[] = [];
    createLogger((line) => lines.push(line)).warn('oops', {
      code: `failed for ana@example.com with uks_abcdefghjkmn_${'s'.repeat(43)}`,
    });
    const out = lines.join('\n');
    expect(out).not.toContain('ana@example.com');
    expect(out).not.toContain('uks_abcdefghjkmn');
  });

  it('logs no address, code, link token or session while signing in, verifying and signing out', async () => {
    const { MemoryAccountStore } = await import('../../src/account/store.ts');
    const { MemoryMailer } = await import('../../src/account/mail/mailer.ts');
    const mailer = new MemoryMailer();
    const { app, lines } = testApp({ accountStore: new MemoryAccountStore(), mailer });
    const email = 'secreta@example.com';
    const asked = await post(app, '/v1/account/sign-in', { email, lang: 'es' });
    const { challengeId } = (await asked.json()) as { challengeId: string };
    const text = mailer.last(email)?.text ?? '';
    const code = /\b(\d{6})\b/.exec(text)?.[1] ?? '';
    const link = /#t=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? '';
    const wrong = code === '000000' ? '111111' : '000000';
    await post(app, '/v1/account/verify', { challengeId, code: wrong });
    const verified = await post(app, '/v1/account/verify', { challengeId, code });
    const { session } = (await verified.json()) as { session: string };
    await app.request('/v1/account', { headers: { authorization: `Bearer ${session}` } });
    await app.request('/v1/account', { headers: { authorization: `Bearer ${session}x` } });
    await app.request('/v1/account/sign-out', {
      method: 'POST',
      headers: { authorization: `Bearer ${session}` },
    });
    const out = lines.join('\n');
    expect(out).toContain('account.verify');
    for (const needle of [email, 'secreta', code, link, session, session.slice(-43)])
      expect(out, needle).not.toContain(needle);
  });
});

describe('the history never reaches the logs (007, FR-031, SC-005)', () => {
  it('logs no URL, input or result while saving, refusing, listing, reading and deleting', async () => {
    const { historySetup } = await import('../contract/history-harness.ts');
    const t = await historySetup();
    const marked = 'https://marca-007.example/secret-path?token=secreto';
    const clean = await post(t.app, '/v1/clean', { url: marked });
    const result = (await clean.json()) as Record<string, unknown>;
    const body = { id: randomUUID(), tool: 'clean', input: { url: marked }, result };
    await t.save(body);
    await t.save(body);
    await t.save({ ...body, id: randomUUID(), result: { output: marked } });
    await t.save({
      ...body,
      id: randomUUID(),
      result: { ...result, unwrapped: [`${marked}${'x'.repeat(263_000)}`] },
    });
    await t.call('GET', '/v1/account/history?domain=marca-007.example');
    await t.call('GET', `/v1/account/history/${body.id}`);
    await t.call('GET', '/v1/account/history/export');
    await t.call('DELETE', `/v1/account/history/${body.id}`);
    const out = t.lines.join('\n');
    expect(out).toContain('history.saved');
    for (const needle of ['marca-007', 'secret-path', 'secreto', 'token='])
      expect(out, needle).not.toContain(needle);
  });
});

describe('reports never reach the logs (008, FR-034, SC-006)', () => {
  it('logs only report.generated with source, format, entries and outcome', async () => {
    const { historySetup } = await import('../contract/history-harness.ts');
    const t = await historySetup();
    const marked = 'https://marca-008.example/secret-path?token=secreto';
    const clean = await post(t.app, '/v1/clean', { url: marked });
    const result = (await clean.json()) as Record<string, unknown>;
    await t.save({ id: randomUUID(), tool: 'clean', input: { url: marked }, result });
    await t.call('GET', '/v1/account/history/report?format=html&lang=es');
    await t.call('GET', '/v1/account/history/report?format=csv&lang=en&domain=marca-008.example');
    await t.call('GET', '/v1/account/history/report?format=csv&lang=en&domain=nada-008.example');
    const out = t.lines.join('\n');
    const reports = t.lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((l) => l.event === 'report.generated');
    expect(reports).toEqual([
      {
        level: 'info',
        event: 'report.generated',
        source: 'history',
        format: 'html',
        entries: 1,
        outcome: 'ok',
      },
      {
        level: 'info',
        event: 'report.generated',
        source: 'history',
        format: 'csv',
        entries: 1,
        outcome: 'ok',
      },
      {
        level: 'info',
        event: 'report.generated',
        source: 'history',
        format: 'csv',
        entries: 0,
        outcome: 'empty',
      },
    ]);
    for (const needle of ['marca-008', 'nada-008', 'secret-path', 'secreto', 'token='])
      expect(out, needle).not.toContain(needle);
  });

  it('logs no URL while generating the report of a batch', async () => {
    const { MemoryBatchStore } = await import('../../src/batch/store.ts');
    const { createWorker } = await import('../../src/batch/worker.ts');
    const { noUsageRecorder } = await import('../../src/usage/record.ts');
    const store = new MemoryKeyStore(() => T0);
    const org = await store.createOrganization({ name: 'Acme', planId: 'organization' });
    const key = generateKey();
    await store.createKey(org.id, key.id, hashSecret(key.secret));
    const auth = { authorization: `Bearer ${key.key}` };
    const batchStore = new MemoryBatchStore();
    const { app, deps, lines } = testApp({
      keyVerifier: createKeyVerifier({ store, now: () => T0 }),
      batchStore,
    });
    const items = [
      { url: 'https://marca-008.example/secret-path?token=secreto' },
      { url: 'no url secret-path' },
    ];
    const created = await post(app, '/v1/batches', { tool: 'clean', items }, auth);
    const { id } = (await created.json()) as { id: string };
    await createWorker({
      store: batchStore,
      tools: deps,
      usage: noUsageRecorder,
      logger: deps.logger,
      now: () => T0,
    }).drain();
    for (const format of ['html', 'csv'])
      expect(
        (await app.request(`/v1/batches/${id}/report?format=${format}`, { headers: auth })).status,
      ).toBe(200);
    const out = lines.join('\n');
    expect(out).toContain('"source":"batch"');
    for (const needle of ['marca-008', 'secret-path', 'secreto', key.key])
      expect(out).not.toContain(needle);
  });
});

describe('payments never reach the logs (009, FR-063)', () => {
  it('logs no provider id, amount, e-mail or event body while buying and receiving events', async () => {
    const { createHmac } = await import('node:crypto');
    const { historySetup } = await import('../contract/history-harness.ts');
    const { MemoryBillingProvider } = await import('../../src/billing/provider.ts');
    const { createBillingService } = await import('../../src/billing/service.ts');
    const { MemorySubscriptionStore } = await import('../../src/billing/store.ts');
    const t = await historySetup();
    const provider = new MemoryBillingProvider(t.clock.now);
    const service = createBillingService({
      store: new MemorySubscriptionStore(),
      provider,
      keys: t.deps.keyStore,
      now: t.clock.now,
      webOrigin: t.deps.webOrigin,
      logger: t.deps.logger,
    });
    const harness = testApp({ ...t.deps, billing: { service, webhookSecret: 'whsec_x' } });
    const call = (path: string, body?: unknown) =>
      harness.app.request(path, {
        method: 'POST',
        headers: { ...t.auth, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    await call('/v1/account/billing/checkout', { lang: 'es' });
    const session = [...provider.sessions.keys()][0] ?? '';
    const sub = provider.completeCheckout(session);
    const customer = provider.subscriptions.get(sub)?.customerId ?? '';
    const event = JSON.stringify({
      id: 'evt_secreto_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: session,
          customer,
          subscription: sub,
          amount_total: 2900,
          customer_email: 'h@example.com',
        },
      },
    });
    const ts = Math.floor(t.clock.now() / 1000);
    const v1 = createHmac('sha256', 'whsec_x').update(`${ts}.${event}`).digest('hex');
    await harness.app.request('/v1/billing/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': `t=${ts},v1=${v1}`, 'content-type': 'application/json' },
      body: event,
    });
    await harness.app.request('/v1/billing/webhook', { method: 'POST', body: event });
    await call('/v1/account/billing/sync');
    await call('/v1/account/billing/portal', { lang: 'es' });
    // The service logs through the first harness's logger; the routes, through the second's.
    const out = [...t.lines, ...harness.lines].join('\n');
    expect(out).toContain('billing.plan-changed');
    expect(out).toContain('"eventType":"checkout.session.completed"');
    for (const needle of [
      customer,
      sub,
      session,
      'evt_secreto_1',
      '2900',
      'h@example.com',
      'whsec_x',
    ])
      expect(out, needle).not.toContain(needle);
  });
});
