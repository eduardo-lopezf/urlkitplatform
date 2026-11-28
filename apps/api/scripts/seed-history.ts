/**
 * Seeds a history for the SC-007 usability check of the 007 (validation/usability.md): signs an
 * address in through the API and Mailpit, runs each tool through its own endpoint, and saves the
 * results as the web would. Only the public API and Mailpit's own API are used, never the database.
 * Not part of CI: run by hand before a session, against a local API with SMTP_URL to Mailpit.
 *
 *   node apps/api/scripts/seed-history.ts --email a1@ejemplo.test
 *     [--api http://localhost:8787] [--mailpit http://localhost:8025]
 *
 * Prints the session token, for the moderator to put in the browser (see the protocol).
 *
 * With `--report <file>` (008, SC-007, specs/008-analysis-reports/validation/usability.md) it saves
 * instead 20 Security Analysis results of the sites in REPORT_URLS, run with a key of the account
 * (the anonymous limit is 10 an hour), downloads their report as a document to <file>, and prints
 * how many entries have a high-severity finding: the answer the participant has to give.
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    api: { type: 'string', default: 'http://localhost:8787' },
    mailpit: { type: 'string', default: 'http://localhost:8025' },
    report: { type: 'string' },
  },
});
if (!values.email) {
  console.error('Falta --email.');
  process.exit(2);
}
const API = `${values.api}/v1`;
const json = { 'content-type': 'application/json' };

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { ...json, ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as never };
}

/** The 6-digit code of the newest mail to the address, from Mailpit's API. */
async function codeFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(
      `${values.mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}&limit=1`,
    );
    const { messages } = (await search.json()) as { messages: Array<{ ID: string }> };
    const id = messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${values.mailpit}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const code = /\b(\d{6})\b/.exec(message.Text)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('No ha llegado el correo a Mailpit.');
}

// 1. Sign in, as the web does.
const asked = await post('/account/sign-in', { email: values.email, lang: 'es' });
if (asked.status !== 202) throw new Error(`sign-in: ${asked.status}`);
const { challengeId } = asked.body as { challengeId: string };
const verified = await post('/account/verify', { challengeId, code: await codeFor(values.email) });
if (verified.status !== 200) throw new Error(`verify: ${verified.status}`);
const { session } = verified.body as { session: string };
const auth = { authorization: `Bearer ${session}` };

/**
 * Sites for the report of SC-007 (008): ordinary sites and the test hosts of badssl.com, whose
 * certificate and HTTP problems give findings of every severity.
 */
const REPORT_URLS = [
  'https://www.wikipedia.org/',
  'https://github.com/',
  'https://www.mozilla.org/',
  'https://www.bbc.com/',
  'https://elpais.com/',
  'https://www.rtve.es/',
  'https://www.boe.es/',
  'https://www.w3.org/',
  'https://expired.badssl.com/',
  'https://self-signed.badssl.com/',
  'https://wrong.host.badssl.com/',
  'https://untrusted-root.badssl.com/',
  'http://http.badssl.com/',
  'https://www.ine.es/',
  'https://www.un.org/',
  'https://europa.eu/',
  'https://developer.mozilla.org/',
  'https://revoked.badssl.com/',
  'https://www.example.com/',
  'https://www.iana.org/',
];

if (values.report) {
  await seedReport(values.report);
  process.stdout.write(`${session}\n`);
  process.exit(0);
}

// 2. Twenty-four analyses of ordinary sites, with the one to find among them (protocol, task).
const URLS = [
  'https://www.wikipedia.org/',
  'https://github.com/',
  'https://www.mozilla.org/',
  'https://www.bbc.com/news',
  'https://elpais.com/',
  'https://www.rtve.es/',
  'https://developer.mozilla.org/es/docs/Web/HTTP',
  'https://www.boe.es/',
  'https://www.ine.es/',
  'https://www.un.org/es/',
  'https://www.europa.eu/',
  'https://www.w3.org/',
];
const TARGET = 'https://tienda-ejemplo.example/oferta?utm_source=boletin&ref=42';
const RUNS: Array<{ tool: string; input: Record<string, unknown> }> = [
  ...URLS.map((url) => ({
    tool: 'clean',
    input: { url: `${url}?utm_source=x`, mode: 'safe', keep: [] },
  })),
  ...URLS.slice(0, 6).map((url) => ({ tool: 'explain', input: { url } })),
  ...URLS.slice(6, 11).map((url) => ({ tool: 'parse', input: { url } })),
];
// The one the participant has to find, saved in the middle, not first nor last.
RUNS.splice(14, 0, { tool: 'explain', input: { url: TARGET } });

let saved = 0;
for (const { tool, input } of RUNS) {
  const ran = await post(`/${tool}`, input);
  if (ran.status !== 200) throw new Error(`${tool}: ${ran.status}`);
  const res = await post(
    '/account/history',
    { id: randomUUID(), tool, input, result: ran.body },
    auth,
  );
  if (res.status !== 201) throw new Error(`history ${tool}: ${res.status}`);
  saved += 1;
}
console.warn(`${saved} entradas guardadas para ${values.email}.`);
process.stdout.write(`${session}\n`);

async function seedReport(file: string) {
  const { writeFile } = await import('node:fs/promises');
  const created = await post('/account/keys', {}, auth);
  if (created.status !== 201) throw new Error(`key: ${created.status}`);
  const keyed = { authorization: `Bearer ${(created.body as { key: string }).key}` };
  for (const url of REPORT_URLS) {
    const ran = await post('/security', { url }, keyed);
    if (ran.status !== 200) throw new Error(`security ${url}: ${ran.status}`);
    const res = await post(
      '/account/history',
      { id: randomUUID(), tool: 'security', input: { url }, result: ran.body },
      auth,
    );
    if (res.status !== 201) throw new Error(`history: ${res.status}`);
  }
  const csv = await fetch(`${API}/account/history/report?format=csv&lang=es`, { headers: auth });
  const [head = '', ...rows] = (await csv.text())
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n');
  const high = head.split(',').indexOf('security_high');
  const withHigh = rows.filter((r) => Number(r.split(',')[high]) > 0).length;
  const lang = values.report?.includes('.en.') ? 'en' : 'es';
  const doc = await fetch(`${API}/account/history/report?format=html&lang=${lang}`, {
    headers: auth,
  });
  if (doc.status !== 200) throw new Error(`report: ${doc.status}`);
  await writeFile(file, await doc.text());
  console.warn(`${REPORT_URLS.length} entradas; con algún hallazgo de gravedad alta: ${withHigh}.`);
  console.warn(`Informe escrito en ${file}.`);
}
