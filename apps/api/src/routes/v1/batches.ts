/**
 * /v1/batches (005, contracts/api-batches.md). Each handler reads as validate, identify (a key is
 * required), quota, invoke the batch service, measure, respond. Organizing a batch lives in
 * `batch/service.ts`; analysing its items, in the worker through the same `invokeTool()` as the
 * tool routes. A store that does not answer is 503 `batch.unavailable` (research R11).
 */
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  BatchCreateRequest,
  BatchIdParamSchema,
  BatchListQuerySchema,
  BatchListSchema,
  BatchResultsQuerySchema,
  BatchResultsSchema,
  BatchSchema,
  ToolErrorSchema,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { createBatchService } from '../../batch/service.ts';
import { batchLimitsFor } from '../../quota/plans.ts';
import { rateLimitHeaders } from '../../quota/limiter.ts';
import { applyQuota, identify, quotaExceeded, type Identity } from './shared.ts';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const error = (description: string) => ({ description, content: json(ToolErrorSchema) });
const COMMON = {
  401: error('Sin clave (auth.missing) o clave no válida (auth.invalid)'),
  503: error('Clave no verificable (auth.unavailable) o almacén no disponible (batch.unavailable)'),
};
const NOT_FOUND = { 404: error('El lote no existe para esta organización (batch.not-found)') };

const createBatch = createRoute({
  method: 'post',
  path: '/batches',
  request: { body: { required: true, content: json(BatchCreateRequest) } },
  responses: {
    202: { description: 'Lote creado', content: json(BatchSchema) },
    400: error('Petición no válida'),
    429: error('Cuota de lotes agotada'),
    ...COMMON,
  },
});
const listBatches = createRoute({
  method: 'get',
  path: '/batches',
  request: { query: BatchListQuerySchema },
  responses: {
    200: { description: 'Lotes', content: json(BatchListSchema) },
    429: error('Límite de uso alcanzado'),
    ...COMMON,
  },
});
const getBatch = createRoute({
  method: 'get',
  path: '/batches/{id}',
  request: { params: BatchIdParamSchema },
  responses: {
    200: { description: 'Lote', content: json(BatchSchema) },
    429: error('Límite de uso alcanzado'),
    ...NOT_FOUND,
    ...COMMON,
  },
});
const getResults = createRoute({
  method: 'get',
  path: '/batches/{id}/results',
  request: { params: BatchIdParamSchema, query: BatchResultsQuerySchema },
  responses: {
    200: { description: 'Resultados', content: json(BatchResultsSchema) },
    429: error('Límite de uso alcanzado'),
    ...NOT_FOUND,
    ...COMMON,
  },
});
const cancelBatch = createRoute({
  method: 'post',
  path: '/batches/{id}/cancel',
  request: { params: BatchIdParamSchema },
  responses: {
    200: { description: 'Lote cancelado', content: json(BatchSchema) },
    409: error('El lote ya había terminado (batch.finished)'),
    429: error('Límite de uso alcanzado'),
    ...NOT_FOUND,
    ...COMMON,
  },
});
const deleteBatch = createRoute({
  method: 'delete',
  path: '/batches/{id}',
  request: { params: BatchIdParamSchema },
  responses: {
    204: { description: 'Borrado' },
    429: error('Límite de uso alcanzado'),
    ...NOT_FOUND,
    ...COMMON,
  },
});

const body = <C extends string>(code: C) => ({ code, message: { code } });
/** Concurrent batches have no window to wait for: a suggestion, contracts/api-batches.md. */
const CONCURRENT_RETRY_SECONDS = 60;

function unavailable(c: Context, deps: AppDeps) {
  deps.logger.warn('batch.unavailable', { code: 'batch.unavailable' });
  c.header('Retry-After', '30');
  return c.json(body('batch.unavailable'), 503);
}

/** The organization of a valid key; the route returns anything else as is. */
type Who = Identity & { subject: { type: 'organization'; organizationId: string }; keyId: string };
const isOrganization = (who: Identity): who is Who =>
  who.subject.type === 'organization' && who.keyId !== undefined;

