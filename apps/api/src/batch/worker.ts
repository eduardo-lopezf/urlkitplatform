/**
 * The batch worker (005, research R2, R5): a process of its own, from the API image, that takes
 * items from PostgreSQL and analyses each through `invokeTool()`, exactly as its endpoint would.
 * Run with `node apps/api/src/batch/worker.ts` (the `batch-worker` service in Compose, and
 * `pnpm dev`). It opens no port.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Logger } from '../privacy/logger.ts';
import { bucketOf, invokeTool, type ToolDeps } from '../tools/invoke.ts';
import type { UsageRecorder } from '../usage/record.ts';
import { createDomainGate, destinationOf } from './scheduler.ts';
import type { BatchStore, ClaimedItem, Outcome } from './store.ts';

/** Items taken from one batch per claim, so batches take turns (research R6). */
const PER_CLAIM = 4;
const IDLE_MS = 1000;
/** How often the worker stops the batches of inactive organizations (FR-026: within a minute). */
const SWEEP_MS = 30 * 1000;
const INTERNAL_ERROR = { code: 'internal.error', message: { code: 'internal.error' } };

export interface WorkerDeps {
  store: BatchStore;
  tools: ToolDeps;
  usage: UsageRecorder;
  logger: Logger;
  now?: () => number;
  /** Items analysed at once (`BATCH_CONCURRENCY`, 8 by default). */
  concurrency?: number;
  /** First wait before writing an outcome again after a store error (1 s; tests shorten it). */
  retryDelayMs?: number;
}

/** Writes of one outcome: the first and two retries, so a passing store error loses no analysis. */
const WRITE_ATTEMPTS = 3;

export function createWorker({
  store,
  tools,
  usage,
  logger,
  now = Date.now,
  concurrency = 8,
  retryDelayMs = 1000,
}: WorkerDeps) {
  const inFlight = new Set<Promise<void>>();
  const gate = createDomainGate();
  let stopping = false;

  async function analyse(item: ClaimedItem): Promise<Outcome> {
    try {
      const result = await invokeTool(item.tool, item.input as never, tools);
      return result.ok
        ? { kind: 'done', result: result.value as unknown as Record<string, unknown> }
        : { kind: 'error', error: result.error as unknown as Record<string, unknown> };
    } catch {
      logger.error('batch.item-failed', { tool: item.tool, code: 'internal.error' });
      return { kind: 'error', error: INTERNAL_ERROR };
    }
  }

  /**
   * Writes an outcome, retrying a store error twice with a growing wait. If every attempt fails
   * the error goes up, and the item's lease hands it out again later (research R5).
   */
  async function write(item: ClaimedItem, outcome: Outcome): Promise<boolean> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await store.complete(item, outcome, new Date(now()));
      } catch (error) {
        if (attempt >= WRITE_ATTEMPTS) throw error;
        logger.warn('batch.write-retry', { code: 'batch.unavailable' });
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
      }
    }
  }

  async function handle(item: ClaimedItem) {
    // An item whose destination is busy waits for its turn; the others go on (research R6).
    const destination = destinationOf(item.tool, item.input);
    const release = destination === undefined ? undefined : await gate.acquire(destination);
    let outcome: Outcome;
    try {
      outcome = await analyse(item);
    } finally {
      release?.();
    }
    const written = await write(item, outcome);
    // Counted only once per item: a stale or deleted item writes nothing (research R5, R8).
    if (written)
      usage.record(
        {
          subject: { type: 'organization', organizationId: item.organizationId },
          keyId: item.keyId,
        },
        bucketOf(item.tool),
      );
    logger.info('batch.item', {
      tool: item.tool,
      outcome: outcome.kind,
      status: written ? 'written' : 'stale',
    });
  }

  function run(item: ClaimedItem) {
    const task = handle(item)
      .catch(() => logger.warn('batch.store-unavailable', { code: 'batch.unavailable' }))
      .finally(() => inFlight.delete(task));
    inFlight.add(task);
  }

  /** Claims as many items as there are free slots, at most one claim's worth; returns how many. */
  async function fill(): Promise<number> {
    const free = concurrency - inFlight.size;
    if (free <= 0) return 0;
    const claimed = await store.claim({ now: new Date(now()), limit: Math.min(PER_CLAIM, free) });
    for (const item of claimed) run(item);
    return claimed.length;
  }

  const nextFree = () => (inFlight.size > 0 ? Promise.race(inFlight) : Promise.resolve());

  /** Cancels active batches of inactive organizations or with no active key (FR-026). */
  async function sweep() {
    const cancelled = await store.cancelOrphaned(new Date(now()));
    if (cancelled > 0) logger.info('batch.orphaned-cancelled', { code: String(cancelled) });
  }
  let lastSweep = -Infinity;

  return {
    sweep,

    /** Processes until there is nothing left to claim and nothing running (tests). */
    async drain() {
      for (;;) {
        const got = await fill();
        if (got === 0 && inFlight.size === 0) return;
        if (got === 0 || inFlight.size >= concurrency) await nextFree();
      }
    },

    /** The loop of the process: claim while there are free slots, wait when idle or full. */
    async start(idleMs = IDLE_MS) {
      while (!stopping) {
        let got = 0;
        try {
          if (now() - lastSweep >= SWEEP_MS) {
            lastSweep = now();
            await sweep();
          }
          got = await fill();
        } catch {
          logger.warn('batch.store-unavailable', { code: 'batch.unavailable' });
        }
        if (inFlight.size >= concurrency) await nextFree();
        else if (got === 0) await new Promise((resolve) => setTimeout(resolve, idleMs));
      }
    },

    /** Stops claiming and waits for the running items; the rest is reclaimed by lease (R5). */
    async stop() {
      stopping = true;
      await Promise.allSettled([...inFlight]);
    },
  };
}

