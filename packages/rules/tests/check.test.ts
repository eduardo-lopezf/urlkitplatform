/**
 * Smart Check level table and shared platforms (011/T003, research R5, contracts/levels-catalog.md):
 * catalog data validated by schema and versioned with the catalog.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import schema from '../schema/criteria.schema.json' with { type: 'json' };
import { catalog } from '../dist/compiled.ts';

const read = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8')) as Record<
    string,
    unknown
  >;

const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);
const validator = (name: string) => {
  const v = ajv.getSchema(`${schema.$id}#/$defs/${name}`);
  if (!v) throw new Error(`schema has no $defs/${name}`);
  return v;
};

const RULE = {
  id: 'dangerous-scheme',
  when: { finding: 'explain.signal.dangerous-scheme' },
  effect: 'red',
  item: 'deception',
  tool: 'explain',
  phase: 1,
};
const levels = (...rules: Array<Record<string, unknown>>) => ({
  source: 's',
  reviewed: '2026-12-10',
  rules,
});

describe('check levels schema', () => {
  const validate = validator('checkLevels');

  it('accepts the catalog file and every kind of trigger', () => {
    expect(validate(read('check/levels.json')), JSON.stringify(validate.errors)).toBe(true);
    expect(
      validate(
        levels(
          RULE,
          { ...RULE, id: 'shortener', when: { local: 'shortener' }, effect: 'info', tool: null },
          { ...RULE, id: 'final-http', when: { chain: 'final-http' }, effect: 'yellow', phase: 2 },
          {
            ...RULE,
            id: 'not-consulted',
            when: { reputation: 'not-consulted' },
            effect: 'incomplete',
            phase: 2,
          },
        ),
      ),
      JSON.stringify(validate.errors),
    ).toBe(true);
  });

  it.each([
    ['an id outside ^[a-z0-9-]+$', { id: 'Bad_Id' }],
    ['an unknown effect', { effect: 'green' }],
    ['an unknown item', { item: 'verdict' }],
    ['a phase other than 1 or 2', { phase: 3 }],
    ['a when with two triggers', { when: { finding: 'x', local: 'shortener' } }],
    ['an unknown local condition', { when: { local: 'redirect' } }],
    ['an unknown chain condition', { when: { chain: 'slow' } }],
    ['an unknown reputation state', { when: { reputation: 'safe' } }],
    ['an empty when', { when: {} }],
    ['an unknown tool', { tool: 'verdict' }],
    ['an incomplete row in phase 1 (FR-037)', { effect: 'incomplete' }],
  ])('rejects %s', (_case, change) => {
    expect(validate(levels({ ...RULE, ...change }))).toBe(false);
  });

  it('rejects a missing field', () => {
    const { tool: _tool, ...withoutTool } = RULE;
    expect(validate(levels(withoutTool))).toBe(false);
  });
});

describe('shared platforms schema', () => {
  const validate = validator('checkSharedPlatforms');
  const file = (...platforms: Array<Record<string, unknown>>) => ({
    source: 's',
    reviewed: '2026-12-10',
    platforms,
  });

  it('accepts the catalog file and a valid entry', () => {
    expect(validate(read('check/shared-platforms.json')), JSON.stringify(validate.errors)).toBe(
      true,
    );
    expect(validate(file({ domain: 'forms.example', reason: 'Formularios' }))).toBe(true);
  });

  it.each([
    ['an upper-case domain', { domain: 'Forms.example', reason: 'r' }],
    ['a non-ASCII domain', { domain: 'formularios.ejemplo.españa', reason: 'r' }],
    ['an empty reason', { domain: 'forms.example', reason: '' }],
  ])('rejects %s', (_case, entry) => {
    expect(validate(file(entry))).toBe(false);
  });
});

describe('compiled check catalog', () => {
  it('exposes the level table and the shared platforms', () => {
    expect(catalog.check?.levels.length).toBeGreaterThan(0);
    expect(Array.isArray(catalog.check?.sharedPlatforms)).toBe(true);
  });

  it('has unique rule ids and unique shared domains', () => {
    const ids = catalog.check?.levels.map((r) => r.id) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    const domains = catalog.check?.sharedPlatforms.map((p) => p.domain) ?? [];
    expect(new Set(domains).size).toBe(domains.length);
  });
});

describe('shorteners (research R12)', () => {
  const validate = validator('shorteners');
  const file = (hosts: unknown) => ({ source: 's', reviewed: '2026-12-12', hosts });

  it('validates the real file', () => {
    expect(validate(read('inspect/shorteners.json')), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each([
    ['an upper-case host', ['Bit.ly']],
    ['a host without a dot', ['localhost']],
    ['a repeated host', ['bit.ly', 'bit.ly']],
    ['an empty list', []],
  ])('rejects %s', (_name, hosts) => {
    expect(validate(file(hosts))).toBe(false);
  });

  it('compiles the list, with the shorteners found in messages', () => {
    const hosts = catalog.shorteners ?? [];
    expect(new Set(hosts).size).toBe(hosts.length);
    for (const host of [
      'bit.ly',
      't.co',
      'tinyurl.com',
      'wa.me',
      'lili.ly',
      'acortar.link',
      'surl.li',
    ])
      expect(hosts).toContain(host);
  });
});