export function registerBatches(app: OpenAPIHono, deps: AppDeps): void {
  const service = createBatchService({ store: deps.batchStore, now: deps.now });

  /** Steps 2 and 3 of the operations other than creating: a key, and the `batches` bucket. */
  async function access(c: Context) {
    const who = await identify(c, deps, 'batches', 'batches', { requireKey: true });
    if (!('subject' in who)) return who;
    if (!isOrganization(who)) return unavailable(c, deps);
    const quota = await applyQuota(c, deps, who, 'batches');
    if (!quota.allowed) return quotaExceeded(c, deps, 'batches', quota, who.subject.type);
    return who;
  }

  app.openapi(createBatch, async (c) => {
    const input = c.req.valid('json'); // 1. validate (contract)
    const who = await identify(c, deps, 'batches', 'batches', { requireKey: true }); // 2. identify
    if (!('subject' in who)) return who;
    if (!isOrganization(who)) return unavailable(c, deps);
    const limits = batchLimitsFor(who.planId);
    const prepared = limits ? service.prepare({ ...input, limits }) : { kind: 'invalid' as const };
    if (!limits || prepared.kind === 'invalid') return c.json(body('request.invalid'), 400);
    const count = prepared.items.length; // 3. quota: reserve every item at once (research R7)
    const quota = await deps.limiter.consume(who.subject, 'batch', who.planId, count);
    for (const [name, value] of Object.entries(rateLimitHeaders(quota))) c.header(name, value);
    if (!quota.allowed) return quotaExceeded(c, deps, 'batches', quota, who.subject.type);
    let saved;
    try {
      saved = await service.save(
        prepared,
        { organizationId: who.subject.organizationId, keyId: who.keyId },
        limits,
      ); // 4. invoke
    } catch {
      await deps.limiter.refund(who.subject, 'batch', who.planId, count);
      return unavailable(c, deps);
    }
    if (saved.kind === 'too-many-active') {
      await deps.limiter.refund(who.subject, 'batch', who.planId, count);
      return quotaExceeded(
        c,
        deps,
        'batches',
        { ...quota, allowed: false, retryAfterSeconds: CONCURRENT_RETRY_SECONDS },
        who.subject.type,
      );
    }
    deps.usageRecorder.record(who, 'batch'); // 5. measure: one batch created (research R8)
    deps.logger.info('batch.created', { tool: prepared.tool, status: saved.batch.status });
    c.header('Location', `/v1/batches/${saved.batch.id}`);
    return c.json(saved.batch, 202); // 6. respond
  });

  app.openapi(listBatches, async (c) => {
    const query = c.req.valid('query');
    const who = await access(c);
    if (!('subject' in who)) return who;
    try {
      return c.json(await service.list(who.subject.organizationId, query), 200);
    } catch {
      return unavailable(c, deps);
    }
  });

  app.openapi(getBatch, async (c) => {
    const { id } = c.req.valid('param');
    const who = await access(c);
    if (!('subject' in who)) return who;
    let batch;
    try {
      batch = await service.get(who.subject.organizationId, id);
    } catch {
      return unavailable(c, deps);
    }
    return batch ? c.json(batch, 200) : c.json(body('batch.not-found'), 404);
  });

  app.openapi(getResults, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const who = await access(c);
    if (!('subject' in who)) return who;
    let page;
    try {
      page = await service.results(who.subject.organizationId, id, query);
    } catch {
      return unavailable(c, deps);
    }
    return page ? c.json(page as never, 200) : c.json(body('batch.not-found'), 404);
  });

  app.openapi(cancelBatch, async (c) => {
    const { id } = c.req.valid('param');
    const who = await access(c);
    if (!('subject' in who)) return who;
    let outcome;
    try {
      outcome = await service.cancel(who.subject.organizationId, id);
    } catch {
      return unavailable(c, deps);
    }
    if (outcome === null) return c.json(body('batch.not-found'), 404);
    if (outcome === 'finished') return c.json(body('batch.finished'), 409);
    deps.logger.info('batch.cancelled', { status: outcome.status });
    return c.json(outcome, 200);
  });

  app.openapi(deleteBatch, async (c) => {
    const { id } = c.req.valid('param');
    const who = await access(c);
    if (!('subject' in who)) return who;
    let deleted;
    try {
      deleted = await service.delete(who.subject.organizationId, id);
    } catch {
      return unavailable(c, deps);
    }
    if (!deleted) return c.json(body('batch.not-found'), 404);
    deps.logger.info('batch.deleted');
    return c.body(null, 204);
  });
}
