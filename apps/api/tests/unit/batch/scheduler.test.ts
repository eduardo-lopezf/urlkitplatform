/**
 * Per-destination limit of the batch worker (005/T039, research R6, FR-016). The turns between
 * batches live in `claim()` and are covered by tests/batch-store-behaviour.ts.
 */
import { describe, expect, it } from 'vitest';
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import { createDomainGate, destinationOf } from '../../../src/batch/scheduler.ts';
import { bucketOf } from '../../../src/tools/invoke.ts';
import { MemoryBatchStore } from '../../../src/batch/store.ts';
import { createWorker } from '../../../src/batch/worker.ts';
import { createLogger } from '../../../src/privacy/logger.ts';
import { testApp } from '../../helpers.ts';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('domain gate (research R6)', () => {
  it('lets at most 2 run at once per destination, and others go on', async () => {
    const gate = createDomainGate(2);
    const order: string[] = [];
    const releases = await Promise.all([gate.acquire('a.example'), gate.acquire('a.example')]);
    const third = gate.acquire('a.example').then((release) => {
      order.push('third');
      return release;
    });
    const other = await gate.acquire('b.example');
    order.push('other');
    await tick();
    expect(order).toEqual(['other']);
    releases[0]?.();
    const release = await third;
    expect(order).toEqual(['other', 'third']);
    for (const r of [releases[1], release, other]) r?.();
  });

  it('finds the registrable domain of each network tool input, and none for local tools', () => {
    expect(destinationOf('security', { url: 'https://www.shop.example.co.uk/p?x=1' })).toBe(
      'example.co.uk',
    );
    expect(destinationOf('inspect', { url: 'https://a.b.example.com/' })).toBe('example.com');
    expect(destinationOf('tls', { target: 'mail.example.org:8443' })).toBe('example.org');
    expect(destinationOf('dns', { target: 'www.example.net', scope: 'host' })).toBe('example.net');
    expect(destinationOf('reputation', { url: 'https://a.example.com/x' })).toBe('example.com');
    expect(destinationOf('headers', { url: 'not a url' })).toBe('not a url');
    for (const tool of ['clean', 'parse', 'explain'] as const)
      expect(destinationOf(tool, { url: 'https://example.com/' })).toBeUndefined();
    expect(
      destinationOf('diff', { a: 'https://example.com/', b: 'https://x.example/' }),
    ).toBeUndefined();
  });

  it('gives a destination to every tool that reaches the network, so a new one cannot skip the gate', () => {
    for (const tool of STORABLE_TOOL_IDS) {
      const destination = destinationOf(tool, {
        url: 'https://www.example.com/',
        target: 'www.example.com',
      });
      if (bucketOf(tool) === 'local') expect(destination, tool).toBeUndefined();
      else expect(destination, tool).toBe('example.com');
    }
  });
});

describe('worker with the per-destination limit (FR-016)', () => {
  it('never runs more than 2 items of one destination at once, while others run beside them', async () => {
    const running = new Map<string, number>();
    const peaks = new Map<string, number>();
    let total = 0;
    let peakTotal = 0;
    const { deps } = testApp({
      inspectFetcher: () => async (url) => {
        const host = new URL(url).hostname.split('.').slice(-2).join('.');
        running.set(host, (running.get(host) ?? 0) + 1);
        total += 1;
        peaks.set(host, Math.max(peaks.get(host) ?? 0, running.get(host) ?? 0));
        peakTotal = Math.max(peakTotal, total);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running.set(host, (running.get(host) ?? 1) - 1);
        total -= 1;
        return {
          kind: 'response',
          status: 200,
          location: null,
          html: null,
          headers: [],
          durationMs: 1,
        };
      },
    });
    const store = new MemoryBatchStore();
    const items = Array.from({ length: 24 }, (_, i) => ({
      input: { url: `https://s${i}.${i % 3 === 0 ? 'busy' : `other${i}`}.example/` },
    }));
    await store.create({
      organizationId: 'o',
      keyId: 'k',
      tool: 'inspect',
      options: {},
      items,
      now: new Date(),
    });
    await createWorker({
      store,
      tools: deps,
      usage: { record: () => undefined },
      logger: createLogger(() => undefined),
      concurrency: 8,
    }).drain();
    expect(peaks.get('busy.example')).toBeLessThanOrEqual(2);
    expect(peakTotal).toBeGreaterThan(2);
  });
});
