/**
 * `TOOL_RESULTS` (007/T007): each tool's entry is the 200 schema its endpoint publishes, so the
 * history validates a saved result with exactly what the tool returns.
 */
import { readFileSync } from 'node:fs';
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { describe, expect, it } from 'vitest';
import { TOOL_REQUESTS, TOOL_RESULTS } from '../src/v1/batches.ts';

interface Doc {
  paths: Record<
    string,
    { post?: { responses: Record<string, { content?: Record<string, { schema: unknown }> }> } }
  >;
}
const doc = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8')) as Doc;

/** The `$ref` a schema gets in a generated document. */
function refOf(schema: (typeof TOOL_RESULTS)[keyof typeof TOOL_RESULTS]) {
  const registry = new OpenAPIRegistry();
  registry.registerPath({
    method: 'get',
    path: '/x',
    responses: { 200: { description: 'x', content: { 'application/json': { schema } } } },
  });
  const generated = new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'x', version: '0' },
  }) as unknown as Doc & { paths: Record<string, { get: Doc['paths'][string]['post'] }> };
  return generated.paths['/x']?.get?.responses['200']?.content?.['application/json']?.schema;
}

describe('TOOL_RESULTS (007)', () => {
  it('has one entry per tool, the same tools as TOOL_REQUESTS', () => {
    expect(Object.keys(TOOL_RESULTS).sort()).toEqual(Object.keys(TOOL_REQUESTS).sort());
  });

  it.each(Object.keys(TOOL_RESULTS) as Array<keyof typeof TOOL_RESULTS>)(
    'gives %s the 200 schema its endpoint publishes',
    (tool) => {
      const published =
        doc.paths[`/${tool}`]?.post?.responses['200']?.content?.['application/json'];
      expect(published?.schema).toBeDefined();
      expect(refOf(TOOL_RESULTS[tool])).toEqual(published?.schema);
    },
  );
});
