/**
 * Reference set of URL Reputation (010/T051, SC-002, with the memory budget and the lookup time).
 * Not part of CI: run by hand against the real sources and record the output in
 * specs/010-url-reputation/validation/reference-sets.md.
 *
 *   node apps/api/scripts/reputation-reference.ts [--sample 50] [--sources tweetfeed]
 *
 * For each active source it downloads the list once, the way the adapter does, then takes `--sample`
 * entries of it and as many URLs that no list holds. Each one is checked through `invokeTool`, the
 * same entry point as the endpoint and the batches, and compared with what the list says: listed
 * where the list holds it (SC-002), never «not listed» for a source that was not consulted.
 *
 * It never visits a URL of a list: the chain probe is replaced by one hop that answered, so what is
 * measured is the lookup. The time of following the chain is Redirect Inspector's, measured by 002
 * SC-001. It prints the snapshots' memory (budget: 64 MiB per process) and the lookup times.
 */
import { listEntryKey, type ReputationSource } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { createSafeFetch } from '../src/inspect/safe-fetch.ts';
import { createFileFetcher, createReputationAdapter } from '../src/probes/reputation/refresh.ts';
import { invokeTool, type ToolDeps } from '../src/tools/invoke.ts';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const SAMPLE = Number(arg('sample', '50'));
const wanted = arg('sources', (catalog.reputation?.sources ?? []).map((s) => s.id).join(','))
  .split(',')
  .filter(Boolean);
const sources: ReputationSource[] = (catalog.reputation?.sources ?? []).filter((s) =>
  wanted.includes(s.id),
);
if (sources.length === 0) throw new Error('no source to check');

const log = {
  info: () => {},
  warn: (e: string, f?: object) => console.error(e, f),
  error: () => {},
};
const safeFetch = createSafeFetch();
const fetchFile = createFileFetcher(safeFetch);

/** The URL entries of a list, read as the adapter reads them. */
async function entriesOf(source: ReputationSource): Promise<string[]> {
  const out: string[] = [];
  for (const file of source.files) {
    const got = await fetchFile(file.url, null);
    if (got.kind !== 'ok') throw new Error(`${source.id}: ${got.kind}`);
    const values =
      file.format === 'tweetfeed-json'
        ? (JSON.parse(got.body) as Array<{ type?: string; value?: unknown }>)
            .filter((i) => i.type === 'url' && typeof i.value === 'string')
            .map((i) => i.value as string)
        : got.body.split('\n');
    for (const v of values) {
      const entry = listEntryKey(v, file.format === 'domain-lines' ? 'domain-lines' : 'url-lines');
      if (entry && entry.kind === 'url') out.push(v.trim());
    }
  }
  return out;
}

const pick = <T>(items: T[], n: number) =>
  [...items].sort(() => Math.random() - 0.5).slice(0, Math.min(n, items.length));

const before = process.memoryUsage();
const adapter = createReputationAdapter({ sources, fetchFile, logger: log });
await adapter.refresh();
const after = process.memoryUsage();

const deps = {
  catalog,
  reputation: adapter,
  chainFetcher: () => async (url: string) => ({
    ok: true as const,
    value: {
      chain: {
        input: url,
        hops: [
          {
            index: 0,
            url,
            status: 200,
            type: 'final' as const,
            location: null,
            durationMs: 0,
            flags: [],
          },
        ],
        final: url,
        stopReason: 'final' as const,
        totalMs: 0,
      },
      finalResponse: null,
    },
  }),
} as unknown as ToolDeps;

const times: number[] = [];
let agree = 0;
let total = 0;
const disagreements: string[] = [];
async function check(url: string, expectListedIn: string | null) {
  const started = performance.now();
  const r = await invokeTool('reputation', { url }, deps);
  times.push(performance.now() - started);
  total++;
  if (!r.ok) return void disagreements.push(`${expectListedIn ?? 'none'}: error ${r.error.code}`);
  const states = r.value.hops[0]?.sources ?? [];
  const consulted = r.value.scope.consulted;
  const ok =
    expectListedIn === null
      ? states.every((s) => s.state === 'not-listed') && consulted.length === sources.length
      : states.some((s) => s.sourceId === expectListedIn && s.state === 'listed');
  if (ok) agree++;
  // Only the source and the state are printed: never the URL of a list in a recorded output.
  else
    disagreements.push(
      `${expectListedIn ?? 'none'}: ${states.map((s) => `${s.sourceId}=${s.state}`).join(' ')}`,
    );
}

for (const source of sources) {
  const entries = await entriesOf(source);
  console.warn(
    `${source.id}: ${entries.length} URL entries; sampling ${Math.min(SAMPLE, entries.length)}`,
  );
  for (const url of pick(entries, SAMPLE)) await check(url, source.id);
}
for (let i = 0; i < SAMPLE; i++)
  await check(`https://urlkit-reference-${crypto.randomUUID()}.example/absent?i=${i}`, null);

times.sort((a, b) => a - b);
const p = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))] ?? 0;
const mib = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);
console.warn(`agreement: ${agree}/${total} (${((100 * agree) / total).toFixed(1)} %)`);
for (const d of disagreements) console.warn(`  disagreement: ${d}`);
console.warn(
  `memory after loading: heap +${mib(after.heapUsed - before.heapUsed)} MiB, array buffers +${mib(after.arrayBuffers - before.arrayBuffers)} MiB (budget 64 MiB)`,
);
console.warn(
  `lookup through invokeTool: p50 ${p(0.5).toFixed(2)} ms, p95 ${p(0.95).toFixed(2)} ms`,
);
