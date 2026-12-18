import type { ReputationSource } from '@urlkit/core';
import type { ReputationAdapter } from '../src/probes/reputation/index.ts';
import { catalog } from '@urlkit/rules';
import { createApp, type AppDeps } from '../src/app.ts';
import { createLogger } from '../src/privacy/logger.ts';
import { createLimiter } from '../src/quota/limiter.ts';
import { MemoryStore } from '../src/quota/store.ts';
import { createMetrics } from '../src/metrics/registry.ts';
import { disabledVerifier } from '../src/auth/verify.ts';
import { noUsageRecorder } from '../src/usage/record.ts';
import { MemoryBatchStore } from '../src/batch/store.ts';
import { MemoryHistoryStore } from '../src/history/store.ts';
import { MemoryAccountStore } from '../src/account/store.ts';
import { MemoryMailer } from '../src/account/mail/mailer.ts';
import { MemoryKeyStore } from '../src/auth/key-store.ts';

export const SECRET = 'test-secret-with-enough-entropy-0123456789';
export const T0 = Date.UTC(2026, 10, 6, 10, 0, 0); // 2026-11-06T10:00:00Z

/** A loaded fixture source with no entries (010): every lookup answers «not listed». */
export const FIXTURE_REPUTATION_SOURCE: ReputationSource = {
  id: 'fixture-empty-list',
  name: 'Fixture list',
  homepage: 'https://fixtures.urlkit.invalid/',
  license: 'CC0-1.0',
  files: [{ url: 'https://fixtures.urlkit.invalid/list.txt', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 15,
  removal: null,
};
export const FIXTURE_REPUTATION: Pick<ReputationAdapter, 'lookup'> = {
  lookup: (keys) => ({
    observedAt: new Date(T0).toISOString(),
    sources: [
      {
        source: FIXTURE_REPUTATION_SOURCE,
        state: 'loaded',
        dataAsOf: new Date(T0 - 3_600_000).toISOString(),
        version: 'fixture',
        targets: keys.map(() => ({ url: null, domain: null })),
      },
    ],
  }),
};
export const DISABLED_REPUTATION: Pick<ReputationAdapter, 'lookup'> = {
  lookup: () => ({ kind: 'disabled' }),
};

export function testApp(overrides: Partial<AppDeps> = {}) {
  const lines: string[] = [];
  let now = T0;
  const clock = {
    now: () => now,
    set: (ms: number) => (now = ms),
    advance: (ms: number) => (now += ms),
  };
  const store = new MemoryStore(() => clock.now());
  const deps: AppDeps = {
    catalog,
    secret: SECRET,
    now: clock.now,
    limiter: createLimiter({ store, now: clock.now }),
    logger: createLogger((line) => lines.push(line)),
    metrics: createMetrics(),
    webOrigin: 'http://localhost:4321',
    inspectFetcher: () => async () => ({
      kind: 'response',
      status: 200,
      location: null,
      html: null,
      headers: [],
      durationMs: 5,
    }),
    chainFetcher: () => async (url) => ({
      ok: true,
      value: {
        chain: {
          input: url,
          hops: [
            { index: 0, url, status: 200, type: 'final', location: null, durationMs: 5, flags: [] },
          ],
          final: url,
          stopReason: 'final',
          totalMs: 5,
          domains: 1,
        },
        finalResponse: {
          status: 200,
          rawHeaders: [['Content-Type', 'text/html']],
          contentType: 'text/html',
          body: null,
          bodyTruncated: false,
        },
      },
    }),
    tlsProber: () => async () => ({ kind: 'error', code: 'tls.refused' }),
    dnsQuerier: () => async () => ({ kind: 'unavailable' }),
    securityAdapters: () => ({
      fetchChain: deps.chainFetcher(),
      probeTls: deps.tlsProber(),
      queryDns: deps.dnsQuerier(),
      lookupReputation: deps.reputation.lookup,
    }),
    // 010: one loaded fixture source that lists nothing; a test can pass DISABLED_REPUTATION.
    reputation: FIXTURE_REPUTATION,
    clientIp: (c) => c.req.header('x-test-ip') ?? '203.0.113.7',
    keyVerifier: disabledVerifier,
    usageRecorder: noUsageRecorder,
    batchStore: new MemoryBatchStore(),
    keyStore: new MemoryKeyStore(clock.now),
    accountStore: new MemoryAccountStore(),
    mailer: new MemoryMailer(),
    usageStore: null,
    historyStore: new MemoryHistoryStore(),
    billing: null,
    ...overrides,
  };
  return { app: createApp(deps), deps, lines, clock, store };
}

export function post(
  app: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
