/**
 * 011/T030: the shared platforms of the real catalog. Each entry must be a registrable domain under
 * which third parties publish: never a public suffix, and never a private suffix of the PSL, where
 * every user is already a registrable domain of their own and the entry could never match.
 * `parseUrl` is what decides the domain looked up, so it is what is checked here.
 */
import { describe, expect, it } from 'vitest';
import { catalog } from '@urlkit/rules';
import { parseUrl } from '@urlkit/core';

const platforms = catalog.check?.sharedPlatforms ?? [];
const registrable = (host: string) => {
  const parsed = parseUrl(`https://${host}/`);
  return parsed.ok ? parsed.value.registrableDomain : null;
};

describe('shared platforms (FR-038)', () => {
  it('has entries, each with its reason', () => {
    expect(platforms.length).toBeGreaterThan(0);
    for (const p of platforms) expect(p.reason.length).toBeGreaterThan(0);
  });

  it.each(platforms.map((p) => [p.domain]))(
    '%s is a registrable domain shared by its users',
    (domain) => {
      // Not a public suffix: the domain itself is registrable.
      expect(registrable(domain)).toBe(domain);
      // Not a private suffix: a page published there still belongs to this domain.
      expect(registrable(`someone.${domain}`)).toBe(domain);
    },
  );
});
