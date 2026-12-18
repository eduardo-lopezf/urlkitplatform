import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { buildOpenApiDocument, InspectRequest, RedirectChainSchema } from '../src/index.ts';

type Schema = { properties?: Record<string, unknown>; required?: string[]; $ref?: string };
interface Doc {
  paths: Record<
    string,
    Record<
      string,
      {
        requestBody?: { content: Record<string, { schema: Schema }> };
        responses: Record<string, unknown>;
      }
    >
  >;
  components: { schemas: Record<string, Schema> };
}

const generated = JSON.parse(
  readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'),
) as Doc;
const designed = parseYaml(
  readFileSync(
    new URL('../../../specs/001-mvp-url-toolkit/contracts/openapi.yaml', import.meta.url),
    'utf8',
  ),
) as Doc;

/**
 * v2 additions (specs/002-v2-network-analysis/contracts/openapi.yaml). The v2 tools land one by
 * one (002 plan.md, "Delivery Order"), so only the operations already generated are compared,
 * with the v2 component schemas they publish.
 */
const designedV2 = parseYaml(
  readFileSync(
    new URL('../../../specs/002-v2-network-analysis/contracts/openapi.yaml', import.meta.url),
    'utf8',
  ),
) as Doc;
const v2Bodies = (designedV2 as { components: { requestBodies?: Record<string, unknown> } })
  .components.requestBodies;
for (const [path, methods] of Object.entries(designedV2.paths)) {
  if (!(path in generated.paths)) continue;
  for (const op of Object.values(methods)) {
    const ref = (op.requestBody as { $ref?: string } | undefined)?.$ref;
    const body = ref ? v2Bodies?.[ref.split('/').pop() ?? ''] : undefined;
    if (body) op.requestBody = body as NonNullable<typeof op.requestBody>;
  }
  designed.paths[path] = methods;
}
for (const [name, schema] of Object.entries(designedV2.components.schemas))
  if (!(name in designed.components.schemas) && name in generated.components.schemas)
    designed.components.schemas[name] = schema;

/**
 * v3 part 1 additions (specs/003-api-keys/contracts/api-auth.md): every tool operation also
 * answers 401 (auth.invalid) and 503 (auth.unavailable). Nothing else in the contract changes.
 */
for (const [path, methods] of Object.entries(designed.paths))
  if (!/^\/(metrics|openapi|batches|account)/.test(path))
    for (const op of Object.values(methods)) op.responses = { ...op.responses, 401: {}, 503: {} };

/**
 * v3 part 3 additions (specs/005-batch-analysis/contracts/api-batches.md): the six batch
 * operations and their schemas. That contract is prose, so its operations, statuses, properties
 * and required fields are written here as it states them.
 */
const r = (...codes: number[]) => Object.fromEntries(codes.map((code) => [code, {}]));
const batchBody = {
  content: {
    'application/json': { schema: { $ref: '#/components/schemas/BatchCreateRequest' } },
  },
};
designed.paths['/batches'] = {
  post: { requestBody: batchBody, responses: r(202, 400, 401, 429, 503) },
  get: { responses: r(200, 400, 401, 429, 503) },
};
designed.paths['/batches/{id}'] = {
  get: { responses: r(200, 401, 404, 429, 503) },
  delete: { responses: r(204, 401, 404, 429, 503) },
};
designed.paths['/batches/{id}/results'] = { get: { responses: r(200, 400, 401, 404, 429, 503) } };
designed.paths['/batches/{id}/cancel'] = {
  post: { responses: r(200, 401, 404, 409, 429, 503) },
};
const props = (names: string[], required: string[] = names): Schema => ({
  properties: Object.fromEntries(names.map((n) => [n, {}])),
  required,
});
Object.assign(designed.components.schemas, {
  BatchCreateRequest: props(['tool', 'options', 'items'], ['tool', 'items']),
  BatchStatus: {},
  Batch: props(
    ['id', 'tool', 'status', 'counts', 'createdAt', 'finishedAt', 'expiresAt'],
    ['id', 'tool', 'status', 'counts', 'createdAt', 'expiresAt'],
  ),
  BatchList: props(['batches', 'nextCursor'], ['batches']),
  BatchItem: props(['position', 'status', 'result', 'error'], ['position', 'status']),
  BatchResults: props(['batch', 'items', 'nextCursor'], ['batch', 'items']),
  ToolResult: {},
});

