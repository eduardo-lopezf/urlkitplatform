/**
 * Limits of each API plan, shown on the API page (003/T042a). A copy of the public buckets of
 * apps/api/src/quota/plans.json, because the web may not import apps/api (plan.md, "Grafo de
 * dependencias"); tests/unit/api-limits.test.ts fails if they ever differ. `metrics` is left
 * out: it is internal to the web. The batches (005) have their own section: `BATCH_LIMITS`.
 */
export interface Windows {
  hour: number;
  day?: number;
}

export type PublicBucket =
  | 'local'
  | 'inspect'
  | 'headers'
  | 'metadata'
  | 'tls'
  | 'dns'
  | 'security'
  | 'reputation'
  | 'check';

export const API_LIMITS: Record<
  'anonymous' | 'trial' | 'organization',
  Record<PublicBucket, Windows>
> = {
  anonymous: {
    local: { hour: 600 },
    inspect: { hour: 10, day: 50 },
    headers: { hour: 10, day: 50 },
    metadata: { hour: 10, day: 50 },
    tls: { hour: 10, day: 50 },
    dns: { hour: 10, day: 50 },
    security: { hour: 10, day: 50 },
    reputation: { hour: 10, day: 50 },
    check: { hour: 10, day: 50 },
  },
  /** The plan of organizations created with an account (006, research R8). */
  trial: {
    local: { hour: 1200 },
    inspect: { hour: 30, day: 150 },
    headers: { hour: 30, day: 150 },
    metadata: { hour: 30, day: 150 },
    tls: { hour: 30, day: 150 },
    dns: { hour: 30, day: 150 },
    security: { hour: 30, day: 150 },
    reputation: { hour: 30, day: 150 },
    check: { hour: 30, day: 150 },
  },
  organization: {
    local: { hour: 6000 },
    inspect: { hour: 100, day: 1000 },
    headers: { hour: 100, day: 1000 },
    metadata: { hour: 100, day: 1000 },
    tls: { hour: 100, day: 1000 },
    dns: { hour: 100, day: 1000 },
    security: { hour: 100, day: 1000 },
    reputation: { hour: 100, day: 1000 },
    check: { hour: 100, day: 1000 },
  },
};

/** The rows of the limits table, in the order of the tools. */
export const LIMIT_ROWS: Array<{ bucket: PublicBucket; tools: string }> = [
  { bucket: 'local', tools: 'Smart Check, Smart Cleaner, URL Parser, URL Diff, Explain URL' },
  { bucket: 'inspect', tools: 'Redirect Inspector' },
  { bucket: 'headers', tools: 'HTTP Headers' },
  { bucket: 'metadata', tools: 'Metadata' },
  { bucket: 'tls', tools: 'TLS' },
  { bucket: 'dns', tools: 'DNS' },
  { bucket: 'security', tools: 'Security Analysis' },
  { bucket: 'reputation', tools: 'URL Reputation' },
  // 011: phase 2 of Smart Check (`follow: true`), which follows the link from the server
  { bucket: 'check', tools: 'Smart Check (follow)' },
];

/**
 * Batches of the organization plan (005, data-model.md): the `batch` section of plans.json and
 * its `batches` bucket, the per-hour limit of every batch operation but creating one. Anonymous
 * visitors cannot create batches.
 */
export const BATCH_LIMITS = {
  itemsPerDay: 10000,
  itemsPerBatch: 1000,
  concurrentBatches: 3,
  requestsPerHour: 3600,
};

/**
 * The personal history (007, research R5): the `history` section of plans.json and its
 * `history-save` bucket, per plan with an account. Anonymous visitors have no history.
 */
export const HISTORY_LIMITS = {
  trial: { maxEntries: 1000, maxEntryBytes: 262144, savesPerHour: 60 },
  organization: { maxEntries: 10000, maxEntryBytes: 262144, savesPerHour: 300 },
};

/**
 * The reports (008, research R7): the `report` section of plans.json and its `reports` bucket,
 * per plan with an account or a key. Anonymous visitors have no reports.
 */
export const REPORT_LIMITS = {
  trial: { maxEntries: 1000, perHour: 30 },
  organization: { maxEntries: 10000, perHour: 30 },
};

/**
 * The paid plan (009, research R6): the `selfService` section of plans.json and its `billing`
 * bucket. Payment happens on Stripe's pages; the price is checked against Stripe's by the API.
 */
export const PAID_PLAN = { plan: 'organization', monthlyPrice: 2900, currency: 'eur', perHour: 20 };
