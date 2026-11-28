/**
 * /v1/account (006, contracts/api-account.md): the web's own API. Each handler reads as validate,
 * identify (a session, never a key), limit, invoke the account service, measure, respond.
 * Accounts and sessions are platform logic in `account/`; no URL rule lives here.
 */
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  DeleteAccountRequest,
  EmailChangeRequest,
  EmailChangeVerifyRequest,
  UsageQuerySchema,
  UsageSchema,
  AccountKeyListSchema,
  AccountSchema,
  ChallengeSchema,
  CreatedKeySchema,
  KeyIdParamSchema,
  RevokedKeySchema,
  SessionSchema,
  SignInRequest,
  ToolErrorSchema,
  VerifyRequest,
} from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import type { Account } from '../../account/store.ts';
import {
  MailUnavailableError,
  createAccountService,
  normalizeEmail,
} from '../../account/service.ts';
import { rateLimitHeaders } from '../../quota/limiter.ts';
import { addressHash } from '../../privacy/subject-hash.ts';
import type { QuotaBucket, Subject } from '../../quota/types.ts';
import { identifyAnonymous, quotaExceeded } from './shared.ts';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const error = (description: string) => ({ description, content: json(ToolErrorSchema) });
const COMMON = {
  401: error('Sin sesión (auth.missing) o sesión no válida (auth.invalid)'),
  429: error('Límite de uso alcanzado (quota.exceeded)'),
  503: error('Almacén no disponible (account.unavailable) o correo desactivado (mail.unavailable)'),
};

const signInRoute = createRoute({
  method: 'post',
  path: '/account/sign-in',
  request: { body: { required: true, content: json(SignInRequest) } },
  responses: {
    202: { description: 'Correo enviado', content: json(ChallengeSchema) },
    400: error('Dirección no válida'),
    429: COMMON[429],
    503: COMMON[503],
  },
});
const verifyRoute = createRoute({
  method: 'post',
  path: '/account/verify',
  request: { body: { required: true, content: json(VerifyRequest) } },
  responses: {
    200: { description: 'Sesión abierta', content: json(SessionSchema) },
    400: error('Código incorrecto (account.code-invalid)'),
    410: error('Reto caducado, usado o agotado (account.challenge-expired)'),
    429: COMMON[429],
    503: COMMON[503],
  },
});
const signOutRoute = createRoute({
  method: 'post',
  path: '/account/sign-out',
  responses: { 204: { description: 'Sesión cerrada' }, ...COMMON },
});
const signOutAllRoute = createRoute({
  method: 'post',
  path: '/account/sign-out-all',
  responses: { 204: { description: 'Sesiones cerradas' }, ...COMMON },
});
const getRoute = createRoute({
  method: 'get',
  path: '/account',
  responses: { 200: { description: 'Cuenta', content: json(AccountSchema) }, ...COMMON },
});

const listKeysRoute = createRoute({
  method: 'get',
  path: '/account/keys',
  responses: { 200: { description: 'Claves', content: json(AccountKeyListSchema) }, ...COMMON },
});
const createKeyRoute = createRoute({
  method: 'post',
  path: '/account/keys',
  responses: {
    201: { description: 'Clave creada', content: json(CreatedKeySchema) },
    403: error('Organización desactivada (account.organization-inactive)'),
    409: error('Máximo de claves activas del plan (account.key-limit)'),
    ...COMMON,
  },
});
const revokeKeyRoute = createRoute({
  method: 'post',
  path: '/account/keys/{id}/revoke',
  request: { params: KeyIdParamSchema },
  responses: {
    200: { description: 'Clave revocada', content: json(RevokedKeySchema) },
    404: error('La clave no es de esta organización (account.key-not-found)'),
    ...COMMON,
  },
});

