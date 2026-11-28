/**
 * Refresh of the reputation sources (010/T015; research R3, R8, R9; contracts/sources-catalog.md
 * «Modos de fallo»). Downloads keep the last good snapshot, need `Last-Modified`, are conditional,
 * go through safeFetch, and never depend on lookups.
 */
import { readFileSync } from 'node:fs';
import { reputationKeys, type ReputationKeys, type ReputationSource } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSafeFetch, type Transport } from '../../src/inspect/safe-fetch.ts';
import type { Logger } from '../../src/privacy/logger.ts';
import {
  createDirFileReader,
  createFileFetcher,
  createReputationAdapter,
  type FetchFile,
  type FileFetchResult,
} from '../../src/probes/reputation/refresh.ts';
import { activeSources } from '../../src/probes/reputation/sources.ts';

const DIR = new URL('../fixtures/reputation/', import.meta.url).pathname;
const FIXTURES = (
  JSON.parse(readFileSync(`${DIR}sources.json`, 'utf8')) as { sources: ReputationSource[] }
).sources;
const src = (id: string) => FIXTURES.find((s) => s.id === id) as ReputationSource;
const body = (id: string) =>
  readFileSync(`${DIR}${src(id).files[0]?.url.split('/').pop() ?? ''}`, 'utf8');
const keys = (url: string): ReputationKeys => {
  const k = reputationKeys(url);
  if (!k.ok) throw new Error(url);
  return k.value;
};
const LISTED = keys('https://phish.example.com/login?session=1');
const LM = 'Fri, 27 Nov 2026 10:00:00 GMT';

function logger() {
  const lines: Array<{ event: string; fields: Record<string, unknown> }> = [];
  const push = (event: string, fields: Record<string, unknown> = {}) =>
    lines.push({ event, fields });
  return { lines, logger: { info: push, warn: push, error: push } satisfies Logger };
}

function scripted(responses: FileFetchResult[]) {
  const calls: Array<{ url: string; etag: string | null }> = [];
  const fetchFile: FetchFile = async (url, etag) => {
    calls.push({ url, etag });
    return responses.shift() ?? { kind: 'failed', reason: 'network' };
  };
  return { calls, fetchFile };
}

const ok = (
  id: string,
  extra: Partial<Extract<FileFetchResult, { kind: 'ok' }>> = {},
): FileFetchResult => ({
  kind: 'ok',
  body: body(id),
  lastModified: LM,
  etag: '"v1"',
  ...extra,
});

const state = (adapter: ReturnType<typeof createReputationAdapter>, k = LISTED) => {
  const r = adapter.lookup([k]);
  if ('kind' in r) throw new Error('disabled');
  return r.sources[0];
};

afterEach(() => vi.useRealTimers());

