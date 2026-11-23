import { describe } from 'vitest';
import { MemoryAccountStore } from '../../src/account/store.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { accountStoreBehaviour } from '../account-store-behaviour.ts';

describe('MemoryAccountStore', () =>
  accountStoreBehaviour(async () => {
    const keys = new MemoryKeyStore();
    return {
      store: new MemoryAccountStore(),
      organization: async (name) => (await keys.createOrganization({ name, planId: 'trial' })).id,
    };
  }));
