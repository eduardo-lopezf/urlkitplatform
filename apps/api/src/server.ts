/**
 * API entry point (T010). Wires the real dependencies: Valkey when REDIS_URL is set (memory
 * counters otherwise, development only), the daily-key secret, the safe network client.
 */
import { randomBytes } from 'node:crypto';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import { catalog } from '@urlkit/rules';
import { createApp, isWebOrigin } from './app.ts';
import { createFetchHop } from './inspect/fetch-hop.ts';
import { createSafeFetch, createUndiciTransport, userAgentFor } from './inspect/safe-fetch.ts';
import { reputationFromEnv } from './probes/reputation/index.ts';
import { createMetrics } from './metrics/registry.ts';
import { createFetchChain } from './probes/chain.ts';
import { createQueryDns } from './probes/dns/doh.ts';
import { createSecurityAdapters } from './probes/security.ts';
import { createProbeTls } from './probes/tls/connect.ts';
import { initErrorReporting } from './observability/errors.ts';
import { initTracing } from './observability/tracing.ts';
import { createLogger } from './privacy/logger.ts';
import { clientIpFrom } from './quota/client-ip.ts';
import { createLimiter } from './quota/limiter.ts';
import { MemoryStore, RedisStore, type QuotaStore } from './quota/store.ts';
import { createDb, type Db } from './db/client.ts';
import { migrateToLatest } from './db/migrate.ts';
import { createPgKeyStore } from './db/key-store.ts';
import { createKeyVerifier, disabledVerifier } from './auth/verify.ts';
import { createPgUsageStore } from './db/usage-store.ts';
import { createUsageRecorder, noUsageRecorder } from './usage/record.ts';
import { pruneUsage } from './usage/prune.ts';
import { MemoryBatchStore } from './batch/store.ts';
import { createPgHistoryStore } from './db/history-store.ts';
import { createPgBatchStore } from './db/batch-store.ts';
import { RETENTION_INTERVAL_MS, runRetention } from './batch/retention.ts';
import { MemoryAccountStore } from './account/store.ts';
import { createPgAccountStore } from './db/account-store.ts';
import { createSmtpMailer, type Mailer } from './account/mail/mailer.ts';
import { MemoryKeyStore } from './auth/key-store.ts';
import { INACTIVITY_INTERVAL_MS, runInactivity } from './account/inactivity.ts';
import { createAccountService } from './account/service.ts';
import { createBillingService } from './billing/service.ts';
import { createStripeProvider } from './billing/stripe.ts';
import { createPgSubscriptionStore } from './db/subscription-store.ts';

const env = process.env;
const production = env.NODE_ENV === 'production';
const logger = createLogger();

const secret = env.QUOTA_SECRET ?? (production ? undefined : randomBytes(32).toString('hex'));
if (!secret || secret.length < 32) {
  logger.error('config.invalid', {
    code: 'QUOTA_SECRET must be set (32+ characters) in production',
  });
  process.exit(1);
}

const webOrigin = env.WEB_ORIGIN ?? 'http://localhost:4321';
if (!isWebOrigin(webOrigin)) {
  logger.error('config.invalid', {
    code: 'WEB_ORIGIN must be an origin as browsers send it: http or https, host, optional port, no path or trailing slash',
  });
  process.exit(1);
}

async function quotaStore(): Promise<QuotaStore> {
  if (!env.REDIS_URL) {
    if (production) {
      logger.error('config.invalid', { code: 'REDIS_URL is required in production' });
      process.exit(1);
    }
    logger.warn('quota.memory-store', {
      code: 'REDIS_URL not set: counters live in memory (development only)',
    });
    return new MemoryStore();
  }
  const { Redis } = await import('ioredis');
  return new RedisStore(
    new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: false }),
  );
}

/**
 * The database of organizations and API keys (003, research R10). Without DATABASE_URL keys are
 * disabled outside production; in production the API refuses to start, as without REDIS_URL.
 * Pending migrations are applied before listening.
 */
async function database(): Promise<Db | null> {
  if (!env.DATABASE_URL) {
    if (production) {
      logger.error('config.invalid', { code: 'DATABASE_URL is required in production' });
      process.exit(1);
    }
    logger.warn('keys.disabled', {
      code: 'DATABASE_URL not set: API keys are disabled (development only)',
    });
    return null;
  }
  const db = createDb(env.DATABASE_URL);
  await migrateToLatest(db.kysely);
  return db;
}

/** Behind Caddy (TRUST_PROXY=1) the client IP comes from X-Forwarded-For. */
function clientIp(c: Context): string {
  return clientIpFrom({
    forwardedFor: c.req.header('x-forwarded-for'),
    remote: getConnInfo(c).remote.address,
    trustProxy: env.TRUST_PROXY === '1',
  });
}

await initTracing(env);
await initErrorReporting(env);

const safeFetch = createSafeFetch({
  transport: createUndiciTransport({ userAgent: userAgentFor(env.WEB_ORIGIN) }),
});
// URL Reputation (010, research R8): off without REPUTATION_SOURCES, also in production.
const reputation = reputationFromEnv(env, { catalog, safeFetch, logger });
if (!reputation.ok) {
  logger.error('config.invalid', { code: reputation.reason });
  process.exit(1);
}
reputation.adapter.start();
const db = await database();
const usage = db ? createPgUsageStore(db.kysely) : null;
if (usage) {
  // Retention of usage counts (FR-033): at start-up and then once a day.
  const prune = () =>
    pruneUsage(usage).catch(() =>
      logger.warn('usage.prune-failed', { code: 'usage.prune-failed' }),
    );
  void prune();
  setInterval(prune, 24 * 60 * 60 * 1000).unref();
}
const batchStore = db ? createPgBatchStore(db.kysely) : new MemoryBatchStore();
if (db) {
  // Retention of batches (005, FR-040): at start-up and then every 5 minutes.
  const sweep = () =>
    runRetention(batchStore)
      .then(({ deleted, cancelled }) => {
        if (deleted + cancelled > 0)
          logger.info('batch.retention', { code: `deleted ${deleted}, cancelled ${cancelled}` });
      })
      .catch(() => logger.warn('batch.retention-failed', { code: 'batch.unavailable' }));
  void sweep();
  setInterval(sweep, RETENTION_INTERVAL_MS).unref();
}
/**
 * Outgoing mail of the accounts (006, research R3). Without SMTP_URL accounts are disabled outside
 * production (every /v1/account operation answers 503 mail.unavailable); in production the API
 * refuses to start, as without DATABASE_URL.
 */