describe('createReputationAdapter', () => {
  it('loads a source and dates its data with Last-Modified', async () => {
    const { logger: log, lines } = logger();
    const { fetchFile } = scripted([ok('fixture-urls')]);
    const adapter = createReputationAdapter({
      sources: [src('fixture-urls')],
      fetchFile,
      logger: log,
    });
    expect(state(adapter)).toMatchObject({ state: 'not-loaded' });
    await adapter.refresh();
    expect(state(adapter)).toMatchObject({
      state: 'loaded',
      dataAsOf: '2026-11-27T10:00:00.000Z',
      targets: [{ url: { category: 'phishing' } }],
    });
    expect(lines.at(-1)).toMatchObject({
      event: 'reputation.refresh',
      fields: { source: 'fixture-urls', outcome: 'loaded', entries: 4 },
    });
  });

  it('keeps the last good snapshot after a failure, a rejection or a 200 without Last-Modified', async () => {
    const { logger: log, lines } = logger();
    const { fetchFile } = scripted([
      ok('fixture-urls'),
      { kind: 'failed', reason: 'timeout' },
      { kind: 'failed', reason: 'too-large' },
      ok('fixture-urls', { body: body('fixture-broken') }),
      ok('fixture-urls', { body: '# nothing\n' }),
      ok('fixture-urls', { lastModified: null }),
    ]);
    const adapter = createReputationAdapter({
      sources: [src('fixture-urls')],
      fetchFile,
      logger: log,
    });
    await adapter.refresh();
    for (let i = 0; i < 5; i++) {
      await adapter.refresh();
      expect(state(adapter)).toMatchObject({
        state: 'loaded',
        targets: [{ url: { category: 'phishing' } }],
      });
    }
    expect(lines.slice(1).map((l) => [l.fields.outcome, l.fields.code])).toEqual([
      ['failed', 'timeout'],
      ['failed', 'too-large'],
      ['rejected', 'unparseable'],
      ['rejected', 'empty'],
      ['rejected', 'no-last-modified'],
    ]);
    // No log line carries a URL or a key: only the source id, the outcome, counts and durations.
    expect(JSON.stringify(lines)).not.toMatch(/example\.(com|net|org)/);
  });

  it('never loads a source whose first download has no Last-Modified', async () => {
    const { fetchFile } = scripted([ok('fixture-urls', { lastModified: null })]);
    const adapter = createReputationAdapter({
      sources: [src('fixture-urls')],
      fetchFile,
      logger: logger().logger,
    });
    await adapter.refresh();
    expect(state(adapter)).toMatchObject({ state: 'not-loaded' });
  });

  it('sends the previous ETag and keeps the snapshot and its date on a 304', async () => {
    const { fetchFile, calls } = scripted([ok('fixture-urls'), { kind: 'not-modified' }]);
    const adapter = createReputationAdapter({
      sources: [src('fixture-urls')],
      fetchFile,
      logger: logger().logger,
    });
    await adapter.refresh();
    await adapter.refresh();
    expect(calls.map((c) => c.etag)).toEqual([null, '"v1"']);
    expect(state(adapter)).toMatchObject({ state: 'loaded', dataAsOf: '2026-11-27T10:00:00.000Z' });
  });

  it('refreshes on its own timer, at refreshMinutes ± 20 %, never because of a lookup', async () => {
    vi.useFakeTimers();
    const { fetchFile, calls } = scripted(Array.from({ length: 10 }, () => ok('fixture-urls')));
    const adapter = createReputationAdapter({
      sources: [src('fixture-urls')], // refreshMinutes: 15
      fetchFile,
      logger: logger().logger,
      random: () => 0, // the earliest jitter: 12 minutes
    });
    adapter.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    for (let i = 0; i < 500; i++) adapter.lookup([LISTED]);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(2);
    adapter.stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(calls).toHaveLength(2);
  });

  it('is disabled without sources, and answers synchronously otherwise', () => {
    const none = createReputationAdapter({
      sources: [],
      fetchFile: scripted([]).fetchFile,
      logger: logger().logger,
    });
    expect(none.lookup([LISTED])).toEqual({ kind: 'disabled' });
    const some = createReputationAdapter({
      sources: [src('fixture-urls')],
      fetchFile: scripted([]).fetchFile,
      logger: logger().logger,
    });
    expect(some.lookup([LISTED])).not.toBeInstanceOf(Promise);
  });
});

