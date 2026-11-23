/**
 * Measurement of the batches (005/T045, SC-001 and SC-003), against a running API and its batch
 * worker. Not part of CI: run by hand and record the output in
 * specs/005-batch-analysis/validation/quality-gates.md.
 *
 *   node apps/api/scripts/batch-load.ts --sc001 <api base URL> --key <file> [--items 1000]
 *   node apps/api/scripts/batch-load.ts --sc003 <api base URL> --key <file> --key2 <file>
 *                                       [--items 1000] [--samples 200]
 *
 * - SC-001: a `security` batch of `--items` entries, the SC-003 site list of the 002 repeated,
 *   timed from creation to `completed` (budget: 30 minutes).
 * - SC-003: the p95 of `--samples` individual requests (`headers` and `clean`, alternated) without
 *   batches, then while two organizations each run a `security` batch of `--items` entries. The
 *   difference must be ≤ 10 %. The individual requests are anonymous, each with its own
 *   documentation-range client IP, so start the API with TRUST_PROXY=1 and call it directly:
 *   behind Caddy that header is replaced and the anonymous quota stops the run.
 *
 * Keys are read from files, never from the command line (like 003/T047). Batches are deleted at
 * the end, so no URL is kept longer than the run.
 */
import { readFileSync } from 'node:fs';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
};
const sites = (
  JSON.parse(readFileSync(new URL('./reference-sets.json', import.meta.url), 'utf8')) as {
    headers: string[];
  }
).headers;
const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ url: sites[i % sites.length] }));
const keyFrom = (file: string | undefined) => {
  if (!file) throw new Error('missing --key <file>');
  return readFileSync(file, 'utf8').trim();
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (xs: number[], p: number) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? NaN;
};

interface Batch {
  id: string;
  status: string;
  counts: { total: number; done: number; error: number; pending: number };
}

async function api(base: string, key: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return text ? (JSON.parse(text) as unknown) : undefined;
}

const create = async (base: string, key: string, n: number) =>
  (await api(base, key, 'POST', '/v1/batches', { tool: 'security', items: items(n) })) as Batch;

/** Polls until the batch is completed or cancelled; returns the seconds since `started`. */
async function finish(base: string, key: string, id: string, started: number) {
  for (;;) {
    const batch = (await api(base, key, 'GET', `/v1/batches/${id}`)) as Batch;
    if (batch.status === 'completed' || batch.status === 'cancelled')
      return { batch, seconds: (performance.now() - started) / 1000 };
    await sleep(5000);
  }
}

async function sc001(base: string, key: string, n: number) {
  const started = performance.now();
  const batch = await create(base, key, n);
  const { batch: done, seconds } = await finish(base, key, batch.id, started);
  await api(base, key, 'DELETE', `/v1/batches/${batch.id}`);
  const minutes = seconds / 60;
  return [
    `**SC-001** · ${new Date().toISOString()} · \`${base}\` · ${n} entradas de \`security\``,
    '',
    `- Estado final: ${done.status}; ${done.counts.done} con resultado, ${done.counts.error} con error.`,
    `- Tiempo hasta terminar: **${minutes.toFixed(1)} min** (objetivo: < 30 min) ${minutes < 30 ? '✅' : '❌'}`,
  ].join('\n');
}

/** p95 of individual requests, alternating `headers` and `clean`, anonymous with rotating IPs. */
async function individual(base: string, samples: number, offset: number) {
  const times: number[] = [];
  for (let i = 0; i < samples; i++) {
    const tool = i % 2 ? 'clean' : 'headers';
    const url = sites[i % sites.length] ?? 'https://example.com/';
    const t0 = performance.now();
    const res = await fetch(`${base}/v1/${tool}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': `198.51.${100 + (offset % 2)}.${(i % 254) + 1}`,
      },
      body: JSON.stringify({ url }),
    });
    await res.arrayBuffer();
    if (res.status === 429)
      throw new Error(
        'individual requests hit the quota: use TRUST_PROXY=1 and call the API directly',
      );
    times.push(performance.now() - t0);
  }
  return percentile(times, 0.95);
}

async function sc003(base: string, keys: [string, string], n: number, samples: number) {
  const baseline = await individual(base, samples, 0);
  const started = performance.now();
  const batches = await Promise.all(keys.map((key) => create(base, key, n)));
  const loaded = await individual(base, samples, 1);
  const finished = await Promise.all(
    batches.map((b, i) => finish(base, keys[i] ?? '', b.id, started)),
  );
  await Promise.all(
    batches.map((b, i) => api(base, keys[i] ?? '', 'DELETE', `/v1/batches/${b.id}`)),
  );
  const change = (loaded - baseline) / baseline;
  return [
    `**SC-003** · ${new Date().toISOString()} · \`${base}\` · ${samples} peticiones individuales por fase, 2 lotes de ${n}`,
    '',
    `- p95 sin lotes: ${baseline.toFixed(0)} ms; con lotes: ${loaded.toFixed(0)} ms.`,
    `- Diferencia: **${(change * 100).toFixed(1)} %** (objetivo: ≤ 10 %) ${change <= 0.1 ? '✅' : '❌'}`,
    `- Los lotes terminaron en ${finished.map((f) => `${(f.seconds / 60).toFixed(1)} min`).join(' y ')}.`,
  ].join('\n');
}

const n = Number(arg('--items') ?? 1000);
const first = arg('--sc001');
const second = arg('--sc003');
if (first)
  process.stdout.write((await sc001(first.replace(/\/$/, ''), keyFrom(arg('--key')), n)) + '\n');
else if (second)
  process.stdout.write(
    (await sc003(
      second.replace(/\/$/, ''),
      [keyFrom(arg('--key')), keyFrom(arg('--key2'))],
      n,
      Number(arg('--samples') ?? 200),
    )) + '\n',
  );
else throw new Error('use --sc001 <api> --key <file>, or --sc003 <api> --key <file> --key2 <file>');
