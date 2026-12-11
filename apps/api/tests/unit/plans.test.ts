/** Plans as versioned data (003/T028, research R4, FR-020, FR-021, FR-025). */
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import plansFile from '../../src/quota/plans.json' with { type: 'json' };
import schema from '../../src/quota/plans.schema.json' with { type: 'json' };
import { createLogger } from '../../src/privacy/logger.ts';
import {
  ANONYMOUS_PLAN,
  PLAN_IDS,
  batchLimitsFor,
  historyLimitsFor,
  reportLimitsFor,
  selfServiceFor,
  maxActiveKeysFor,
  planFor,
} from '../../src/quota/plans.ts';
import type { LimitBucket } from '../../src/quota/types.ts';

const BUCKETS: LimitBucket[] = [
  'inspect',
  'local',
  'metrics',
  'headers',
  'metadata',
  'tls',
  'dns',
  'security',
  // 010: URL Reputation, with the limits of Redirect Inspector (research R10)
  'reputation',
  // 011: phase 2 of Smart Check, with the limits of Redirect Inspector (research R7)
  'check',
  'batches',
  'account',
  'account-sign-in',
  'account-sign-in-email',
  'history-save',
  'reports',
  'billing',
  'billing-webhook',
];
const ORG = { type: 'organization', organizationId: 'o1' } as const;
const ANON = { type: 'anon-ip', hash: 'h' } as const;

describe('plans (003)', () => {
  it('plans.json validates against its schema (FR-021)', () => {
    const validate = new Ajv2020({ allErrors: true }).compile(schema);
    expect(validate(plansFile), JSON.stringify(validate.errors)).toBe(true);
    expect(PLAN_IDS).toEqual(['anonymous', 'organization', 'trial']);
  });

  it('keeps the anonymous plan exactly as before', () => {
    expect(planFor(ANON)).toEqual(ANONYMOUS_PLAN);
    expect(ANONYMOUS_PLAN.limits).toEqual({
      inspect: { hour: 10, day: 50 },
      local: { hour: 600 },
      metrics: { hour: 300 },
      headers: { hour: 10, day: 50 },
      metadata: { hour: 10, day: 50 },
      tls: { hour: 10, day: 50 },
      dns: { hour: 10, day: 50 },
      security: { hour: 10, day: 50 },
      reputation: { hour: 10, day: 50 },
      check: { hour: 10, day: 50 },
      // 005: requests to /v1/batches other than creating one; anonymous only pays bad keys there.
      batches: { hour: 60 },
      // 006: asking for access to an account, and the account's own requests.
      account: { hour: 600 },
      'account-sign-in': { hour: 10, day: 30 },
      'account-sign-in-email': { hour: 5, day: 10 },
      // 007: saving to the history; anonymous visitors have no history, this is only the fallback.
      'history-save': { hour: 60 },
      // 008: generating reports; anonymous visitors have none, this is only the fallback.
      reports: { hour: 30 },
      // 009: opening Checkout or the Customer Portal; anonymous has none, this is only the fallback.
      billing: { hour: 20 },
      // 009: the payment provider's webhook, per IP.
      'billing-webhook': { hour: 600 },
    });
  });

  it('gives an organization its plan, with the limits of research R4 (FR-020)', () => {
    const plan = planFor(ORG, 'organization');
    expect(plan.id).toBe('organization');
    for (const bucket of [
      'inspect',
      'headers',
      'metadata',
      'tls',
      'dns',
      'security',
      'reputation',
      'check',
    ] as const)
      expect(plan.limits[bucket]).toEqual({ hour: 100, day: 1000 });
    expect(plan.limits.local).toEqual({ hour: 6000 });
    expect(plan.limits.batches).toEqual({ hour: 3600 });
  });

  it('falls back to anonymous for a missing bucket; no plan is unlimited (FR-025)', () => {
    const plan = planFor(ORG, 'organization');
    expect(plan.limits.metrics).toEqual(ANONYMOUS_PLAN.limits.metrics);
    for (const id of PLAN_IDS)
      for (const bucket of BUCKETS)
        expect(
          Object.keys(planFor(ORG, id).limits[bucket]).length,
          `${id} ${bucket}`,
        ).toBeGreaterThan(0);
  });

  it('applies anonymous limits to an unknown plan id and warns', () => {
    const lines: string[] = [];
    const plan = planFor(
      ORG,
      'gold',
      createLogger((line) => lines.push(line)),
    );
    expect(plan.limits).toEqual(ANONYMOUS_PLAN.limits);
    expect(lines.join('\n')).toContain('plan.unknown');
  });
});

