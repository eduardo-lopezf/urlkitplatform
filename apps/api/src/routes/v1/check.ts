import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  CheckRequest,
  LangQuerySchema,
  SmartCheckSchema,
  ToolErrorSchema,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { invokeTool } from '../../tools/invoke.ts';
import { localize } from '../../presentation/localize.ts';
import {
  AUTH_RESPONSES,
  applyQuota,
  badRequest,
  identify,
  measure,
  quotaExceeded,
} from './shared.ts';

const route = createRoute({
  method: 'post',
  path: '/check',
  request: {
    query: LangQuerySchema,
    body: { required: true, content: { 'application/json': { schema: CheckRequest } } },
  },
  responses: {
    200: {
      description: 'Comprobación',
      content: { 'application/json': { schema: SmartCheckSchema } },
    },
    400: {
      description:
        'Entrada inválida, o esquema que no se puede seguir con follow (url.unsupported-scheme)',
      content: { 'application/json': { schema: ToolErrorSchema } },
    },
    429: {
      description: 'Límite de uso alcanzado',
      content: { 'application/json': { schema: ToolErrorSchema } },
    },
    ...AUTH_RESPONSES,
  },
});

/**
 * 011/T022, T038: validate, identify, quota, invoke, measure, respond, like explain.ts. Phase 1 runs
 * without network and counts in `local`; phase 2 (`follow: true`) counts in `check` (research R7).
 * Reputation turned off is not an error here: the result says it was not consulted (FR-027).
 */
export function registerCheck(app: OpenAPIHono, deps: AppDeps): void {
  app.openapi(route, async (c) => {
    const input = c.req.valid('json');
    const { lang } = c.req.valid('query');
    const group = input.follow === true ? 'check' : 'local';
    const who = await identify(c, deps, 'check', group);
    if (!('subject' in who)) return who;
    const { subject } = who;
    const quota = await applyQuota(c, deps, who, group);
    if (!quota.allowed) return quotaExceeded(c, deps, 'check', quota, subject.type);
    const result = await invokeTool('check', input, deps);
    measure(deps, 'check', result);
    return result.ok ? c.json(localize(result.value, lang), 200) : badRequest(c, result.error);
  });
}
