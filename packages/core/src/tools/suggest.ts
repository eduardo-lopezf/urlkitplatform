/**
 * Home input routing (T097): one URL → Smart Cleaner, two URLs → URL Diff, a known link
 * shortener → Redirect Inspector, because only following it reveals the destination.
 */
import type { ToolId } from '../registry.ts';
import type { ParsedUrl } from '../types.ts';
import { parseUrl } from '../url/parse.ts';
import type { RuleCatalog } from './clean/catalog.ts';

/** A known shortener of the catalog (011 research R12), with or without `www.`. */
export function isShortener(url: ParsedUrl, catalog: RuleCatalog): boolean {
  return catalog.shorteners?.includes(url.host.ascii.replace(/^www\./, '')) ?? false;
}

export function suggestTool(
  text: string,
  catalog: RuleCatalog,
): { tool: ToolId; urls: string[] } | null {
  const urls = text.split(/\s+/).filter(Boolean);
  if (urls.length === 0) return null;
  if (urls.length >= 2) return { tool: 'diff', urls: urls.slice(0, 2) };
  const parsed = parseUrl(urls[0] ?? '');
  return { tool: parsed.ok && isShortener(parsed.value, catalog) ? 'inspect' : 'clean', urls };
}
