/**
 * The two report operations (008, contracts/api-reports.md). Each handler reads as validate,
 * identify (a session for the history, a key for a batch), limit (`reports`), invoke the report
 * service, write the file with presentation/, measure, respond. Nothing is stored: the file exists
 * only in this response (research R1, R8).
 *
 * Plain routes, not typed OpenAPI ones: the 200 is a file, not JSON. The published contract declares
 * them in packages/contracts/src/openapi.ts.
 */
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { BatchReportQuery, HistoryReportQuery, REPORT_FORMAT_VERSION } from '@urlkit/contracts';
import type { AppDeps } from '../../app.ts';
import { createHistoryService } from '../../history/service.ts';
import { reportCsv } from '../../presentation/report-csv.ts';
import { reportHtml } from '../../presentation/report-html.ts';
import { createReportService, type ReportOutcome } from '../../reports/service.ts';
import { accountAccess, body, subjectOf } from './account.ts';
import { applyQuota, identify, quotaExceeded } from './shared.ts';

/** The `lang` of the contract; the texts themselves are presentation/'s (packages/i18n). */
type Lang = 'es' | 'en';

const invalid = (c: Context) => c.json(body('request.invalid'), 400);

/** The file, with the headers of contracts/api-reports.md «Comunes». */
function file(
  c: Context,
  outcome: Extract<ReportOutcome, { kind: 'ok' }>,
  format: 'html' | 'csv',
  lang: Lang,
  name: string,
) {
  c.header('Cache-Control', 'no-store');
  c.header('URLkit-Report-Format', REPORT_FORMAT_VERSION);
  c.header('Content-Disposition', `attachment; filename="${name}.${format}"`);
  c.header('X-Content-Type-Options', 'nosniff');
  if (format === 'html') {
    c.header('Content-Type', 'text/html; charset=utf-8');
    c.header('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    return c.body(reportHtml(outcome.report, lang), 200);
  }
  c.header('Content-Type', 'text/csv; charset=utf-8; header=present');
  return c.body(reportCsv(outcome.report, lang), 200);
}

/** Every refusal of the service, as the contract states it. */
function refusal(c: Context, outcome: Exclude<ReportOutcome, { kind: 'ok' }>) {
  switch (outcome.kind) {
    case 'unavailable':
      return c.json(body('report.unavailable'), 403);
    case 'empty':
      return c.json(body('report.empty'), 422);
    case 'too-many':
      return c.json(
        body('report.too-many-entries', { max: outcome.max, count: outcome.count }),
        422,
      );
    case 'not-found':
      return c.json(body('batch.not-found'), 404);
    case 'not-finished':
      return c.json(body('batch.not-finished'), 409);
  }
}

export function registerReports(app: OpenAPIHono, deps: AppDeps): void {
  const { unavailable, limit, identifyAccount } = accountAccess(deps);
  const historyStore = deps.historyStore;
  const service = historyStore
    ? createReportService({
        history: createHistoryService({ store: historyStore, keys: deps.keyStore, now: deps.now }),
        historyStore,
        batchStore: deps.batchStore,
        keys: deps.keyStore,
        now: deps.now,
      })
    : undefined;

  // Registered before /account/history/{id}, which would take «report» as an id (app.ts).
  app.get('/account/history/report', async (c) => {
    const query = HistoryReportQuery.safeParse(c.req.query()); // 1. validate
    if (!query.success) return invalid(c);
    const identified = await identifyAccount(c); // 2. identify
    if (!('account' in identified)) return identified;
    if (!service) return unavailable(c, 'account.unavailable');
    const refused = await limit(c, subjectOf(identified.account), 'reports'); // 3. limit
    if (refused) return refused;
    const { format, lang, ...filters } = query.data;
    let outcome;
    try {
      outcome = await service.historyReport(identified.account, filters); // 4. invoke
    } catch {
      return unavailable(c, 'account.unavailable');
    }
    deps.logger.info('report.generated', {
      source: 'history',
      format,
      entries: outcome.kind === 'ok' ? outcome.report.count : 0,
      outcome: outcome.kind,
    }); // 5. measure
    if (outcome.kind !== 'ok') return refusal(c, outcome);
    const day = new Date(deps.now()).toISOString().slice(0, 10);
    return file(c, outcome, format, lang, `urlkit-history-report-${day}`); // 6. respond
  });

  app.get('/batches/:id/report', async (c) => {
    const id = c.req.param('id');
    const query = BatchReportQuery.safeParse(c.req.query()); // 1. validate
    if (!query.success || id.length === 0 || id.length > 64) return invalid(c);
    const who = await identify(c, deps, 'batches', 'batches', { requireKey: true }); // 2. identify
    if (!('subject' in who)) return who;
    if (who.subject.type !== 'organization' || !service) {
      c.header('Retry-After', '30');
      return c.json(body('batch.unavailable'), 503);
    }
    const quota = await applyQuota(c, deps, who, 'reports'); // 3. limit
    if (!quota.allowed) return quotaExceeded(c, deps, 'batches', quota, who.subject.type);
    const { format, lang = 'en' } = query.data;
    let outcome;
    try {
      outcome = await service.batchReport(who.subject.organizationId, who.planId, id); // 4. invoke
    } catch {
      deps.logger.warn('batch.unavailable', { code: 'batch.unavailable' });
      c.header('Retry-After', '30');
      return c.json(body('batch.unavailable'), 503);
    }
    deps.logger.info('report.generated', {
      source: 'batch',
      format,
      entries: outcome.kind === 'ok' ? outcome.report.count : 0,
      outcome: outcome.kind,
    }); // 5. measure
    if (outcome.kind !== 'ok') return refusal(c, outcome);
    return file(
      c,
      outcome,
      format,
      lang,
      `urlkit-batch-${outcome.report.source.kind === 'batch' ? outcome.report.source.id : id}-report`,
    ); // 6. respond
  });
}
