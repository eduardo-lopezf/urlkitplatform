/**
 * Storage of batches, their items and the work queue (005, data-model.md, research R1, R5). The
 * service, the worker and the retention sweep depend on this interface; production uses
 * PostgreSQL (`db/batch-store.ts`), tests use `MemoryBatchStore`, like `MemoryKeyStore` in the
 * 003. Both pass `tests/batch-store-behaviour.ts`.
 *
 * Every read and change of a batch takes the organization: a batch of another organization is
 * simply not there (FR-025).
 */
import type { StorableToolId } from '@urlkit/core';
import type { BatchItemStatus, BatchStatus } from '../db/schema.ts';

export type { BatchItemStatus, BatchStatus };

export interface BatchRecord {
  id: string;
  organizationId: string;
  keyId: string;
  tool: StorableToolId;
  status: BatchStatus;
  itemCount: number;
  doneCount: number;
  errorCount: number;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  expiresAt: Date;
}

/** One item as created: its effective input, or the error of an input that failed validation. */
export type NewItem =
  { input: Record<string, unknown> } | { input: null; error: Record<string, unknown> };

export interface ItemRecord {
  position: number;
  status: BatchItemStatus;
  /** The tool's 200 body in `done`, its `ToolError` in `error`, null otherwise. */
  result: Record<string, unknown> | null;
}

/** An item with its effective input, for a report (008); null for an input that failed validation. */
export interface ReportItemRecord extends ItemRecord {
  input: Record<string, unknown> | null;
}

/** An item handed to a worker, with its lease (research R5). */
export interface ClaimedItem {
  batchId: string;
  position: number;
  attempt: number;
  tool: StorableToolId;
  organizationId: string;
  keyId: string;
  input: Record<string, unknown>;
}

export type Outcome =
  | { kind: 'done'; result: Record<string, unknown> }
  | { kind: 'error'; error: Record<string, unknown> };

/** Lifetimes of research R10. */
export const PROCESSING_MS = 24 * 60 * 60 * 1000;
export const RETENTION_MS = 24 * 60 * 60 * 1000;
/** Research R5. */
export const LEASE_MS = 2 * 60 * 1000;
export const MAX_ATTEMPTS = 3;

/** The error an item gets when it never produced an outcome in `MAX_ATTEMPTS` (research R5). */
export const EXHAUSTED: Record<string, unknown> = {
  code: 'internal.error',
  message: { code: 'internal.error' },
};

export interface BatchStore {
  /**
   * Creates a batch with its items in one transaction. With `maxActive`, refuses (returning
   * `'too-many-active'`, storing nothing) when the organization already has that many batches
   * `queued` or `running`; concurrent creations are serialized per organization (research R7).
   */
  create(input: {
    organizationId: string;
    keyId: string;
    tool: StorableToolId;
    options: Record<string, unknown>;
    items: NewItem[];
    now: Date;
    maxActive?: number;
  }): Promise<BatchRecord | 'too-many-active'>;
  get(organizationId: string, id: string): Promise<BatchRecord | null>;
  /** Newest first; `before` continues a previous page. */
  list(
    organizationId: string,
    options: { limit: number; before?: { createdAt: Date; id: string } },
  ): Promise<BatchRecord[]>;
  /** Items with `from <= position < from + limit`, in order; null if the batch is not there. */
  items(
    organizationId: string,
    id: string,
    from: number,
    limit: number,
  ): Promise<ItemRecord[] | null>;
  /** As `items()`, with each item's `input` (008, data-model.md). Never writes. */
  reportItems(
    organizationId: string,
    id: string,
    from: number,
    limit: number,
  ): Promise<ReportItemRecord[] | null>;
  /**
   * Hands out up to `limit` items of one batch: the active batch served longest ago, of an active
   * organization with an active key (research R6, FR-026). Items whose lease expired are handed
   * out again; those that already had `MAX_ATTEMPTS` are closed with `EXHAUSTED` instead.
   */
  claim(options: { now: Date; limit: number }): Promise<ClaimedItem[]>;
  /**
   * Writes the outcome of a claimed item and the batch counts in one transaction, and completes
   * the batch when nothing is left. Returns false, changing nothing, if the item is no longer the
   * caller's: claimed again, or its batch deleted (research R5).
   */
  complete(
    item: Pick<ClaimedItem, 'batchId' | 'position' | 'attempt'>,
    outcome: Outcome,
    now: Date,
  ): Promise<boolean>;
  /** `'finished'` if it was already completed or cancelled; null if it is not there. */
  cancel(organizationId: string, id: string, now: Date): Promise<BatchRecord | 'finished' | null>;
  delete(organizationId: string, id: string): Promise<boolean>;
  /** Deletes the batches whose `expiresAt` has passed, with their items; returns how many. */
  deleteExpired(now: Date): Promise<number>;
  /** Cancels batches still unfinished `PROCESSING_MS` after creation (research R10). */
  cancelStale(now: Date): Promise<number>;
  /** Cancels active batches of inactive organizations or without an active key (FR-026). */
  cancelOrphaned(now: Date): Promise<number>;
  /**
   * For the operator CLI (`batch list`, FR-043): existing batches, newest first, of every
   * organization or one. Never their items, options or results.
   */
  summaries(organizationId?: string): Promise<BatchRecord[]>;
}

