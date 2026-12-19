/**
 * Smart Check level table and shared platforms (011/T003, research R5, contracts/levels-catalog.md):
 * catalog data validated by schema and versioned with the catalog.
 */
import { readFileSync } from 'node:fs';
import { SIGNAL_IDS } from '@urlkit/core';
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

  it('leaves a loop caused by a cookie incomplete, never yellow (016 FR-011, catalog 1.13.0)', () => {
    expect(catalog.check?.levels.find((r) => r.id === 'chain-cookie-loop')).toMatchObject({
      when: { chain: 'cookie-loop' },
      effect: 'incomplete',
      item: 'destination',
      tool: 'inspect',
      phase: 2,
    });
  });

  it('leaves a form submitted on load incomplete, never «no signals» (017 FR-021, catalog 1.14.0)', () => {
    expect(catalog.check?.levels.find((r) => r.id === 'chain-form-submit')).toMatchObject({
      when: { chain: 'form-submit' },
      effect: 'incomplete',
      item: 'destination',
      tool: 'inspect',
      phase: 2,
    });
  });
});

/**
 * 012 FR-024, corrected on 2026-12-13 (validation/shared-platforms.md): the sites where third parties
 * publish, the only places where Explain URL names the platform. The reputation role of the list
 * does not depend on them (FR-025).
 */
describe('shared platforms: where third parties publish (012/T041a)', () => {
  const platforms = catalog.check?.sharedPlatforms ?? [];
  const sites = platforms.flatMap((p) => (p.publishedAt ?? []).map((site) => ({ ...site, p })));

  it('writes each site as a lower-case host, maybe *. and a path prefix, with a product name', () => {
    expect(sites.length).toBeGreaterThan(0);
    for (const { at, name } of sites) {
      expect(at).toMatch(/^(\*\.)?[a-z0-9.-]+(\/[^\s]*)?$/);
      expect(name.trim().length).toBeGreaterThan(0);
    }
  });

  it('never repeats a site', () => {
    const all = sites.map((s) => s.at);
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps every site inside the registrable domain of its platform', () => {
    for (const { at, p } of sites) {
      const host = at.split('/')[0] ?? '';
      const bare = host.replace(/^\*\./, '');
      expect(bare === p.domain || bare.endsWith(`.${p.domain}`), at).toBe(true);
      // `*.` always needs a subdomain: on the domain alone it would match nothing.
      if (host.startsWith('*.')) expect(bare).toBe(p.domain);
    }
  });

  it('gives no site to the platforms whose third-party pages live on another domain', () => {
    expect(platforms.find((p) => p.domain === 'microsoft.com')?.publishedAt).toBeUndefined();
  });
});

/**
 * 012 SC-004 (FR-003, research R12, data-model `LevelExemption`): every Explain URL signal has its
 * Smart Check decision taken, either a row of the level table or an exemption written in the
 * `source` of levels.json, in this fixed form:
 * "Exentas de la tabla (012 research R12): `id-a`, `id-b`. <reason>".
 */
describe('Explain URL signals in the level table (012/T003)', () => {
  const EXEMPTIONS = /Exentas de la tabla \(012 research R12\):((?:\s*`[a-z0-9-]+`,?)+)/;
  const file = read('check/levels.json') as {
    source: string;
    rules: Array<{ when: { finding?: string } }>;
  };
  const exempt = [...(EXEMPTIONS.exec(file.source)?.[1] ?? '').matchAll(/`([a-z0-9-]+)`/g)].map(
    (m) => m[1] ?? '',
  );
  const signals: readonly string[] = SIGNAL_IDS;
  const inTable = new Set(
    file.rules.flatMap((r) =>
      r.when.finding?.startsWith('explain.signal.')
        ? [r.when.finding.slice('explain.signal.'.length)]
        : [],
    ),
  );

  it('gives every signal of the core a row or an exemption', () => {
    expect(signals.filter((id) => !inTable.has(id) && !exempt.includes(id))).toEqual([]);
  });

  it('never exempts a signal that has a row, or one the core does not have', () => {
    expect(exempt.filter((id) => inTable.has(id))).toEqual([]);
    expect(exempt.filter((id) => !signals.includes(id))).toEqual([]);
  });

  it('has a row only for signals the core has', () => {
    expect([...inTable].filter((id) => !signals.includes(id))).toEqual([]);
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
