/**
 * SC-002 (005/T020): for each of the ten tools, with the same fake adapters and catalog, the
 * result (or error) of a batch item equals the body of the tool's endpoint for the same input,
 * including `catalogVersion` where the tool declares it.
 */
import { describe, expect, it } from 'vitest';
import { STORABLE_TOOL_IDS } from '@urlkit/core';
import { generateKey, hashSecret } from '../src/auth/key-format.ts';
import { MemoryKeyStore } from '../src/auth/key-store.ts';
import { createKeyVerifier } from '../src/auth/verify.ts';
import { MemoryBatchStore } from '../src/batch/store.ts';
import { createWorker } from '../src/batch/worker.ts';
import { createLogger } from '../src/privacy/logger.ts';
import { noUsageRecorder } from '../src/usage/record.ts';
import { post, T0, testApp } from './helpers.ts';

const URL_IN = 'https://shop.example/p?id=1&utm_source=mail&ref=x';

/** Per tool: the batch's common options and items; the endpoint gets `{ ...options, ...item }`. */
const CASES: Record<
  string,
  { options?: Record<string, unknown>; items: Array<Record<string, unknown>> }
> = {
  clean: { options: { mode: 'max', keep: ['ref'] }, items: [{ url: URL_IN }, { url: 'nope' }] },
  parse: { items: [{ url: URL_IN }, { url: 'https://xn--bcher-kva.example/' }] },
  diff: {
    options: { options: { ignoreParamOrder: false, ignoreTracking: true, normalize: false } },
    items: [{ a: URL_IN, b: 'https://shop.example/p?ref=x&id=1' }],
  },
  explain: { items: [{ url: URL_IN }] },
  inspect: { items: [{ url: URL_IN }] },
  headers: { items: [{ url: URL_IN }] },
  metadata: { items: [{ url: URL_IN }] },
  tls: { items: [{ target: 'shop.example' }] },
  dns: { options: { scope: 'registrable' }, items: [{ target: 'www.shop.example' }] },
  security: { items: [{ url: URL_IN }] },
  reputation: { items: [{ url: URL_IN }] },
};

describe('a batch item equals its endpoint (SC-002)', () => {
  it('covers the eleven tools', () => {
    expect(Object.keys(CASES).sort()).toEqual([...STORABLE_TOOL_IDS].sort());
  });

  for (const tool of STORABLE_TOOL_IDS)
    it(tool, async () => {
      const keys = new MemoryKeyStore(() => T0);
      const org = await keys.createOrganization({ name: 'Eq', planId: 'organization' });
      const key = generateKey();
      await keys.createKey(org.id, key.id, hashSecret(key.secret));
      const auth = { authorization: `Bearer ${key.key}` };
      const batchStore = new MemoryBatchStore();
      const { app, deps } = testApp({
        keyVerifier: createKeyVerifier({ store: keys, now: () => T0 }),
        batchStore,
      });
      const { options = {}, items } = CASES[tool] ?? { items: [] };

      const created = await post(app, '/v1/batches', { tool, options, items }, auth);
      expect(created.status).toBe(202);
      const { id } = (await created.json()) as { id: string };
      await createWorker({
        store: batchStore,
        tools: deps,
        usage: noUsageRecorder,
        logger: createLogger(() => undefined),
        now: () => T0,
      }).drain();
      const page = (await (
        await app.request(`/v1/batches/${id}/results`, { headers: auth })
      ).json()) as { items: Array<{ status: string; result?: unknown; error?: unknown }> };

      for (const [i, item] of items.entries()) {
        const endpoint = await post(app, `/v1/${tool}`, { ...options, ...item }, auth);
        const expected = (await endpoint.json()) as unknown;
        const got = page.items[i];
        expect(got?.status, `${tool} #${i}`).toBe(endpoint.status === 200 ? 'done' : 'error');
        expect(got?.status === 'done' ? got.result : got?.error, `${tool} #${i}`).toEqual(expected);
      }
    });
});
