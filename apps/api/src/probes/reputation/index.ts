/**
 * URL Reputation adapter from the environment (010/T023, research R8): the active sources and how
 * their files are read. A configuration error stops the process; it never becomes «not listed».
 */
import type { RuleCatalog } from '@urlkit/core';
import type { SafeFetch } from '../../inspect/safe-fetch.ts';
import type { Logger } from '../../privacy/logger.ts';
import {
  createDirFileReader,
  createFileFetcher,
  createReputationAdapter,
  type ReputationAdapter,
} from './refresh.ts';
import { activeSources } from './sources.ts';

export type { ReputationAdapter } from './refresh.ts';

export function reputationFromEnv(
  env: { REPUTATION_SOURCES?: string; REPUTATION_SNAPSHOT_DIR?: string; NODE_ENV?: string },
  { catalog, safeFetch, logger }: { catalog: RuleCatalog; safeFetch: SafeFetch; logger: Logger },
): { ok: true; adapter: ReputationAdapter } | { ok: false; reason: string } {
  const config = activeSources(env, catalog);
  if (!config.ok) return config;
  return {
    ok: true,
    adapter: createReputationAdapter({
      sources: config.sources,
      fetchFile: config.dir ? createDirFileReader(config.dir) : createFileFetcher(safeFetch),
      logger,
    }),
  };
}
