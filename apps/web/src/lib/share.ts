/**
 * Shareable links (T036, research R9): the input travels only in the URL fragment, which the
 * browser never sends to a server. Encoding comes from each tool's `share` in the registry.
 */
import type { ToolId } from '@urlkit/core';
import { getTool } from '@urlkit/core/tools';
import { text, type Lang } from './i18n.ts';
import { PUBLISHED_TOOLS } from './tools.ts';

export function readFragment<I>(
  tool: ToolId,
  hash = typeof location === 'undefined' ? '' : location.hash,
): I | null {
  if (!hash || hash === '#') return null;
  return getTool(tool).share.decode(hash) as I | null;
}

export function toolHref(lang: Lang, tool: ToolId, input?: unknown): string {
  const path = `/${lang}/${tool}/`; // the address the hosting serves (001/T115)
  if (input === undefined) return path;
  return `${path}#${getTool(tool).share.encode(input)}`;
}

/** Absolute shareable link for the current tool and input. */
export function shareLink(lang: Lang, tool: ToolId, input: unknown): string {
  return new URL(toolHref(lang, tool, input), location.origin).href;
}

/** Shown next to "Copiar enlace": the recipient will see the URL (FR-005). */
export const shareWarning = (lang: Lang) => text(lang, 'ui.copyLink.warning');

/** The input each tool expects from a URL: diff takes two, TLS and DNS take a target. */
export function toolInput(id: ToolId, url: string): unknown {
  if (id === 'diff') return { a: url, b: '' };
  if (id === 'tls') return { target: url };
  if (id === 'dns') return { target: url, scope: 'host' };
  return { url };
}

/**
 * "Enviar a" targets for a URL, from the tool's `sendTo` list in the registry (FR-004). Only
 * tools with a published page are offered (002/T024): v2 tools appear as their pages ship.
 */
export function sendTargets(lang: Lang, from: ToolId, url: string) {
  return getTool(from)
    .sendTo.filter((id) => PUBLISHED_TOOLS.includes(id))
    .map((id) => ({
      id,
      label: text(lang, `ui.tool.${id}.name`),
      href: toolHref(lang, id, toolInput(id, url)),
    }));
}
