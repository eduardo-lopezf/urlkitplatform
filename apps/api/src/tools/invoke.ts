/**
 * Step 4 of every tool route, and the analysis of each batch item (005, research R3): the context
 * each tool of the core receives is built here and nowhere else, so a batch item and its endpoint
 * can never diverge. This is wiring, not product logic: the tools themselves live in the core.
 */
import {
  checkTool,
  cleanTool,
  diffTool,
  dnsTool,
  explainTool,
  headersTool,
  inspectTool,
  metadataTool,
  parseTool,
  reputationTool,
  securityTool,
  tlsTool,
  type StorableToolId,
  type ToolId,
} from '@urlkit/core';
import { parseHtml } from '@urlkit/core/html';
import type { AppDeps } from '../app.ts';
import type { QuotaBucket } from '../quota/types.ts';

/** What a tool needs from the process that runs it: the catalog and the network adapters. */
export type ToolDeps = Pick<
  AppDeps,
  | 'catalog'
  | 'inspectFetcher'
  | 'chainFetcher'
  | 'tlsProber'
  | 'dnsQuerier'
  | 'securityAdapters'
  | 'reputation'
>;

type In<T extends { run: (input: never, ctx: never) => unknown }> = Parameters<T['run']>[0];

const TOOLS = {
  clean: (input: In<typeof cleanTool>, d: ToolDeps) => cleanTool.run(input, { catalog: d.catalog }),
  parse: (input: In<typeof parseTool>, _d: ToolDeps) => parseTool.run(input, {}),
  diff: (input: In<typeof diffTool>, d: ToolDeps) => diffTool.run(input, { catalog: d.catalog }),
  explain: (input: In<typeof explainTool>, d: ToolDeps) =>
    explainTool.run(input, { catalog: d.catalog }),
  inspect: (input: In<typeof inspectTool>, d: ToolDeps) =>
    inspectTool.run(input, { fetchHop: d.inspectFetcher(), catalog: d.catalog }),
  headers: (input: In<typeof headersTool>, d: ToolDeps) =>
    headersTool.run(input, { fetchChain: d.chainFetcher(), catalog: d.catalog }),
  metadata: (input: In<typeof metadataTool>, d: ToolDeps) =>
    metadataTool.run(input, { fetchChain: d.chainFetcher(), parseHtml, catalog: d.catalog }),
  tls: (input: In<typeof tlsTool>, d: ToolDeps) =>
    tlsTool.run(input, { probeTls: d.tlsProber(), catalog: d.catalog }),
  dns: (input: In<typeof dnsTool>, d: ToolDeps) => dnsTool.run(input, { queryDns: d.dnsQuerier() }),
  security: (input: In<typeof securityTool>, d: ToolDeps) =>
    securityTool.run(input, { ...d.securityAdapters(), catalog: d.catalog }),
  reputation: (input: In<typeof reputationTool>, d: ToolDeps) =>
    reputationTool.run(input, {
      fetchChain: d.chainFetcher(),
      lookupReputation: d.reputation.lookup,
      catalog: d.catalog,
    }),
  // 011: phase 1 needs only the catalog; only phase 2 (follow) gets the chain and the lists, so a
  // phase-1 request can never reach the network.
  check: (input: In<typeof checkTool>, d: ToolDeps) =>
    checkTool.run(
      input,
      input.follow === true
        ? {
            fetchChain: d.chainFetcher(),
            lookupReputation: d.reputation.lookup,
            catalog: d.catalog,
          }
        : { catalog: d.catalog },
    ),
} satisfies Record<ToolId, (input: never, deps: ToolDeps) => unknown>;

type Tools = typeof TOOLS;

/** Runs a tool of the core with the context its route has always given it. */
export async function invokeTool<T extends ToolId>(
  tool: T,
  input: Parameters<Tools[T]>[0],
  deps: ToolDeps,
): Promise<Awaited<ReturnType<Tools[T]>>> {
  const run = TOOLS[tool] as (input: unknown, deps: ToolDeps) => ReturnType<Tools[T]>;
  return await run(input, deps);
}

const BUCKETS: Record<StorableToolId, QuotaBucket> = {
  clean: 'local',
  parse: 'local',
  diff: 'local',
  explain: 'local',
  inspect: 'inspect',
  headers: 'headers',
  metadata: 'metadata',
  tls: 'tls',
  dns: 'dns',
  security: 'security',
  reputation: 'reputation',
};

/** The quota bucket each tool's route charges, also used to count batch items (research R8). */
export function bucketOf(tool: StorableToolId): QuotaBucket {
  return BUCKETS[tool];
}
