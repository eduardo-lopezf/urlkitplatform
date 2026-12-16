/**
 * Tracking compendium, T7 (section 8.3): a signed URL computes its signature over the whole query,
 * so removing any parameter breaks it. Until catalog 1.11.0 that held only because no rule named a
 * signature parameter; this test makes it a guarantee. Every rule of the catalog, in both modes, must
 * keep the parameters of the signed-URL services below, on their hosts and on a custom domain, and
 * the generic names of one-time and signed links on every host a rule is scoped to.
 */
import { describe, expect, it } from 'vitest';
import { clean, parseUrl } from '@urlkit/core';
import { catalog } from '../dist/compiled.ts';
import { loadRuleFiles } from '../build/compile.ts';

/** Real shapes of signed URLs, from each service's documentation. Values are made up. */
const SIGNED = [
  // AWS Signature Version 4, query-string authentication (S3 presigned URL).
  'https://bucket.s3.amazonaws.com/f.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIA%2F20261215%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20261215T000000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&X-Amz-Security-Token=abc&X-Amz-Signature=0a1b2c',
  // Amazon CloudFront signed URL, canned and custom policy.
  'https://d111111abcdef8.cloudfront.net/f.pdf?Expires=1797300000&Signature=abc~def&Key-Pair-Id=K2JCJMDEHXQW5F',
  'https://d111111abcdef8.cloudfront.net/f.pdf?Policy=eyJTdGF0ZW1lbnQiOltdfQ__&Signature=abc~def&Key-Pair-Id=K2JCJMDEHXQW5F',
  // Google Cloud Storage V4 signed URL.
  'https://storage.googleapis.com/bucket/f.pdf?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Credential=sa%40p.iam.gserviceaccount.com%2F20261215%2Fauto%2Fstorage%2Fgoog4_request&X-Goog-Date=20261215T000000Z&X-Goog-Expires=900&X-Goog-SignedHeaders=host&X-Goog-Signature=0a1b2c',
  // Google Cloud Storage V2 signed URL.
  'https://storage.googleapis.com/bucket/f.pdf?GoogleAccessId=sa%40p.iam.gserviceaccount.com&Expires=1797300000&Signature=abc',
  // Azure Storage account SAS, and service SAS with a stored access policy (si).
  'https://account.blob.core.windows.net/c/f.pdf?sv=2025-01-05&ss=b&srt=o&sp=r&se=2026-12-16T00%3A00%3A00Z&st=2026-12-15T00%3A00%3A00Z&spr=https&sig=abc%3D',
  'https://account.blob.core.windows.net/c/f.pdf?sv=2025-01-05&sr=b&si=policy1&sig=abc%3D',
];

/** Names that sign a link or are the link itself, on any site (compendium 8.3). */
const GENERIC = [
  'signature',
  'sig',
  'token',
  'expires',
  'access_token',
  'oauth_token',
  'oauth_signature',
  'hmac',
];

const names = (url: string): string[] => {
  const parsed = parseUrl(url);
  if (!parsed.ok) throw new Error(`${url}: ${parsed.error.code}`);
  return parsed.value.query.map((p) => p.name);
};

/** Every host named by a rule (its scope or what it matches), so scoped rules are exercised too. */
function ruleHosts(): string[] {
  const hosts = new Set<string>();
  const walk = (value: unknown, key = ''): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if ((key === 'domains' || key === 'hosts') && typeof item === 'string') hosts.add(item);
        else walk(item, key);
      }
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  for (const { rule } of loadRuleFiles()) walk(rule);
  return [...hosts].filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
}

describe('no rule touches signature parameters (tracking compendium T7)', () => {
  it.each(SIGNED.flatMap((url) => (['safe', 'max'] as const).map((mode) => [mode, url] as const)))(
    'keeps a signed URL whole in %s mode: %s',
    (mode, url) => {
      const result = clean({ url, mode, catalog });
      expect(result.ok && result.value.output).toBe(url);
    },
  );

  const hosts = ['example.com', ...ruleHosts()];
  const query = GENERIC.map((name, i) => `${name}=v${i}`).join('&');

  it('finds the hosts the rules are scoped to', () => {
    expect(hosts.length).toBeGreaterThan(20);
  });

  it.each(hosts)('keeps the generic signature names on %s in both modes', (host) => {
    for (const mode of ['safe', 'max'] as const) {
      const result = clean({ url: `https://${host}/f?${query}`, mode, catalog });
      expect(result.ok && names(result.value.output)).toEqual(GENERIC);
    }
  });

  // A service's signed URL can also be served from the customer's own domain (CloudFront and Azure
  // CDN aliases), where only the global rules apply. The scoped rules only see their platform, which
  // never serves another service's signed URLs: `tracking.si` removes `si` on YouTube and Spotify,
  // and Azure's `si` never reaches them.
  it('keeps the parameters of every signed URL on a custom domain', () => {
    for (const url of SIGNED) {
      const own = `https://files.example.org/f${new URL(url).search}`;
      for (const mode of ['safe', 'max'] as const) {
        const result = clean({ url: own, mode, catalog });
        expect(result.ok && result.value.output, mode).toBe(own);
      }
    }
  });
});
