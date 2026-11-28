/**
 * Refresh of the reputation sources (010/T022, research R2, R3, R8 and R9;
 * contracts/sources-catalog.md «Modos de fallo»). Each source has its own timer, independent of
 * the requests: neither when a list is downloaded nor what is downloaded depends on what anyone
 * checks (FR-025). A lookup is synchronous, never fetches and never waits for a download.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { LookupReputation, ReputationObservation, ReputationSource } from '@urlkit/core';
import type { SafeFetch } from '../../inspect/safe-fetch.ts';
import type { Logger } from '../../privacy/logger.ts';
import { buildSnapshot, lookupSnapshot, type Snapshot } from './snapshot.ts';

export const DOWNLOAD_TIMEOUT_MS = 60_000;
export const MAX_FILE_BYTES = 64 * 1024 * 1024;
/** Each timer fires at refreshMinutes ± 20 %, so processes never download in step. */
const JITTER = 0.2;

export type FileFetchResult =
  | { kind: 'ok'; body: string; lastModified: string | null; etag: string | null }
  | { kind: 'not-modified' }
  | { kind: 'failed'; reason: 'blocked' | 'status' | 'too-large' | 'timeout' | 'network' };

export type FetchFile = (url: string, etag: string | null) => Promise<FileFetchResult>;

const header = (h: Record<string, string | string[] | undefined>, name: string) => {
  const v = h[name];
  return (Array.isArray(v) ? v[0] : v) ?? null;
};

/** Downloads a list through `safeFetch`: the same SSRF protection as every outbound request. */
export function createFileFetcher(
  safeFetch: SafeFetch,
  { timeoutMs = DOWNLOAD_TIMEOUT_MS, maxBytes = MAX_FILE_BYTES } = {},
): FetchFile {
  return async (url, etag) => {
    if (!url.startsWith('https://')) return { kind: 'failed', reason: 'blocked' };
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const res = await safeFetch(url, signal, etag ? { 'if-none-match': etag } : undefined);
      if (res.kind === 'blocked') return { kind: 'failed', reason: 'blocked' };
      if (res.status === 304) {
        res.body?.destroy?.();
        return { kind: 'not-modified' };
      }
      if (res.status !== 200 || !res.body) {
        res.body?.destroy?.();
        return { kind: 'failed', reason: 'status' };
      }
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.byteLength;
        if (size > maxBytes) {
          res.body.destroy?.();
          return { kind: 'failed', reason: 'too-large' };
        }
        chunks.push(chunk);
      }
      return {
        kind: 'ok',
        body: Buffer.concat(chunks).toString('utf8'),
        lastModified: header(res.headers, 'last-modified'),
        etag: header(res.headers, 'etag'),
      };
    } catch {
      return { kind: 'failed', reason: signal.aborted ? 'timeout' : 'network' };
    }
  };
}

/**
 * `REPUTATION_SNAPSHOT_DIR` (research R8, outside production only): each file is read from the
 * directory by the last segment of its URL, and its modification time stands for `Last-Modified`.
 */
export function createDirFileReader(dir: string): FetchFile {
  return async (url) => {
    const name = new URL(url).pathname.split('/').pop() ?? '';
    try {
      const path = join(dir, name);
      const [body, info] = await Promise.all([readFile(path, 'utf8'), stat(path)]);
      return { kind: 'ok', body, lastModified: info.mtime.toUTCString(), etag: null };
    } catch {
      return { kind: 'failed', reason: 'network' };
    }
  };
}

export interface ReputationAdapter {
  lookup: LookupReputation;
  /** Refreshes one source, or all of them, now (start-up and tests). */
  refresh(sourceId?: string): Promise<void>;
  start(): void;
  stop(): void;
}

export function createReputationAdapter({
  sources,
  fetchFile,
  logger,
  now = Date.now,
  random = Math.random,
}: {
  sources: ReputationSource[];
  fetchFile: FetchFile;
  logger: Logger;
  now?: () => number;
  random?: () => number;
}): ReputationAdapter {
  const snapshots = new Map<string, Snapshot>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let running = false;

  async function refreshOne(source: ReputationSource): Promise<void> {
    const started = now();
    const previous = snapshots.get(source.id);
    const log = (level: 'info' | 'warn', outcome: string, extra: Record<string, unknown> = {}) =>
      logger[level]('reputation.refresh', {
        source: source.id,
        outcome,
        durationMs: now() - started,
        ...extra,
      });

    const fetched = await Promise.all(
      source.files.map((f, i) => fetchFile(f.url, previous?.etags[i] ?? null)),
    );
    const failed = fetched.find((r) => r.kind === 'failed');
    if (failed?.kind === 'failed') return log('warn', 'failed', { code: failed.reason });
    if (fetched.every((r) => r.kind === 'not-modified')) return log('info', 'not-modified');
    // Some files changed and some did not: the unchanged ones are read again, without ETag.
    const files = await Promise.all(
      fetched.map((r, i) =>
        r.kind === 'not-modified' ? fetchFile(source.files[i]?.url ?? '', null) : r,
      ),
    );
    const bodies: Array<Extract<FileFetchResult, { kind: 'ok' }>> = [];
    for (const r of files) {
      if (r.kind !== 'ok')
        return log('warn', 'failed', { code: r.kind === 'failed' ? r.reason : 'status' });
      bodies.push(r);
    }
    const dates = bodies.map((b) => (b.lastModified ? Date.parse(b.lastModified) : Number.NaN));
    // Without a reliable date of its data a source is never shown as current (decision of 2026-11-27).
    if (dates.some((d) => Number.isNaN(d)))
      return log('warn', 'rejected', { code: 'no-last-modified' });

    const built = buildSnapshot(
      source,
      bodies.map((b, i) => ({
        format: source.files[i]?.format ?? 'url-lines',
        body: b.body,
        etag: b.etag,
      })),
      { dataAsOf: new Date(Math.min(...dates)).toISOString() },
      previous,
    );
    if (!built.ok) return log('warn', 'rejected', { code: built.reason });
    snapshots.set(source.id, built.snapshot);
    log('info', 'loaded', { entries: built.snapshot.entries });
  }

  function schedule(source: ReputationSource): void {
    if (!running) return;
    const delay = source.refreshMinutes * 60_000 * (1 - JITTER + 2 * JITTER * random());
    const timer = setTimeout(() => {
      void refreshOne(source)
        .catch(() => logger.warn('reputation.refresh', { source: source.id, outcome: 'failed' }))
        .finally(() => schedule(source));
    }, delay);
    timer.unref?.();
    timers.set(source.id, timer);
  }

  const lookup: LookupReputation = (keys) => {
    if (sources.length === 0) return { kind: 'disabled' };
    return {
      observedAt: new Date(now()).toISOString(),
      sources: sources.map((source): ReputationObservation => {
        const snap = snapshots.get(source.id);
        return snap
          ? {
              source,
              state: 'loaded',
              dataAsOf: snap.dataAsOf,
              version: snap.version,
              targets: keys.map((k) => lookupSnapshot(snap, k)),
            }
          : { source, state: 'not-loaded' };
      }),
    };
  };

  return {
    lookup,
    async refresh(sourceId) {
      await Promise.all(
        sources.filter((s) => sourceId === undefined || s.id === sourceId).map(refreshOne),
      );
    },
    start() {
      if (running) return;
      running = true;
      for (const source of sources) {
        void refreshOne(source)
          .catch(() => logger.warn('reputation.refresh', { source: source.id, outcome: 'failed' }))
          .finally(() => schedule(source));
      }
    },
    stop() {
      running = false;
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
  };
}