function mailer(): Mailer | null {
  if (!env.SMTP_URL) {
    if (production) {
      logger.error('config.invalid', { code: 'SMTP_URL is required in production' });
      process.exit(1);
    }
    logger.warn('accounts.disabled', { code: 'SMTP_URL not set: accounts are disabled' });
    return null;
  }
  return createSmtpMailer({
    url: env.SMTP_URL,
    // `||`: Compose passes an empty MAIL_FROM when .env does not set it.
    from: env.MAIL_FROM || 'URL Pocket Knife <no-reply@localhost>',
  });
}

const keyStore = db ? createPgKeyStore(db.kysely) : new MemoryKeyStore();
const accountStore = db ? createPgAccountStore(db.kysely) : new MemoryAccountStore();
if (db) {
  // One-time challenges live 15 minutes (006, research R2): the expired ones go every 5 minutes.
  const sweepChallenges = () =>
    accountStore
      .deleteExpiredChallenges(new Date())
      .catch(() => logger.warn('account.sweep-failed', { code: 'account.unavailable' }));
  void sweepChallenges();
  setInterval(sweepChallenges, 5 * 60 * 1000).unref();
}

/**
 * Paid plans (009, research R7): on only with the three Stripe variables and a database, in every
 * environment. The hourly sweep reads the subscriptions that are not in a final state (research R5).
 */
const stripeConfigured = Boolean(
  env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PRICE_ORGANIZATION,
);
const billingService = db
  ? createBillingService({
      store: createPgSubscriptionStore(db.kysely),
      provider: stripeConfigured
        ? createStripeProvider({
            secretKey: env.STRIPE_SECRET_KEY ?? '',
            priceId: env.STRIPE_PRICE_ORGANIZATION ?? '',
          })
        : null,
      keys: keyStore,
      now: Date.now,
      webOrigin,
      logger,
    })
  : null;
if (!stripeConfigured)
  logger.info('billing.disabled', { code: 'Stripe variables not set: payments are off' });
if (billingService && stripeConfigured) {
  const sweepBilling = () =>
    billingService
      .sweep()
      .then(({ synced, failed }) => {
        if (synced + failed > 0)
          logger.info('billing.sweep', { code: `synced ${synced}, failed ${failed}` });
      })
      .catch(() => logger.warn('billing.sweep-failed', { code: 'billing.unavailable' }));
  setInterval(sweepBilling, 60 * 60 * 1000).unref();
}

const accountMailer = db ? mailer() : null;
if (db && accountMailer) {
  // Unused accounts (006, FR-042): warned 30 days before 24 months, then deleted; daily.
  const service = createAccountService({
    store: accountStore,
    keys: keyStore,
    mailer: accountMailer,
    // Deleting needs no quota: the limiter is only there because the service shows limits.
    limiter: createLimiter({ store: new MemoryStore() }),
    usage,
    now: Date.now,
    webOrigin,
    billing: billingService,
  });
  const sweepInactive = () =>
    runInactivity({
      store: accountStore,
      usage,
      mailer: accountMailer,
      service,
      now: new Date(),
      webOrigin,
    })
      .then(({ warned, deleted }) => {
        if (warned + deleted > 0)
          logger.info('account.inactivity', { code: `warned ${warned}, deleted ${deleted}` });
      })
      .catch(() => logger.warn('account.inactivity-failed', { code: 'account.unavailable' }));
  void sweepInactive();
  setInterval(sweepInactive, INACTIVITY_INTERVAL_MS).unref();
}

const app = createApp({
  catalog,
  secret,
  now: Date.now,
  limiter: createLimiter({ store: await quotaStore(), logger }),
  logger,
  metrics: createMetrics(),
  webOrigin,
  inspectFetcher: () => createFetchHop({ safeFetch }),
  chainFetcher: () => createFetchChain({ safeFetch }),
  tlsProber: () => createProbeTls(),
  dnsQuerier: () => createQueryDns(),
  securityAdapters: () =>
    createSecurityAdapters({ safeFetch, lookupReputation: reputation.adapter.lookup }),
  reputation: reputation.adapter,
  clientIp,
  keyVerifier: db ? createKeyVerifier({ store: keyStore }) : disabledVerifier,
  usageRecorder: usage ? createUsageRecorder({ store: usage, logger }) : noUsageRecorder,
  // Without a database there are no keys, so every batch request is already 401 (005).
  batchStore,
  keyStore,
  accountStore,
  // Accounts need the database too: without it there is nothing to keep them in.
  mailer: accountMailer,
  usageStore: usage,
  // The history lives in the database too (007); without it, it is disabled with the accounts.
  historyStore: db ? createPgHistoryStore(db.kysely) : null,
  billing: billingService
    ? { service: billingService, webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? '' }
    : null,
});

const port = Number(env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () =>
  logger.info('api.listening', { port, version: catalog.version }),
);
