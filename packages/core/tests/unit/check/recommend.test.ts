/** 011/T026: recommendations (contracts/levels-catalog.md, «Recomendaciones», FR-041). */
import { describe, expect, it } from 'vitest';
import { recommendationsOf } from '../../../src/tools/check/result.ts';
import type { CheckCondition } from '../../../src/index.ts';

const cond = (effect: CheckCondition['effect'], tool: CheckCondition['tool']) =>
  ({
    id: `${effect}-${tool}`,
    effect,
    item: 'deception',
    tool,
    reason: { code: 'check.no-links' },
  }) as CheckCondition;
const tools = (conditions: CheckCondition[]) => recommendationsOf(conditions).map((r) => r.tool);

describe('recommendationsOf', () => {
  it('collects tools in effect order, without repeats, three at most, and security last', () => {
    expect(
      tools([
        cond('info', 'clean'),
        cond('yellow', 'inspect'),
        cond('red', 'explain'),
        cond('yellow', 'explain'),
        cond('incomplete', 'reputation'),
      ]),
    ).toEqual(['explain', 'inspect', 'reputation', 'security']);
  });

  it('ignores rows without a tool', () => {
    expect(tools([cond('incomplete', null), cond('info', 'clean')])).toEqual(['clean', 'security']);
  });

  it('recommends only security without conditions', () => {
    expect(recommendationsOf([])).toEqual([
      { tool: 'security', reason: { code: 'check.recommend.security' } },
    ]);
  });

  it('gives each tool its check.recommend code', () => {
    expect(recommendationsOf([cond('info', 'clean')])[0]).toEqual({
      tool: 'clean',
      reason: { code: 'check.recommend.clean' },
    });
  });
});
