/**
 * SC-005 (010/T046, research R3 and R12): nothing derived from a checked link goes to a reputation
 * source. Every outbound request is recorded while 200 varied links are checked: the sources only
 * see their own file URLs, on their own schedule, and as many downloads with checks as without.
 */
import { readFileSync } from 'node:fs';
import type { ReputationSource } from '@urlkit/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDirFileReader,
  createReputationAdapter,
  type FetchFile,
} from '../../src/probes/reputation/refresh.ts';
import { post, testApp } from '../helpers.ts';

const DIR = new URL('../fixtures/reputation/', import.meta.url).pathname;
const SOURCES = (
  JSON.parse(readFileSync(`${DIR}sources.json`, 'utf8')) as { sources: ReputationSource[] }
).sources.filter((s) => ['fixture-urls', 'fixture-domains', 'fixture-tweetfeed'].includes(s.id));
const SOURCE_FILES = new Set(SOURCES.flatMap((s) => s.files.map((f) => f.url)));

afterEach(() => vi.useRealTimers());

/** Every request to a source, as the network would see it. */
function recordingFetch() {
  const reader = createDirFileReader(DIR);
  const requests: Array<{ url: string; etag: string | null; at: number }> = [];
  const fetchFile: FetchFile = async (url, etag) => {
    requests.push({ url, etag, at: Date.now() });
    return reader(url, etag);
  };
  return { requests, fetchFile };
}

const LINKS = Array.from({ length: 200 }, (_, i) =>
  i % 4 === 0
    ? `https://phish.example.com/login?session=${i}&token=secret-${i}`
    : i % 4 === 1
      ? `https://user${i}:pw@x${i}.bad.example.org/secret-path-${i}`
      : i % 4 === 2
        ? `http://203.0.113.${i % 250}/private-${i}`
        : `https://site${i}.example.net/a?q=private-${i}#frag`,
);

describe('SC-005: what leaves the server towards the reputation sources', () => {
  it('only the sources’ own file URLs, on their own schedule, whatever is checked', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { requests, fetchFile } = recordingFetch();
    const adapter = createReputationAdapter({
      sources: SOURCES,
      fetchFile,
      logger: { info: () => {}, warn: () => {}, error: () => {} },
      random: () => 0.5, // exactly refreshMinutes: 15 minutes for the fixtures
    });
    adapter.start();
    await vi.advanceTimersByTimeAsync(0);
    const initial = requests.length;
    expect(initial).toBe(SOURCE_FILES.size);
    // The first refresh reads real files: give the event loop turns (setImmediate is not faked)
    // until every source has scheduled its next download.
    for (let i = 0; i < 200 && vi.getTimerCount() < SOURCES.length; i++)
      await new Promise((resolve) => setImmediate(resolve));
    expect(vi.getTimerCount()).toBe(SOURCES.length);

    const chainUrls: string[] = [];
    const { app } = testApp({
      reputation: adapter,
      chainFetcher: () => async (url) => {
        chainUrls.push(url);
        return {
          ok: true,
          value: {
            chain: {
              input: url,
              hops: [
                {
                  index: 0,
                  url,
                  status: 200,
                  type: 'final',
                  location: null,
                  durationMs: 1,
                  flags: [],
                },
              ],
              final: url,
              stopReason: 'final',
              totalMs: 1,
            },
            finalResponse: null,
          },
        };
      },
    });
    let checked = 0;
    for (const url of LINKS) {
      // Each check comes from another test IP, so the anonymous limit never stops the run.
      const res = await post(
        app,
        '/v1/reputation',
        { url },
        { 'x-test-ip': `198.51.100.${checked % 250}` },
      );
      if (res.status === 200) checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(190);

    // No request went to a source while checking: the lookups are local.
    expect(requests.length).toBe(initial);
    // The chain probe went to the checked links, never to a source.
    expect(chainUrls.some((u) => SOURCE_FILES.has(u))).toBe(false);

    // The next downloads come on the timer, as many as without any check.
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(requests.length).toBe(initial + SOURCE_FILES.size);
    adapter.stop();

    // Each request is a source file URL, untouched, with at most the source's own ETag.
    for (const r of requests) {
      expect(SOURCE_FILES.has(r.url), r.url).toBe(true);
      expect(new URL(r.url).search).toBe('');
      expect(r.etag === null || !LINKS.some((l) => r.etag?.includes(new URL(l).hostname))).toBe(
        true,
      );
    }
    const sent = JSON.stringify(requests);
    for (const secret of [
      'phish.example.com',
      'bad.example.org',
      'secret-',
      'private-',
      'session=',
    ])
      expect(sent).not.toContain(secret);
  });
});