/**
 * v3 part 4 additions (specs/006-user-accounts/contracts/api-account.md): the operations of
 * /v1/account and their schemas, written here as that prose contract states them.
 */
const accountBody = (name: string) => ({
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } },
});
designed.paths['/account/sign-in'] = {
  post: { requestBody: accountBody('SignInRequest'), responses: r(202, 400, 429, 503) },
};
designed.paths['/account/verify'] = {
  post: { requestBody: accountBody('VerifyRequest'), responses: r(200, 400, 410, 429, 503) },
};
designed.paths['/account/sign-out'] = { post: { responses: r(204, 401, 429, 503) } };
designed.paths['/account/sign-out-all'] = { post: { responses: r(204, 401, 429, 503) } };
designed.paths['/account'] = {
  get: { responses: r(200, 401, 429, 503) },
  delete: {
    requestBody: accountBody('DeleteAccountRequest'),
    responses: r(204, 400, 401, 429, 503),
  },
};
designed.paths['/account/keys'] = {
  get: { responses: r(200, 401, 429, 503) },
  post: { responses: r(201, 401, 403, 409, 429, 503) },
};
designed.paths['/account/keys/{id}/revoke'] = { post: { responses: r(200, 401, 404, 429, 503) } };
designed.paths['/account/usage'] = { get: { responses: r(200, 400, 401, 429, 503) } };
designed.paths['/account/email'] = {
  post: { requestBody: accountBody('EmailChangeRequest'), responses: r(202, 400, 401, 429, 503) },
};
designed.paths['/account/email/verify'] = {
  post: {
    requestBody: accountBody('EmailChangeVerifyRequest'),
    responses: r(200, 400, 401, 410, 429, 503),
  },
};
Object.assign(designed.components.schemas, {
  SignInRequest: props(['email', 'lang'], ['email']),
  Challenge: props(['challengeId', 'expiresAt']),
  VerifyRequest: {},
  Account: props(
    ['email', 'createdAt', 'organization', 'limits', 'batch', 'maxActiveKeys'],
    ['email', 'createdAt', 'organization', 'limits', 'maxActiveKeys'],
  ),
  AccountSession: props(['session', 'account']),
  AccountKey: props(['id', 'createdAt', 'revokedAt'], ['id', 'createdAt']),
  AccountKeyList: props(['keys']),
  CreatedKey: props(['id', 'key', 'createdAt']),
  RevokedKey: props(['id', 'revokedAt']),
  AccountUsage: props(['rows', 'total']),
  EmailChangeRequest: props(['email', 'lang'], ['email']),
  EmailChangeVerifyRequest: props(['challengeId', 'code']),
  DeleteAccountRequest: props(['confirm']),
});

/**
 * v3 part 5 additions (specs/007-analysis-history/contracts/api-history.md): the six operations of
 * /v1/account/history and their schemas, written here as that prose contract states them.
 */
designed.paths['/account/history'] = {
  post: {
    requestBody: accountBody('HistorySaveRequest'),
    responses: r(200, 201, 400, 401, 403, 409, 413, 429, 503),
  },
  get: { responses: r(200, 400, 401, 429, 503) },
  delete: {
    requestBody: accountBody('HistoryDeleteAllRequest'),
    responses: r(200, 400, 401, 429, 503),
  },
};
designed.paths['/account/history/export'] = { get: { responses: r(200, 401, 429, 503) } };
designed.paths['/account/history/{id}'] = {
  get: { responses: r(200, 401, 404, 429, 503) },
  delete: { responses: r(204, 401, 404, 429, 503) },
};
Object.assign(designed.components.schemas, {
  // Unions by tool: `input` and `result` are the tool's own request and 200 schemas.
  HistorySaveRequest: {},
  HistoryEntry: {},
  HistoryEntrySummary: props(['id', 'tool', 'domain', 'primaryUrl', 'savedAt']),
  HistoryList: props(['items', 'nextCursor', 'total', 'max'], ['items', 'total', 'max']),
  HistoryExport: props(['exportedAt', 'entries']),
  HistoryDeleteAllRequest: props(['confirm']),
  HistoryDeleted: props(['deleted']),
});

