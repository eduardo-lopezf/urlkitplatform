/**
 * The batch worker (005/T017, research R2, R5, R8) with MemoryBatchStore and the fake network
 * adapters of the test app: every item is analysed through invokeTool(), one failing item never
 * stops the rest, usage is counted per item, and no more than `concurrency` run at once.
 */
import { describe, expect, it } from 'vitest';
import { MemoryBatchStore, type NewItem } from '../../../src/batch/store.ts';
import { createWorker } from '../../../src/batch/worker.ts';
import { createLogger } from '../../../src/privacy/logger.ts';
import { invokeTool, type ToolDeps } from '../../../src/tools/invoke.ts';
import type { UsageRecorder } from '../../../src/usage/record.ts';
import { testApp } from '../../helpers.ts';

const T0 = Date.UTC(2026, 10, 17, 10, 0, 0);
const ORG = 'org-a';
const KEY = 'key-a';

function setup(overrides: Partial<ToolDeps> = {}, concurrency = 8) {
  const { deps } = testApp();
  const tools: ToolDeps = { ...deps, ...overrides };
  const store = new MemoryBatchStore();
  const usage: Array<[string, string | undefined, string]> = [];
  const usageRecorder: UsageRecorder = {
    record: (who, bucket) => {
      if (who.subject.type === 'organization')
        usage.push([who.subject.organizationId, who.keyId, bucket]);
    },
  };
  const lines: string[] = [];
  const worker = createWorker({
    store,
    tools,
    usage: usageRecorder,
    logger: createLogger((line) => lines.push(line)),
    now: () => T0,
    concurrency,
  });
  const create = async (tool: 'parse' | 'inspect' | 'clean', items: NewItem[]) => {
    const batch = await store.create({
      organizationId: ORG,
      keyId: KEY,
      tool,
      options: {},
      items,
      now: new Date(T0),
    });
    if (batch === 'too-many-active') throw new Error('unexpected');
    return batch;
  };
  return { store, worker, create, usage, lines, tools };
}

const urls = (...list: string[]): NewItem[] => list.map((url) => ({ input: { url } }));

describe('batch worker (005)', () => {
  it('analyses every item through invokeTool and completes the batch', async () => {
    const { store, worker, create, tools } = setup();
    const inputs = ['https://a.example/x?utm_source=m', 'https://b.example/', 'not a url'];
    const batch = await create(
      'clean',
      inputs.map((url) => ({ input: { url, mode: 'safe', keep: [] } })),
    );
    await worker.drain();
    expect(await store.get(ORG, batch.id)).toMatchObject({
      status: 'completed',
      doneCount: 2,
      errorCount: 1,
    });
    const rows = await store.items(ORG, batch.id, 0, 10);
    for (const [i, url] of inputs.entries()) {
      const direct = await invokeTool('clean', { url, mode: 'safe', keep: [] }, tools);
      expect(rows?.[i]?.result).toEqual(direct.ok ? direct.value : direct.error);
      expect(rows?.[i]?.status).toBe(direct.ok ? 'done' : 'error');
    }
  });

  it('turns a tool that throws into internal.error for that item only (FR-012)', async () => {
    let calls = 0;
    const { store, worker, create } = setup({
      inspectFetcher: () => async () => {
        calls += 1;
        if (calls === 1) throw new Error('boom');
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
    const batch = await create('inspect', urls('https://a.example/', 'https://b.example/'));
    await worker.drain();
    const rows = await store.items(ORG, batch.id, 0, 10);
    expect(rows?.map((r) => r.status).sort()).toEqual(['done', 'error']);
    expect(rows?.find((r) => r.status === 'error')?.result).toMatchObject({
      code: 'internal.error',
    });
    expect(await store.get(ORG, batch.id)).toMatchObject({ status: 'completed' });
  });

  it('counts one use per analysed item in the tool bucket, with the batch key (research R8)', async () => {
    const { worker, create, usage } = setup();
    await create('parse', urls('https://a.example/', 'https://b.example/'));
    await create('inspect', urls('https://c.example/'));
    await worker.drain();
    expect(usage.sort()).toEqual(
      [
        [ORG, KEY, 'inspect'],
        [ORG, KEY, 'local'],
        [ORG, KEY, 'local'],
      ].sort(),
    );
  });

  it('never runs more than `concurrency` items at once', async () => {
    let running = 0;
    let peak = 0;
    const { worker, create } = setup(
      {
        inspectFetcher: () => async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
          return {
            kind: 'response',
            status: 200,
            location: null,
            html: null,
            headers: [],
            durationMs: 1,
          };
        },
      },
      3,
    );
    await create(
      'inspect',
      urls(...Array.from({ length: 12 }, (_, i) => `https://s${i}.example/`)),
    );
    await worker.drain();
    expect(peak).toBe(3);
  });

  it('logs ids and counts, never an item input or result', async () => {
    const { worker, create, lines } = setup();
    await create('parse', urls('https://secret.example/path?token=abc'));
    await worker.drain();
    const log = lines.join('\n');
    expect(log).toContain('batch.item');
    expect(log).not.toContain('secret.example');
    expect(log).not.toContain('token=abc');
  });
});

describe('batches of inactive organizations (005/T033, FR-026)', () => {
  it('claims nothing more from them and cancels them', async () => {
    const inactive = new Set<string>();
    const { deps } = testApp();
    const store = new MemoryBatchStore((org) => !inactive.has(org));
    const worker = createWorker({
      store,
      tools: deps,
      usage: { record: () => undefined },
      logger: createLogger(() => undefined),
      now: () => T0,
    });
    const batch = await store.create({
      organizationId: ORG,
      keyId: KEY,
      tool: 'parse',
      options: {},
      items: urls('https://a.example/', 'https://b.example/'),
      now: new Date(T0),
    });
    if (batch === 'too-many-active') throw new Error('unexpected');
    inactive.add(ORG);
    await worker.sweep();
    await worker.drain();
    expect(await store.get(ORG, batch.id)).toMatchObject({ status: 'cancelled', doneCount: 0 });
  });
});

describe('a store that fails for a moment while writing an outcome (005/T045)', () => {
  it('writes the outcome on a retry instead of analysing the item again', async () => {
    let analyses = 0;
    const { deps } = testApp({
      inspectFetcher: () => async () => {
        analyses += 1;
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
    let failures = 2;
    const flaky = Object.assign(
      Object.create(Object.getPrototypeOf(store)) as MemoryBatchStore,
      store,
      {
        complete: async (...args: Parameters<MemoryBatchStore['complete']>) => {
          if (failures > 0) {
            failures -= 1;
            throw new Error('connection terminated');
          }
          return store.complete(...args);
        },
      },
    );
    const batch = await store.create({
      organizationId: ORG,
      keyId: KEY,
      tool: 'inspect',
      options: {},
      items: urls('https://a.example/'),
      now: new Date(T0),
    });
    if (batch === 'too-many-active') throw new Error('unexpected');
    await createWorker({
      store: flaky,
      tools: deps,
      usage: { record: () => undefined },
      logger: createLogger(() => undefined),
      now: () => T0,
      retryDelayMs: 1,
    }).drain();
    expect(analyses).toBe(1);
    expect(await store.get(ORG, batch.id)).toMatchObject({ status: 'completed', doneCount: 1 });
  });
});
