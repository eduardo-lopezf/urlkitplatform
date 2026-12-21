/**
 * 018 FR-001, research R1: when a fragment has the shape of a query. Strict on purpose: a doubtful
 * fragment is kept whole rather than cleaned.
 */
import { describe, expect, it } from 'vitest';
import { fragmentParams } from '../../src/url/fragment.ts';

describe('fragmentParams (018 FR-001)', () => {
  it.each([
    ['no fragment', null],
    ['empty', ''],
    ['an app route', '/carrito?utm_source=x'],
    ['a hashbang route', '!/perfil'],
    ['a text fragment', ':~:text=frase'],
    ['a text directive after params', 'utm_source=x:~:text=frase'],
    ['a part without =', 'seccion&utm_source=x'],
    ['an empty name', '=x'],
    ['an empty part', 'a=1&&b=2'],
    ['an anchor', 'instalacion'],
  ])('keeps %s whole', (_, fragment) => {
    expect(fragmentParams(fragment)).toBeNull();
  });

  it('splits a query-shaped fragment like a query', () => {
    expect(fragmentParams('utm_source=x&utm_medium=y')).toEqual([
      expect.objectContaining({
        name: 'utm_source',
        value: 'x',
        rawName: 'utm_source',
        rawValue: 'x',
      }),
      expect.objectContaining({
        name: 'utm_medium',
        value: 'y',
        rawName: 'utm_medium',
        rawValue: 'y',
      }),
    ]);
    expect(fragmentParams('xtor=RSS-1')).toEqual([
      expect.objectContaining({ name: 'xtor', value: 'RSS-1' }),
    ]);
  });

  it('accepts an empty value', () => {
    expect(fragmentParams('a=')).toEqual([
      expect.objectContaining({ name: 'a', value: '', rawValue: '' }),
    ]);
  });

  it('decodes names as in the query and keeps the raw text', () => {
    expect(fragmentParams('a%20b=1')).toEqual([
      expect.objectContaining({ name: 'a b', rawName: 'a%20b', rawValue: '1' }),
    ]);
    expect(fragmentParams('a+b=1&c=d;e')).toEqual([
      expect.objectContaining({ name: 'a b', rawName: 'a+b', value: '1' }),
      expect.objectContaining({ name: 'c', value: 'd;e', rawValue: 'd;e' }),
    ]);
  });

  it('keeps repeated names, in order', () => {
    expect(fragmentParams('x=1&x=2')?.map((p) => [p.index, p.value])).toEqual([
      [0, '1'],
      [1, '2'],
    ]);
  });
});
