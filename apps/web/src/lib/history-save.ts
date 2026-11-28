/**
 * Saving a result to the history (007, research R2): the one way from a tool page to the account
 * session. Only SaveToHistory.vue loads this module, with a dynamic import when the person confirms
 * (`pnpm boundaries`), so a tool page reads no session and sends no identifier before that.
 */
import type { ToolId } from '@urlkit/core';
import { accountFetch, sessionToken } from './account-session.ts';

export interface HistoryDraft {
  id: string;
  tool: ToolId;
  input: unknown;
  result: unknown;
}

export type SaveOutcome =
  | { kind: 'saved' }
  | { kind: 'no-session' }
  | { kind: 'error'; code: string; params: Record<string, number>; retryAfter: number }
  | { kind: 'network' };

/** Sends the entry to /v1/account/history with the session, if there is one. */
export async function saveToHistory(draft: HistoryDraft): Promise<SaveOutcome> {
  if (!sessionToken()) return { kind: 'no-session' };
  const res = await accountFetch('/history', { method: 'POST', body: draft });
  if (res.kind === 'ok') return { kind: 'saved' };
  if (res.kind === 'network') return { kind: 'network' };
  if (res.status === 401) return { kind: 'no-session' };
  return { kind: 'error', code: res.code, params: res.params, retryAfter: res.retryAfter };
}
