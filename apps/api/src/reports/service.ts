/**
 * Reports (008, research R1, R6). Platform logic: reads a source that already exists (the history of
 * an account or a batch of an organization), checks plan, empty and maximum, and builds the rows and
 * the summary. It never runs a tool and never writes anything: a report lives only in memory while
 * the response is written.
 */
import { analyzeHost, type ToolId } from '@urlkit/core';
import { ITEM_FIELDS, REPORT_FORMAT_VERSION } from '@urlkit/contracts';
import type { Account } from '../account/store.ts';
import type { KeyStore } from '../auth/key-store.ts';
import type { BatchStore } from '../batch/store.ts';
import type { HistoryService } from '../history/service.ts';
import type { HistoryStore } from '../history/store.ts';
import { reportLimitsFor } from '../quota/plans.ts';
import { rowOf, type CodeRef } from './rows.ts';
import { summarize, type HistorySelection, type Report, type Row } from './summary.ts';

export type ReportOutcome =
  | { kind: 'ok'; report: Report }
  | { kind: 'unavailable' }
  | { kind: 'empty' }
  | { kind: 'too-many'; max: number; count: number }
  | { kind: 'not-found' }
  | { kind: 'not-finished' };

export interface HistoryReportQuery {
  tool?: ToolId | undefined;
  domain?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

const PAGE = 200;

const versionOf = (result: Record<string, unknown> | null) =>
  typeof result?.catalogVersion === 'string' ? result.catalogVersion : null;

/** Registrable domain, or the ASCII host without one; null if the URL does not parse (as 007). */
function domainOf(url: string | null): string | null {
  if (!url) return null;
  const host = analyzeHost(url);
  return host.ok ? (host.value.registrable ?? host.value.ascii) : null;
}

export function createReportService({
  history,
  historyStore,
  batchStore,
  keys,
  now,
}: {
  history: Pick<HistoryService, 'selectionOf'>;
  historyStore: HistoryStore;
  batchStore: BatchStore;
  keys: Pick<KeyStore, 'findOrganization'>;
  now: () => number;
}) {
  async function limitsOf(organizationId: string) {
    const org = await keys.findOrganization(organizationId);
    return reportLimitsFor(org?.planId);
  }

  return {
    /** The report of the history entries the list's filters select (FR-001). */
    async historyReport(account: Account, q: HistoryReportQuery): Promise<ReportOutcome> {
      const limits = await limitsOf(account.organizationId);
      if (!limits) return { kind: 'unavailable' };
      const { filter, domain } = history.selectionOf(q);
      const rows: Row[] = [];
      const { total } = await historyStore.select(
        account.id,
        filter,
        limits.maxEntries,
        (entry) => {
          // Only the small row is kept; the full result is dropped here (research R6).
          rows.push({
            position: rows.length + 1,
            tool: entry.tool,
            at: entry.savedAt.toISOString(),
            url: entry.primaryUrl,
            domain: entry.domain,
            status: 'done',
            error: null,
            catalogVersion: versionOf(entry.result),
            cells: rowOf(entry.tool, entry.result),
          });
        },
        PAGE,
      );
      if (total === 0) return { kind: 'empty' };
      if (total > limits.maxEntries)
        return { kind: 'too-many', max: limits.maxEntries, count: total };
      const selection: HistorySelection = {
        ...(q.tool ? { tool: q.tool } : {}),
        ...(domain ? { domain } : {}),
        ...(q.from ? { from: q.from } : {}),
        ...(q.to ? { to: q.to } : {}),
      };
      return {
        kind: 'ok',
        report: {
          format: REPORT_FORMAT_VERSION,
          source: { kind: 'history' },
          selection,
          generatedAt: new Date(now()).toISOString(),
          count: rows.length,
          summary: summarize(rows, 'history'),
          rows,
        },
      };
    },

    /**
     * The report of a completed or cancelled batch of the organization (FR-002). The plan is the
     * one the key's identity already carries.
     */
    async batchReport(
      organizationId: string,
      planId: string | undefined,
      id: string,
    ): Promise<ReportOutcome> {
      const limits = reportLimitsFor(planId);
      if (!limits) return { kind: 'unavailable' };
      const batch = await batchStore.get(organizationId, id);
      if (!batch) return { kind: 'not-found' };
      if (batch.status === 'queued' || batch.status === 'running') return { kind: 'not-finished' };
      const total = batch.itemCount;
      if (total > limits.maxEntries)
        return { kind: 'too-many', max: limits.maxEntries, count: total };
      const at = (batch.finishedAt ?? batch.createdAt).toISOString();
      const field = ITEM_FIELDS[batch.tool][0];
      const rows: Row[] = [];
      for (let from = 0; from < total; from += PAGE) {
        const items = await batchStore.reportItems(organizationId, id, from, PAGE);
        if (items === null) return { kind: 'not-found' };
        for (const item of items) {
          const url = item.input ? String(item.input[field] ?? '') || null : null;
          const done = item.status === 'done' && item.result !== null;
          rows.push({
            position: item.position + 1,
            tool: batch.tool,
            at,
            url,
            domain: domainOf(url),
            status: done ? 'done' : item.status === 'error' ? 'error' : 'skipped',
            error:
              item.status === 'error' && item.result
                ? (((item.result as { message?: CodeRef }).message ?? {
                    code: String(item.result.code ?? 'internal.error'),
                  }) as CodeRef)
                : null,
            catalogVersion: done ? versionOf(item.result) : null,
            cells: done ? rowOf(batch.tool, item.result as Record<string, unknown>) : null,
          });
        }
      }
      return {
        kind: 'ok',
        report: {
          format: REPORT_FORMAT_VERSION,
          source: { kind: 'batch', id: batch.id, tool: batch.tool, status: batch.status },
          selection: 'all',
          generatedAt: new Date(now()).toISOString(),
          count: rows.length,
          summary: summarize(rows, 'batch'),
          rows,
        },
      };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
