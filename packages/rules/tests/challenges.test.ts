/**
 * Challenge-page markers of Redirect Inspector (013 FR-021–FR-023, research R2, R3): headers that a
 * provider documents to mark its challenge responses, as data validated by schema and compiled
 * into `catalog.challenges`.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import schema from '../schema/criteria.schema.json' with { type: 'json' };
import { catalog } from '../dist/compiled.ts';

interface Marker {
  id: string;
  provider: string;
  header: string;
  values: string[];
  source: string;
  verified: string | null;
}

const data = JSON.parse(
  readFileSync(new URL('../data/inspect/challenges.json', import.meta.url), 'utf8'),
) as { markers: Marker[] } & Record<string, unknown>;

const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);
const validate = ajv.getSchema(`${schema.$id}#/$defs/challenges`);

describe('challenge markers', () => {
  it('validates against its schema and rejects unknown keys', () => {
    if (!validate) throw new Error('schema has no $defs/challenges');
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...data, extra: true })).toBe(false);
    const [first] = data.markers;
    expect(validate({ ...data, markers: [{ ...first, extra: true }] })).toBe(false);
  });

  it('has unique ids of the form challenge.<slug>', () => {
    const ids = data.markers.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^challenge\.[a-z0-9-]+$/);
  });

  it('names its header in lower case, with values, a source and a verification date', () => {
    for (const m of data.markers) {
      expect(m.header).toMatch(/^[a-z0-9-]+$/);
      expect(m.values.length).toBeGreaterThan(0);
      expect(new URL(m.source).protocol).toBe('https:');
      // null until checked against a real response (FR-022, 013/T030): no release before that.
      if (m.verified !== null) expect(m.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('includes Cloudflare from the first version (FR-023)', () => {
    expect(data.markers.find((m) => m.id === 'challenge.cloudflare')).toMatchObject({
      header: 'cf-mitigated',
      values: ['challenge'],
    });
  });

  it('compiles into catalog.challenges with what the core needs, without the documentation', () => {
    expect(catalog.challenges).toEqual(
      data.markers.map(({ id, provider, header, values }) => ({ id, provider, header, values })),
    );
  });
});
