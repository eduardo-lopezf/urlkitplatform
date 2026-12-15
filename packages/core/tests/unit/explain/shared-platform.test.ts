/**
 * 012 FR-024 and FR-025, corrected on 2026-12-13: a platform where anyone publishes, named only on
 * the sites where third parties publish (`publishedAt`), never on its whole registrable domain. The
 * list comes from the catalog; this suite injects a synthetic one (CLAUDE.md, rule 2).
 */
import { describe, expect, it } from 'vitest';
import { explain } from '../../../src/tools/explain/index.ts';
import { catalog } from '../../fixtures/catalog.ts';

const rules = catalog({
  version: '9.9.0',
  check: {
    levels: [],
    sharedPlatforms: [
      {
        domain: 'example.com',
        reason: 'test',
        publishedAt: [
          { at: 'docs.example.com', name: 'Example Docs' },
          { at: 'docs.example.com/forms/', name: 'Example Forms' },
          { at: '*.example.com/to/', name: 'Example Typeforms' },
        ],
      },
      { domain: 'example.org', reason: 'test, attenuates reputation only' },
    ],
  },
});

const shared = (url: string) => {
  const r = explain({ url, catalog: rules });
  if (!r.ok) throw new Error(`expected ok for ${JSON.stringify(url)}: ${r.error.code}`);
  return r.value.signals.filter((s) => s.id === 'shared-platform');
};

describe('shared-platform (012 FR-024)', () => {
  it('names the product on a site where third parties publish', () => {
    expect(shared('https://docs.example.com/document/d/abc/edit')).toEqual([
      {
        id: 'shared-platform',
        severity: 'info',
        message: {
          code: 'explain.signal.shared-platform',
          params: { platform: 'Example Docs', domain: 'example.com' },
        },
        evidence: 'docs.example.com',
      },
    ]);
  });

  it('the longest prefix wins', () => {
    expect(shared('https://docs.example.com/forms/d/e/x/viewform')[0]?.message.params).toEqual({
      platform: 'Example Forms',
      domain: 'example.com',
    });
  });

  it('*. matches any subdomain with the path prefix', () => {
    expect(shared('https://form.example.com/to/abc')).toHaveLength(1);
    expect(shared('https://a.b.example.com/to/abc')).toHaveLength(1);
    expect(shared('https://form.example.com/pricing')).toEqual([]);
  });

  it('*. never matches the domain alone', () => {
    expect(shared('https://example.com/to/abc')).toEqual([]);
  });

  it('is not raised on other pages of the same registrable domain', () => {
    expect(shared('https://accounts.example.com/signin')).toEqual([]);
    expect(shared('https://www.example.com/search?q=x')).toEqual([]);
  });

  it('is not raised for a platform without publishedAt', () => {
    expect(shared('https://docs.example.org/document/d/abc')).toEqual([]);
  });

  it('is not raised for another site whose subdomain contains the name', () => {
    expect(shared('https://docs.example.com.evil.net/document/d/abc')).toEqual([]);
  });

  it('a prefix is matched on the path, not on a longer segment', () => {
    expect(shared('https://docs.example.com/formsX/abc')[0]?.message.params).toEqual({
      platform: 'Example Docs',
      domain: 'example.com',
    });
  });
});
