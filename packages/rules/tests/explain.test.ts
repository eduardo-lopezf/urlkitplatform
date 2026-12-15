/**
 * 012 stage B data of Explain URL (FR-020–FR-023, data-model, contracts/catalog-data.md): Unicode
 * separators and app schemes, validated by schema and compiled into `catalog.separators` and
 * `catalog.appSchemes`. Each separator must do with the real parser what its `effect` declares.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import schema from '../schema/criteria.schema.json' with { type: 'json' };
import { catalog } from '../dist/compiled.ts';

interface Separator {
  codePoint: string;
  looksLike: string;
  effect: 'mapped' | 'absorbed';
}
interface AppScheme {
  scheme: string;
  opens: string;
  reason: string;
}

const read = <T>(file: string): T =>
  JSON.parse(readFileSync(new URL(`../data/explain/${file}`, import.meta.url), 'utf8')) as T;
const separators = read<{ separators: Separator[] } & Record<string, unknown>>(
  'unicode-separators.json',
);
const schemes = read<{ schemes: AppScheme[] } & Record<string, unknown>>('app-schemes.json');

const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);
const schemaOf = (name: string) => {
  const validate = ajv.getSchema(`${schema.$id}#/$defs/${name}`);
  if (!validate) throw new Error(`schema has no $defs/${name}`);
  return validate;
};

describe('unicode separators (012 FR-020, FR-021)', () => {
  it('validates against its schema and rejects unknown keys', () => {
    const validate = schemaOf('explainSeparators');
    expect(validate(separators), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...separators, extra: true })).toBe(false);
    const [first] = separators.separators;
    expect(validate({ ...separators, separators: [{ ...first, extra: true }] })).toBe(false);
  });

  it('has unique code points of the form U+XXXX, each looking like . / or @', () => {
    const points = separators.separators.map((s) => s.codePoint);
    expect(new Set(points).size).toBe(points.length);
    for (const s of separators.separators) {
      expect(s.codePoint).toMatch(/^U\+[0-9A-F]{4,6}$/);
      expect(['.', '/', '@']).toContain(s.looksLike);
    }
  });

  it.each(separators.separators.map((s) => [s.codePoint, s] as const))(
    '%s does with new URL what its effect declares',
    (_, s) => {
      const ch = String.fromCodePoint(parseInt(s.codePoint.slice(2), 16));
      const host = new URL(`https://example${ch}com/a`).host;
      // mapped: the parser turns it into its ASCII look-alike; absorbed: one label, another domain.
      if (s.effect === 'mapped') expect(host).toBe(`example${s.looksLike}com`);
      else expect(host).toMatch(/^xn--examplecom-[a-z0-9]+$/);
    },
  );

  it('reaches the compiled catalog', () => {
    expect(catalog.separators).toEqual(separators.separators);
  });
});

describe('app schemes (012 FR-022, FR-023)', () => {
  it('validates against its schema and rejects unknown keys', () => {
    const validate = schemaOf('explainAppSchemes');
    expect(validate(schemes), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...schemes, extra: true })).toBe(false);
    const [first] = schemes.schemes;
    expect(validate({ ...schemes, schemes: [{ ...first, extra: true }] })).toBe(false);
  });

  it('has unique lower-case schemes without ":", never a common one', () => {
    const names = schemes.schemes.map((s) => s.scheme);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9+.-]*$/);
    for (const common of ['mailto', 'tel', 'sms', 'geo', 'http', 'https']) {
      expect(names).not.toContain(common);
    }
  });

  it('never repeats a scheme of dangerous-scheme, which keeps its own signal', () => {
    const names = schemes.schemes.map((s) => s.scheme);
    for (const dangerous of ['javascript', 'data', 'vbscript', 'file']) {
      expect(names).not.toContain(dangerous);
    }
  });

  it('gives each scheme what it opens and its documented case, with a reference', () => {
    for (const s of schemes.schemes) {
      expect(s.opens.length).toBeGreaterThan(0);
      expect(s.reason).toMatch(/https:\/\//);
    }
  });

  it('reaches the compiled catalog without its reason, which is for reviewers', () => {
    expect(catalog.appSchemes).toEqual(
      schemes.schemes.map(({ scheme, opens }) => ({ scheme, opens })),
    );
  });
});
