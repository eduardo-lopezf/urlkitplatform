import { randomUUID } from 'node:crypto';
import { describe } from 'vitest';
import { MemorySubscriptionStore } from '../../src/billing/store.ts';
import { subscriptionStoreBehaviour } from '../subscription-store-behaviour.ts';

describe('MemorySubscriptionStore', () =>
  subscriptionStoreBehaviour(async () => ({
    store: new MemorySubscriptionStore(),
    organization: async () => randomUUID(),
  })));
