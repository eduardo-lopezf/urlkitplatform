/**
 * Reputation sources and criteria (010/T004, research R4, contracts/sources-catalog.md): catalog
 * data validated by schema and versioned with the catalog.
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

const SOURCE = {
  id: 'example-list',
  name: 'Example list',
  homepage: 'https://example.com/',
  license: 'CC0-1.0',
  files: [{ url: 'https://example.com/list.txt', format: 'url-lines' }],
  categoryMap: { '*': 'phishing' },
  matchesIp: false,
  refreshMinutes: 30,
  removal: null,
};
const sources = (source: Record<string, unknown>) => ({
  source: 's',
  reviewed: '2026-11-27',
  sources: [source],
});

describe('reputation sources schema', () => {
  const validate = validator('reputationSources');

  it('accepts the catalog file and a minimal source', () => {
    expect(validate(read('reputation/sources.json')), JSON.stringify(validate.errors)).toBe(true);
    expect(validate(sources(SOURCE)), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each([
    ['an id outside ^[a-z0-9-]+$', { id: 'Bad_Id' }],
    ['a non-https homepage', { homepage: 'http://example.com/' }],
    ['a non-https file url', { files: [{ url: 'http://example.com/l.txt', format: 'url-lines' }] }],
    ['a non-https removal', { removal: 'http://example.com/remove' }],
    ['an unknown format', { files: [{ url: 'https://example.com/l.csv', format: 'csv' }] }],
    ['an unknown category', { categoryMap: { '*': 'dangerous' } }],
    ['a categoryMap without a default', { categoryMap: { phishing: 'phishing' } }],
    ['refreshMinutes below 15', { refreshMinutes: 14 }],
    ['refreshMinutes above 1440', { refreshMinutes: 1441 }],
    ['a fractional refreshMinutes', { refreshMinutes: 30.5 }],
    ['a non-commercial licence', { license: 'CC-BY-NC-4.0' }],
    ['an unknown key', { extra: true }],
  ])('rejects %s', (_name, change) => {
    expect(validate(sources({ ...SOURCE, ...change }))).toBe(false);
  });

  it.each(['MIT', 'CC0-1.0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0'])(
    'accepts the licence %s',
    (license) => {
      expect(validate(sources({ ...SOURCE, license }))).toBe(true);
    },
  );

  it('accepts the three formats', () => {
    for (const format of ['url-lines', 'domain-lines', 'tweetfeed-json'])
      expect(
        validate(sources({ ...SOURCE, files: [{ url: 'https://example.com/f', format }] })),
      ).toBe(true);
  });
});

describe('reputation criteria schema', () => {
  const validate = validator('reputationCriteria');

  it('accepts the catalog file', () => {
    expect(validate(read('reputation/criteria.json')), JSON.stringify(validate.errors)).toBe(true);
  });

  it('needs a positive integer staleAfterHours', () => {
    const base = { source: 's', reviewed: '2026-11-27' };
    expect(validate({ ...base })).toBe(false);
    expect(validate({ ...base, staleAfterHours: 0 })).toBe(false);
    expect(validate({ ...base, staleAfterHours: 1.5 })).toBe(false);
    expect(validate({ ...base, staleAfterHours: 24 })).toBe(true);
  });
});

describe('compiled catalog', () => {
  it('is version 1.4.0 or later and exposes the reputation section', () => {
    const [major, minor] = catalog.version.split('.').map(Number);
    expect(major === 1 ? (minor ?? 0) >= 4 : (major ?? 0) > 1).toBe(true);
    expect(catalog.reputation?.criteria.staleAfterHours).toBe(24);
    expect(catalog.reputation?.sources.map((s) => s.id)).toEqual(['tweetfeed']);
  });

  it('only activates the sources found activable in validation/sources.md (T001)', () => {
    const [tweetfeed] = catalog.reputation?.sources ?? [];
    expect(tweetfeed).toMatchObject({
      license: 'CC0-1.0',
      files: [{ url: 'https://api.tweetfeed.live/v1/month/url', format: 'tweetfeed-json' }],
    });
    expect(tweetfeed?.refreshMinutes).toBeGreaterThanOrEqual(15);
  });

  it('grades URL matches high and domain matches medium', () => {
    expect(catalog.security?.severities['reputation.listed.url']).toBe('high');
    expect(catalog.security?.severities['reputation.listed.domain']).toBe('medium');
    expect(catalog.security?.severities['reputation.stale']).toBe('info');
  });
});
