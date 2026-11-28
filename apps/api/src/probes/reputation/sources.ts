/**
 * The active reputation sources (010/T022, research R8). They come from the catalog, filtered by
 * `REPUTATION_SOURCES`; with `REPUTATION_SNAPSHOT_DIR` (outside production only) they come from that
 * directory's own `sources.json`, with the catalog's schema, and are read from disk.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuleCatalog, ReputationSource } from '@urlkit/core';

export type SourcesConfig =
  { ok: true; sources: ReputationSource[]; dir: string | null } | { ok: false; reason: string };

export function activeSources(
  env: { REPUTATION_SOURCES?: string; REPUTATION_SNAPSHOT_DIR?: string; NODE_ENV?: string },
  catalog: RuleCatalog,
): SourcesConfig {
  const dir = env.REPUTATION_SNAPSHOT_DIR?.trim() || null;
  if (dir && env.NODE_ENV === 'production')
    return { ok: false, reason: 'REPUTATION_SNAPSHOT_DIR is not allowed in production' };

  let available: ReputationSource[] = catalog.reputation?.sources ?? [];
  if (dir) {
    try {
      available = (
        JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8')) as {
          sources: ReputationSource[];
        }
      ).sources;
    } catch {
      return { ok: false, reason: 'REPUTATION_SNAPSHOT_DIR has no readable sources.json' };
    }
  }

  const ids = (env.REPUTATION_SOURCES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const sources: ReputationSource[] = [];
  for (const id of ids) {
    const source = available.find((s) => s.id === id);
    // An unknown id must never turn into «not listed»: the process does not start (research R8).
    if (!source) return { ok: false, reason: `REPUTATION_SOURCES names an unknown source: ${id}` };
    if (!sources.includes(source)) sources.push(source);
  }
  return { ok: true, sources, dir };
}
