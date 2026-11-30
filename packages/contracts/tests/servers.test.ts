/** No domain in the contract: its server is relative to whoever serves it (001/T110a). */
import { expect, it } from 'vitest';
import { buildOpenApiDocument } from '../src/index.ts';

it('declares /v1 relative, so it resolves to the API that serves the document', () => {
  const servers = buildOpenApiDocument().servers ?? [];
  expect(servers.map((s) => s.url)).toEqual(['/v1']);
  expect(new URL(servers[0]!.url, 'https://api.any.example/v1/openapi.json').href).toBe(
    'https://api.any.example/v1',
  );
});
