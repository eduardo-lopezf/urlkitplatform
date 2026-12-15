/**
 * 012 FR-020 to FR-025: what a URL opens or where it is published, from lists the catalog injects.
 * App schemes (research R4) and the sites of a shared platform where third parties publish (research
 * R9, corrected on 2026-12-13): never the whole registrable domain.
 */
import type { AppScheme, RuleCatalog } from '../clean/catalog.ts';
import type { ParsedUrl } from '../../types.ts';

/** The listed app scheme of the URL, or `null`. */
export function appScheme(url: ParsedUrl, catalog: RuleCatalog): AppScheme | null {
  return catalog.appSchemes?.find((s) => s.scheme === url.scheme) ?? null;
}

export interface PublishedSite {
  /** The product, as its provider writes it. */
  name: string;
  /** Registrable domain of the platform. */
  domain: string;
}

/** The site of a shared platform where the URL is published by a third party, or `null`. */
export function publishedSite(url: ParsedUrl, catalog: RuleCatalog): PublishedSite | null {
  const host = url.host.ascii.toLowerCase();
  let best: { site: PublishedSite; length: number } | null = null;
  for (const platform of catalog.check?.sharedPlatforms ?? []) {
    for (const { at, name } of platform.publishedAt ?? []) {
      const slash = at.indexOf('/');
      const site = slash === -1 ? at : at.slice(0, slash);
      const prefix = slash === -1 ? '' : at.slice(slash);
      const matches = site.startsWith('*.')
        ? host.endsWith(site.slice(1)) && host.length > site.length - 1
        : host === site;
      if (!matches || !url.path.raw.startsWith(prefix)) continue;
      if (!best || at.length > best.length)
        best = { site: { name, domain: platform.domain }, length: at.length };
    }
  }
  return best?.site ?? null;
}
