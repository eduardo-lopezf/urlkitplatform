/** The API page shows the limits the API applies (003/T042a). */
import { describe, expect, it } from 'vitest';
import plansFile from '../../../api/src/quota/plans.json' with { type: 'json' };
import {
  API_LIMITS,
  BATCH_LIMITS,
  HISTORY_LIMITS,
  LIMIT_ROWS,
  PAID_PLAN,
  REPORT_LIMITS,
} from '../../src/lib/api-limits.ts';

/**
 * The tool buckets: `metrics` is internal, the batches have their own section (005), the
 * account buckets and the key limit are the account's (006), and so are the history (007) and
 * the reports (008); billing and the self-service price are the account's too (009).
 */
const publicBuckets = (limits: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(limits).filter(
      ([bucket]) =>
        !['metrics', 'batch', 'batches', 'maxActiveKeys'].includes(bucket) &&
        !bucket.startsWith('account') &&
        !bucket.startsWith('history') &&
        !bucket.startsWith('report') &&
        !bucket.startsWith('billing') &&
        bucket !== 'selfService',
    ),
  );

describe('API_LIMITS', () => {
  it('matches the public buckets of plans.json', () => {
    expect(API_LIMITS.anonymous).toEqual(publicBuckets(plansFile.plans.anonymous));
    expect(API_LIMITS.trial).toEqual(publicBuckets(plansFile.plans.trial));
    expect(API_LIMITS.organization).toEqual(publicBuckets(plansFile.plans.organization));
  });

  it('shows the batch limits of the organization plan (005)', () => {
    const { batch, batches } = plansFile.plans.organization;
    expect(BATCH_LIMITS).toEqual({ ...batch, requestsPerHour: batches.hour });
    expect(plansFile.plans.anonymous).not.toHaveProperty('batch');
  });

  it('shows the history limits of trial and organization (007)', () => {
    for (const plan of ['trial', 'organization'] as const) {
      const { history, 'history-save': saves } = plansFile.plans[plan];
      expect(HISTORY_LIMITS[plan]).toEqual({ ...history, savesPerHour: saves.hour });
    }
    expect(plansFile.plans.anonymous).not.toHaveProperty('history');
  });

  it('shows the report limits of trial and organization (008)', () => {
    for (const plan of ['trial', 'organization'] as const) {
      const { report, reports } = plansFile.plans[plan];
      expect(REPORT_LIMITS[plan]).toEqual({ ...report, perHour: reports.hour });
    }
    expect(plansFile.plans.anonymous).not.toHaveProperty('report');
  });

  it('has one table row per bucket', () => {
    expect(LIMIT_ROWS.map((row) => row.bucket).sort()).toEqual(
      Object.keys(API_LIMITS.anonymous).sort(),
    );
  });

  it('shows the price of the paid plan (009)', () => {
    const { selfService, billing } = plansFile.plans.organization;
    expect(PAID_PLAN).toEqual({ plan: 'organization', ...selfService, perHour: billing.hour });
    expect(plansFile.plans.trial).not.toHaveProperty('selfService');
  });
});
