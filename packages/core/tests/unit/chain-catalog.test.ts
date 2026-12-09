/**
 * 001 FR-037a, research R23: the v2 tools that follow a chain hand the catalog they receive to the
 * chain probe, so they follow cloaked links exactly as Redirect Inspector does.
 */
import { describe, expect, it } from 'vitest';
import type { FetchChain, LookupReputation, RuleCatalog, ToolContext } from '../../src/index.ts';
import { toolError } from '../../src/index.ts';
import { headersTool, metadataTool, reputationTool, securityTool } from '../../src/tools/index.ts';

const catalog = {
  version: '9.9.0',
  exact: {},
  prefixes: [],
  wrappers: {},
  domains: {},
  abuseTlds: [],
  cloaked: [],
} as unknown as RuleCatalog;

function recordingChain(): FetchChain & { opts: Array<Parameters<FetchChain>[1]> } {
  const opts: Array<Parameters<FetchChain>[1]> = [];
  const fn: FetchChain = async (_url, o) => {
    opts.push(o);
    return { ok: false, error: toolError('url.invalid') };
  };
  return Object.assign(fn, { opts });
}

const lookupReputation: LookupReputation = () => ({ sources: [], results: [] }) as never;

describe('v2 chain probe receives the catalog', () => {
  const tools: Array<[string, (ctx: ToolContext) => Promise<unknown>]> = [
    ['headers', (ctx) => Promise.resolve(headersTool.run({ url: 'https://a.example/' }, ctx))],
    ['metadata', (ctx) => Promise.resolve(metadataTool.run({ url: 'https://a.example/' }, ctx))],
    ['security', (ctx) => Promise.resolve(securityTool.run({ url: 'https://a.example/' }, ctx))],
    [
      'reputation',
      (ctx) => Promise.resolve(reputationTool.run({ url: 'https://a.example/' }, ctx)),
    ],
  ];

  it.each(tools)('%s passes ctx.catalog to fetchChain', async (_name, run) => {
    const fetchChain = recordingChain();
    await run({
      catalog,
      fetchChain,
      parseHtml: (() => {
        throw new Error('not reached');
      }) as never,
      probeTls: (() => {
        throw new Error('not reached');
      }) as never,
      queryDns: (() => {
        throw new Error('not reached');
      }) as never,
      lookupReputation,
    });
    expect(fetchChain.opts).toHaveLength(1);
    expect(fetchChain.opts[0]?.catalog).toBe(catalog);
  });
});
