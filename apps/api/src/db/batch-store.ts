/**
 * PostgreSQL BatchStore (005, data-model.md, research R1, R5, R6, R7). Same behaviour as
 * MemoryBatchStore (tests/batch-store-behaviour.ts). `batch_items` is the work queue: items are
 * handed out with `FOR UPDATE SKIP LOCKED`, so workers never get the same item, and an outcome is
 * written only by the holder of the item's current attempt.
 */
import { sql, type Kysely, type Transaction } from 'kysely';
import type { StorableToolId } from '@urlkit/core';
import {
  EXHAUSTED,
  LEASE_MS,
  MAX_ATTEMPTS,
  PROCESSING_MS,
  RETENTION_MS,
  type BatchRecord,
  type BatchStore,
  type ClaimedItem,
} from '../batch/store.ts';
import type { Database } from './schema.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE = ['queued', 'running'] as const;
/** Rows per INSERT: 1 000 items × 6 columns stays far below PostgreSQL's 65 535 parameters. */
const CHUNK = 1000;

type Db = Kysely<Database> | Transaction<Database>;

interface BatchRow {
  id: string;
  organization_id: string;
  key_id: string;
  tool: string;
  status: BatchRecord['status'];
  item_count: number;
  done_count: number;
  error_count: number;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  expires_at: Date;
}

const toRecord = (row: BatchRow): BatchRecord => ({
  id: row.id,
  organizationId: row.organization_id,
  keyId: row.key_id,
  tool: row.tool as StorableToolId,
  status: row.status,
  itemCount: row.item_count,
  doneCount: row.done_count,
  errorCount: row.error_count,
  createdAt: row.created_at,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  expiresAt: row.expires_at,
});

const COLUMNS = [
  'id',
  'organization_id',
  'key_id',
  'tool',
  'status',
  'item_count',
  'done_count',
  'error_count',
  'created_at',
  'started_at',
  'finished_at',
  'expires_at',
] as const;

const later = (date: Date, ms: number) => new Date(date.getTime() + ms);

/** Completes a running batch with nothing left to analyse (data-model.md, "Estados"). */
async function finishIfDone(db: Db, batchId: string, now: Date) {
  await sql`
    UPDATE batches SET status = 'completed', finished_at = ${now},
      expires_at = LEAST(expires_at, ${later(now, RETENTION_MS)})
    WHERE id = ${batchId} AND status = 'running'
      AND NOT EXISTS (
        SELECT 1 FROM batch_items WHERE batch_id = ${batchId} AND status IN ('pending', 'running')
      )`.execute(db);
}

/** Cancelled now; the deletion date only ever moves earlier (contracts/api-batches.md). */
function stopped(now: Date) {
  return {
    status: 'cancelled' as const,
    finished_at: now,
    expires_at: sql<Date>`LEAST(expires_at, ${later(now, RETENTION_MS)})`,
  };
}