/** The process: same adapters as `server.ts`, same database, no port. */
async function main() {
  const env = process.env;
  const { createLogger } = await import('../privacy/logger.ts');
  const logger = createLogger();
  if (!env.DATABASE_URL) {
    if (env.NODE_ENV === 'production') {
      logger.error('config.invalid', { code: 'DATABASE_URL is required in production' });
      process.exit(1);
    }
    logger.warn('batch.disabled', { code: 'DATABASE_URL not set: batches are disabled' });
    return;
  }
  const [
    { catalog },
    db,
    migrate,
    batches,
    usageDb,
    usageRec,
    safe,
    hop,
    chain,
    doh,
    tls,
    sec,
    rep,
    tracing,
    errors,
  ] = await Promise.all([
    import('@urlkit/rules'),
    import('../db/client.ts'),
    import('../db/migrate.ts'),
    import('../db/batch-store.ts'),
    import('../db/usage-store.ts'),
    import('../usage/record.ts'),
    import('../inspect/safe-fetch.ts'),
    import('../inspect/fetch-hop.ts'),
    import('../probes/chain.ts'),
    import('../probes/dns/doh.ts'),
    import('../probes/tls/connect.ts'),
    import('../probes/security.ts'),
    import('../probes/reputation/index.ts'),
    import('../observability/tracing.ts'),
    import('../observability/errors.ts'),
  ]);
  await tracing.initTracing(env);
  await errors.initErrorReporting(env);
  const database = db.createDb(env.DATABASE_URL);
  await migrate.migrateToLatest(database.kysely);
  const safeFetch = safe.createSafeFetch({
    transport: safe.createUndiciTransport({ userAgent: safe.userAgentFor(env.WEB_ORIGIN) }),
  });
  // Each process keeps its own copy of the reputation lists (010, research R2).
  const reputation = rep.reputationFromEnv(env, { catalog, safeFetch, logger });
  if (!reputation.ok) {
    logger.error('config.invalid', { code: reputation.reason });
    process.exit(1);
  }
  reputation.adapter.start();
  const worker = createWorker({
    store: batches.createPgBatchStore(database.kysely),
    tools: {
      catalog,
      inspectFetcher: () => hop.createFetchHop({ safeFetch }),
      chainFetcher: () => chain.createFetchChain({ safeFetch }),
      tlsProber: () => tls.createProbeTls(),
      dnsQuerier: () => doh.createQueryDns(),
      securityAdapters: () =>
        sec.createSecurityAdapters({ safeFetch, lookupReputation: reputation.adapter.lookup }),
      reputation: reputation.adapter,
    },
    usage: usageRec.createUsageRecorder({
      store: usageDb.createPgUsageStore(database.kysely),
      logger,
    }),
    logger,
    concurrency: Math.max(1, Number(env.BATCH_CONCURRENCY ?? 8) || 8),
  });
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      void worker.stop().then(async () => {
        await database.close();
        process.exit(0);
      });
    });
  logger.info('batch.worker-started', { version: catalog.version });
  await worker.start();
}

const isMain =
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) await main();
