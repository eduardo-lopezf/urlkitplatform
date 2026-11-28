/**
 * Plans of the API (003, research R4). They are declared in plans.json, versioned with the code
 * and validated by plans.schema.json; plans live here, never in the core. A bucket missing from a
 * plan falls back to `anonymous`, so no plan is ever unlimited (FR-025).
 */
import plansFile from './plans.json' with { type: 'json' };
import type { Logger } from '../privacy/logger.ts';
import type {
  BatchLimits,
  HistoryLimits,
  LimitBucket,
  Plan,
  QuotaWindow,
  ReportLimits,
  SelfServiceOffer,
  Subject,
} from './types.ts';

type Limits = Plan['limits'];
type Declared = Partial<Record<LimitBucket, Partial<Record<QuotaWindow, number>>>> & {
  batch?: BatchLimits;
  maxActiveKeys?: number;
  history?: HistoryLimits;
  report?: ReportLimits;
  selfService?: SelfServiceOffer;
};
const DECLARED = plansFile.plans as Record<string, Declared>;

const limitsOf = ({
  batch: _batch,
  maxActiveKeys: _keys,
  history: _history,
  report: _report,
  selfService: _selfService,
  ...limits
}: Declared) => limits;

/** The plan of anonymous visitors, unchanged since the MVP. */
export const ANONYMOUS_PLAN: Plan = {
  id: 'anonymous',
  limits: limitsOf(DECLARED.anonymous ?? {}) as Limits,
};

const PLANS = new Map<string, Plan>(
  Object.entries(DECLARED).map(([id, declared]) => [
    id,
    { id, limits: { ...ANONYMOUS_PLAN.limits, ...limitsOf(declared) } },
  ]),
);

/** The plans declared in plans.json, with the fallback to `anonymous` applied. */
export const PLAN_LIST: readonly Plan[] = [...PLANS.values()];

/** Ids of the plans declared in plans.json. */
export const PLAN_IDS: readonly string[] = [...PLANS.keys()];

/**
 * The plan that limits a subject. Anonymous visitors always get `anonymous`; an organization gets
 * its plan, or `anonymous` (with a `plan.unknown` warning) if plans.json no longer declares it.
 */
export function planFor(subject: Subject, planId?: string, logger?: Logger): Plan {
  if (subject.type === 'anon-ip' || planId === undefined) return ANONYMOUS_PLAN;
  const plan = PLANS.get(planId);
  if (plan) return plan;
  logger?.warn('plan.unknown', { code: planId });
  return ANONYMOUS_PLAN;
}

/**
 * The batch limits of a plan (005, research R7), or undefined if it allows no batches. Unlike the
 * per-bucket limits there is no fallback to `anonymous`, which has none.
 */
export function batchLimitsFor(planId: string | undefined): BatchLimits | undefined {
  return planId === undefined ? undefined : DECLARED[planId]?.batch;
}

/** Active keys an organization on this plan may have at once (006, FR-022); none without it. */
export function maxActiveKeysFor(planId: string | undefined): number | undefined {
  return planId === undefined ? undefined : DECLARED[planId]?.maxActiveKeys;
}

/**
 * The history limits of a plan (007, research R5), or null if it has no history. No fallback to
 * `anonymous`, which has none.
 */
export function historyLimitsFor(planId: string | undefined): HistoryLimits | null {
  return planId === undefined ? null : (DECLARED[planId]?.history ?? null);
}

/**
 * The report limits of a plan (008, research R7), or null if it has no reports. No fallback to
 * `anonymous`, which has none.
 */
export function reportLimitsFor(planId: string | undefined): ReportLimits | null {
  return planId === undefined ? null : (DECLARED[planId]?.report ?? null);
}

/**
 * The self-service offer of a plan (009, research R6), or null if it cannot be bought. No fallback.
 */
export function selfServiceFor(planId: string | undefined): SelfServiceOffer | null {
  return planId === undefined ? null : (DECLARED[planId]?.selfService ?? null);
}