describe('createFileFetcher (through safeFetch)', () => {
  const transport = (
    status: number,
    headers: Record<string, string>,
    text = '',
  ): { t: Transport; seen: Array<Record<string, string> | undefined> } => {
    const seen: Array<Record<string, string> | undefined> = [];
    const t: Transport = async (req) => {
      seen.push(req.headers);
      return {
        status,
        headers,
        rawHeaders: Object.entries(headers),
        body: (async function* () {
          yield new TextEncoder().encode(text);
        })(),
      };
    };
    return { t, seen };
  };

  it('blocks a source host that resolves to a private address', async () => {
    const { t, seen } = transport(200, {});
    const fetchFile = createFileFetcher(
      createSafeFetch({ resolve: async () => ['10.0.0.1'], transport: t }),
    );
    expect(await fetchFile('https://lists.example.com/l.txt', null)).toEqual({
      kind: 'failed',
      reason: 'blocked',
    });
    expect(seen).toHaveLength(0);
  });

  it('sends If-None-Match, reads Last-Modified and ETag, and maps 304', async () => {
    const pub = async () => ['93.184.215.14'];
    const a = transport(200, { 'last-modified': LM, etag: '"v2"' }, 'https://a.example.com/\n');
    const got = await createFileFetcher(createSafeFetch({ resolve: pub, transport: a.t }))(
      'https://lists.example.com/l.txt',
      '"v1"',
    );
    expect(a.seen[0]).toEqual({ 'if-none-match': '"v1"' });
    expect(got).toEqual({
      kind: 'ok',
      body: 'https://a.example.com/\n',
      lastModified: LM,
      etag: '"v2"',
    });
    const b = transport(304, {});
    expect(
      await createFileFetcher(createSafeFetch({ resolve: pub, transport: b.t }))(
        'https://lists.example.com/l.txt',
        '"v2"',
      ),
    ).toEqual({ kind: 'not-modified' });
  });

  it('cuts a body over the size limit, refuses http and reports other statuses', async () => {
    const pub = async () => ['93.184.215.14'];
    const big = transport(200, { 'last-modified': LM }, 'x'.repeat(100));
    expect(
      await createFileFetcher(createSafeFetch({ resolve: pub, transport: big.t }), {
        maxBytes: 10,
      })('https://l.example.com/f', null),
    ).toEqual({ kind: 'failed', reason: 'too-large' });
    expect(
      await createFileFetcher(createSafeFetch({ resolve: pub, transport: big.t }))(
        'http://l.example.com/f',
        null,
      ),
    ).toEqual({ kind: 'failed', reason: 'blocked' });
    const err = transport(500, {});
    expect(
      await createFileFetcher(createSafeFetch({ resolve: pub, transport: err.t }))(
        'https://l.example.com/f',
        null,
      ),
    ).toEqual({ kind: 'failed', reason: 'status' });
  });
});

describe('REPUTATION_SOURCES and REPUTATION_SNAPSHOT_DIR (research R8)', () => {
  it('activates catalog sources by id, and refuses an unknown one', () => {
    expect(activeSources({ REPUTATION_SOURCES: 'tweetfeed' }, catalog)).toMatchObject({
      ok: true,
      sources: [{ id: 'tweetfeed' }],
      dir: null,
    });
    expect(activeSources({}, catalog)).toEqual({ ok: true, sources: [], dir: null });
    expect(activeSources({ REPUTATION_SOURCES: 'tweetfeed,nope' }, catalog)).toMatchObject({
      ok: false,
    });
  });

  it('reads fixture sources from the directory, never in production', async () => {
    const config = activeSources(
      { REPUTATION_SOURCES: 'fixture-urls,fixture-domains', REPUTATION_SNAPSHOT_DIR: DIR },
      catalog,
    );
    expect(config).toMatchObject({
      ok: true,
      sources: [{ id: 'fixture-urls' }, { id: 'fixture-domains' }],
    });
    expect(
      activeSources(
        {
          REPUTATION_SOURCES: 'fixture-urls',
          REPUTATION_SNAPSHOT_DIR: DIR,
          NODE_ENV: 'production',
        },
        catalog,
      ),
    ).toMatchObject({ ok: false });
    if (!config.ok) return;
    const adapter = createReputationAdapter({
      sources: config.sources,
      fetchFile: createDirFileReader(DIR),
      logger: logger().logger,
    });
    await adapter.refresh();
    expect(state(adapter)).toMatchObject({
      state: 'loaded',
      targets: [{ url: { category: 'phishing' } }],
    });
  });
});