const usageRoute = createRoute({
  method: 'get',
  path: '/account/usage',
  request: { query: UsageQuerySchema },
  responses: {
    200: { description: 'Consumo', content: json(UsageSchema) },
    400: error('Petición no válida'),
    ...COMMON,
  },
});
const emailRoute = createRoute({
  method: 'post',
  path: '/account/email',
  request: { body: { required: true, content: json(EmailChangeRequest) } },
  responses: {
    202: { description: 'Correo enviado', content: json(ChallengeSchema) },
    400: error('Dirección no válida'),
    ...COMMON,
  },
});
const emailVerifyRoute = createRoute({
  method: 'post',
  path: '/account/email/verify',
  request: { body: { required: true, content: json(EmailChangeVerifyRequest) } },
  responses: {
    200: { description: 'Dirección cambiada', content: json(SessionSchema) },
    400: error('Código incorrecto (account.code-invalid)'),
    410: error('Reto caducado, usado o agotado (account.challenge-expired)'),
    ...COMMON,
  },
});
const deleteRoute = createRoute({
  method: 'delete',
  path: '/account',
  request: { body: { required: true, content: json(DeleteAccountRequest) } },
  responses: {
    204: { description: 'Cuenta borrada' },
    400: error('La confirmación no coincide (account.confirm-mismatch)'),
    ...COMMON,
  },
});

export const body = <C extends string>(code: C, params?: Record<string, number>) => ({
  code,
  message: { code, ...(params ? { params } : {}) },
});

/** The organization of an account, as the quota subject of its own requests (research R9). */
export const subjectOf = (account: Account): Subject => ({
  type: 'organization',
  organizationId: account.organizationId,
});

/**
 * What every operation with a session needs (006, research R5): the account service, the 503
 * answers, spending a bucket, and identifying the session. The history routes (007) use it too.
 */
export function accountAccess(deps: AppDeps) {
  const mailer = deps.mailer;
  const service = mailer
    ? createAccountService({
        store: deps.accountStore,
        keys: deps.keyStore,
        mailer,
        limiter: deps.limiter,
        usage: deps.usageStore,
        now: deps.now,
        webOrigin: deps.webOrigin,
        billing: deps.billing?.service ?? null,
      })
    : undefined;

  const unavailable = (c: Context, code: 'account.unavailable' | 'mail.unavailable') => {
    deps.logger.warn(code, { code });
    c.header('Retry-After', code === 'mail.unavailable' ? '60' : '30');
    return c.json(body(code), 503);
  };

  /** Spends one use of a bucket and sets the headers; a Response if it was refused. */
  async function limit(c: Context, subject: Subject, bucket: QuotaBucket) {
    const quota = await deps.limiter.consume(subject, bucket);
    for (const [name, value] of Object.entries(rateLimitHeaders(quota))) c.header(name, value);
    return quota.allowed ? undefined : quotaExceeded(c, deps, 'account', quota, subject.type);
  }

  /**
   * Step 2 of the operations with a session: no header is `auth.missing`, a key or a bad token is
   * `auth.invalid` (after one anonymous use, like a bad key on the tools), a store that does not
   * answer is `account.unavailable`. Then the account's own limit (research R9).
   */
  async function identifyAccount(c: Context) {
    if (!service) return unavailable(c, 'mail.unavailable');
    const authorization = c.req.header('authorization');
    c.header('WWW-Authenticate', 'Bearer');
    if (authorization === undefined) return c.json(body('auth.missing'), 401);
    const who = await service.authenticate(authorization);
    if (who.kind === 'unavailable') return unavailable(c, 'account.unavailable');
    if (who.kind === 'invalid') {
      const refused = await limit(c, identifyAnonymous(c, deps), 'account-sign-in');
      if (refused) return refused;
      deps.logger.info('auth.invalid', { tool: 'account' });
      return c.json(body('auth.invalid'), 401);
    }
    const refused = await limit(c, subjectOf(who.account), 'account');
    return refused ?? who;
  }

  return { service, unavailable, limit, identifyAccount };
}

