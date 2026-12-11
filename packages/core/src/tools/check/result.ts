/**
 * The Smart Check result (011 data-model.md, «Resultado»): level, short list, recommendations and
 * advice. Pure assembly: every decision about a link is in local.ts and level.ts.
 */
import type { MessageCode } from '../../codes.ts';
import type { ToolId } from '../../registry.ts';
import type { MessageRef } from '../../types.ts';
import { byEffect, checkItems, checkLevel, splitConditions } from './level.ts';
import type { FullCheck } from './full.ts';
import type { LocalCheck } from './local.ts';
import type { CheckCondition, CheckLevel, SmartCheck } from './types.ts';

const MAX_RECOMMENDATIONS = 3;

/** FR-041: tools of the active conditions in effect order, three at most, and Security last. */
export function recommendationsOf(conditions: CheckCondition[]): SmartCheck['recommendations'] {
  const tools: ToolId[] = [];
  for (const { tool } of byEffect(conditions)) {
    if (tool && tool !== 'security' && !tools.includes(tool)) tools.push(tool);
  }
  return [...tools.slice(0, MAX_RECOMMENDATIONS), 'security' as const].map((tool) => ({
    tool,
    reason: { code: `check.recommend.${tool}` as MessageCode },
  }));
}

/** How many `check.advice.<level>.<n>` each level has (FR-043). */
const ADVICE: Record<CheckLevel, number> = {
  red: 4,
  yellow: 3,
  pending: 3,
  incomplete: 3,
  'no-signals': 2,
};

export function adviceOf(level: CheckLevel): MessageRef[] {
  return Array.from({ length: ADVICE[level] }, (_, i) => ({
    code: `check.advice.${level}.${i + 1}` as MessageCode,
  }));
}

export function localResult(input: string, local: LocalCheck, catalogVersion: string): SmartCheck {
  const level = checkLevel(local.conditions, 'local');
  return {
    input,
    phase: 'local',
    level,
    ...splitConditions(local.conditions),
    items: checkItems(local.conditions, 'local', local),
    realDomain: local.realDomain,
    apparentDomain: local.apparentDomain,
    tracking: local.tracking,
    wrapped: local.wrapped,
    destination: null,
    reputation: null,
    recommendations: recommendationsOf(local.conditions),
    advice: adviceOf(level),
    disclaimer: null,
    catalogVersion,
  };
}

/** Phase 2 (FR-020–FR-025): the phase-1 result, completed with the chain and the lists. */
export function fullResult(
  input: string,
  local: LocalCheck,
  full: FullCheck,
  catalogVersion: string,
): SmartCheck {
  const level = checkLevel(full.conditions, 'full');
  return {
    input,
    phase: 'full',
    level,
    ...splitConditions(full.conditions),
    items: checkItems(full.conditions, 'full', { ...local, arrived: full.arrived }),
    realDomain: local.realDomain,
    apparentDomain: local.apparentDomain,
    tracking: local.tracking,
    wrapped: local.wrapped,
    destination: full.destination,
    reputation: full.reputation,
    recommendations: recommendationsOf(full.conditions),
    advice: adviceOf(level),
    // FR-036: always with «no signals», and only then.
    disclaimer: level === 'no-signals' ? { code: 'check.disclaimer.no-signals' } : null,
    catalogVersion,
  };
}
