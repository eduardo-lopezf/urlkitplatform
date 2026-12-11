/**
 * The personal history (007, contracts/api-history.md). Platform logic, like keys and accounts: the
 * only URL knowledge it uses is the core's `analyzeHost`, for the domain to filter by (research
 * R4). It never runs a tool: an entry is what the page sent and the result it already had (R1).
 *
 * The input and the result are stored as they arrive, so the key order of the tool's response is
 * kept; the tool's own schemas only decide whether they are acceptable.
 */
import { analyzeHost, type StorableToolId } from '@urlkit/core';
import { ITEM_FIELDS, TOOL_REQUESTS, TOOL_RESULTS } from '@urlkit/contracts';
import { z } from '@urlkit/contracts';
import type { Account } from '../account/store.ts';
import type { KeyStore } from '../auth/key-store.ts';
import { historyLimitsFor } from '../quota/plans.ts';
import type {
  HistoryCursor,
  HistoryEntry,
  HistorySelection,
  HistoryStore,
  HistorySummary,
} from './store.ts';

const TOOLS = Object.keys(TOOL_REQUESTS) as StorableToolId[];
const isTool = (value: unknown): value is StorableToolId => TOOLS.includes(value as StorableToolId);
const Envelope = z.object({
  id: z.uuid(),
  tool: z.string(),
  input: z.record(z.string(), z.unknown()),
  result: z.record(z.string(), z.unknown()),
});
const DAY = 86_400_000;

export type SaveOutcome =
  | { kind: 'created' | 'exists'; summary: SummaryView }
  | { kind: 'organization-inactive' }
  | { kind: 'unavailable' }
  | { kind: 'invalid' }
  | { kind: 'too-large'; max: number }
  | { kind: 'conflict' }
  | { kind: 'full'; max: number };

export interface SummaryView {
  id: string;
  tool: StorableToolId;
  domain: string | null;
  primaryUrl: string;
  savedAt: string;
}

export interface ListQuery {
  tool?: StorableToolId | undefined;
  domain?: string | undefined;
  /** `YYYY-MM-DD`, included (UTC). */
  from?: string | undefined;
  /** `YYYY-MM-DD`, included (UTC). */
  to?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

const view = ({ id, tool, domain, primaryUrl, savedAt }: HistorySummary): SummaryView => ({
  id,
  tool,
  domain,
  primaryUrl,
  savedAt: savedAt.toISOString(),
});
const entryView = ({ accountId: _a, sizeBytes: _s, ...e }: HistoryEntry) => ({
  ...e,
  savedAt: e.savedAt.toISOString(),
});

const encodeCursor = (c: HistoryCursor) =>
  Buffer.from(`${c.savedAt.toISOString()}|${c.id}`).toString('base64url');
function decodeCursor(raw: string): HistoryCursor | null {
  const [at, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const savedAt = new Date(at ?? '');
  if (Number.isNaN(savedAt.getTime()) || !z.uuid().safeParse(id).success) return null;
  return { savedAt, id: id ?? '' };
}
const dayStart = (day: string) => new Date(`${day}T00:00:00.000Z`);

export function createHistoryService({
  store,
  keys,
  now,
}: {
  store: HistoryStore;
  keys: KeyStore;
  now: () => number;
}) {
  /** `url`; `a` in diff; `target` in tls and dns: the first item field of the tool (005). */
  const primaryUrlOf = (tool: StorableToolId, input: Record<string, unknown>) =>
    String(input[ITEM_FIELDS[tool][0]] ?? '');

  /** Registrable domain, or the ASCII host without one; null if the URL does not parse. */
  function domainOf(url: string): string | null {
    const host = analyzeHost(url);
    return host.ok ? (host.value.registrable ?? host.value.ascii) : null;
  }

  const sizeOf = (input: unknown, result: unknown) =>
    Buffer.byteLength(JSON.stringify({ input, result }), 'utf8');

  /**
   * The store filter of the list's filters, with the domain normalized as the list does it; the
   * report (008) uses the same, so both select exactly the same entries.
   */
  function selectionOf(q: Pick<ListQuery, 'tool' | 'domain' | 'from' | 'to'>) {
    const domain = q.domain === undefined ? undefined : (domainOf(q.domain) ?? q.domain);
    const filter: HistorySelection = {
      ...(q.tool ? { tool: q.tool } : {}),
      ...(domain ? { domain } : {}),
      ...(q.from ? { from: dayStart(q.from) } : {}),
      ...(q.to ? { before: new Date(dayStart(q.to).getTime() + DAY) } : {}),
    };
    return { filter, domain };
  }

  async function limitsOf(account: Account) {
    const org = await keys.findOrganization(account.organizationId);
    return { org, limits: historyLimitsFor(org?.planId) };
  }

  return {
    primaryUrlOf,
    domainOf,
    sizeOf,

    /** In the order of data-model.md, «Reglas de validación al guardar». */
    async save(account: Account, body: unknown): Promise<SaveOutcome> {
      const { org, limits } = await limitsOf(account);
      if (!org || org.status !== 'active') return { kind: 'organization-inactive' };
      if (!limits) return { kind: 'unavailable' };
      const envelope = Envelope.safeParse(body);
      if (!envelope.success || !isTool(envelope.data.tool)) return { kind: 'invalid' };
      const { id, tool, input, result } = envelope.data;
      if (
        !TOOL_REQUESTS[tool].safeParse(input).success ||
        !TOOL_RESULTS[tool].safeParse(result).success
      )
        return { kind: 'invalid' };
      const sizeBytes = sizeOf(input, result);
      if (sizeBytes > limits.maxEntryBytes) return { kind: 'too-large', max: limits.maxEntryBytes };
      const primaryUrl = primaryUrlOf(tool, input);
      const outcome = await store.insertWithin(
        {
          id,
          accountId: account.id,
          tool,
          domain: domainOf(primaryUrl),
          primaryUrl,
          input,
          result,
          sizeBytes,
          savedAt: new Date(now()),
        },
        limits.maxEntries,
      );
      if (outcome.kind === 'full') return { kind: 'full', max: limits.maxEntries };
      if (outcome.kind === 'conflict') return { kind: 'conflict' };
      return { kind: outcome.kind, summary: view(outcome.entry) };
    },

    selectionOf,

    async list(account: Account, q: ListQuery) {
      const cursor = q.cursor === undefined ? undefined : decodeCursor(q.cursor);
      if (cursor === null) return { kind: 'invalid-cursor' as const };
      const { limits } = await limitsOf(account);
      const page = await store.list(account.id, {
        limit: q.limit,
        ...selectionOf(q).filter,
        ...(cursor ? { cursor } : {}),
      });
      return {
        kind: 'ok' as const,
        value: {
          items: page.items.map(view),
          ...(page.next ? { nextCursor: encodeCursor(page.next) } : {}),
          total: await store.count(account.id),
          max: limits?.maxEntries ?? 0,
        },
      };
    },

    async get(account: Account, id: string) {
      const entry = await store.get(account.id, id);
      return entry ? entryView(entry) : null;
    },

    /** Every entry, oldest first, read in pages (research R7). */
    async *export(account: Account) {
      for await (const entry of store.exportAll(account.id)) yield entryView(entry);
    },

    delete: (account: Account, id: string) => store.delete(account.id, id),

    async deleteAll(account: Account, confirm: string) {
      if (confirm !== 'delete-all') return { kind: 'confirm-mismatch' as const };
      return { kind: 'deleted' as const, deleted: await store.deleteAll(account.id) };
    },

    count: (accountId: string) => store.count(accountId),
  };
}

export type HistoryService = ReturnType<typeof createHistoryService>;
