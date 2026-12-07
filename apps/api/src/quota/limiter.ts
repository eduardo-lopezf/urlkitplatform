/**
 * Fixed-window limiter (research R7). Each bucket has one or more windows (hour, day); a request
 * is allowed while every window is under its limit. Keys:
 *   quota:{bucket}:{window}:{windowStart}:{subjectType}:{subjectId}
 */
import type { Logger } from '../privacy/logger.ts';
import { batchLimitsFor, planFor } from './plans.ts';
import type { QuotaStore } from './store.ts';
import { subjectKey } from './subject.ts';
import {
  WINDOW_SECONDS,
  type QuotaBucket,
  type QuotaDecision,
  type QuotaWindow,
  type Subject,
} from './types.ts';

export interface Limiter {
  /**
   * `planId` is the organization's plan for `organization` subjects (003, research R5). With
   * `amount`, it is a reservation (005, research R7): `amount` uses are added in one step. A use or
   * reservation that does not fit is undone, so a refused request leaves nothing behind.
   */
  consume(
    subject: Subject,
    bucket: QuotaBucket,
    planId?: string,
    amount?: number,
  ): Promise<QuotaDecision>;
  /**
   * Gives back one use that the service could not provide (DNS `503`, 002/T072), or `amount` of
   * a reservation that could not be stored (005).
   */
  refund(subject: Subject, bucket: QuotaBucket, planId?: string, amount?: number): Promise<void>;
  /** What is left of a bucket, in the same shape as `consume()`, spending nothing (006, FR-031). */
  peek(subject: Subject, bucket: QuotaBucket, planId?: string): Promise<QuotaDecision>;
}

export function createLimiter({
  store,
  now = Date.now,
  logger,
}: {
  store: QuotaStore;
  now?: () => number;
  logger?: Logger;
}): Limiter {
  /** The windows of a bucket; `batch` has a daily one only, and none without a batch section. */
  const windowsOf = (subject: Subject, bucket: QuotaBucket, planId?: string) => {
    if (bucket !== 'batch') return planFor(subject, planId, logger).limits[bucket];
    const batch = subject.type === 'organization' ? batchLimitsFor(planId) : undefined;
    return batch ? { day: batch.itemsPerDay } : undefined;
  };
  const keys = (subject: Subject, bucket: QuotaBucket, planId?: string) => {
    const nowSeconds = now() / 1000;
    const limits = windowsOf(subject, bucket, planId) ?? {};
    return (Object.keys(limits) as QuotaWindow[]).map((window) => {
      const size = WINDOW_SECONDS[window];
      const start = Math.floor(nowSeconds / size) * size;
      return `quota:${bucket}:${window}:${start}:${subjectKey(subject)}`;
    });
  };
  return {
    async refund(subject, bucket, planId, amount) {
      for (const key of keys(subject, bucket, planId)) await store.decrement?.(key, amount);
    },
    async peek(subject, bucket, planId) {
      const nowSeconds = now() / 1000;
      const declared = windowsOf(subject, bucket, planId);
      if (!declared) return { allowed: false, limit: 0, remaining: 0, resetSeconds: 0 };
      const states = [];
      for (const [window, limit] of Object.entries(declared) as Array<[QuotaWindow, number]>) {
        const size = WINDOW_SECONDS[window];
        const start = Math.floor(nowSeconds / size) * size;
        const count = await (store.read?.(
          `quota:${bucket}:${window}:${start}:${subjectKey(subject)}`,
        ) ?? 0);
        states.push({ limit, count, resetSeconds: Math.ceil(start + size - nowSeconds) });
      }
      const tightest = [...states].sort(
        (a, b) => a.limit - a.count - (b.limit - b.count) || b.resetSeconds - a.resetSeconds,
      )[0] ?? { limit: 0, count: 0, resetSeconds: 0 };
      return {
        allowed: states.every((s) => s.count < s.limit),
        limit: tightest.limit,
        remaining: Math.max(0, tightest.limit - tightest.count),
        resetSeconds: tightest.resetSeconds,
      };
    },
    async consume(subject, bucket, planId, amount) {
      const nowSeconds = now() / 1000;
      const declared = windowsOf(subject, bucket, planId);
      // A plan without batches: refused, with nothing counted.
      if (!declared) return { allowed: false, limit: 0, remaining: 0, resetSeconds: 0 };
      const windows = Object.entries(declared) as Array<[QuotaWindow, number]>;
      const states = [];
      for (const [window, limit] of windows) {
        const size = WINDOW_SECONDS[window];
        const start = Math.floor(nowSeconds / size) * size;
        const resetSeconds = start + size - nowSeconds;
        const key = `quota:${bucket}:${window}:${start}:${subjectKey(subject)}`;
        const count = await store.increment(key, resetSeconds, amount ?? 1);
        states.push({ key, limit, count, resetSeconds: Math.ceil(resetSeconds) });
      }
      const exhausted = states.filter((s) => s.count > s.limit);
      // Whatever is refused is undone in every window: only served uses count, so retrying while
      // one window is full cannot spend the others (10 an hour must still allow 50 a day).
      if (exhausted.length > 0) {
        const used = amount ?? 1;
        for (const s of states) {
          await store.decrement?.(s.key, used);
          s.count -= used;
        }
      }
      const tightest = [...states].sort(
        (a, b) => a.limit - a.count - (b.limit - b.count) || b.resetSeconds - a.resetSeconds,
      )[0] ?? { limit: 0, count: 0, resetSeconds: 0 };
      const blocking = [...exhausted].sort((a, b) => b.resetSeconds - a.resetSeconds)[0];
      const shown = blocking ?? tightest;
      return {
        allowed: exhausted.length === 0,
        limit: shown.limit,
        remaining: Math.max(0, shown.limit - shown.count),
        resetSeconds: shown.resetSeconds,
        ...(blocking ? { retryAfterSeconds: blocking.resetSeconds } : {}),
      };
    },
  };
}

/** Same headers for every subject type (Principio IV). */
export function rateLimitHeaders(decision: QuotaDecision): Record<string, string> {
  return {
    'RateLimit-Limit': String(decision.limit),
    'RateLimit-Remaining': String(decision.remaining),
    'RateLimit-Reset': String(decision.resetSeconds),
  };
}
