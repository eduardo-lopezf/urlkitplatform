import { randomUUID } from 'node:crypto';
import { describe } from 'vitest';
import { MemoryHistoryStore } from '../../src/history/store.ts';
import { historyStoreBehaviour } from '../history-store-behaviour.ts';

describe('MemoryHistoryStore', () =>
  historyStoreBehaviour(async () => ({
    store: new MemoryHistoryStore(),
    account: async () => randomUUID(),
  })));
