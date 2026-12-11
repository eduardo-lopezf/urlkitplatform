/**
 * Batches of an organization (005, contracts/api-batches.md, research R4, R9). Organizing a batch
 * is platform logic, like quotas and keys: no URL rule lives here (Principio VIII). Each item is
 * validated with its tool's request schema from the contract and analysed later by the worker
 * through the same `invokeTool()` as the endpoints.
 */
import { ITEM_FIELDS, TOOL_REQUESTS } from '@urlkit/contracts';
import { STORABLE_TOOL_IDS, type StorableToolId } from '@urlkit/core';
import { localize } from '../presentation/localize.ts';
import type { BatchLimits } from '../quota/types.ts';
import type { BatchRecord, BatchStore, NewItem } from './store.ts';

/** `Batch` of the contract. */
export interface BatchView {
  id: string;
  tool: StorableToolId;
  status: BatchRecord['status'];
  counts: { total: number; done: number; error: number; pending: number };
  createdAt: string;
  finishedAt?: string;
  expiresAt: string;
}

export type ItemView =
  | { position: number; status: 'done'; result: Record<string, unknown> }
  | { position: number; status: 'error'; error: Record<string, unknown> }
  | { position: number; status: 'pending' | 'skipped' };

const INVALID_ITEM = { code: 'request.invalid', message: { code: 'request.invalid' } };
const DEFAULT_PAGE = 100;
const MAX_PAGE = 500;
const DEFAULT_LIST = 20;

export function view(batch: BatchRecord): BatchView {
  return {
    id: batch.id,
    tool: batch.tool,
    status: batch.status,
    counts: {
      total: batch.itemCount,
      done: batch.doneCount,
      error: batch.errorCount,
      pending: batch.itemCount - batch.doneCount - batch.errorCount,
    },
    createdAt: batch.createdAt.toISOString(),
    ...(batch.finishedAt ? { finishedAt: batch.finishedAt.toISOString() } : {}),
    expiresAt: batch.expiresAt.toISOString(),
  };
}

const isTool = (tool: string): tool is StorableToolId =>
  (STORABLE_TOOL_IDS as readonly string[]).includes(tool);

/**
 * The common options of a batch, validated by the tool's request schema without the item fields.
 * Unknown fields are refused: in a batch they would apply to every item (research R4).
 */
function validOptions(tool: StorableToolId, options: Record<string, unknown>) {
  const mask = Object.fromEntries(ITEM_FIELDS[tool].map((field) => [field, true as const]));
  const parsed = (
    TOOL_REQUESTS[tool] as unknown as {
      omit(mask: Record<string, true>): {
        strict(): { safeParse(v: unknown): { success: boolean } };
      };
    }
  )
    .omit(mask)
    .strict()
    .safeParse(options);
  return parsed.success;
}

function newItem(
  tool: StorableToolId,
  options: Record<string, unknown>,
  item: Record<string, unknown>,
): NewItem {
  const parsed = TOOL_REQUESTS[tool].safeParse({ ...options, ...item });
  return parsed.success
    ? { input: parsed.data as Record<string, unknown> }
    : { input: null, error: INVALID_ITEM };
}

/** An opaque cursor of the batch list: the last batch of the page. */
const encodeCursor = (batch: BatchRecord) =>
  Buffer.from(`${batch.createdAt.toISOString()}|${batch.id}`).toString('base64url');

function decodeCursor(cursor: string) {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(iso ?? '');
  return id && !Number.isNaN(createdAt.getTime()) ? { createdAt, id } : null;
}

export function createBatchService({ store, now }: { store: BatchStore; now: () => number }) {
  return {
    /**
     * Validates a batch request without storing anything. `invalid` rejects the whole request
     * (FR-006); an item that fails its tool's schema becomes an error item (research R4).
     */
    prepare(input: {
      tool: string;
      options?: Record<string, unknown> | undefined;
      items: Array<Record<string, unknown>>;
      limits: BatchLimits;
    }) {
      const { tool, items, limits } = input;
      const options = input.options ?? {};
      if (!isTool(tool) || items.length === 0 || items.length > limits.itemsPerBatch)
        return { kind: 'invalid' as const };
      if (!validOptions(tool, options)) return { kind: 'invalid' as const };
      return {
        kind: 'ready' as const,
        tool,
        options,
        items: items.map((item) => newItem(tool, options, item)),
      };
    },

    /** Stores a prepared batch; the store checks the concurrent limit atomically (research R7). */
    async save(
      prepared: { tool: StorableToolId; options: Record<string, unknown>; items: NewItem[] },
      who: { organizationId: string; keyId: string },
      limits: BatchLimits,
    ) {
      const batch = await store.create({
        ...who,
        ...prepared,
        now: new Date(now()),
        maxActive: limits.concurrentBatches,
      });
      if (batch === 'too-many-active') return { kind: 'too-many-active' as const };
      return { kind: 'created' as const, batch: view(batch) };
    },

    /** `prepare` and `save` in one step, for callers with no quota in between. */
    async create(input: {
      organizationId: string;
      keyId: string;
      tool: string;
      options?: Record<string, unknown> | undefined;
      items: Array<Record<string, unknown>>;
      limits: BatchLimits;
    }) {
      const prepared = this.prepare(input);
      if (prepared.kind === 'invalid') return prepared;
      return this.save(prepared, input, input.limits);
    },

    async get(organizationId: string, id: string) {
      const batch = await store.get(organizationId, id);
      return batch ? view(batch) : null;
    },

    async list(
      organizationId: string,
      { cursor, limit = DEFAULT_LIST }: { cursor?: string | undefined; limit?: number | undefined },
    ) {
      const before = cursor === undefined ? undefined : decodeCursor(cursor);
      if (before === null) return { batches: [] };
      const page = await store.list(organizationId, {
        limit: limit + 1,
        ...(before ? { before } : {}),
      });
      const shown = page.slice(0, limit);
      const last = shown.at(-1);
      return {
        batches: shown.map(view),
        ...(page.length > limit && last ? { nextCursor: encodeCursor(last) } : {}),
      };
    },

    /** Every position from `cursor`, finished or not, in order (research R9). */
    async results(
      organizationId: string,
      id: string,
      {
        cursor = 0,
        limit = DEFAULT_PAGE,
        lang,
      }: {
        cursor?: number | undefined;
        limit?: number | undefined;
        lang?: 'es' | 'en' | undefined;
      },
    ) {
      const batch = await store.get(organizationId, id);
      if (!batch) return null;
      const size = Math.min(Math.max(1, limit), MAX_PAGE);
      const rows = (await store.items(organizationId, id, cursor, size)) ?? [];
      const items = rows.map((row): ItemView => {
        if (row.status === 'done' && row.result)
          return { position: row.position, status: 'done', result: localize(row.result, lang) };
        if (row.status === 'error' && row.result)
          return { position: row.position, status: 'error', error: localize(row.result, lang) };
        const skipped = batch.status === 'cancelled' && row.status === 'pending';
        return { position: row.position, status: skipped ? 'skipped' : 'pending' };
      });
      const next = cursor + rows.length;
      return {
        batch: view(batch),
        items,
        ...(rows.length > 0 && next < batch.itemCount ? { nextCursor: next } : {}),
      };
    },

    /** `finished` if it had already completed or been cancelled (409 `batch.finished`). */
    async cancel(organizationId: string, id: string) {
      const outcome = await store.cancel(organizationId, id, new Date(now()));
      return outcome === null || outcome === 'finished' ? outcome : view(outcome);
    },

    delete(organizationId: string, id: string) {
      return store.delete(organizationId, id);
    },
  };
}