/**
 * v3 part 6 additions (specs/008-analysis-reports/contracts/api-reports.md): the two report
 * operations. Their 200 is a file, not a JSON schema.
 */
designed.paths['/account/history/report'] = {
  get: { responses: r(200, 400, 401, 403, 422, 429, 503) },
};
designed.paths['/batches/{id}/report'] = {
  get: { responses: r(200, 400, 401, 403, 404, 409, 422, 429, 503) },
};
Object.assign(designed.components.schemas, { ReportFormat: {} });

/**
 * v3 part 7 additions (specs/009-paid-plans/contracts/api-billing.md): the billing operations of the
 * account and the payment provider's webhook.
 */
designed.paths['/account/billing'] = { get: { responses: r(200, 401, 429, 503) } };
designed.paths['/account/billing/checkout'] = {
  post: {
    requestBody: accountBody('BillingSessionRequest'),
    responses: r(200, 400, 401, 403, 429, 503),
  },
};
designed.paths['/account/billing/portal'] = {
  post: {
    requestBody: accountBody('BillingSessionRequest'),
    responses: r(200, 400, 401, 404, 429, 503),
  },
};
designed.paths['/account/billing/sync'] = { post: { responses: r(200, 401, 429, 503) } };
designed.paths['/billing/webhook'] = { post: { responses: r(200, 400, 413, 429, 503) } };
Object.assign(designed.components.schemas, {
  BillingState: props(
    ['available', 'plan', 'offer', 'subscription', 'endedAt', 'endedReason', 'organizationActive'],
    ['available', 'plan', 'organizationActive'],
  ),
  BillingSessionRequest: props(['lang']),
  Checkout: props(['kind', 'url']),
  Portal: props(['url']),
  WebhookReceived: props(['received']),
});

/**
 * v3 part 8 additions (specs/010-url-reputation/contracts/api-reputation.md): URL Reputation, a tool
 * operation like the others (200, 400, 401, 429 and 503, which also means reputation.disabled).
 */
designed.paths['/reputation'] = {
  post: {
    requestBody: { content: { 'application/json': { schema: props(['url']) } } },
    responses: r(200, 400, 401, 429, 503),
  },
};
Object.assign(designed.components.schemas, {
  ReputationCategory: {},
  HopSourceState: {},
  HopReputation: props(['url', 'sources']),
  ReputationSourceState: props([
    'sourceId',
    'name',
    'homepage',
    'license',
    'removal',
    'state',
    'dataAsOf',
    'version',
    'stale',
  ]),
  ReputationCheck: props([
    'input',
    'finalUrl',
    'chain',
    'hops',
    'sources',
    'summary',
    'findings',
    'scope',
    'catalogVersion',
    'observedAt',
  ]),
});

/**
 * 011 additions (specs/011-smart-check/contracts/api-check.md): Smart Check, a tool operation like
 * the others, and `StorableToolId`, the tools batches and history accept (research R8).
 */
designed.paths['/check'] = {
  post: {
    requestBody: { content: { 'application/json': { schema: props(['url', 'follow'], ['url']) } } },
    responses: r(200, 400, 401, 429, 503),
  },
};
Object.assign(designed.components.schemas, {
  StorableToolId: {},
  CheckCondition: props(['id', 'effect', 'item', 'tool', 'where', 'reason']), // where: 011 research R11
  CheckItem: props(['id', 'state', 'message']),
  SmartCheck: props([
    'input',
    'phase',
    'level',
    'reasons',
    'info',
    'items',
    'realDomain',
    'apparentDomain',
    'tracking',
    'wrapped',
    'destination',
    'reputation',
    'recommendations',
    'advice',
    'disclaimer',
    'catalogVersion',
  ]),
});

