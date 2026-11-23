/**
 * Validates a response against the published contract, packages/contracts/openapi.json, for the
 * operations designed in prose (005 batches, 006 account). Provider side of Principio IX.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { expect } from 'vitest';

const contract = JSON.parse(
  readFileSync(new URL('../../../../packages/contracts/openapi.json', import.meta.url), 'utf8'),
) as {
  paths: Record<
    string,
    Record<string, { responses: Record<string, { content?: Record<string, { schema: object }> }> }>
  >;
};
const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema({ ...contract, $id: 'contract' } as object);
const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/** Checks that the contract allows this status, and that the body matches its schema. */
export async function conforms(response: Response, method: string, path: string) {
  const declared = contract.paths[path]?.[method]?.responses[String(response.status)];
  expect(declared, `${method} ${path} ${response.status}`).toBeDefined();
  if (!declared?.content) return undefined;
  const validate = ajv.getSchema(
    `contract#/paths/${escape(path)}/${method}/responses/${response.status}/content/application~1json/schema`,
  );
  const value = (await response.clone().json()) as unknown;
  expect(validate?.(value), JSON.stringify(validate?.errors)).toBe(true);
  return value as Record<string, unknown>;
}