export function createPgBatchStore(db: Kysely<Database>): BatchStore {
  const own = (organizationId: string, id: string) =>
    db
      .selectFrom('batches')
      .select(COLUMNS)
      .where('id', '=', id)
      .where('organization_id', '=', organizationId);

  return {
    async create({ organizationId, keyId, tool, options, items, now, maxActive }) {
      return db.transaction().execute(async (trx) => {
        if (maxActive !== undefined) {
          // Serializes the creations of one organization, so two at once cannot both fit (R7).
          await sql`SELECT pg_advisory_xact_lock(hashtext(${`batches:${organizationId}`}))`.execute(
            trx,
          );
          const { active } = await trx
            .selectFrom('batches')
            .select((eb) => eb.fn.countAll<string>().as('active'))
            .where('organization_id', '=', organizationId)
            .where('status', 'in', ACTIVE)
            .executeTakeFirstOrThrow();
          if (Number(active) >= maxActive) return 'too-many-active' as const;
        }
        const errorCount = items.filter((item) => item.input === null).length;
        const finished = errorCount === items.length;
        const batch = await trx
          .insertInto('batches')
          .values({
            organization_id: organizationId,
            key_id: keyId,
            tool,
            options: JSON.stringify(options),
            status: finished ? 'completed' : 'queued',
            item_count: items.length,
            error_count: errorCount,
            created_at: now,
            finished_at: finished ? now : null,
            expires_at: later(now, finished ? RETENTION_MS : PROCESSING_MS + RETENTION_MS),
          })
          .returning(COLUMNS)
          .executeTakeFirstOrThrow();
        for (let start = 0; start < items.length; start += CHUNK)
          await trx
            .insertInto('batch_items')
            .values(
              items.slice(start, start + CHUNK).map((item, i) => ({
                batch_id: batch.id,
                position: start + i,
                input: item.input === null ? null : JSON.stringify(item.input),
                status: item.input === null ? ('error' as const) : ('pending' as const),
                result: item.input === null ? JSON.stringify(item.error) : null,
                finished_at: item.input === null ? now : null,
              })),
            )
            .execute();
        return toRecord(batch);
      });
    },

    async get(organizationId, id) {
      if (!UUID.test(id)) return null;
      const row = await own(organizationId, id).executeTakeFirst();
      return row ? toRecord(row) : null;
    },

    async list(organizationId, { limit, before }) {
      let query = db
        .selectFrom('batches')
        .select(COLUMNS)
        .where('organization_id', '=', organizationId)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(limit);
      if (before)
        query = query.where(
          sql<boolean>`(created_at, id) < (${before.createdAt}, ${before.id}::uuid)`,
        );
      return (await query.execute()).map(toRecord);
    },

    async items(organizationId, id, from, limit) {
      if (!UUID.test(id) || !(await own(organizationId, id).executeTakeFirst())) return null;
      const rows = await db
        .selectFrom('batch_items')
        .select(['position', 'status', 'result'])
        .where('batch_id', '=', id)
        .where('position', '>=', from)
        .where('position', '<', from + limit)
        .orderBy('position')
        .execute();
      return rows;
    },

    async reportItems(organizationId, id, from, limit) {
      if (!UUID.test(id) || !(await own(organizationId, id).executeTakeFirst())) return null;
      return db
        .selectFrom('batch_items')
        .select(['position', 'status', 'result', 'input'])
        .where('batch_id', '=', id)
        .where('position', '>=', from)
        .where('position', '<', from + limit)
        .orderBy('position')
        .execute();
    },

    async claim({ now, limit }) {
      return db.transaction().execute(async (trx) => {
        // The active batch served longest ago, of an active organization with an active key (R6,
        // FR-026). Not locked: two workers may serve the same batch, with disjoint items.
        const batch = await sql<{
          id: string;
          tool: string;
          organization_id: string;
          key_id: string;
        }>`
          SELECT b.id, b.tool, b.organization_id, b.key_id
          FROM batches b JOIN organizations o ON o.id = b.organization_id
          WHERE b.status IN ('queued', 'running') AND o.status = 'active'
            AND EXISTS (
              SELECT 1 FROM api_keys k
              WHERE k.organization_id = b.organization_id AND k.revoked_at IS NULL
            )
            AND EXISTS (
              SELECT 1 FROM batch_items i WHERE i.batch_id = b.id
                AND (i.status = 'pending' OR (i.status = 'running' AND i.lease_until < ${now}))
            )
          ORDER BY b.last_claimed_at ASC NULLS FIRST, b.created_at ASC
          LIMIT 1`.execute(trx);
        const chosen = batch.rows[0];
        if (!chosen) return [];

        // Items that never finished in MAX_ATTEMPTS are closed instead of handed out (R5).
        const exhausted = await sql`
          UPDATE batch_items SET status = 'error', result = ${JSON.stringify(EXHAUSTED)}::json,
            lease_until = NULL, finished_at = ${now}
          WHERE batch_id = ${chosen.id} AND status = 'running' AND lease_until < ${now}
            AND attempt >= ${MAX_ATTEMPTS}`.execute(trx);
        const closed = Number(exhausted.numAffectedRows ?? 0n);
        if (closed > 0)
          await sql`UPDATE batches SET error_count = error_count + ${closed} WHERE id = ${chosen.id}`.execute(
            trx,
          );

        const claimed = await sql<{
          position: number;
          attempt: number;
          input: Record<string, unknown>;
        }>`
          WITH picked AS (
            SELECT position FROM batch_items
            WHERE batch_id = ${chosen.id} AND input IS NOT NULL
              AND (status = 'pending' OR (status = 'running' AND lease_until < ${now}))
            ORDER BY position LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          )
          UPDATE batch_items i SET status = 'running', attempt = i.attempt + 1,
            lease_until = ${later(now, LEASE_MS)}
          FROM picked WHERE i.batch_id = ${chosen.id} AND i.position = picked.position
          RETURNING i.position, i.attempt, i.input`.execute(trx);
        const got = claimed.rows.length;
        await sql`
          UPDATE batches SET last_claimed_at = ${now},
            status = CASE WHEN status = 'queued' AND ${got} > 0 THEN 'running' ELSE status END,
            started_at = CASE WHEN started_at IS NULL AND ${got} > 0 THEN ${now}::timestamptz
                              ELSE started_at END
          WHERE id = ${chosen.id}`.execute(trx);
        await finishIfDone(trx, chosen.id, now);
        return claimed.rows
          .sort((a, b) => a.position - b.position)
          .map((row): ClaimedItem => ({
            batchId: chosen.id,
            position: row.position,
            attempt: row.attempt,
            tool: chosen.tool as StorableToolId,
            organizationId: chosen.organization_id,
            keyId: chosen.key_id,
            input: row.input,
          }));
      });
    },

    async complete({ batchId, position, attempt }, outcome, now) {
      return db.transaction().execute(async (trx) => {
        const done = outcome.kind === 'done';
        const written = await trx
          .updateTable('batch_items')
          .set({
            status: done ? 'done' : 'error',
            result: JSON.stringify(done ? outcome.result : outcome.error),
            lease_until: null,
            finished_at: now,
          })
          .where('batch_id', '=', batchId)
          .where('position', '=', position)
          .where('status', '=', 'running')
          .where('attempt', '=', attempt)
          .executeTakeFirst();
        if (Number(written.numUpdatedRows) === 0) return false;
        // Locks the batch row, so the last two outcomes of a batch see each other (R5).
        await trx
          .updateTable('batches')
          .set((eb) =>
            done
              ? { done_count: eb('done_count', '+', 1) }
              : { error_count: eb('error_count', '+', 1) },
          )
          .where('id', '=', batchId)
          .execute();
        await finishIfDone(trx, batchId, now);
        return true;
      });
    },

    async cancel(organizationId, id, now) {
      if (!UUID.test(id)) return null;
      const row = await db
        .updateTable('batches')
        .set(stopped(now))
        .where('id', '=', id)
        .where('organization_id', '=', organizationId)
        .where('status', 'in', ACTIVE)
        .returning(COLUMNS)
        .executeTakeFirst();
      if (row) return toRecord(row);
      return (await own(organizationId, id).executeTakeFirst()) ? 'finished' : null;
    },

    // Deleting takes the item rows first and the batch row last, the order of `complete()` and
    // `claim()`: a cascade from the batch row would take them the other way round and deadlock
    // with a worker writing an outcome (found by quickstart scenario 8, 005/T053).
    async delete(organizationId, id) {
      if (!UUID.test(id)) return false;
      return db.transaction().execute(async (trx) => {
        const owned = await trx
          .selectFrom('batches')
          .select('id')
          .where('id', '=', id)
          .where('organization_id', '=', organizationId)
          .executeTakeFirst();
        if (!owned) return false;
        await trx.deleteFrom('batch_items').where('batch_id', '=', id).execute();
        const result = await trx.deleteFrom('batches').where('id', '=', id).executeTakeFirst();
        return Number(result.numDeletedRows) > 0;
      });
    },

    async deleteExpired(now) {
      return db.transaction().execute(async (trx) => {
        const expired = trx.selectFrom('batches').select('id').where('expires_at', '<=', now);
        await trx.deleteFrom('batch_items').where('batch_id', 'in', expired).execute();
        const result = await trx
          .deleteFrom('batches')
          .where('expires_at', '<=', now)
          .executeTakeFirst();
        return Number(result.numDeletedRows);
      });
    },

    async cancelStale(now) {
      const result = await db
        .updateTable('batches')
        .set(stopped(now))
        .where('status', 'in', ACTIVE)
        .where('created_at', '<=', later(now, -PROCESSING_MS))
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },

    async summaries(organizationId) {
      let query = db
        .selectFrom('batches')
        .select(COLUMNS)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc');
      if (organizationId !== undefined) query = query.where('organization_id', '=', organizationId);
      return (await query.execute()).map(toRecord);
    },

    async cancelOrphaned(now) {
      const result = await db
        .updateTable('batches')
        .set(stopped(now))
        .where('status', 'in', ACTIVE)
        .where((eb) =>
          eb.or([
            eb.exists(
              eb
                .selectFrom('organizations as o')
                .select('o.id')
                .whereRef('o.id', '=', 'batches.organization_id')
                .where('o.status', '=', 'inactive'),
            ),
            eb.not(
              eb.exists(
                eb
                  .selectFrom('api_keys as k')
                  .select('k.id')
                  .whereRef('k.organization_id', '=', 'batches.organization_id')
                  .where('k.revoked_at', 'is', null),
              ),
            ),
          ]),
        )
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },
  };
}
