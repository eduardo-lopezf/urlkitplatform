/**
 * The level and the short list (011 research R5, FR-030–FR-037, FR-040). The order is fixed:
 * red > yellow > (phase 1) pending | (phase 2) incomplete > no signals. No level means «safe».
 */
import type { MessageRef } from '../../types.ts';
import type { MessageCode } from '../../codes.ts';
import {
  CHECK_ITEM_IDS,
  type CheckCondition,
  type CheckEffect,
  type CheckItem,
  type CheckItemId,
  type CheckLevel,
  type CheckPhase,
  type SmartCheck,
} from './types.ts';

const ORDER: Record<CheckEffect, number> = { red: 0, yellow: 1, incomplete: 2, info: 3 };
const WHERE: Record<CheckCondition['where'], number> = { link: 0, destination: 1 };

/** Effect order, the link before its destination, and the table order inside each (R11). */
export const byEffect = (conditions: CheckCondition[]) =>
  [...conditions].sort(
    (a, b) => ORDER[a.effect] - ORDER[b.effect] || WHERE[a.where] - WHERE[b.where],
  );

export function checkLevel(conditions: CheckCondition[], phase: CheckPhase): CheckLevel {
  const has = (effect: CheckEffect) => conditions.some((c) => c.effect === effect);
  if (has('red')) return 'red';
  if (has('yellow')) return 'yellow';
  if (phase === 'local') return 'pending';
  return has('incomplete') ? 'incomplete' : 'no-signals';
}

/** FR-035: every red, yellow and incomplete condition is a reason; the rest is information. */
export function splitConditions(conditions: CheckCondition[]) {
  const sorted = byEffect(conditions);
  return {
    reasons: sorted.filter((c) => c.effect !== 'info'),
    info: sorted.filter((c) => c.effect === 'info'),
  };
}

/** Items only phase 2 can check (FR-040). */
const NETWORK_ITEMS = new Set<CheckItemId>(['destination', 'encryption', 'reputation']);

export interface ItemFacts {
  realDomain: string | null;
  apparentDomain: string | null;
  tracking: SmartCheck['tracking'];
  /** A pass-through link: the real domain is its destination's (FR-011, research R11). */
  wrapped?: SmartCheck['wrapped'];
  /** 015 FR-011: an encoded pass-through link that cannot be read; its real site is not known. */
  unreadable?: { platform: string } | null;
  /** Phase 2: the chain ended on a page. Without it, the encryption is not known. */
  arrived?: boolean;
}

export function checkItems(
  conditions: CheckCondition[],
  phase: CheckPhase,
  facts: ItemFacts,
): CheckItem[] {
  return CHECK_ITEM_IDS.map((id) => {
    const item = (state: CheckItem['state'], params?: MessageRef['params']): CheckItem => ({
      id,
      state,
      message: {
        code: `check.item.${id}.${state}` as MessageCode,
        ...(params ? { params } : {}),
      },
    });
    // The real domain is a fact: deception goes in its own item, so this one is never a problem.
    if (id === 'real-domain') {
      if (facts.unreadable)
        return {
          id,
          state: 'not-checked',
          message: {
            code: 'check.item.real-domain.unreadable',
            params: { platform: facts.unreadable.platform },
          },
        };
      if (facts.realDomain === null) return item('not-checked');
      if (facts.apparentDomain !== null)
        return item('warn', { domain: facts.realDomain, apparent: facts.apparentDomain });
      if (facts.wrapped)
        return {
          id,
          state: 'ok',
          message: {
            code: 'check.item.real-domain.wrapped',
            params: { domain: facts.realDomain, platform: facts.wrapped.platform },
          },
        };
      return item('ok', { domain: facts.realDomain });
    }
    if (phase === 'local' && NETWORK_ITEMS.has(id)) return item('not-checked');
    const own = conditions.filter((c) => c.item === id);
    if (own.some((c) => c.effect === 'red')) return item('problem');
    // What could not be checked is said as such, never as a warning about the link (FR-037).
    if (own.length > 0 && own.every((c) => c.effect === 'incomplete')) return item('not-checked');
    if (own.length === 0 && id === 'encryption' && facts.arrived === false)
      return item('not-checked');
    if (own.length === 0) return item('ok');
    if (id === 'tracking' && facts.tracking) return item('warn', { count: facts.tracking.removed });
    return item('warn');
  });
}
