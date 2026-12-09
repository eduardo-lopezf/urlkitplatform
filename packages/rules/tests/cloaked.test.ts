/**
 * Cloaked-link rules of Redirect Inspector (001 FR-037a, research R23): data validated by schema,
 * compiled into `catalog.cloaked` and applied by the core without knowing any site.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { cloakedRequestUrl, findCloakedExit } from '@urlkit/core';
import schema from '../schema/criteria.schema.json' with { type: 'json' };
import { catalog } from '../dist/compiled.ts';

const data = JSON.parse(
  readFileSync(new URL('../data/inspect/cloaked-links.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);
const validate = ajv.getSchema(`${schema.$id}#/$defs/cloakedLinks`);

// Shape of a real Brave Search result link (2026-12-08); the token is opaque to URLkit.
const TOKEN =
  'AfU9R5AGWyjsaxiWBAHS0XEccwzvtpGPLjdoAWqRhACEyxZdxeuUR63o8skj05xczZvquc2J9QTAnHm6CUOeGYNyg_YEQ8vIN4CiIGKvpfq66aQp4_x4qjXn19__ESQg99T0HTpXjpblvu_k7YJYABEBuXXiELvhY0DzROSMujCel3Ax5e_sUwd2FicK0cX_5SR-bxMdV743iyGI0x4qz-vGTA3QwG6tucYGVdX_C2A7AA';

describe('cloaked-link rules', () => {
  it('validates against its schema and rejects unknown keys', () => {
    if (!validate) throw new Error('schema has no $defs/cloakedLinks');
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...data, extra: true })).toBe(false);
  });

  it('compiles into catalog.cloaked without the source metadata', () => {
    expect(catalog.cloaked?.map((r) => r.id)).toEqual(['cloaked.brave-search']);
    expect(catalog).not.toHaveProperty('cloaked.source');
  });

  it('has valid page patterns', () => {
    for (const rule of catalog.cloaked ?? [])
      expect(() => new RegExp(rule.pagePattern)).not.toThrow();
  });

  it('resolves a Brave Search result link the way its page does', () => {
    const rule = catalog.cloaked?.find((r) => r.id === 'cloaked.brave-search');
    if (!rule) throw new Error('missing Brave rule');
    const page = `https://search.brave.com/go/v1/${TOKEN}`;
    expect(cloakedRequestUrl(`https://search.brave.com/go/v1#${TOKEN}`, rule)).toBe(page);
    // Exit page as served on 2026-12-08, reduced to the parts that matter.
    const html =
      '<p class="t-secondary svelte-12edz7s">The link you followed is sending you to ' +
      '<strong class="host svelte-12edz7s">www.gob.mx</strong>: <a class="destination svelte-12edz7s" ' +
      'href="https://www.gob.mx/issste/articulos/acta-de-nacimiento-en-linea">' +
      'https://www.gob.mx/issste/articulos/acta-de-nacimiento-en-linea</a></p>' +
      '<a class="button svelte-12edz7s" href="/">Go back</a>';
    expect(findCloakedExit(page, html, rule)).toBe(
      'https://www.gob.mx/issste/articulos/acta-de-nacimiento-en-linea',
    );
  });
});