export function registerAccount(app: OpenAPIHono, deps: AppDeps): void {
  const { service, unavailable, limit, identifyAccount } = accountAccess(deps);

  app.openapi(signInRoute, async (c) => {
    const { email, lang } = c.req.valid('json'); // 1. validate
    if (!service) return unavailable(c, 'mail.unavailable');
    const visitor = identifyAnonymous(c, deps); // 2. identify (anonymous)
    const byVisitor = await limit(c, visitor, 'account-sign-in'); // 3. limits
    if (byVisitor) return byVisitor;
    const address: Subject = {
      type: 'anon-ip',
      hash: addressHash(normalizeEmail(email), deps.secret, new Date(deps.now())),
    };
    const byAddress = await limit(c, address, 'account-sign-in-email');
    if (byAddress) return byAddress;
    try {
      const challenge = await service.signIn(email, lang); // 4. invoke
      deps.logger.info('account.sign-in', { outcome: 'sent' }); // 5. measure
      return c.json(challenge, 202); // 6. respond
    } catch (e) {
      return unavailable(
        c,
        e instanceof MailUnavailableError ? 'mail.unavailable' : 'account.unavailable',
      );
    }
  });

  app.openapi(verifyRoute, async (c) => {
    const input = c.req.valid('json');
    if (!service) return unavailable(c, 'mail.unavailable');
    const refused = await limit(c, identifyAnonymous(c, deps), 'account-sign-in');
    if (refused) return refused;
    let outcome;
    try {
      outcome = await service.verify(input);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('account.verify', { outcome: outcome.kind });
    if (outcome.kind === 'expired') return c.json(body('account.challenge-expired'), 410);
    if (outcome.kind === 'invalid-code')
      return c.json(body('account.code-invalid', { attemptsLeft: outcome.attemptsLeft }), 400);
    return c.json({ session: outcome.token, account: outcome.account }, 200);
  });

  app.openapi(signOutRoute, async (c) => {
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    try {
      await service?.signOut(who.sessionId);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    return c.body(null, 204);
  });

  app.openapi(signOutAllRoute, async (c) => {
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    try {
      await service?.signOutAll(who.account.id);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    return c.body(null, 204);
  });

  app.openapi(getRoute, async (c) => {
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    try {
      return c.json(await service.get(who.account), 200);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
  });

  app.openapi(listKeysRoute, async (c) => {
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    try {
      return c.json({ keys: await service.listKeys(who.account) }, 200);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
  });

  app.openapi(createKeyRoute, async (c) => {
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    let outcome;
    try {
      outcome = await service.createKey(who.account);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('account.key-created', { outcome: outcome.kind });
    if (outcome.kind === 'organization-inactive')
      return c.json(body('account.organization-inactive'), 403);
    if (outcome.kind === 'key-limit') return c.json(body('account.key-limit'), 409);
    return c.json(outcome.key, 201);
  });

  app.openapi(revokeKeyRoute, async (c) => {
    const { id } = c.req.valid('param');
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    let outcome;
    try {
      outcome = await service.revokeKey(who.account, id);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    if (outcome.kind === 'not-found') return c.json(body('account.key-not-found'), 404);
    deps.logger.info('account.key-revoked', { outcome: 'revoked' });
    return c.json(outcome.key, 200);
  });

  app.openapi(usageRoute, async (c) => {
    const query = c.req.valid('query');
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    try {
      return c.json(await service.usage(who.account, query), 200);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
  });

  app.openapi(emailRoute, async (c) => {
    const { email, lang } = c.req.valid('json');
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    // The same mail limit by address as signing in (research R9).
    const address: Subject = {
      type: 'anon-ip',
      hash: addressHash(normalizeEmail(email), deps.secret, new Date(deps.now())),
    };
    const refused = await limit(c, address, 'account-sign-in-email');
    if (refused) return refused;
    try {
      return c.json(await service.changeEmail(who.account, email, lang), 202);
    } catch (e) {
      return unavailable(
        c,
        e instanceof MailUnavailableError ? 'mail.unavailable' : 'account.unavailable',
      );
    }
  });

  app.openapi(emailVerifyRoute, async (c) => {
    const input = c.req.valid('json');
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    let outcome;
    try {
      outcome = await service.verifyEmailChange(who.account, input);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('account.email-change', { outcome: outcome.kind });
    if (outcome.kind === 'expired') return c.json(body('account.challenge-expired'), 410);
    if (outcome.kind === 'invalid-code')
      return c.json(body('account.code-invalid', { attemptsLeft: outcome.attemptsLeft }), 400);
    return c.json({ session: outcome.token, account: outcome.account }, 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { confirm } = c.req.valid('json');
    const who = await identifyAccount(c);
    if (!('account' in who)) return who;
    if (!service) return unavailable(c, 'mail.unavailable');
    let outcome;
    try {
      outcome = await service.delete(who.account, confirm);
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    if (outcome.kind === 'confirm-mismatch') return c.json(body('account.confirm-mismatch'), 400);
    if (outcome.kind === 'billing-unavailable') {
      deps.logger.warn('account.delete-failed', { code: 'billing.unavailable' });
      c.header('Retry-After', '60');
      return c.json(body('billing.unavailable'), 503);
    }
    deps.logger.info('account.deleted', { outcome: 'deleted' });
    return c.body(null, 204);
  });
}
