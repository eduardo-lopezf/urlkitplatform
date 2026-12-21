/**
 * Builds the published OpenAPI document of /v1 from the Zod schemas (Principio IX). The same
 * schemas validate requests in the API and type the browser's inspect client.
 */
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { CleanRequest, CleanResultSchema } from './v1/clean.ts';
import { LangQuerySchema, ToolErrorSchema, z } from './v1/common.ts';
import { DiffRequest, UrlComparisonSchema } from './v1/diff.ts';
import { ExplainRequest, ExplanationSchema } from './v1/explain.ts';
import { HeadersAnalysisSchema, HeadersRequest } from './v1/headers.ts';
import { MetadataRequest, PageMetadataSchema } from './v1/metadata.ts';
import { TlsAnalysisSchema, TlsRequest } from './v1/tls.ts';
import { DnsLookupSchema, DnsRequest } from './v1/dns.ts';
import { SecurityRequest, SecurityReviewSchema } from './v1/security.ts';
import { ReputationCheckSchema, ReputationRequest } from './v1/reputation.ts';
import { CheckRequest, SmartCheckSchema } from './v1/check.ts';
import { InspectRequest, RedirectChainSchema } from './v1/inspect.ts';
import { MetricsEvent } from './v1/metrics.ts';
import { ParseRequest, ParsedUrlSchema } from './v1/parse.ts';
import {
  BatchCreateRequest,
  BatchIdParamSchema,
  BatchListQuerySchema,
  BatchListSchema,
  BatchResultsQuerySchema,
  BatchResultsSchema,
  BatchSchema,
} from './v1/batches.ts';
import {
  AccountKeyListSchema,
  AccountSchema,
  ChallengeSchema,
  CreatedKeySchema,
  DeleteAccountRequest,
  EmailChangeRequest,
  EmailChangeVerifyRequest,
  KeyIdParamSchema,
  RevokedKeySchema,
  SessionSchema,
  SignInRequest,
  UsageQuerySchema,
  UsageSchema,
  VerifyRequest,
} from './v1/account.ts';
import {
  HistoryDeleteAllRequest,
  HistoryDeletedSchema,
  HistoryEntrySchema,
  HistoryEntrySummarySchema,
  HistoryExportSchema,
  HistoryIdParamSchema,
  HistoryListQuery,
  HistoryListSchema,
  HistorySaveRequest,
} from './v1/history.ts';
import { BatchReportQuery, HistoryReportQuery } from './v1/reports.ts';
import {
  BillingSessionRequest,
  BillingStateSchema,
  CheckoutSchema,
  PortalSchema,
  WebhookReceivedSchema,
} from './v1/billing.ts';

const RATE_LIMIT_HEADERS = {
  'RateLimit-Limit': { schema: { type: 'string' as const } },
  'RateLimit-Remaining': { schema: { type: 'string' as const } },
  'RateLimit-Reset': { schema: { type: 'string' as const } },
};

const json = (schema: z.ZodType) => ({ 'application/json': { schema } });

const badRequest = { description: 'Entrada inválida', content: json(ToolErrorSchema) };
const unauthorized = {
  description:
    'Cabecera `Authorization` presente pero no válida: vacía, con otro esquema, mal formada, inexistente, revocada o de una organización desactivada (auth.invalid). El cuerpo es el mismo en todos los casos. Cada respuesta 401 consume un uso de la cuota anónima de quien la envía.',
  headers: { 'WWW-Authenticate': { schema: { type: 'string' as const } } },
  content: json(ToolErrorSchema),
};
const authUnavailable =
  'No se pudo comprobar la clave porque su almacenamiento no responde (auth.unavailable). Reintenta pasados los segundos de Retry-After. Las peticiones sin clave no se ven afectadas.';
const quotaExceeded = {
  description: 'Límite de uso alcanzado',
  headers: { 'Retry-After': { schema: { type: 'integer' as const } }, ...RATE_LIMIT_HEADERS },
  content: json(ToolErrorSchema),
};

function tool(
  registry: OpenAPIRegistry,
  path: string,
  operationId: string,
  summary: string,
  body: z.ZodType,
  result: z.ZodType,
  description: string,
  extra: { query?: z.ZodObject; okDescription?: string; unavailable?: string } = {},
) {
  registry.registerPath({
    method: 'post',
    path,
    tags: ['tools'],
    operationId,
    summary,
    ...(extra.okDescription === undefined ? {} : { description: extra.okDescription }),
    request: {
      body: { required: true, content: json(body) },
      ...(extra.query ? { query: extra.query } : {}),
    },
    responses: {
      200: { description, headers: RATE_LIMIT_HEADERS, content: json(result) },
      400: badRequest,
      401: unauthorized,
      429: quotaExceeded,
      503: {
        description:
          extra.unavailable === undefined
            ? authUnavailable
            : `${extra.unavailable} ${authUnavailable}`,
        headers: { 'Retry-After': { schema: { type: 'integer' as const } } },
        content: json(ToolErrorSchema),
      },
    },
  });
}

