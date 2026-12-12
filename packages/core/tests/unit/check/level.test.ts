/** 011/T014: the level and the seven items (research R5, data-model «Punto de la lista breve»). */
import { describe, expect, it } from 'vitest';
import { checkItems, checkLevel, splitConditions } from '../../../src/tools/check/level.ts';
import { checkTool } from '../../../src/tools/check/index.ts';
import { CHECK_ITEM_IDS, CODES, type CheckCondition } from '../../../src/index.ts';
import { catalog, checkTable, param } from '../../fixtures/catalog.ts';

const cond = (
  id: string,
  effect: CheckCondition['effect'],
  item: CheckCondition['item'],
  where: CheckCondition['where'] = 'link',
) =>
  ({ id, effect, item, tool: null, where, reason: { code: 'check.no-links' } }) as CheckCondition;
const red = cond('r', 'red', 'deception');
const yellow = cond('y', 'yellow', 'deception');
const info = cond('i', 'info', 'hidden-destination');
const tracking = cond('t', 'info', 'tracking');
const facts = { realDomain: 'ejemplo.com', apparentDomain: null, tracking: null };

describe('checkLevel, phase 1 (FR-014)', () => {
  it.each([
    [[red, yellow, info], 'red'],
    [[info, yellow], 'yellow'],
    [[info, tracking], 'pending'],
    [[], 'pending'],
  ] as const)('%#', (conditions, level) => {
    expect(checkLevel([...conditions], 'local')).toBe(level);
  });
});

describe('splitConditions (FR-035)', () => {
  it('puts red and yellow in reasons, red first, and the rest in info', () => {
    expect(splitConditions([info, yellow, tracking, red])).toEqual({
      reasons: [red, yellow],
      info: [info, tracking],
    });
  });
});

describe('link before destination (FR-015, research R11)', () => {
  it('puts the link conditions before the destination ones within each effect', () => {
    const yellowThere = cond('y', 'yellow', 'deception', 'destination');
    const redThere = cond('r', 'red', 'deception', 'destination');
    expect(splitConditions([yellowThere, redThere, yellow, red]).reasons).toEqual([
      red,
      redThere,
      yellow,
      yellowThere,
    ]);
  });
});

describe('checkItems (FR-040)', () => {
  const state = (items: ReturnType<typeof checkItems>, id: string) =>
    items.find((i) => i.id === id)?.state;

  it('always gives the seven items in fixed order', () => {
    expect(checkItems([], 'local', facts).map((i) => i.id)).toEqual(CHECK_ITEM_IDS);
  });

  it('marks red as problem, any other condition as warn, and none as ok', () => {
    expect(state(checkItems([red, yellow], 'local', facts), 'deception')).toBe('problem');
    expect(state(checkItems([yellow], 'local', facts), 'deception')).toBe('warn');
    expect(state(checkItems([info], 'local', facts), 'hidden-destination')).toBe('warn');
    expect(state(checkItems([], 'local', facts), 'deception')).toBe('ok');
  });

  it('leaves destination, encryption and reputation not-checked in phase 1', () => {
    const items = checkItems([red], 'local', facts);
    for (const id of ['destination', 'encryption', 'reputation'])
      expect(state(items, id)).toBe('not-checked');
  });

  it('never marks real-domain as problem', () => {
    const items = checkItems([red], 'local', { ...facts, apparentDomain: 'paypal.com' });
    expect(items[0]).toEqual({
      id: 'real-domain',
      state: 'warn',
      message: {
        code: 'check.item.real-domain.warn',
        params: { domain: 'ejemplo.com', apparent: 'paypal.com' },
      },
    });
    expect(state(checkItems([], 'local', { ...facts, realDomain: null }), 'real-domain')).toBe(
      'not-checked',
    );
  });

  it('says the pass-through platform when the real domain comes from a wrapper (FR-011)', () => {
    const wrapped = { destination: 'https://d.example/', domain: 'd.example', platform: 'Google' };
    expect(checkItems([], 'local', { ...facts, wrapped })[0]).toEqual({
      id: 'real-domain',
      state: 'ok',
      message: {
        code: 'check.item.real-domain.wrapped',
        params: { domain: 'ejemplo.com', platform: 'Google' },
      },
    });
    expect(
      checkItems([], 'local', { ...facts, wrapped, apparentDomain: 'bbva.es' })[0]?.message.code,
    ).toBe('check.item.real-domain.warn');
  });

  it('marks tracking as warn with the count when something can be removed', () => {
    const items = checkItems([tracking], 'local', {
      ...facts,
      tracking: { removed: 2, platforms: ['UTM'], cleaned: 'https://ejemplo.com/' },
    });
    expect(items.find((i) => i.id === 'tracking')).toEqual({
      id: 'tracking',
      state: 'warn',
      message: { code: 'check.item.tracking.warn', params: { count: 2 } },
    });
  });

  it('uses only published codes', () => {
    const items = [
      ...checkItems([red, tracking], 'local', facts),
      ...checkItems([], 'local', facts),
      ...checkItems([], 'local', {
        ...facts,
        wrapped: { destination: 'https://d.example/', domain: 'd.example', platform: 'G' },
      }),
    ];
    for (const { message } of items) expect(CODES).toContain(message.code);
  });
});

describe('phase-1 result', () => {
  const rules = catalog({
    version: '7.1.0-test',
    prefixes: [{ prefix: 'utm_', rule: param('t.utm') }],
    check: checkTable(),
  });

  it('has no disclaimer and echoes the catalog version', async () => {
    const r = await checkTool.run({ url: 'https://a.example/?utm_source=x' }, { catalog: rules });
    expect(r).toMatchObject({
      ok: true,
      value: { level: 'pending', disclaimer: null, destination: null, reputation: null },
    });
    expect(r.ok && r.value.catalogVersion).toBe('7.1.0-test');
  });

  it('every finding of the table is a published code', () => {
    for (const { when } of checkTable().levels)
      if ('finding' in when) expect(CODES).toContain(when.finding);
  });
});
