/**
 * Respect for the destinations of batch items (005, research R6, FR-016): in each worker process,
 * at most 2 items with the same registrable domain run at once, so a batch can never be used to
 * flood a third party. The turns between batches are in `claim()` of the stores.
 */
import { analyzeHost, parseUrl, type StorableToolId } from '@urlkit/core';

export const PER_DESTINATION = 2;

/** Tools that reach the network; the local ones never touch a destination. */
const NETWORK: ReadonlySet<StorableToolId> = new Set([
  'inspect',
  'headers',
  'metadata',
  'tls',
  'dns',
  'security',
  'reputation',
]);

/**
 * The destination an item reaches: its registrable domain, as the traces record it. An input
 * the core cannot read falls back to itself, which only groups identical inputs; it fails fast.
 */
export function destinationOf(
  tool: StorableToolId,
  input: Record<string, unknown>,
): string | undefined {
  if (!NETWORK.has(tool)) return undefined;
  const raw = String(input.url ?? input.target ?? '');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    const parsed = parseUrl(raw);
    if (parsed.ok) return parsed.value.registrableDomain ?? parsed.value.host.ascii;
  } else {
    const host = analyzeHost(raw.replace(/:\d+$/, ''));
    if (host.ok && host.value.registrable) return host.value.registrable;
  }
  return raw.toLowerCase();
}

/** A counting semaphore per destination. */
export function createDomainGate(limit = PER_DESTINATION) {
  const running = new Map<string, number>();
  const waiting = new Map<string, Array<() => void>>();

  function release(domain: string) {
    const next = waiting.get(domain)?.shift();
    if (next) return next();
    const count = (running.get(domain) ?? 1) - 1;
    if (count <= 0) running.delete(domain);
    else running.set(domain, count);
  }

  return {
    /** Resolves when the item may run; call the returned function when it is done. */
    async acquire(domain: string): Promise<() => void> {
      const count = running.get(domain) ?? 0;
      if (count < limit) running.set(domain, count + 1);
      else
        await new Promise<void>((resolve) => {
          const queue = waiting.get(domain) ?? [];
          queue.push(resolve);
          waiting.set(domain, queue);
        });
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (waiting.get(domain)?.length === 0) waiting.delete(domain);
        release(domain);
      };
    },
  };
}
