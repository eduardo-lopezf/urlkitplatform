/**
 * /v1/account/history (007, contracts/api-history.md): part of the web's own API, with the account
 * session. Each handler reads as validate, identify (a session, never a key), limit, invoke the
 * history service, measure, respond. No URL rule lives here: the domain is the core's.
 */
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  HistoryDeleteAllRequest,
  HistoryDeletedSchema,
  HistoryEntrySchema,
  HistoryEntrySummarySchema,
  HistoryIdParamSchema,
  HistoryListQuery,
  HistoryListSchema,
  HistorySaveRequest,
  ToolErrorSchema,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { createHistoryService } from '../../history/service.ts';
import { accountAccess, body, subjectOf } from './account.ts';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const error = (description: string) => ({ description, content: json(ToolErrorSchema) });
const COMMON = {
  401: error('Sin sesión (auth.missing) o sesión no válida (auth.invalid)'),
  429: error('Límite de uso alcanzado (quota.exceeded)'),
  503: error(
    'Almacén no disponible (account.unavailable) o cuentas desactivadas (mail.unavailable)',
  ),
};
const NOT_FOUND = { 404: error('history.not-found') };

const saveRoute = createRoute({
  method: 'post',
  path: '/account/history',
  request: { body: { required: true, content: json(HistorySaveRequest) } },
  responses: {
    201: { description: 'Guardada', content: json(HistoryEntrySummarySchema) },
    200: { description: 'Ya estaba guardada', content: json(HistoryEntrySummarySchema) },
    400: error('request.invalid'),
    403: error('account.organization-inactive o history.unavailable'),
    409: error('history.full o history.id-conflict'),
    413: error('history.entry-too-large'),
    ...COMMON,
  },
});
const listRoute = createRoute({
  method: 'get',
  path: '/account/history',
  request: { query: HistoryListQuery },
  responses: {
    200: { description: 'Historial', content: json(HistoryListSchema) },
    400: error('request.invalid'),
    ...COMMON,
  },
});
const getRoute = createRoute({
  method: 'get',
  path: '/account/history/{id}',
  request: { params: HistoryIdParamSchema },
  responses: {
    200: { description: 'Entrada', content: json(HistoryEntrySchema) },
    ...NOT_FOUND,
    ...COMMON,
  },
});
const deleteRoute = createRoute({
  method: 'delete',
  path: '/account/history/{id}',
  request: { params: HistoryIdParamSchema },
  responses: { 204: { description: 'Borrada' }, ...NOT_FOUND, ...COMMON },
});
const deleteAllRoute = createRoute({
  method: 'delete',
  path: '/account/history',
  request: { body: { required: true, content: json(HistoryDeleteAllRequest) } },
  responses: {
    200: { description: 'Borrado', content: json(HistoryDeletedSchema) },
    400: error('account.confirm-mismatch'),
    ...COMMON,
  },
});

export function registerHistory(app: OpenAPIHono, deps: AppDeps): void {
  const { unavailable, limit, identifyAccount } = accountAccess(deps);
  const store = deps.historyStore;
  const service = store
    ? createHistoryService({ store, keys: deps.keyStore, now: deps.now })
    : undefined;

  /** Steps 2 and 3, and a service that exists: a session, the account's limits. */
  async function who(c: Context) {
    const identified = await identifyAccount(c);
    if (!('account' in identified)) return identified;
    if (!service) return unavailable(c, 'account.unavailable');
    return { account: identified.account, service };
  }

  app.openapi(saveRoute, async (c) => {
    c.req.valid('json'); // 1. validate (the tool's own schemas, by `tool`)
    const raw: unknown = await c.req.json(); // kept as sent: key order included (research R1)
    const w = await who(c); // 2. identify
    if (!('account' in w)) return w;
    const refused = await limit(c, subjectOf(w.account), 'history-save'); // 3. limit
    if (refused) return refused;
    let outcome;
    try {
      outcome = await w.service.save(w.account, raw); // 4. invoke
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('history.saved', { outcome: outcome.kind }); // 5. measure
    switch (outcome.kind) {
      case 'created':
        return c.json(outcome.summary, 201); // 6. respond
      case 'exists':
        return c.json(outcome.summary, 200);
      case 'organization-inactive':
        return c.json(body('account.organization-inactive'), 403);
      case 'unavailable':
        return c.json(body('history.unavailable'), 403);
      case 'invalid':
        return c.json(body('request.invalid'), 400);
      case 'too-large':
        return c.json(body('history.entry-too-large', { max: outcome.max }), 413);
      case 'full':
        return c.json(body('history.full', { max: outcome.max }), 409);
      case 'conflict':
        return c.json(body('history.id-conflict'), 409);
    }
  });

  app.openapi(listRoute, async (c) => {
    const query = c.req.valid('query');
    const w = await who(c);
    if (!('account' in w)) return w;
    let outcome;
    try {
      outcome = await w.service.list(w.account, query);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    if (outcome.kind === 'invalid-cursor') return c.json(body('request.invalid'), 400);
    return c.json(outcome.value, 200);
  });

  // Before `/{id}`, which would take «export» as an id. Not in the OpenAPI router: the body is written in parts from a cursor (research R7), which
  // the response validation of a typed route would hold in memory first.
  app.get('/account/history/export', async (c) => {
    const w = await who(c);
    if (!('account' in w)) return w;
    const { account, service: history } = w;
    const day = new Date(deps.now()).toISOString().slice(0, 10);
    c.header('Content-Type', 'application/json');
    c.header('Content-Disposition', `attachment; filename="urlkit-history-${day}.json"`);
    deps.logger.info('history.exported', { outcome: 'started' });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(
          encoder.encode(
            `{"exportedAt":${JSON.stringify(new Date(deps.now()).toISOString())},"entries":[`,
          ),
        );
        let first = true;
        try {
          for await (const entry of history.export(account)) {
            controller.enqueue(encoder.encode(`${first ? '' : ','}${JSON.stringify(entry)}`));
            first = false;
          }
          controller.enqueue(encoder.encode(']}'));
          controller.close();
        } catch (e) {
          deps.logger.warn('history.export-failed', { code: 'account.unavailable' });
          controller.error(e);
        }
      },
    });
    return c.body(stream, 200);
  });

  app.openapi(getRoute, async (c) => {
    const { id } = c.req.valid('param');
    const w = await who(c);
    if (!('account' in w)) return w;
    let entry;
    try {
      entry = await w.service.get(w.account, id);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    return entry ? c.json(entry as never, 200) : c.json(body('history.not-found'), 404);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    const w = await who(c);
    if (!('account' in w)) return w;
    let deleted;
    try {
      deleted = await w.service.delete(w.account, id);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('history.deleted', { outcome: deleted ? 'deleted' : 'not-found' });
    return deleted ? c.body(null, 204) : c.json(body('history.not-found'), 404);
  });

  app.openapi(deleteAllRoute, async (c) => {
    const { confirm } = c.req.valid('json');
    const w = await who(c);
    if (!('account' in w)) return w;
    let outcome;
    try {
      outcome = await w.service.deleteAll(w.account, confirm);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    if (outcome.kind === 'confirm-mismatch') return c.json(body('account.confirm-mismatch'), 400);
    deps.logger.info('history.deleted-all', { outcome: 'deleted' });
    return c.json({ deleted: outcome.deleted }, 200);
  });
}
