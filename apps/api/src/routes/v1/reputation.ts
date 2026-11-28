import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { parseUrl } from '@urlkit/core';
import {
  LangQuerySchema,
  ReputationCheckSchema,
  ReputationRequest,
  ToolErrorSchema,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { invokeTool } from '../../tools/invoke.ts';
import { withSpan } from '../../observability/tracing.ts';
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
  path: '/reputation',
  request: {
    query: LangQuerySchema,
    body: { required: true, content: { 'application/json': { schema: ReputationRequest } } },
  },
  responses: {
    ...AUTH_RESPONSES,
    200: {
      description: 'Comprobación de reputación',
      content: { 'application/json': { schema: ReputationCheckSchema } },
    },
    400: {
      description: 'Entrada inválida',
      content: { 'application/json': { schema: ToolErrorSchema } },
    },
    429: {
      description: 'Límite de uso alcanzado',
      content: { 'application/json': { schema: ToolErrorSchema } },
    },
    503: {
      description:
        'Reputación desactivada en este servicio (reputation.disabled) o clave no verificable (auth.unavailable)',
      content: { 'application/json': { schema: ToolErrorSchema } },
    },
  },
});

/** Registrable domain of the input, the most a trace may carry (never path, query or fragment). */
const domainOf = (url: string) => {
  const parsed = parseUrl(url);
  return parsed.ok ? (parsed.value.registrableDomain ?? undefined) : undefined;
};

/**
 * 010/T024: validate, identify, quota, invoke, measure, respond. The one translation of a core error
 * to HTTP is `reputation.disabled` → 503, whose use is given back: the service has no sources, the
 * request did nothing wrong (contracts/api-reputation.md).
 */
export function registerReputation(app: OpenAPIHono, deps: AppDeps): void {
  app.openapi(route, async (c) => {
    const input = c.req.valid('json');
    const { lang } = c.req.valid('query');
    const who = await identify(c, deps, 'reputation', 'reputation');
    if (!('subject' in who)) return who;
    const { subject, planId } = who;
    const quota = await applyQuota(c, deps, who, 'reputation');
    if (!quota.allowed) return quotaExceeded(c, deps, 'reputation', quota, subject.type);
    const result = await withSpan(
      'reputation',
      { 'urlkit.tool': 'reputation', 'url.registrable_domain': domainOf(input.url) },
      async () => invokeTool('reputation', input, deps),
    );
    measure(deps, 'reputation', result);
    if (result.ok) return c.json(localize(result.value, lang), 200);
    if (result.error.code === 'reputation.disabled') {
      await deps.limiter.refund(subject, 'reputation', planId);
      return c.json(localize(result.error, lang), 503);
    }
    return badRequest(c, result.error);
  });
}
