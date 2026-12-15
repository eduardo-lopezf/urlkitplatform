/**
 * 012 FR-020 and FR-021, research R3: Unicode characters that look like a separator. Two effects with
 * opposite messages: `mapped` (the parser turns it into the ASCII one, the URL goes to the site it
 * looks like) and `absorbed` (it stays inside the label, the domain is another one). The list comes
 * from the catalog; this suite injects a synthetic one (CLAUDE.md, rule 2).
 */
import { describe, expect, it } from 'vitest';
import { explain } from '../../../src/tools/explain/index.ts';
import { catalog } from '../../fixtures/catalog.ts';
import { cp } from './helpers.ts';

const rules = catalog({
  version: '9.9.0',
  separators: [
    { codePoint: 'U+3002', looksLike: '.', effect: 'mapped' },
    { codePoint: 'U+FF0E', looksLike: '.', effect: 'mapped' },
    { codePoint: 'U+2215', looksLike: '/', effect: 'absorbed' },
  ],
});

const run = (url: string, withList = true) => {
  const r = explain({ url, catalog: withList ? rules : catalog({ version: '9.9.0' }) });
  if (!r.ok) throw new Error(`expected ok for ${JSON.stringify(url)}: ${r.error.code}`);
  return r.value.signals;
};
const ch = (code: number) => String.fromCodePoint(code);

describe('unicode-separator-mapped (012 FR-020)', () => {
  it.each([
    [cp(0x3002), 0x3002, 'google'],
    [cp(0xff0e), 0xff0e, 'example'],
  ] as const)('%s in the host goes to the site it looks like', (_, code, name) => {
    const url = `https://${name}${ch(code)}com/a`;
    expect(run(url).filter((s) => s.id === 'unicode-separator-mapped')).toEqual([
      {
        id: 'unicode-separator-mapped',
        severity: 'info',
        message: {
          code: 'explain.signal.unicode-separator-mapped',
          params: { codePoint: cp(code), looksLike: '.', host: `${name}.com` },
        },
        evidence: `${name}${ch(code)}com`,
      },
    ]);
  });

  it('is not raised for a separator outside the host', () => {
    expect(run(`https://example.com/a${ch(0x3002)}b`).map((s) => s.id)).not.toContain(
      'unicode-separator-mapped',
    );
  });
});

describe('unicode-separator-absorbed (012 FR-021)', () => {
  it('names the domain it really is, inside one label', () => {
    const url = `https://banco.es${ch(0x2215)}acceso`;
    expect(run(url).filter((s) => s.id === 'unicode-separator-absorbed')).toEqual([
      {
        id: 'unicode-separator-absorbed',
        severity: 'caution',
        message: {
          code: 'explain.signal.unicode-separator-absorbed',
          params: { codePoint: 'U+2215', looksLike: '/', host: 'banco.xn--esacceso-zf7d' },
        },
        evidence: `banco.es${ch(0x2215)}acceso`,
      },
    ]);
  });

  it('also with the scheme assumed', () => {
    expect(run(`banco.es${ch(0x2215)}acceso`).map((s) => s.id)).toContain(
      'unicode-separator-absorbed',
    );
  });
});

describe('without the list in the catalog', () => {
  it('raises neither signal', () => {
    const found = [
      ...run(`https://google${ch(0x3002)}com/a`, false),
      ...run(`https://banco.es${ch(0x2215)}acceso`, false),
    ].map((s) => s.id);
    expect(found).not.toContain('unicode-separator-mapped');
    expect(found).not.toContain('unicode-separator-absorbed');
  });

  it('a character the list does not hold raises nothing', () => {
    expect(run(`https://example${ch(0xff61)}com/a`).map((s) => s.id)).not.toContain(
      'unicode-separator-mapped',
    );
  });
});
