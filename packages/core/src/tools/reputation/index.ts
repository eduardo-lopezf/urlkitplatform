/**
 * URL Reputation tool (010/T020, T029; research R5–R6). It follows the chain with Redirect
 * Inspector's rules, then asks the active sources about every hop it reached. It never looks up a
 * destination the SSRF protection blocked, and it never computes a verdict (FR-004).
 */
import type { Schema, ToolDefinition } from '../../registry.ts';
import { toolError } from '../../types.ts';
import { parseUrl } from '../../url/parse.ts';
import { decodeFragment, encodeFragment, isRecord } from '../share.ts';
import { checkReputation } from './check.ts';
import { reputationKeys } from './keys.ts';
import type { RuleCatalog } from '../clean/catalog.ts';
import type { RedirectChain } from '../inspect/types.ts';
import type { LookupReputation, ReputationCheck, ReputationKeys } from './types.ts';

export { checkReputation, type CheckInput } from './check.ts';
export { listEntryKey, reputationKeys, MAX_ENTRY_LENGTH, type ListEntry } from './keys.ts';

const input: Schema<{ url: string }> = {
  safeParse: (data) =>
    isRecord(data) && typeof data.url === 'string'
      ? { success: true, data: { url: data.url } }
      : { success: false },
};

const output: Schema<ReputationCheck> = {
  safeParse: (data) =>
    isRecord(data) && Array.isArray(data.hops) && isRecord(data.scope)
      ? { success: true, data: data as unknown as ReputationCheck }
      : { success: false },
};

/**
 * The reputation of a chain already followed: shared by URL Reputation and Security Analysis, which
 * looks up the chain it already has without a second fetch (research R7).
 */
export function reputationOfChain(
  input: string,
  chain: RedirectChain,
  lookupReputation: LookupReputation,
  catalog: RuleCatalog,
): ReputationCheck | 'disabled' {
  const reached: Array<{ url: string; keys: ReputationKeys }> = [];
  for (const hop of chain.hops) {
    // A destination the SSRF protection refused is never looked up (US2-3). One that no longer
    // resolves is: nothing is connected to, the lookup is local, and taken-down phishing pages
    // are exactly the ones that stop resolving.
    const code = hop.error?.code;
    if (code?.startsWith('inspect.blocked') && code !== 'inspect.blocked.unresolvable') continue;
    const keys = reputationKeys(hop.url);
    if (keys.ok) reached.push({ url: hop.url, keys: keys.value });
  }
  // 017 FR-022, research R7: where a form submitted on load would go is looked up too. It was never
  // reached, but the lookup is local and that address is where the person would land.
  const last = chain.hops.at(-1);
  if (chain.stopReason === 'form-submit' && last?.location) {
    const keys = reputationKeys(last.location);
    if (keys.ok) reached.push({ url: last.location, keys: keys.value });
  }
  const found = lookupReputation(reached.map((h) => h.keys));
  if ('kind' in found) return 'disabled';
  const stop = chain.hops.at(-1)?.error;
  return checkReputation({
    input,
    hops: reached.map((h) => h.url),
    chain:
      chain.stopReason === 'final'
        ? { state: 'complete', stopReason: 'final' }
        : { state: 'incomplete', stopReason: chain.stopReason, ...(stop ? { reason: stop } : {}) },
    lookup: found,
    catalog,
  });
}

export const reputationTool: ToolDefinition<{ url: string }, ReputationCheck> = {
  id: 'reputation',
  version: '1.0.0',
  runsOn: 'server',
  input,
  output,
  async run({ url }, ctx) {
    const { catalog, fetchChain, lookupReputation } = ctx;
    if (!catalog) throw new Error('reputation needs the rules catalog (ctx.catalog)');
    if (!fetchChain || !lookupReputation)
      throw new Error('reputation needs fetchChain and lookupReputation');

    const parsed = parseUrl(url);
    if (!parsed.ok) return parsed;
    if (parsed.value.scheme !== 'http' && parsed.value.scheme !== 'https')
      return { ok: false, error: toolError('url.unsupported-scheme', 'scheme') };
    // Nothing is followed when no source is active: there would be nothing to look up.
    if ('kind' in lookupReputation([]))
      return { ok: false, error: toolError('reputation.disabled') };

    const observed = await fetchChain(url, { body: 'none', catalog });
    if (!observed.ok) return observed;
    const found = reputationOfChain(url, observed.value.chain, lookupReputation, catalog);
    if (found === 'disabled') return { ok: false, error: toolError('reputation.disabled') };
    return { ok: true, value: found };
  },
  sendTo: ['inspect', 'security', 'explain', 'headers'],
  share: {
    encode: ({ url }) => encodeFragment([['u', url]]),
    decode(fragment) {
      const url = decodeFragment(fragment).get('u');
      return url ? { url } : null;
    },
  },
};
