/**
 * 011/T034: Smart Check through the SDK against the real API, in process like sdk.test.ts. Phase 1
 * and phase 2 (`follow: true`, with the test app's synthetic chain and fixture list).
 */
import { createClient } from '@urlkit/sdk';
import { describe, expect, it } from 'vitest';
import { testApp } from '../helpers.ts';

function client() {
  const { app } = testApp();
  const fetch = ((input: string | URL | Request, init?: RequestInit) =>
    app.request(String(input), init)) as typeof globalThis.fetch;
  return createClient({ baseUrl: 'http://localhost/v1', fetch });
}

describe('SDK smartCheck (011)', () => {
  it('phase 1: the link alone, without network', async () => {
    const { data } = await client().smartCheck({ url: 'https://paypal.com@pagos.example/' });
    expect(data).toMatchObject({ phase: 'local', level: 'red', destination: null });
  });

  it('phase 2: follow: true follows the link and consults the lists', async () => {
    const { data } = await client().smartCheck(
      { url: 'https://ejemplo.com/', follow: true },
      { lang: 'es' },
    );
    expect(data.phase).toBe('full');
    expect(data.destination).not.toBeNull();
    expect(data.reputation?.scope.consulted.length).toBeGreaterThan(0);
    expect(data.items.find((i) => i.id === 'reputation')?.message.text).toEqual(expect.any(String));
  });
});
