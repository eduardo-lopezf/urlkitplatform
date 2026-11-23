/** The API page shows the limits the API applies (003/T042a). */
import { describe, expect, it } from 'vitest';
import plansFile from '../../../api/src/quota/plans.json' with { type: 'json' };
import { API_LIMITS, BATCH_LIMITS, LIMIT_ROWS } from '../../src/lib/api-limits.ts';

/**
 * The tool buckets: `metrics` is internal, the batches have their own section (005), and the
 * account buckets and the key limit are the account's (006).
 */
const publicBuckets = (limits: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(limits).filter(
      ([bucket]) =>
        !['metrics', 'batch', 'batches', 'maxActiveKeys'].includes(bucket) &&
        !bucket.startsWith('account'),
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

  it('has one table row per bucket', () => {
    expect(LIMIT_ROWS.map((row) => row.bucket).sort()).toEqual(
      Object.keys(API_LIMITS.anonymous).sort(),
    );
  });
});
