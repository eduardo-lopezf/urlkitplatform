/**
 * Cloaked-link matching (001 FR-037a, FR-054a, research R23), shared by Redirect Inspector and
 * Explain URL. Small on purpose: Explain URL runs in the browser and must not pull the inspector.
 */
import type { CloakedLinkRule } from '../clean/catalog.ts';

/** Cloaked-link rule for a URL's host, if the catalog has one (FR-037a). */
export function cloakedRuleFor(url: string, rules: CloakedLinkRule[]): CloakedLinkRule | null {
  if (rules.length === 0) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  return rules.find((r) => r.hosts.includes(host)) ?? null;
}

/**
 * The URL the server must request for a cloaked link: the fragment never leaves a browser, so a
 * rule with `fragmentPath` moves it into the path, only when the result is one of its exit pages.
 */
export function cloakedRequestUrl(url: string, rule: CloakedLinkRule): string | null {
  if (!rule.fragmentPath) return null;
  const parsed = new URL(url);
  const fragment = parsed.hash.slice(1);
  if (parsed.pathname !== rule.fragmentPath || !fragment) return null;
  const path = `${rule.fragmentPath.replace(/\/$/, '')}/${fragment}`;
  if (!new RegExp(rule.pagePattern).test(path)) return null;
  return new URL(path, parsed.origin).href;
}

/**
 * The rule that recognises `url` as a cloaked link, with where its destination travels: in the
 * fragment (`fragmentPath`) or already in the path of an exit page. `null` for anything else.
 */
export function matchCloakedLink(
  url: string,
  rules: CloakedLinkRule[],
): { rule: CloakedLinkRule; form: 'fragment' | 'path' } | null {
  const rule = cloakedRuleFor(url, rules);
  if (!rule) return null;
  if (cloakedRequestUrl(url, rule)) return { rule, form: 'fragment' };
  return new RegExp(rule.pagePattern).test(new URL(url).pathname) ? { rule, form: 'path' } : null;
}