const ACTIVE: readonly BatchStatus[] = ['queued', 'running'];

interface MemoryBatch extends BatchRecord {
  lastClaimedAt: Date | null;
  items: Array<{
    status: BatchItemStatus;
    input: Record<string, unknown> | null;
    result: Record<string, unknown> | null;
    attempt: number;
    leaseUntil: Date | null;
  }>;
}

/** In-memory store for tests. `organizationActive` stands in for organizations and keys. */
export class MemoryBatchStore implements BatchStore {
  private readonly batches = new Map<string, MemoryBatch>();
  private sequence = 0;

  private readonly organizationActive: (organizationId: string) => boolean;

  constructor(organizationActive: (organizationId: string) => boolean = () => true) {
    this.organizationActive = organizationActive;
  }

  async create(input: Parameters<BatchStore['create']>[0]) {
    const { organizationId, keyId, tool, items, now, maxActive } = input;
    if (maxActive !== undefined) {
      const active = [...this.batches.values()].filter(
        (b) => b.organizationId === organizationId && ACTIVE.includes(b.status),
      ).length;
      if (active >= maxActive) return 'too-many-active' as const;
    }
    this.sequence += 1;
    const id = `00000000-0000-4000-8000-${String(this.sequence).padStart(12, '0')}`;
    const errorCount = items.filter((i) => i.input === null).length;
    const finished = errorCount === items.length;
    const batch: MemoryBatch = {
      id,
      organizationId,
      keyId,
      tool,
      status: finished ? 'completed' : 'queued',
      itemCount: items.length,
      doneCount: 0,
      errorCount,
      createdAt: now,
      startedAt: null,
      finishedAt: finished ? now : null,
      expiresAt: new Date(now.getTime() + (finished ? RETENTION_MS : PROCESSING_MS + RETENTION_MS)),
      lastClaimedAt: null,
      items: items.map((item) => ({
        status: item.input === null ? 'error' : 'pending',
        input: item.input,
        result: item.input === null ? item.error : null,
        attempt: 0,
        leaseUntil: null,
      })),
    };
    this.batches.set(id, batch);
    return record(batch);
  }

  private own(organizationId: string, id: string) {
    const batch = this.batches.get(id);
    return batch && batch.organizationId === organizationId ? batch : null;
  }

  async get(organizationId: string, id: string) {
    const batch = this.own(organizationId, id);
    return batch ? record(batch) : null;
  }

  async list(organizationId: string, { limit, before }: Parameters<BatchStore['list']>[1]) {
    return [...this.batches.values()]
      .filter((b) => b.organizationId === organizationId)
      .sort(newestFirst)
      .filter((b) => !before || newestFirst(b, before) > 0)
      .slice(0, limit)
      .map(record);
  }

  async items(organizationId: string, id: string, from: number, limit: number) {
    const batch = this.own(organizationId, id);
    if (!batch) return null;
    return batch.items
      .slice(from, from + limit)
      .map((item, i) => ({ position: from + i, status: item.status, result: item.result }));
  }

  async reportItems(organizationId: string, id: string, from: number, limit: number) {
    const batch = this.own(organizationId, id);
    if (!batch) return null;
    return batch.items.slice(from, from + limit).map((item, i) => ({
      position: from + i,
      status: item.status,
      result: item.result,
      input: item.input === null ? null : structuredClone(item.input),
    }));
  }

