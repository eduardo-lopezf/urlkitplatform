/**
 * Smart Check (011): what a link received by a message says, in plain language, with a level that
 * never means «safe» (FR-036). Phase 1 runs without network in the browser; phase 2 (`follow`)
 * follows the link from the server with the injected adapters (research R4).
 */
import type { Schema, ToolDefinition } from '../../registry.ts';
import type { Result } from '../../types.ts';
import { toolError } from '../../types.ts';
import { parseUrl } from '../../url/parse.ts';
import { decodeFragment, encodeFragment, isRecord } from '../share.ts';
import { checkFull } from './full.ts';
import { checkLocal } from './local.ts';
import { fullResult, localResult } from './result.ts';
import type { CheckInput, SmartCheck } from './types.ts';

const schemaIn: Schema<CheckInput> = {
  safeParse: (data) =>
    isRecord(data) &&
    typeof data.url === 'string' &&
    (data.follow === undefined || typeof data.follow === 'boolean')
      ? {
          success: true,
          data: { url: data.url, ...(data.follow === undefined ? {} : { follow: data.follow }) },
        }
      : { success: false },
};

const schemaOut: Schema<SmartCheck> = {
  safeParse: (data) =>
    isRecord(data) && typeof data.level === 'string' && Array.isArray(data.items)
      ? { success: true, data: data as unknown as SmartCheck }
      : { success: false },
};

/** Phase 2: the link exactly as received is followed (FR-053), never a cleaned version. */
async function followed(
  url: string,
  ctx: Parameters<ToolDefinition<CheckInput, SmartCheck>['run']>[1],
): Promise<Result<SmartCheck>> {
  const { catalog, fetchChain, lookupReputation } = ctx;
  if (!catalog) throw new Error('check needs the rules catalog in its context');
  if (!fetchChain) throw new Error('check needs fetchChain to follow a link');
  const parsed = parseUrl(url);
  if (!parsed.ok) return parsed;
  if (parsed.value.scheme !== 'http' && parsed.value.scheme !== 'https')
    return { ok: false, error: toolError('url.unsupported-scheme', 'scheme') };
  const local = checkLocal(url, catalog);
  if (!local.ok) return local;
  const observed = await fetchChain(url, { body: 'none', catalog });
  if (!observed.ok) return observed;
  const full = checkFull(url, local.value, observed.value, lookupReputation, catalog);
  return { ok: true, value: fullResult(url, local.value, full, catalog.version) };
}

export const checkTool: ToolDefinition<CheckInput, SmartCheck> = {
  id: 'check',
  version: '1.1.0',
  runsOn: 'client',
  input: schemaIn,
  output: schemaOut,
  run({ url, follow }, ctx) {
    const { catalog } = ctx;
    if (!catalog) throw new Error('check needs the rules catalog in its context');
    if (follow !== true) {
      const local = checkLocal(url, catalog);
      if (!local.ok) return local;
      return { ok: true, value: localResult(url, local.value, catalog.version) };
    }
    return followed(url, ctx);
  },
  sendTo: ['clean', 'explain', 'inspect', 'reputation', 'security', 'diff'],
  share: {
    // Only the link: phase 2 is always an explicit action (FR-020), never part of a shared link.
    encode: ({ url }) => encodeFragment([['u', url]]),
    decode(fragment) {
      const url = decodeFragment(fragment).get('u');
      return url ? { url } : null;
    },
  },
};
