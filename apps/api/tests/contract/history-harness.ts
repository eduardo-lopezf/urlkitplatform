/**
 * A signed-in account for the history contract tests (007), and the 200 response of each tool's own
 * endpoint, as the web would save it.
 */
import { randomUUID } from 'node:crypto';
import type { StorableToolId } from '@urlkit/core';
import { RECORD_TYPES, type DnsAnswer, type DnsObservation } from '@urlkit/core';
import { MemoryAccountStore } from '../../src/account/store.ts';
import { MemoryMailer } from '../../src/account/mail/mailer.ts';
import type { AppDeps } from '../../src/app.ts';
import { MemoryKeyStore } from '../../src/auth/key-store.ts';
import { MemoryHistoryStore } from '../../src/history/store.ts';
import { post, T0, testApp } from '../helpers.ts';

const answer = (records: DnsAnswer['records'] = []): DnsAnswer => ({
  rcode: 'NOERROR',
  ad: true,
  ede: [],
  records,
  retriedWithCd: null,
  transportError: false,
});
function observation(name: string): DnsObservation {
  const answers = Object.fromEntries(
    RECORD_TYPES.map((t) => [t, answer()]),
  ) as DnsObservation['answers'];
  answers.A = answer([{ name, type: 'A', ttl: 60, data: '93.184.215.14' }]);
  return {
    observedAt: '2026-11-24T10:00:00.000Z',
    name,
    resolver: 'quad9',
    answers,
    dmarc: answer(),
  };
}

/** The input each tool gets in these tests. */
export const INPUTS: Record<StorableToolId, Record<string, unknown>> = {
  clean: { url: 'https://www.example.com/a?utm_source=x', mode: 'safe', keep: [] },
  parse: { url: 'https://www.example.com/a?b=1' },
  inspect: { url: 'https://www.example.com/' },
  diff: { a: 'https://www.example.com/?a=1', b: 'https://www.example.com/?a=2' },
  explain: { url: 'https://login.example.com/x' },
  headers: { url: 'https://www.example.com/' },
  metadata: { url: 'https://www.example.com/' },
  tls: { target: 'www.example.com' },
  dns: { target: 'www.example.com', scope: 'host' },
  security: { url: 'https://www.example.com/' },
  reputation: { url: 'https://www.example.com/' },
};
export const TOOLS = Object.keys(INPUTS) as StorableToolId[];

export const err = (code: string, params?: Record<string, number>) => ({
  code,
  message: { code, ...(params ? { params } : {}) },
});

export async function historySetup(overrides: Partial<AppDeps> = {}) {
  const keyStore = new MemoryKeyStore();
  const mailer = new MemoryMailer();
  const historyStore = new MemoryHistoryStore();
  const harness = testApp({
    keyStore,
    accountStore: new MemoryAccountStore(),
    mailer,
    historyStore,
    dnsQuerier: () => async (name) => observation(name),
    ...overrides,
  });
  harness.clock.set(T0);

  /** Signs an address in and returns its `Authorization` header and its account id. */
  async function signIn(email: string) {
    const asked = await post(harness.app, '/v1/account/sign-in', { email });
    const { challengeId } = (await asked.json()) as { challengeId: string };
    const code = /\b(\d{6})\b/.exec(mailer.last(email)?.text ?? '')?.[1] ?? '';
    const verified = await post(harness.app, '/v1/account/verify', { challengeId, code });
    const { session } = (await verified.json()) as { session: string };
    const account = await harness.deps.accountStore.findAccountByEmail(email);
    return { auth: { authorization: `Bearer ${session}` }, accountId: account?.id ?? '' };
  }
  const { auth, accountId } = await signIn('h@example.com');

  /** The 200 body of the tool's own endpoint for its test input. */
  async function resultOf(tool: StorableToolId) {
    const res = await post(harness.app, `/v1/${tool}`, INPUTS[tool]);
    if (res.status !== 200) throw new Error(`${tool}: ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
  async function entry(tool: StorableToolId = 'clean') {
    return { id: randomUUID(), tool, input: INPUTS[tool], result: await resultOf(tool) };
  }
  const save = (body: unknown, headers: Record<string, string> = auth) =>
    post(harness.app, '/v1/account/history', body, headers);
  const call = (method: string, path: string, body?: unknown) =>
    harness.app.request(path, {
      method,
      headers: { ...auth, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    ...harness,
    keyStore,
    historyStore,
    auth,
    accountId,
    signIn,
    resultOf,
    entry,
    save,
    call,
  };
}
