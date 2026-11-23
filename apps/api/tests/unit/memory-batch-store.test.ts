import { describe } from 'vitest';
import { MemoryBatchStore } from '../../src/batch/store.ts';
import { batchStoreBehaviour } from '../batch-store-behaviour.ts';

describe('MemoryBatchStore', () =>
  batchStoreBehaviour(async () => {
    const inactive = new Set<string>();
    return {
      store: new MemoryBatchStore((org) => !inactive.has(org)),
      a: { org: 'org-a', key: 'key-a' },
      b: { org: 'org-b', key: 'key-b' },
      deactivate: async (org) => void inactive.add(org),
    };
  }));
