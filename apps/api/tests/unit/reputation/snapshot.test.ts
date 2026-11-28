/**
 * Snapshots of the reputation lists (010/T014, research R2 and R9, data-model.md «Instantánea»):
 * 8-byte digests, sorted, found by binary search; broken lists are rejected.
 */
import { readFileSync } from 'node:fs';
import { reputationKeys, type ReputationSource } from '@urlkit/core';
import { describe, expect, it } from 'vitest';
import { buildSnapshot, lookupSnapshot } from '../../../src/probes/reputation/snapshot.ts';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/reputation/${name}`, import.meta.url), 'utf8');
const SOURCES = (JSON.parse(fixture('sources.json')) as { sources: ReputationSource[] }).sources;
const source = (id: string) => {
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return s;
};
const keys = (url: string) => {
  const k = reputationKeys(url);
  if (!k.ok) throw new Error(url);
  return k.value;
};
const META = { dataAsOf: '2026-11-27T10:00:00.000Z', etag: '"e1"' };
const build = (id: string, previous?: { entries: number }) => {
  const s = source(id);
  const file = s.files[0];
  if (!file) throw new Error(id);
  return buildSnapshot(
    s,
    [{ format: file.format, body: fixture(file.url.split('/').pop() ?? '') }],
    META,
    previous,
  );
};
const ok = (id: string) => {
  const r = build(id);
  if (!r.ok) throw new Error(`${id}: ${r.reason}`);
  return r.snapshot;
};

describe('buildSnapshot', () => {
  it('stores one 8-byte digest per entry, sorted, and finds every fixture URL', () => {
    const snap = ok('fixture-urls');
    expect(snap.entries).toBe(4);
    expect(snap.urls.length).toBe(4);
    expect([...snap.urls]).toEqual([...snap.urls].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    for (const url of [
      'https://phish.example.com/login?session=1',
      'https://xn--bcher-kva.example.org/verify',
      'http://pay.example.net:8443/confirm',
      'https://upper.example.com/Path',
    ])
      expect(lookupSnapshot(snap, keys(url)).url, url).toEqual({
        category: 'phishing',
        originalCategory: '*',
      });
    expect(lookupSnapshot(snap, keys('https://phish.example.com/other')).url).toBeNull();
  });

  it('finds the most specific listed domain, and an IP when the source holds them', () => {
    const snap = ok('fixture-domains');
    expect(lookupSnapshot(snap, keys('https://a.bad.example.org/x')).domain).toEqual({
      category: 'scam',
      originalCategory: '*',
      domain: 'bad.example.org',
    });
    expect(lookupSnapshot(snap, keys('http://203.0.113.7/')).domain?.domain).toBe('203.0.113.7');
    expect(lookupSnapshot(snap, keys('https://example.org/')).domain).toBeNull();
  });

  it('reads tweetfeed-json: url entries only, first translated tag, first appearance, no external', () => {
    const snap = ok('fixture-tweetfeed');
    const at = (url: string) => lookupSnapshot(snap, keys(url)).url;
    expect(at('https://login.example-bank.example.com/verify')).toEqual({
      category: 'phishing',
      originalCategory: 'phishing',
    });
    expect(at('http://drop.example.net/payload.bin')).toEqual({
      category: 'malware',
      originalCategory: 'c2',
    });
    expect(at('https://gift.example.org/claim')).toEqual({
      category: 'scam',
      originalCategory: 'scam',
    });
    expect(at('https://untagged.example.com/')).toEqual({
      category: 'other',
      originalCategory: '*',
    });
    expect(at('https://not-a-url-entry.example.com/')).toBeNull();
    expect(snap.entries).toBe(5);
    // Only keys and categories are kept: the text of the `external` block never reaches memory.
    expect(JSON.stringify(snap.labels)).not.toContain('abuse.ch');
    expect(Object.keys(snap).sort()).toEqual(
      [
        'dataAsOf',
        'domainLabels',
        'domains',
        'entries',
        'etags',
        'labels',
        'sourceId',
        'urlLabels',
        'urls',
        'version',
      ].sort(),
    );
  });

  it('versions the snapshot with its date and the hash of its files', () => {
    expect(ok('fixture-urls').version).toMatch(/^2026-11-27T10:00:00\.000Z\/[0-9a-f]{12}$/);
    expect(ok('fixture-urls')).toMatchObject({ dataAsOf: META.dataAsOf, etags: ['"e1"'] });
  });

  it('rejects an empty list, a shrunken one and one mostly unparseable (R9)', () => {
    expect(build('fixture-empty')).toEqual({ ok: false, reason: 'empty' });
    expect(build('fixture-broken')).toEqual({ ok: false, reason: 'unparseable' });
    expect(build('fixture-urls', { entries: 41 })).toEqual({ ok: false, reason: 'shrunk' });
    expect(build('fixture-urls', { entries: 40 }).ok).toBe(true);
    const json = buildSnapshot(
      source('fixture-tweetfeed'),
      [{ format: 'tweetfeed-json', body: '{oops' }],
      META,
    );
    expect(json).toEqual({ ok: false, reason: 'unparseable' });
  });

  it('skips lines over 8 KiB and counts them as unparseable', () => {
    const s = source('fixture-urls');
    const body = `https://a.example.com/\nhttps://b.example.com/\nhttps://c.example.com/${'x'.repeat(9000)}\n`;
    const r = buildSnapshot(s, [{ format: 'url-lines', body }], META);
    expect(r).toMatchObject({ ok: true, invalid: 1, snapshot: { entries: 2 } });
  });
});