  async claim({ now, limit }: { now: Date; limit: number }) {
    const claimable = (item: MemoryBatch['items'][number]) =>
      item.status === 'pending' ||
      (item.status === 'running' && item.leaseUntil !== null && item.leaseUntil < now);
    const batch = [...this.batches.values()]
      .filter(
        (b) =>
          ACTIVE.includes(b.status) &&
          this.organizationActive(b.organizationId) &&
          b.items.some(claimable),
      )
      .sort(
        (a, b) =>
          (a.lastClaimedAt?.getTime() ?? -Infinity) - (b.lastClaimedAt?.getTime() ?? -Infinity) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )[0];
    if (!batch) return [];
    for (const item of batch.items)
      if (claimable(item) && item.status === 'running' && item.attempt >= MAX_ATTEMPTS)
        close(batch, item, { kind: 'error', error: EXHAUSTED }, now);
    const claimed: ClaimedItem[] = [];
    batch.items.forEach((item, position) => {
      if (claimed.length >= limit || !claimable(item) || item.input === null) return;
      item.status = 'running';
      item.attempt += 1;
      item.leaseUntil = new Date(now.getTime() + LEASE_MS);
      claimed.push({
        batchId: batch.id,
        position,
        attempt: item.attempt,
        tool: batch.tool,
        organizationId: batch.organizationId,
        keyId: batch.keyId,
        input: item.input,
      });
    });
    batch.lastClaimedAt = now;
    if (batch.status === 'queued' && claimed.length > 0) {
      batch.status = 'running';
      batch.startedAt = now;
    }
    finishIfDone(batch, now);
    return claimed;
  }

  async complete(
    { batchId, position, attempt }: Pick<ClaimedItem, 'batchId' | 'position' | 'attempt'>,
    outcome: Outcome,
    now: Date,
  ) {
    const batch = this.batches.get(batchId);
    const item = batch?.items[position];
    if (!batch || !item || item.status !== 'running' || item.attempt !== attempt) return false;
    close(batch, item, outcome, now);
    finishIfDone(batch, now);
    return true;
  }

  async cancel(organizationId: string, id: string, now: Date) {
    const batch = this.own(organizationId, id);
    if (!batch) return null;
    if (!ACTIVE.includes(batch.status)) return 'finished' as const;
    stop(batch, now);
    return record(batch);
  }

  async delete(organizationId: string, id: string) {
    return this.own(organizationId, id) ? this.batches.delete(id) : false;
  }

  async deleteExpired(now: Date) {
    let deleted = 0;
    for (const [id, batch] of this.batches)
      if (batch.expiresAt <= now) deleted += Number(this.batches.delete(id));
    return deleted;
  }

  async cancelStale(now: Date) {
    let cancelled = 0;
    for (const batch of this.batches.values())
      if (
        ACTIVE.includes(batch.status) &&
        now.getTime() - batch.createdAt.getTime() >= PROCESSING_MS
      ) {
        stop(batch, now);
        cancelled += 1;
      }
    return cancelled;
  }

  async summaries(organizationId?: string) {
    return [...this.batches.values()]
      .filter((b) => organizationId === undefined || b.organizationId === organizationId)
      .sort(newestFirst)
      .map(record);
  }

  async cancelOrphaned(now: Date) {
    let cancelled = 0;
    for (const batch of this.batches.values())
      if (ACTIVE.includes(batch.status) && !this.organizationActive(batch.organizationId)) {
        stop(batch, now);
        cancelled += 1;
      }
    return cancelled;
  }
}

function record(batch: MemoryBatch): BatchRecord {
  const { lastClaimedAt: _last, items: _items, ...rest } = batch;
  return { ...rest };
}

function newestFirst(a: { createdAt: Date; id: string }, b: { createdAt: Date; id: string }) {
  return b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

function close(
  batch: MemoryBatch,
  item: MemoryBatch['items'][number],
  outcome: Outcome,
  _now: Date,
) {
  item.status = outcome.kind === 'done' ? 'done' : 'error';
  item.result = outcome.kind === 'done' ? outcome.result : outcome.error;
  item.leaseUntil = null;
  if (outcome.kind === 'done') batch.doneCount += 1;
  else batch.errorCount += 1;
}

function finishIfDone(batch: MemoryBatch, now: Date) {
  if (batch.status !== 'running') return;
  if (batch.items.some((i) => i.status === 'pending' || i.status === 'running')) return;
  batch.status = 'completed';
  batch.finishedAt = now;
  batch.expiresAt = earlier(batch.expiresAt, now);
}

function stop(batch: MemoryBatch, now: Date) {
  batch.status = 'cancelled';
  batch.finishedAt = now;
  batch.expiresAt = earlier(batch.expiresAt, now);
}

/** The deletion date only ever moves earlier (contracts/api-batches.md). */
function earlier(expiresAt: Date, now: Date) {
  return new Date(Math.min(expiresAt.getTime(), now.getTime() + RETENTION_MS));
}