/** Schemas that only exist in the generated document because they are derived from code. */
const GENERATED_ONLY = new Set(['MessageCode', 'ErrorCode']);

function resolve(doc: Doc, schema: Schema): Schema {
  return schema.$ref
    ? (doc.components.schemas[schema.$ref.split('/').pop() ?? ''] ?? schema)
    : schema;
}

describe('published contract', () => {
  it('is up to date with the Zod schemas (run "pnpm build:contracts")', () => {
    expect(JSON.parse(JSON.stringify(buildOpenApiDocument()))).toEqual(generated);
  });

  it('has the same operations and response codes as the designed contract', () => {
    const ops = (doc: Doc) =>
      Object.entries(doc.paths).flatMap(([path, methods]) =>
        Object.entries(methods).map(
          ([method, op]) => `${method} ${path} ${Object.keys(op.responses).sort().join(',')}`,
        ),
      );
    expect(ops(generated).sort()).toEqual(ops(designed).sort());
    for (const path of Object.keys(generated.paths).filter((p) => !(p in designed.paths)))
      throw new Error(`${path} is generated but designed in neither contract`);
  });

  it('has the same request bodies as the designed contract', () => {
    for (const [path, methods] of Object.entries(designed.paths)) {
      for (const [method, op] of Object.entries(methods)) {
        const want = op.requestBody?.content['application/json']?.schema;
        const got =
          generated.paths[path]?.[method]?.requestBody?.content['application/json']?.schema;
        if (!want) continue;
        const a = resolve(designed, want);
        const b = resolve(generated, got ?? {});
        expect(Object.keys(b.properties ?? {}).sort(), `${method} ${path}`).toEqual(
          Object.keys(a.properties ?? {}).sort(),
        );
        expect([...(b.required ?? [])].sort(), `${method} ${path}`).toEqual(
          [...(a.required ?? [])].sort(),
        );
      }
    }
  });

  it('has the same component schemas, properties and required fields', () => {
    const names = Object.keys(generated.components.schemas).filter((n) => !GENERATED_ONLY.has(n));
    expect(names.sort()).toEqual(Object.keys(designed.components.schemas).sort());
    for (const name of names) {
      const a = designed.components.schemas[name] ?? {};
      const b = generated.components.schemas[name] ?? {};
      expect(Object.keys(b.properties ?? {}).sort(), name).toEqual(
        Object.keys(a.properties ?? {}).sort(),
      );
      expect([...(b.required ?? [])].sort(), name).toEqual([...(a.required ?? [])].sort());
    }
  });
});

describe('consumer side: the web inspect client typed from the contract', () => {
  it('builds requests and accepts responses the published schema allows', () => {
    expect(InspectRequest.safeParse({ url: 'https://bit.example/x' }).success).toBe(true);
    expect(InspectRequest.safeParse({ url: '' }).success).toBe(false);
    const chain = {
      input: 'https://bit.example/x',
      hops: [
        {
          index: 0,
          url: 'https://bit.example/x',
          status: 301,
          type: 'permanent',
          location: 'https://ejemplo.com/',
          durationMs: 12,
          flags: ['domain-change'],
        },
        {
          index: 1,
          url: 'https://ejemplo.com/',
          status: 200,
          type: 'final',
          location: null,
          durationMs: 30,
          flags: [],
        },
      ],
      final: 'https://ejemplo.com/',
      stopReason: 'final',
      totalMs: 42,
      domains: 2,
    };
    expect(RedirectChainSchema.safeParse(chain).success).toBe(true);
    // 1.20.0 (016): domains is required and counts at least the input's own site.
    const { domains: _omitted, ...withoutDomains } = chain;
    expect(RedirectChainSchema.safeParse(withoutDomains).success).toBe(false);
    expect(RedirectChainSchema.safeParse({ ...chain, domains: 0 }).success).toBe(false);
    expect(RedirectChainSchema.safeParse({ ...chain, stopReason: 'unknown' }).success).toBe(false);
  });
});