describe('batch limits of the plans (005, research R7)', () => {
  const validate = new Ajv2020({ allErrors: true }).compile(schema);

  it('gives organizations the batch section of data-model.md, and anonymous none', () => {
    expect(batchLimitsFor('organization')).toEqual({
      itemsPerDay: 10000,
      itemsPerBatch: 1000,
      concurrentBatches: 3,
    });
    expect(batchLimitsFor('anonymous')).toBeUndefined();
    expect(batchLimitsFor('gold')).toBeUndefined();
    expect(batchLimitsFor(undefined)).toBeUndefined();
  });

  it('keeps the batch section out of the per-bucket limits, with no fallback', () => {
    expect(Object.keys(planFor(ORG, 'organization').limits)).not.toContain('batch');
    expect(plansFile.plans.anonymous).not.toHaveProperty('batch');
  });

  it('rejects a batch section with a missing field, a zero or an extra property', () => {
    const withBatch = (batch: unknown) => ({
      plans: { anonymous: { local: { hour: 1 } }, x: { local: { hour: 1 }, batch } },
    });
    expect(validate(withBatch({ itemsPerDay: 1, itemsPerBatch: 1, concurrentBatches: 1 }))).toBe(
      true,
    );
    expect(validate(withBatch({ itemsPerDay: 1, itemsPerBatch: 1 }))).toBe(false);
    expect(validate(withBatch({ itemsPerDay: 0, itemsPerBatch: 1, concurrentBatches: 1 }))).toBe(
      false,
    );
    expect(
      validate(withBatch({ itemsPerDay: 1, itemsPerBatch: 1, concurrentBatches: 1, extra: 1 })),
    ).toBe(false);
  });
});