const RETRY_AFTER = { 'Retry-After': { schema: { type: 'integer' as const } } };
const keyRequired = {
  description:
    'Sin cabecera `Authorization` (auth.missing) o con una clave no válida (auth.invalid): los lotes son solo para organizaciones con clave.',
  headers: { 'WWW-Authenticate': { schema: { type: 'string' as const } } },
  content: json(ToolErrorSchema),
};
const batchNotFound = {
  description:
    'El lote no existe para esta organización: nunca existió, se borró, venció o es de otra (batch.not-found). El cuerpo es el mismo en todos los casos.',
  content: json(ToolErrorSchema),
};
const batchLimited = {
  description:
    'Límite por hora de las peticiones a los lotes de la organización (quota.exceeded). Crear un lote cuenta contra su propia cuota diaria, no contra este límite.',
  headers: { ...RETRY_AFTER, ...RATE_LIMIT_HEADERS },
  content: json(ToolErrorSchema),
};
const batchUnavailable = {
  description:
    'No se pudo comprobar la clave (auth.unavailable) o el almacén de lotes no responde (batch.unavailable). Reintenta pasados los segundos de Retry-After. Las herramientas individuales no se ven afectadas.',
  headers: RETRY_AFTER,
  content: json(ToolErrorSchema),
};

