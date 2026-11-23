/**
 * Retention of batches (005, FR-040, research R10): a batch goes, with its items and their URLs,
 * 24 h after it finishes or is cancelled, and a batch still unfinished 24 h after its creation is
 * cancelled, so nothing stays more than 48 h. The API runs it at start-up and every 5 minutes;
 * both steps are idempotent, so instances need no coordination.
 */
import type { BatchStore } from './store.ts';

export const RETENTION_INTERVAL_MS = 5 * 60 * 1000;

export async function runRetention(store: BatchStore, now: Date = new Date()) {
  const cancelled = await store.cancelStale(now);
  const deleted = await store.deleteExpired(now);
  return { deleted, cancelled };
}
