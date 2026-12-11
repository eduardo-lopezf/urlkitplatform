/** 011/T041: advice for each level (FR-043). */
import { describe, expect, it } from 'vitest';
import { adviceOf } from '../../../src/tools/check/result.ts';
import { CODES, type CheckLevel } from '../../../src/index.ts';

const LEVELS: CheckLevel[] = ['red', 'yellow', 'pending', 'incomplete', 'no-signals'];

describe('adviceOf', () => {
  it.each(LEVELS)('%s gives two to four published codes of its own level', (level) => {
    const advice = adviceOf(level);
    expect(advice.length).toBeGreaterThanOrEqual(2);
    expect(advice.length).toBeLessThanOrEqual(4);
    for (const { code } of advice) {
      expect(code.startsWith(`check.advice.${level}.`)).toBe(true);
      expect(CODES).toContain(code);
    }
  });

  it('red includes what to do if the link was already opened', () => {
    expect(adviceOf('red').map((a) => a.code)).toContain('check.advice.red.3');
  });
});