/** The six operations of /v1/batches (005, contracts/api-batches.md). They always require a key. */
function batches(registry: OpenAPIRegistry) {
  const common = { tags: ['batches'], security: [{ apiKey: [] }] };
  const byId = { params: BatchIdParamSchema };
  registry.registerPath({
    ...common,
    method: 'post',
    path: '/batches',
    operationId: 'createBatch',
    summary: 'Crear un lote',
    description:
      'Aplica una herramienta a una lista de entradas en segundo plano. Responde sin esperar al análisis. Las entradas y sus resultados se guardan porque lo pide quien crea el lote, y se borran solos 24 horas después de que termine o se cancele (48 horas como mucho desde la creación); se pueden borrar antes. El cuerpo admite hasta 2 MiB. Las entradas cuentan contra la cuota diaria de lotes del plan, no contra los límites de cada herramienta.',
    request: { body: { required: true, content: json(BatchCreateRequest) } },
    responses: {
      202: {
        description: 'Lote creado',
        headers: { Location: { schema: { type: 'string' as const } }, ...RATE_LIMIT_HEADERS },
        content: json(BatchSchema),
      },
      400: {
        description:
          'Herramienta desconocida, lista vacía o con más entradas de las que admite el plan, opciones no válidas (request.invalid) o cuerpo de más de 2 MiB (request.too-large). No se crea ningún lote.',
        content: json(ToolErrorSchema),
      },
      401: keyRequired,
      429: {
        description:
          'Las entradas no caben en lo que queda de la cuota diaria de lotes, o la organización ya tiene en cola o en curso el máximo de lotes simultáneos de su plan (quota.exceeded). No se crea ningún lote.',
        headers: { ...RETRY_AFTER, ...RATE_LIMIT_HEADERS },
        content: json(ToolErrorSchema),
      },
      503: batchUnavailable,
    },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/batches',
    operationId: 'listBatches',
    summary: 'Listar los lotes',
    description:
      'Los lotes de la organización que siguen existiendo, del más reciente al más antiguo.',
    request: { query: BatchListQuerySchema },
    responses: {
      200: { description: 'Lotes', content: json(BatchListSchema) },
      400: badRequest,
      401: keyRequired,
      429: batchLimited,
      503: batchUnavailable,
    },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/batches/{id}',
    operationId: 'getBatch',
    summary: 'Estado de un lote',
    request: byId,
    responses: {
      200: { description: 'Lote', content: json(BatchSchema) },
      401: keyRequired,
      404: batchNotFound,
      429: batchLimited,
      503: batchUnavailable,
    },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/batches/{id}/results',
    operationId: 'getBatchResults',
    summary: 'Resultados de un lote',
    description:
      'Las entradas en orden de posición desde `cursor`, terminadas o no. Cada `result` o `error` es exactamente lo que devolvería el endpoint de la herramienta para esa entrada.',
    request: { ...byId, query: BatchResultsQuerySchema },
    responses: {
      200: { description: 'Resultados', content: json(BatchResultsSchema) },
      400: badRequest,
      401: keyRequired,
      404: batchNotFound,
      429: batchLimited,
      503: batchUnavailable,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: '/batches/{id}/cancel',
    operationId: 'cancelBatch',
    summary: 'Cancelar un lote',
    description:
      'No se analiza ninguna entrada más; los resultados obtenidos siguen disponibles hasta su borrado. No devuelve cuota.',
    request: byId,
    responses: {
      200: { description: 'Lote cancelado', content: json(BatchSchema) },
      401: keyRequired,
      404: batchNotFound,
      409: {
        description: 'El lote ya había terminado o se había cancelado (batch.finished).',
        content: json(ToolErrorSchema),
      },
      429: batchLimited,
      503: batchUnavailable,
    },
  });
  registry.registerPath({
    ...common,
    method: 'delete',
    path: '/batches/{id}',
    operationId: 'deleteBatch',
    summary: 'Borrar un lote',
    description:
      'Borra el lote con sus entradas y resultados, en cualquier estado. No se pueden recuperar.',
    request: byId,
    responses: {
      204: { description: 'Borrado' },
      401: keyRequired,
      404: batchNotFound,
      429: batchLimited,
      503: batchUnavailable,
    },
  });
}

const err = (description: string, extra: Record<string, unknown> = {}) => ({
  description,
  ...extra,
  content: json(ToolErrorSchema),
});
const sessionRequired = err(
  'Sin sesión (auth.missing), o sesión no válida, caducada o de una cuenta borrada (auth.invalid). Una clave de API no es una sesión.',
  { headers: { 'WWW-Authenticate': { schema: { type: 'string' as const } } } },
);
const accountLimited = err('Límite de uso alcanzado (quota.exceeded)', {
  headers: { ...RETRY_AFTER, ...RATE_LIMIT_HEADERS },
});
const accountUnavailable = err(
  'El almacén de cuentas no responde (account.unavailable) o no se pudo comprobar la sesión. Reintenta pasados los segundos de Retry-After.',
  { headers: RETRY_AFTER },
);
const mailUnavailable = err(
  'El correo no se pudo enviar (mail.unavailable); no se crea ningún reto. Reintenta pasados los segundos de Retry-After. Las herramientas y las sesiones abiertas no se ven afectadas.',
  { headers: RETRY_AFTER },
);
const codeErrors = {
  400: err(
    'Código incorrecto (account.code-invalid); message.params.attemptsLeft dice cuántos intentos quedan. También request.invalid.',
  ),
  410: err('El reto caducó, se usó o agotó sus intentos (account.challenge-expired): pide otro.'),
};

/** The operations of /v1/account (006, contracts/api-account.md): the web's own API. */
function account(registry: OpenAPIRegistry) {
  const open = { tags: ['account'], security: [] as Array<Record<string, string[]>> };
  const withSession = { tags: ['account'], security: [{ accountSession: [] }] };
  const common = { 401: sessionRequired, 429: accountLimited, 503: accountUnavailable };
  registry.registerPath({
    ...open,
    method: 'post',
    path: '/account/sign-in',
    operationId: 'signIn',
    summary: 'Pedir acceso a la cuenta',
    description:
      'Envía a la dirección un correo con un código de 6 cifras y un enlace, válidos 15 minutos. Responde igual tenga la dirección cuenta o no; si no la tiene, la cuenta se crea al verificar. Sin contraseñas.',
    request: { body: { required: true, content: json(SignInRequest) } },
    responses: {
      202: { description: 'Correo enviado', content: json(ChallengeSchema) },
      400: badRequest,
      429: accountLimited,
      503: mailUnavailable,
    },
  });
  registry.registerPath({
    ...open,
    method: 'post',
    path: '/account/verify',
    operationId: 'verifySignIn',
    summary: 'Entrar con el código o el enlace',
    description:
      'Abre una sesión. Si la dirección no tenía cuenta, la crea con su organización y el plan trial.',
    request: { body: { required: true, content: json(VerifyRequest) } },
    responses: {
      200: { description: 'Sesión abierta', content: json(SessionSchema) },
      ...codeErrors,
      429: accountLimited,
      503: accountUnavailable,
    },
  });
  for (const [path, operationId, summary] of [
    ['/account/sign-out', 'signOut', 'Salir'],
    ['/account/sign-out-all', 'signOutAll', 'Cerrar todas las sesiones'],
  ] as const)
    registry.registerPath({
      ...withSession,
      method: 'post',
      path,
      operationId,
      summary,
      responses: { 204: { description: 'Hecho' }, ...common },
    });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account',
    operationId: 'getAccount',
    summary: 'La cuenta, su organización y lo que le queda de cada límite',
    responses: { 200: { description: 'Cuenta', content: json(AccountSchema) }, ...common },
  });
  registry.registerPath({
    ...withSession,
    method: 'delete',
    path: '/account',
    operationId: 'deleteAccount',
    summary: 'Borrar la cuenta',
    description:
      'Borra la dirección, las sesiones y los retos; la organización queda desactivada y sus claves dejan de funcionar en menos de un minuto.',
    request: { body: { required: true, content: json(DeleteAccountRequest) } },
    responses: {
      204: { description: 'Cuenta borrada' },
      400: err('La confirmación no coincide (account.confirm-mismatch) o request.invalid'),
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/keys',
    operationId: 'listAccountKeys',
    summary: 'Claves de la organización',
    responses: { 200: { description: 'Claves', content: json(AccountKeyListSchema) }, ...common },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/keys',
    operationId: 'createAccountKey',
    summary: 'Crear una clave',
    description: 'La clave completa solo aparece en esta respuesta.',
    responses: {
      201: { description: 'Clave creada', content: json(CreatedKeySchema) },
      403: err('La organización está desactivada (account.organization-inactive)'),
      409: err('Ya hay el máximo de claves activas del plan (account.key-limit)'),
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/keys/{id}/revoke',
    operationId: 'revokeAccountKey',
    summary: 'Revocar una clave',
    request: { params: KeyIdParamSchema },
    responses: {
      200: { description: 'Clave revocada', content: json(RevokedKeySchema) },
      404: err('La clave no es de esta organización (account.key-not-found)'),
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/usage',
    operationId: 'getAccountUsage',
    summary: 'Consumo por día, herramienta y clave',
    request: { query: UsageQuerySchema },
    responses: {
      200: { description: 'Consumo', content: json(UsageSchema) },
      400: badRequest,
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/email',
    operationId: 'changeAccountEmail',
    summary: 'Pedir el cambio de dirección',
    description:
      'Envía un código a la dirección nueva. Responde igual si esa dirección ya tiene cuenta; entonces el código nunca vale.',
    request: { body: { required: true, content: json(EmailChangeRequest) } },
    responses: {
      202: { description: 'Correo enviado', content: json(ChallengeSchema) },
      400: badRequest,
      401: sessionRequired,
      429: accountLimited,
      503: mailUnavailable,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/email/verify',
    operationId: 'verifyAccountEmail',
    summary: 'Confirmar la dirección nueva',
    description:
      'Cambia la dirección, cierra todas las sesiones, abre una nueva y avisa a la dirección antigua.',
    request: { body: { required: true, content: json(EmailChangeVerifyRequest) } },
    responses: {
      200: { description: 'Dirección cambiada', content: json(SessionSchema) },
      ...codeErrors,
      ...common,
    },
  });
}

/** The operations of /v1/account/history (007, contracts/api-history.md). */
function history(registry: OpenAPIRegistry) {
  const withSession = { tags: ['account'], security: [{ accountSession: [] }] };
  const common = { 401: sessionRequired, 429: accountLimited, 503: accountUnavailable };
  const notFound = err(
    'No hay ninguna entrada con ese identificador en la cuenta (history.not-found)',
  );
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/history',
    operationId: 'saveHistoryEntry',
    summary: 'Guardar un análisis en el historial',
    description:
      'Guarda la entrada y el resultado de una herramienta tal como los envía la página. No vuelve a ejecutar el análisis. Se conserva hasta que la persona lo borra o borra la cuenta. Límite propio por cuenta (`history-save`).',
    request: { body: { required: true, content: json(HistorySaveRequest) } },
    responses: {
      201: { description: 'Guardada', content: json(HistoryEntrySummarySchema) },
      200: {
        description: 'Ese `id` ya estaba guardado en esta cuenta: no se crea otra',
        content: json(HistoryEntrySummarySchema),
      },
      400: badRequest,
      403: err(
        'La organización está desactivada (account.organization-inactive) o su plan no tiene historial (history.unavailable)',
      ),
      409: err(
        'Historial lleno (history.full, con message.params.max) o identificador en uso (history.id-conflict)',
      ),
      413: err(
        'La entrada supera el tamaño máximo del plan (history.entry-too-large, con message.params.max). Nunca se recorta.',
      ),
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/history',
    operationId: 'listHistory',
    summary: 'Historial, de lo más reciente a lo más antiguo',
    request: { query: HistoryListQuery },
    responses: {
      200: { description: 'Historial', content: json(HistoryListSchema) },
      400: badRequest,
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'delete',
    path: '/account/history',
    operationId: 'deleteHistory',
    summary: 'Borrar todo el historial',
    request: { body: { required: true, content: json(HistoryDeleteAllRequest) } },
    responses: {
      200: { description: 'Borrado', content: json(HistoryDeletedSchema) },
      400: err('Falta la confirmación o no es `delete-all` (account.confirm-mismatch)'),
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/history/export',
    operationId: 'exportHistory',
    summary: 'Descargar todo el historial',
    description: 'Un documento JSON con todas las entradas, de la más antigua a la más reciente.',
    responses: {
      200: {
        description: 'Historial completo',
        headers: { 'Content-Disposition': { schema: { type: 'string' as const } } },
        content: json(HistoryExportSchema),
      },
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/history/{id}',
    operationId: 'getHistoryEntry',
    summary: 'Una entrada del historial',
    request: { params: HistoryIdParamSchema },
    responses: {
      200: { description: 'Entrada', content: json(HistoryEntrySchema) },
      404: notFound,
      ...common,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'delete',
    path: '/account/history/{id}',
    operationId: 'deleteHistoryEntry',
    summary: 'Borrar una entrada',
    request: { params: HistoryIdParamSchema },
    responses: { 204: { description: 'Borrada' }, 404: notFound, ...common },
  });
}

/** The two report operations (008, contracts/api-reports.md): a file in the response, never stored. */
function reports(registry: OpenAPIRegistry) {
  const file = {
    description:
      'El informe, como fichero descargable. No se guarda ninguna copia. Lleva las URLs completas analizadas.',
    headers: {
      'Content-Disposition': { schema: { type: 'string' as const } },
      'Cache-Control': { schema: { type: 'string' as const } },
      'URLkit-Report-Format': {
        description: 'Versión del formato del informe',
        schema: { type: 'string' as const },
      },
      ...RATE_LIMIT_HEADERS,
    },
    content: {
      'text/html': { schema: { type: 'string' as const } },
      'text/csv': { schema: { type: 'string' as const } },
    },
  };
  const unavailable = err('El plan de la organización no tiene informes (report.unavailable)');
  const tooMany = err(
    'La selección supera el máximo de entradas por informe del plan (report.too-many-entries, con message.params.max y count). Nunca se recorta.',
  );
  registry.registerPath({
    tags: ['account'],
    security: [{ accountSession: [] }],
    method: 'get',
    path: '/account/history/report',
    operationId: 'getHistoryReport',
    summary: 'Informe del historial',
    description:
      'Genera, sin guardarlo, el informe de las entradas del historial que cumplen los filtros (los de `GET /account/history`). No vuelve a ejecutar ningún análisis. Límite propio por cuenta (`reports`).',
    request: { query: HistoryReportQuery },
    responses: {
      200: file,
      400: badRequest,
      401: sessionRequired,
      403: unavailable,
      422: err(
        'La selección no tiene entradas (report.empty) o supera el máximo de entradas por informe del plan (report.too-many-entries, con message.params.max y count). Nunca se recorta.',
      ),
      429: accountLimited,
      503: accountUnavailable,
    },
  });
  registry.registerPath({
    tags: ['batches'],
    security: [{ apiKey: [] }],
    method: 'get',
    path: '/batches/{id}/report',
    operationId: 'getBatchReport',
    summary: 'Informe de un lote',
    description:
      'Genera, sin guardarlo, el informe de un lote terminado o cancelado, con todas sus entradas en el orden de envío. No cambia el lote ni su plazo de borrado. Límite propio por organización (`reports`).',
    request: { params: BatchIdParamSchema, query: BatchReportQuery },
    responses: {
      200: file,
      400: badRequest,
      401: keyRequired,
      403: unavailable,
      404: batchNotFound,
      409: err('El lote todavía está en cola o en curso (batch.not-finished).'),
      422: tooMany,
      429: err('Límite de uso alcanzado (quota.exceeded)', {
        headers: { ...RETRY_AFTER, ...RATE_LIMIT_HEADERS },
      }),
      503: batchUnavailable,
    },
  });
}

/** The billing operations (009, contracts/api-billing.md). Payment happens on Stripe's pages. */
function billing(registry: OpenAPIRegistry) {
  const withSession = { tags: ['account'], security: [{ accountSession: [] }] };
  const unavailable = err(
    'Los pagos no están disponibles o el proveedor de pagos no responde (billing.unavailable). Reintenta más tarde.',
    { headers: RETRY_AFTER },
  );
  const session = { body: { required: true, content: json(BillingSessionRequest) } };
  registry.registerPath({
    ...withSession,
    method: 'get',
    path: '/account/billing',
    operationId: 'getBilling',
    summary: 'Plan, precio y estado de la suscripción',
    description:
      'El plan vigente de la organización, el plan de pago que puede contratar con su precio mensual y el estado de su suscripción. No consulta al proveedor de pagos.',
    responses: {
      200: { description: 'Estado de facturación', content: json(BillingStateSchema) },
      401: sessionRequired,
      429: accountLimited,
      503: accountUnavailable,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/billing/checkout',
    operationId: 'startCheckout',
    summary: 'Empezar el pago del plan',
    description:
      'Devuelve la página del proveedor de pagos donde se paga. Si la organización ya tiene una suscripción, devuelve la de su gestión: nunca se cobra dos veces. Los datos de pago se introducen solo en esas páginas.',
    request: session,
    responses: {
      200: { description: 'Página del proveedor', content: json(CheckoutSchema) },
      400: badRequest,
      401: sessionRequired,
      403: err('La organización está desactivada (billing.organization-inactive)'),
      429: accountLimited,
      503: unavailable,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/billing/portal',
    operationId: 'openBillingPortal',
    summary: 'Gestionar la suscripción',
    description:
      'Devuelve la página de gestión del proveedor de pagos: facturas, medio de pago, datos de facturación y cancelación.',
    request: session,
    responses: {
      200: { description: 'Página de gestión', content: json(PortalSchema) },
      400: badRequest,
      401: sessionRequired,
      404: err('La organización nunca ha empezado un pago (billing.no-subscription)'),
      429: accountLimited,
      503: unavailable,
    },
  });
  registry.registerPath({
    ...withSession,
    method: 'post',
    path: '/account/billing/sync',
    operationId: 'syncBilling',
    summary: 'Poner al día el plan con el proveedor de pagos',
    description:
      'Lee el estado de la suscripción en el proveedor y aplica el plan que corresponde. La página de la cuenta lo llama al volver de pagar.',
    responses: {
      200: { description: 'Estado de facturación', content: json(BillingStateSchema) },
      401: sessionRequired,
      429: accountLimited,
      503: unavailable,
    },
  });
  registry.registerPath({
    tags: ['billing'],
    security: [],
    method: 'post',
    path: '/billing/webhook',
    operationId: 'receiveBillingEvent',
    summary: 'Avisos del proveedor de pagos',
    description:
      'Solo para el proveedor de pagos (Stripe). Se autentica con la firma de la cabecera `Stripe-Signature`, comprobada antes de leer el cuerpo. Un aviso solo hace que se lea el estado de la suscripción en el proveedor.',
    responses: {
      200: { description: 'Recibido', content: json(WebhookReceivedSchema) },
      400: err('Sin firma o con una firma no válida (billing.signature-invalid); no cambia nada'),
      413: err('Cuerpo de más de 256 KB (request.too-large)'),
      429: err('Límite holgado por IP (quota.exceeded); el proveedor reintenta', {
        headers: { ...RETRY_AFTER, ...RATE_LIMIT_HEADERS },
      }),
      503: err(
        'No se pudo leer el estado en el proveedor (billing.unavailable); el proveedor reintenta',
      ),
    },
  });
}

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'apiKey', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'urlkit-api-key',
    description:
      'Clave de API de una organización en `Authorization: Bearer uk_<id>_<secreto>`. Opcional: sin cabecera, la petición es anónima como siempre. Con una clave válida, la cuota es la del plan de la organización, compartida por todas sus claves, con las mismas cabeceras `RateLimit-*`. Las claves son para integraciones de servidor a servidor: CORS no permite enviarlas desde otros orígenes.',
  });
  registry.registerComponent('securitySchemes', 'accountSession', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'urlkit-account-session',
    description:
      'Sesión de una cuenta en `Authorization: Bearer uks_<id>_<secreto>`, solo para `/v1/account`. La obtiene la página de la cuenta al entrar con el código o el enlace del correo. No es una clave: no vale en las herramientas ni en los lotes, y una clave no vale aquí.',
  });

  tool(
    registry,
    '/clean',
    'cleanUrl',
    'Smart Cleaner',
    CleanRequest,
    CleanResultSchema,
    'Resultado de limpieza',
  );
  tool(
    registry,
    '/parse',
    'parseUrl',
    'URL Parser',
    ParseRequest,
    ParsedUrlSchema,
    'URL analizada',
  );
  tool(registry, '/diff', 'diffUrls', 'URL Diff', DiffRequest, UrlComparisonSchema, 'Comparación');
  tool(
    registry,
    '/explain',
    'explainUrl',
    'Explain URL',
    ExplainRequest,
    ExplanationSchema,
    'Explicación',
    {
      query: LangQuerySchema,
    },
  );
  tool(
    registry,
    '/inspect',
    'inspectRedirects',
    'Redirect Inspector',
    InspectRequest,
    RedirectChainSchema,
    'Cadena de redirecciones. Bloqueos, bucles, tiempos de espera y errores TLS se informan aquí con stopReason, no como error HTTP.',
    {
      okDescription:
        'Sigue la cadena de redirecciones desde el servidor. Límite sin cuenta: 10 por hora y 50 por día por visitante. Destinos internos o privados se bloquean.',
    },
  );

  tool(
    registry,
    '/headers',
    'analyzeHeaders',
    'HTTP Headers',
    HeadersRequest,
    HeadersAnalysisSchema,
    'Análisis de cabeceras. Bloqueos, tiempos de espera y errores TLS se informan aquí con stopReason y error, no como error HTTP.',
    {
      query: LangQuerySchema,
      okDescription:
        'Sigue las redirecciones con las reglas de Redirect Inspector y devuelve el estado y las cabeceras de la respuesta final, en el orden recibido, con la evaluación de las cabeceras de seguridad. Los valores de Set-Cookie nunca se devuelven. Límite sin cuenta: 10 por hora y 50 por día por visitante.',
    },
  );

  tool(
    registry,
    '/metadata',
    'extractMetadata',
    'Metadata',
    MetadataRequest,
    PageMetadataSchema,
    'Metadatos de la página',
    {
      query: LangQuerySchema,
      okDescription:
        'Lee como máximo 1 MiB del documento final y extrae los metadatos por origen y el valor efectivo de una vista previa. No ejecuta scripts. Las URL devueltas son texto: el cliente no debe cargarlas automáticamente. Límite sin cuenta: 10 por hora y 50 por día por visitante.',
    },
  );

  tool(registry, '/tls', 'analyzeTls', 'TLS', TlsRequest, TlsAnalysisSchema, 'Análisis TLS', {
    query: LangQuerySchema,
    okDescription:
      'Conecta a la IP validada del host, completa el handshake y devuelve la cadena de certificados con sus problemas. Un certificado inválido no interrumpe el análisis. Límite sin cuenta: 10 por hora y 50 por día por visitante.',
  });

  tool(registry, '/dns', 'lookupDns', 'DNS', DnsRequest, DnsLookupSchema, 'Consulta DNS', {
    query: LangQuerySchema,
    okDescription:
      'Consulta A, AAAA, CNAME, MX, NS, TXT, CAA y SOA a resolutores validadores fijos por DoH, con el estado DNSSEC. No se acepta un resolutor elegido por el cliente. Se rechazan las IP literales y los nombres de uso especial (400 con dns.ip-literal o dns.special-use). Límite sin cuenta: 10 por hora y 50 por día por visitante.',
    unavailable:
      'Ningún resolutor respondió (dns.unavailable). El cliente puede reintentar; el uso no se descuenta de la cuota.',
  });

  tool(
    registry,
    '/security',
    'reviewSecurity',
    'Security Analysis',
    SecurityRequest,
    SecurityReviewSchema,
    'Revisión de seguridad, posiblemente parcial',
    {
      query: LangQuerySchema,
      okDescription:
        'Reúne en una lista ordenada por gravedad los hallazgos de Explain URL, Redirect Inspector, HTTP Headers, TLS y DNS. No hay nota, puntuación ni veredicto. scope declara qué no se comprueba (reputación, contenido). Cuenta como un único uso. Límite sin cuenta: 10 por hora y 50 por día por visitante.',
    },
  );

  tool(
    registry,
    '/reputation',
    'checkReputation',
    'URL Reputation',
    ReputationRequest,
    ReputationCheckSchema,
    'Comprobación de reputación, posiblemente con listas no consultadas. Bloqueos y cadenas interrumpidas se informan en chain, no como error HTTP.',
    {
      query: LangQuerySchema,
      okDescription:
        'Sigue las redirecciones con las reglas de Redirect Inspector y busca cada salto y su dominio en listas públicas de phishing y malware descargadas por el servidor: nada del enlace se envía a las listas. No hay veredicto: no aparecer en las listas no significa que el enlace sea seguro. Límite sin cuenta: 10 por hora y 50 por día por visitante.',
      unavailable:
        'La comprobación de reputación está desactivada en este servicio (reputation.disabled).',
    },
  );

  tool(
    registry,
    '/check',
    'smartCheck',
    'Smart Check',
    CheckRequest,
    SmartCheckSchema,
    'Comprobación en lenguaje llano, con un nivel que nunca significa «seguro».',
    {
      query: LangQuerySchema,
      okDescription:
        'Con follow false (por defecto) analiza el propio enlace sin red: dominio real, señales de engaño, seguimiento y destino oculto, con el nivel red, yellow o pending y las herramientas recomendadas. Cuenta en el grupo de las herramientas locales. Con follow true (fase 2) sigue además el enlace tal como llega, con las reglas de Redirect Inspector, y busca cada salto alcanzado en las listas de URL Reputation, sin enviarles nada; el nivel puede ser también incomplete o no-signals, y cuenta en el grupo check. Con la reputación desactivada responde 200 con reputation null y el nivel incomplete.',
    },
  );

  batches(registry);
  account(registry);
  history(registry);
  reports(registry);
  billing(registry);

  registry.registerPath({
    method: 'post',
    path: '/metrics/events',
    tags: ['metrics'],
    operationId: 'recordEvent',
    summary: 'Evento de uso anónimo',
    description:
      'Sin cookies ni identificadores. Solo incrementa contadores agregados. Límite de 300 eventos por hora por visitante; la web ignora en silencio las respuestas 429.',
    request: { body: { required: true, content: json(MetricsEvent) } },
    responses: { 204: { description: 'Registrado' }, 400: badRequest, 429: quotaExceeded },
  });

  registry.registerPath({
    method: 'get',
    path: '/openapi.json',
    operationId: 'getOpenApi',
    summary: 'Este contrato',
    responses: { 200: { description: 'Documento OpenAPI' } },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'URL Pocket Knife API',
      version: '1.23.0',
      description:
        'API v1 de URL Pocket Knife. Anónima y gratuita con limitación de tasa por IP seudonimizada. Las URLs enviadas a las herramientas no se almacenan ni se registran. El esquema `apiKey` está declarado desde esta versión y es opcional. La 1.1.0 añade, de forma compatible, las herramientas de análisis técnico de la v2 del producto. La 1.2.0 activa, de forma compatible, las claves de API de organizaciones: sin clave nada cambia. La 1.3.0 añade, de forma compatible, el análisis por lotes para organizaciones con clave. La 1.4.0 añade, de forma compatible, las cuentas de la web (`/v1/account`), con su propia sesión. La 1.5.0 añade, de forma compatible, el historial personal (`/v1/account/history`): solo se guarda lo que la persona pide guardar. La 1.6.0 añade, de forma compatible, los informes del historial y de los lotes, que se generan al pedirlos y no se guardan. La 1.7.0 añade, de forma compatible, los planes de pago por autoservicio (`/v1/account/billing`); el pago se hace en las páginas del proveedor. La 1.8.0 añade, de forma compatible, URL Reputation (`/v1/reputation`): listas públicas consultadas en el servidor, sin enviar el enlace a nadie. La 1.9.0 añade, de forma compatible, `endedReason` al estado del plan de pago (`/v1/account/billing`). La 1.9.1 declara el servidor relativo a quien sirve el contrato; ninguna operación cambia. La 1.10.0 añade, de forma compatible, `rule` a cada salto y `catalogVersion` a la cadena de Redirect Inspector, para los enlaces encubiertos que resuelve el catálogo, y precisa que en ese caso el primer salto de URL Reputation es la URL pedida de verdad; Explain URL añade el aviso `cloaked-link` y sus dos códigos de mensaje, y Security Analysis, el hallazgo `security.cloaked-link`. Metadata añade el aviso `metadata.image-invalid-host`, y Explain URL, la descripción `explain.part.param.wrapper-destination`. Smart Cleaner añade el campo opcional `notice` (`clean.notice.cloaked-link`). La 1.11.0 añade, de forma compatible, Smart Check (`/v1/check`) y el valor `check` en `ToolId`; los lotes y el historial pasan a declarar `StorableToolId`, con los mismos valores que aceptaban. La 1.12.0 añade, de forma compatible, `where` a cada condición de Smart Check (`link` o `destination`, para el destino de un enlace de paso) y el código `check.item.real-domain.wrapped`. La 1.13.0 añade, de forma compatible, `last` y `lastDomain` al destino de Smart Check: la última dirección de la cadena, haya llegado o no. La 1.14.0 añade, de forma compatible, el tipo de salto `refresh-header` y los motivos de fin `challenge` y `computed-redirect`, con sus códigos de mensaje. La 1.15.0 añade, de forma compatible, tres avisos de Explain URL (`backslash`, `invisible-char` y `nested-url-fragment`), con sus códigos de mensaje, y el código de error `url.invalid-char`, que nombra el carácter que impide analizar una URL; `url.invalid` no cambia de significado. La 1.16.0 añade, de forma compatible, cuatro avisos de Explain URL (`unicode-separator-absorbed`, `unicode-separator-mapped`, `app-scheme` y `shared-platform`), con sus códigos de mensaje. La 1.17.0 añade, de forma compatible, ocho avisos informativos de Explain URL (`encoded-destination`, cuatro `payload-*` y tres `secret-*`), con sus códigos de mensaje; los `secret-*` nunca llevan el valor completo. La 1.18.0 añade, de forma compatible, el aviso `wrapper-unreadable` de Explain URL y sus códigos de mensaje, para un envoltorio de Proofpoint cuyo destino no se puede leer. Smart Cleaner, Explain URL y Smart Check leen sin red el destino de los enlaces de Proofpoint URL Defense; el resultado declara la versión del catálogo que lo sabe. La 1.19.0 añade, de forma compatible, `cleaned` al destino de Smart Check: la dirección final sin datos de seguimiento, o `null` si no había nada que quitar. La 1.20.0 añade, de forma compatible, `domains` a la cadena de redirecciones y al destino de Smart Check: cuántos dominios distintos recorre la cadena. La 1.21.0 añade, de forma compatible, el motivo de fin `cookie-loop` y el código `inspect.cookie-loop`: el sitio redirige a sí mismo hasta que el navegador guarda una cookie, y el analizador no las guarda, así que el destino no se ha visto. La 1.22.0 añade, de forma compatible, el motivo de fin y el tipo de salto `form-submit`, el campo `method` del salto y `formAction` y `formDomain` al destino de Smart Check: la página envía un formulario al cargar, y el analizador no lo envía, así que el destino no se ha visto. La 1.23.0 añade, de forma compatible, `location` a cada parámetro que quita Smart Cleaner (`query` o `fragment`): también se quitan los parámetros de seguimiento del catálogo que van en un fragmento con forma de consulta; Explain URL describe esos parámetros con partes `fragment-param` y el código `explain.part.fragment.param`, y URL Diff los ignora con `ignoreTracking`.',
    },
    // Relative to whoever serves the document: the domain lives only in `.env` (001/T110a).
    servers: [{ url: '/v1', description: 'La API que sirve este contrato' }],
    // `{}` keeps every endpoint usable without credentials; activating keys in v3 is additive.
    security: [{}, { apiKey: [] }],
    tags: [
      { name: 'tools' },
      { name: 'batches' },
      { name: 'account' },
      { name: 'billing' },
      { name: 'metrics' },
    ],
  });
}
