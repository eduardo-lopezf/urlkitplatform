/**
 * Snapshot of one reputation source (010/T021, research R2 and R9): the keys of its lists as
 * 8-byte SHA-256 digests in sorted `BigUint64Array`s, looked up by binary search. Every line is read
 * with the core's `listEntryKey`, so a list and a check always compute the same key (research R5).
 * The snapshot keeps keys and categories only: no other field of a source reaches memory.
 */
import { createHash } from 'node:crypto';
import {
  listEntryKey,
  type ReputationCategory,
  type ReputationFormat,
  type ReputationHit,
  type ReputationKeys,
  type ReputationSource,
  type TargetLookup,
} from '@urlkit/core';

export interface Snapshot {
  sourceId: string;
  urls: BigUint64Array;
  /** Index into `labels` of each entry of `urls`, in the same order. */
  urlLabels: Uint16Array;
  domains: BigUint64Array;
  domainLabels: Uint16Array;
  labels: ReputationHit[];
  entries: number;
  dataAsOf: string;
  version: string;
  /** `ETag` of each file, in the order of the source's files, for the next conditional download. */
  etags: Array<string | null>;
}

export type BuildResult =
  | { ok: true; snapshot: Snapshot; invalid: number }
  | { ok: false; reason: 'empty' | 'shrunk' | 'unparseable' };

/** A snapshot with fewer than this share of the previous one's entries is a broken download. */
const MIN_SHARE_OF_PREVIOUS = 0.1;
const MAX_INVALID_SHARE = 0.5;

const digest = (key: string): bigint =>
  createHash('sha256').update(key).digest().readBigUInt64BE(0);

interface Entry {
  kind: 'url' | 'domain';
  key: string;
  category: ReputationCategory;
  originalCategory: string;
}

export function buildSnapshot(
  source: ReputationSource,
  files: Array<{ format: ReputationFormat; body: string; etag?: string | null }>,
  meta: { dataAsOf: string; etag?: string | null },
  previous?: { entries: number },
): BuildResult {
  const entries: Entry[] = [];
  let invalid = 0;
  const fallback = {
    category: source.categoryMap['*'] ?? 'other',
    originalCategory: '*',
  };

  for (const file of files) {
    if (file.format === 'tweetfeed-json') {
      let items: unknown;
      try {
        items = JSON.parse(file.body);
      } catch {
        return { ok: false, reason: 'unparseable' };
      }
      if (!Array.isArray(items)) return { ok: false, reason: 'unparseable' };
      for (const item of items as Array<Record<string, unknown>>) {
        // Only `type` and `value` and `tags` are read; `external` (abuse.ch, not CC0) never is.
        if (item?.type !== 'url' || typeof item.value !== 'string') continue;
        const entry = listEntryKey(item.value, 'url-lines');
        if (entry === null) continue;
        if (entry.kind === 'invalid') {
          invalid++;
          continue;
        }
        entries.push({ ...entry, ...(tagCategory(source, item.tags) ?? fallback) });
      }
      continue;
    }
    for (const line of file.body.split('\n')) {
      const entry = listEntryKey(line, file.format);
      if (entry === null) continue;
      if (entry.kind === 'invalid') {
        invalid++;
        continue;
      }
      entries.push({ ...entry, ...fallback });
    }
  }

  if (invalid > MAX_INVALID_SHARE * (invalid + entries.length))
    return { ok: false, reason: 'unparseable' };
  if (entries.length === 0) return { ok: false, reason: 'empty' };

  const labels: ReputationHit[] = [];
  const labelIndex = new Map<string, number>();
  const labelOf = (e: Entry) => {
    const k = `${e.category}\u0000${e.originalCategory}`;
    let i = labelIndex.get(k);
    if (i === undefined) {
      i = labels.push({ category: e.category, originalCategory: e.originalCategory }) - 1;
      labelIndex.set(k, i);
    }
    return i;
  };
  const urls = table(
    entries.filter((e) => e.kind === 'url'),
    labelOf,
  );
  const domains = table(
    entries.filter((e) => e.kind === 'domain'),
    labelOf,
  );
  const count = urls.keys.length + domains.keys.length;
  if (previous && count < MIN_SHARE_OF_PREVIOUS * previous.entries)
    return { ok: false, reason: 'shrunk' };

  const hash = createHash('sha256');
  for (const f of files) hash.update(f.body).update('\0');
  return {
    ok: true,
    invalid,
    snapshot: {
      sourceId: source.id,
      urls: urls.keys,
      urlLabels: urls.labels,
      domains: domains.keys,
      domainLabels: domains.labels,
      labels,
      entries: count,
      dataAsOf: meta.dataAsOf,
      version: `${meta.dataAsOf}/${hash.digest('hex').slice(0, 12)}`,
      etags: files.map((f) => f.etag ?? meta.etag ?? null),
    },
  };
}

/** The first tag of a `tweetfeed-json` entry that the source translates. */
function tagCategory(source: ReputationSource, tags: unknown) {
  if (!Array.isArray(tags)) return null;
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const name = tag.replace(/^#/, '').toLowerCase();
    const category = name === '*' ? undefined : source.categoryMap[name];
    if (category) return { category, originalCategory: name };
  }
  return null;
}

/** Sorted digests, deduplicated keeping each key's first appearance. */
function table(entries: Entry[], labelOf: (e: Entry) => number) {
  const rows = entries.map((e, order) => ({ d: digest(e.key), order, label: labelOf(e) }));
  rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.order - b.order));
  const unique = rows.filter((r, i) => i === 0 || rows[i - 1]?.d !== r.d);
  return {
    keys: BigUint64Array.from(unique.map((r) => r.d)),
    labels: Uint16Array.from(unique.map((r) => r.label)),
  };
}

function find(keys: BigUint64Array, d: bigint): number {
  let lo = 0;
  let hi = keys.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = keys[mid] as bigint;
    if (v === d) return mid;
    if (v < d) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/** What the snapshot holds for one target, uninterpreted: the core decides what it means. */
export function lookupSnapshot(snap: Snapshot, keys: ReputationKeys): TargetLookup {
  const u = find(snap.urls, digest(keys.url));
  let domain: TargetLookup['domain'] = null;
  for (const name of keys.domains) {
    const i = find(snap.domains, digest(name));
    if (i >= 0) {
      domain = { ...(snap.labels[snap.domainLabels[i] ?? 0] as ReputationHit), domain: name };
      break;
    }
  }
  return {
    url: u >= 0 ? { ...(snap.labels[snap.urlLabels[u] ?? 0] as ReputationHit) } : null,
    domain,
  };
}