describe('the trial plan and the key limit (006, research R8)', () => {
  const validate = new Ajv2020({ allErrors: true }).compile(schema);

  it('gives trial its limits: between anonymous and organization', () => {
    const plan = planFor(ORG, 'trial');
    for (const bucket of [
      'inspect',
      'headers',
      'metadata',
      'tls',
      'dns',
      'security',
      'reputation',
      'check',
    ] as const)
      expect(plan.limits[bucket]).toEqual({ hour: 30, day: 150 });
    expect(plan.limits.local).toEqual({ hour: 1200 });
    expect(plan.limits.batches).toEqual({ hour: 600 });
    expect(batchLimitsFor('trial')).toEqual({
      itemsPerDay: 200,
      itemsPerBatch: 50,
      concurrentBatches: 1,
    });
  });

  it('caps active keys per plan, and anonymous has none', () => {
    expect(maxActiveKeysFor('trial')).toBe(5);
    expect(maxActiveKeysFor('organization')).toBe(20);
    expect(maxActiveKeysFor('anonymous')).toBeUndefined();
    expect(maxActiveKeysFor('gold')).toBeUndefined();
    expect(plansFile.plans.anonymous).not.toHaveProperty('maxActiveKeys');
  });

  it('keeps maxActiveKeys out of the per-bucket limits', () => {
    expect(Object.keys(planFor(ORG, 'trial').limits)).not.toContain('maxActiveKeys');
  });

  it('rejects a maxActiveKeys below 1', () => {
    const withKeys = (maxActiveKeys: unknown) => ({
      plans: { anonymous: { local: { hour: 1 } }, x: { local: { hour: 1 }, maxActiveKeys } },
    });
    expect(validate(withKeys(1))).toBe(true);
    expect(validate(withKeys(0))).toBe(false);
    expect(validate(withKeys('5'))).toBe(false);
  });

  it('gives the history section of 007 data-model.md to trial and organization, and anonymous none', () => {
    expect(historyLimitsFor('trial')).toEqual({ maxEntries: 1000, maxEntryBytes: 262_144 });
    expect(historyLimitsFor('organization')).toEqual({
      maxEntries: 10_000,
      maxEntryBytes: 262_144,
    });
    expect(historyLimitsFor('anonymous')).toBeNull();
    expect(historyLimitsFor('gold')).toBeNull();
    expect(historyLimitsFor(undefined)).toBeNull();
    expect(planFor(ORG, 'trial').limits['history-save']).toEqual({ hour: 60 });
    expect(planFor(ORG, 'organization').limits['history-save']).toEqual({ hour: 300 });
    expect(Object.keys(planFor(ORG, 'trial').limits)).not.toContain('history');
  });

  it('rejects a history section with a missing field, a zero or an extra property', () => {
    const withHistory = (history: unknown) => ({
      plans: { anonymous: { local: { hour: 1 } }, x: { local: { hour: 1 }, history } },
    });
    expect(validate(withHistory({ maxEntries: 1, maxEntryBytes: 1 }))).toBe(true);
    expect(validate(withHistory({ maxEntries: 1 }))).toBe(false);
    expect(validate(withHistory({ maxEntries: 0, maxEntryBytes: 1 }))).toBe(false);
    expect(validate(withHistory({ maxEntries: 1, maxEntryBytes: 1, ttl: 1 }))).toBe(false);
  });

  it('gives the report section of 008 data-model.md to trial and organization, and anonymous none', () => {
    expect(reportLimitsFor('trial')).toEqual({ maxEntries: 1000 });
    expect(reportLimitsFor('organization')).toEqual({ maxEntries: 10_000 });
    expect(reportLimitsFor('anonymous')).toBeNull();
    expect(reportLimitsFor('gold')).toBeNull();
    expect(reportLimitsFor(undefined)).toBeNull();
    expect(planFor(ORG, 'trial').limits.reports).toEqual({ hour: 30 });
    expect(planFor(ORG, 'organization').limits.reports).toEqual({ hour: 30 });
    expect(Object.keys(planFor(ORG, 'trial').limits)).not.toContain('report');
  });

  it('rejects a report section with a missing field, a zero or an extra property', () => {
    const withReport = (report: unknown) => ({
      plans: { anonymous: { local: { hour: 1 } }, x: { local: { hour: 1 }, report } },
    });
    expect(validate(withReport({ maxEntries: 1 }))).toBe(true);
    expect(validate(withReport({}))).toBe(false);
    expect(validate(withReport({ maxEntries: 0 }))).toBe(false);
    expect(validate(withReport({ maxEntries: 1, ttl: 1 }))).toBe(false);
  });

  it('offers only organization by self-service, with a monthly price (009)', () => {
    const offer = selfServiceFor('organization');
    expect(offer?.currency).toBe('eur');
    expect(Number.isInteger(offer?.monthlyPrice)).toBe(true);
    expect(offer?.monthlyPrice).toBeGreaterThan(0);
    expect(selfServiceFor('trial')).toBeNull();
    expect(selfServiceFor('anonymous')).toBeNull();
    expect(selfServiceFor(undefined)).toBeNull();
    expect(planFor(ORG, 'trial').limits.billing).toEqual({ hour: 20 });
    expect(Object.keys(planFor(ORG, 'organization').limits)).not.toContain('selfService');
  });

  it('rejects a selfService section with a bad price or currency', () => {
    const withOffer = (selfService: unknown) => ({
      plans: { anonymous: { local: { hour: 1 } }, x: { local: { hour: 1 }, selfService } },
    });
    expect(validate(withOffer({ monthlyPrice: 2900, currency: 'eur' }))).toBe(true);
    expect(validate(withOffer({ monthlyPrice: 0, currency: 'eur' }))).toBe(false);
    expect(validate(withOffer({ monthlyPrice: 29.5, currency: 'eur' }))).toBe(false);
    expect(validate(withOffer({ monthlyPrice: 2900, currency: 'EUR' }))).toBe(false);
    expect(validate(withOffer({ monthlyPrice: 2900 }))).toBe(false);
    expect(validate(withOffer({ monthlyPrice: 2900, currency: 'eur', yearly: 1 }))).toBe(false);
  });
});
