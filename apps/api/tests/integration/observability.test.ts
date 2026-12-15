import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/node';
import { scrubEvent } from '../../src/observability/errors.ts';
import { safeAttributes } from '../../src/observability/tracing.ts';
import { generateKey } from '../../src/auth/key-format.ts';

const INPUT = [
  'https://ejemplo.com/secret-path?token=abc',
  'secret-path',
  'token=abc',
  '203.0.113.7',
];

describe('error reporting scrubbing', () => {
  it('lets no input field reach the error service', () => {
    const event = {
      event_id: 'e1',
      level: 'error',
      message: 'failed on https://ejemplo.com/secret-path?token=abc',
      request: {
        url: INPUT[0],
        query_string: 'token=abc',
        data: { url: INPUT[0] },
        headers: { 'x-forwarded-for': '203.0.113.7' },
      },
      user: { ip_address: '203.0.113.7' },
      extra: { input: INPUT[0] },
      tags: { url: INPUT[0] },
      contexts: { request: { url: INPUT[0] } },
      breadcrumbs: [{ message: `GET ${INPUT[0]}`, data: { url: INPUT[0] } }],
      exception: {
        values: [
          {
            type: 'TypeError',
            value: `Invalid URL: ${INPUT[0]} from 203.0.113.7`,
            stacktrace: {
              frames: [
                {
                  filename: 'app.ts',
                  function: 'run',
                  lineno: 3,
                  colno: 9,
                  vars: { url: INPUT[0] },
                },
              ],
            },
          },
        ],
      },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of INPUT) expect(scrubbed).not.toContain(needle);
    expect(JSON.parse(scrubbed)).toMatchObject({
      event_id: 'e1',
      exception: {
        values: [
          { type: 'TypeError', stacktrace: { frames: [{ filename: 'app.ts', lineno: 3 }] } },
        ],
      },
    });
  });
});

describe('trace attributes', () => {
  it('keep only registrable domain, status, duration and bounded enums', () => {
    expect(
      safeAttributes({
        'url.registrable_domain': 'ejemplo.com',
        'http.response.status_code': 301,
        'urlkit.duration_ms': 12,
        'urlkit.tool': 'inspect',
        'url.full': INPUT[0],
        'url.path': '/secret-path',
        'client.address': '203.0.113.7',
      }),
    ).toEqual({
      'url.registrable_domain': 'ejemplo.com',
      'http.response.status_code': 301,
      'urlkit.duration_ms': 12,
      'urlkit.tool': 'inspect',
    });
  });

  it('keep the TLS protocol version and nothing else of a certificate (002/T092)', () => {
    expect(
      safeAttributes({
        'tls.protocol': 'TLSv1.3',
        'tls.subject': 'CN=ejemplo.com',
        'tls.fingerprint': 'AB:CD',
        'dns.records': '93.184.215.14',
        'http.headers': 'set-cookie: sid=1',
      }),
    ).toEqual({ 'tls.protocol': 'TLSv1.3' });
  });

  it('keep the tool of a reputation check and nothing of what the lists said (010/T017)', () => {
    expect(
      safeAttributes({
        'urlkit.tool': 'reputation',
        'url.registrable_domain': 'ejemplo.com',
        'reputation.source': 'tweetfeed',
        'reputation.match': 'https://ejemplo.com/secret-path',
      }),
    ).toEqual({ 'urlkit.tool': 'reputation', 'url.registrable_domain': 'ejemplo.com' });
  });

  it('keep the tool of a Smart Check and nothing of its result (011/T016)', () => {
    expect(
      safeAttributes({
        'urlkit.tool': 'check',
        'url.registrable_domain': 'ejemplo.com',
        'check.level': 'red',
        'check.cleaned': 'https://ejemplo.com/secret-path',
      }),
    ).toEqual({ 'urlkit.tool': 'check', 'url.registrable_domain': 'ejemplo.com' });
  });

  it('drop allowed keys whose value looks like a URL or a path', () => {
    expect(safeAttributes({ 'url.registrable_domain': 'https://ejemplo.com/secret-path' })).toEqual(
      {},
    );
  });
});

describe('API keys never reach the error service (003, FR-042)', () => {
  it('scrubs the Authorization header and any key in messages', () => {
    const key = generateKey();
    const event = {
      event_id: 'e2',
      level: 'error',
      message: `verification failed for ${key.key}`,
      request: { headers: { authorization: `Bearer ${key.key}` } },
      extra: { authorization: `Bearer ${key.key}` },
      exception: { values: [{ type: 'Error', value: `bad key ${key.key}` }] },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    expect(scrubbed).not.toContain(key.key);
    expect(scrubbed).not.toContain(key.secret);
  });
});

describe('batch bodies never reach the error service (005, FR-042)', () => {
  it('scrubs the items of a batch request', () => {
    const event = {
      event_id: 'e3',
      level: 'error',
      message: 'batch failed',
      request: {
        url: 'https://api.example/v1/batches',
        data: { tool: 'inspect', items: [{ url: INPUT[0] }] },
      },
      extra: { items: [{ url: INPUT[0] }], input: { url: INPUT[0] } },
      contexts: { batch: { items: [{ url: INPUT[0] }] } },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of INPUT) expect(scrubbed).not.toContain(needle);
  });
});

describe('accounts never reach the error service (006, FR-053)', () => {
  it('scrubs addresses, codes in messages and session tokens', () => {
    const session = `uks_abcdefghjkmn_${'s'.repeat(43)}`;
    const event = {
      event_id: 'e4',
      level: 'error',
      message: `sign-in failed for ana@example.com`,
      request: {
        headers: { authorization: `Bearer ${session}` },
        data: { email: 'ana@example.com', code: '123456' },
      },
      extra: { email: 'ana@example.com', session },
      exception: {
        values: [{ type: 'Error', value: `no session ${session} for ana@example.com` }],
      },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of ['ana@example.com', session, 'abcdefghjkmn', '123456'])
      expect(scrubbed, needle).not.toContain(needle);
  });
});

describe('history entries never reach the error service (007, FR-031)', () => {
  it('scrubs the input and the result of a save', () => {
    const event = {
      event_id: 'e5',
      level: 'error',
      message: 'history save failed',
      request: {
        url: 'https://api.example/v1/account/history',
        data: {
          id: '00000000-0000-4000-8000-000000000000',
          tool: 'clean',
          input: { url: INPUT[0] },
          result: { output: INPUT[0], removed: [{ name: 'token', value: 'abc' }] },
        },
      },
      extra: { entry: { primaryUrl: INPUT[0], result: { finalUrl: INPUT[0] } } },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of INPUT) expect(scrubbed).not.toContain(needle);
  });
});

describe('reports never reach the error service (008, FR-034)', () => {
  it('scrubs the filters of a report request', () => {
    const event = {
      event_id: 'e6',
      level: 'error',
      message: 'report failed',
      request: {
        url: `https://api.example/v1/account/history/report?format=csv&lang=es&domain=${encodeURIComponent(INPUT[0] ?? '')}`,
        query_string: `format=csv&lang=es&domain=${encodeURIComponent(INPUT[0] ?? '')}`,
      },
      extra: { row: { url: INPUT[0], cells: { final: INPUT[0] } } },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of INPUT) {
      expect(scrubbed).not.toContain(needle);
      expect(scrubbed).not.toContain(encodeURIComponent(needle));
    }
  });
});

describe('payments never reach the error service (009, FR-063)', () => {
  it('scrubs a webhook body and the account e-mail', () => {
    const event = {
      event_id: 'e7',
      level: 'error',
      message: 'billing webhook failed',
      request: {
        url: 'https://api.example/v1/billing/webhook',
        headers: { 'stripe-signature': 't=1,v1=abc' },
        data: {
          id: 'evt_1',
          data: { object: { customer_email: 'pago@example.com', url: INPUT[0] } },
        },
      },
      extra: { email: 'pago@example.com' },
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    expect(scrubbed).not.toContain('pago@example.com');
    expect(scrubbed).not.toContain('v1=abc');
    for (const needle of INPUT) expect(scrubbed).not.toContain(needle);
  });
});

describe('apparent secrets of Explain URL never leave the response (012, FR-034)', () => {
  const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMiJ9.abc';
  const URL_WITH_SECRETS = `https://ejemplo.com/r?t=${JWT}&correo=alguien%40example.com`;
  const NEEDLES = [
    JWT,
    'alguien@example.com',
    'alguien%40example.com',
    'secret-jwt',
    'secret-email',
  ];

  it('keep the tool of an explanation and nothing of its signals in traces and metrics', () => {
    const attributes = safeAttributes({
      'urlkit.tool': 'explain',
      'url.registrable_domain': 'ejemplo.com',
      'explain.signals': 'secret-jwt,secret-email',
      'explain.evidence': 't=eyJh…',
      'url.full': URL_WITH_SECRETS,
    });
    expect(attributes).toEqual({
      'urlkit.tool': 'explain',
      'url.registrable_domain': 'ejemplo.com',
    });
    for (const needle of NEEDLES) expect(JSON.stringify(attributes)).not.toContain(needle);
  });

  it('lets neither the value nor the signal reach the error service', () => {
    const event = {
      event_id: 'e8',
      level: 'error',
      message: `explain failed on ${URL_WITH_SECRETS}`,
      request: {
        url: 'https://api.example/v1/explain',
        data: { url: URL_WITH_SECRETS },
      },
      extra: {
        signals: [
          { id: 'secret-jwt', evidence: 't=eyJh…' },
          { id: 'secret-email', evidence: 'correo=algu…' },
        ],
        input: URL_WITH_SECRETS,
      },
      breadcrumbs: [{ message: `POST /v1/explain ${URL_WITH_SECRETS}` }],
    } as unknown as ErrorEvent;
    const scrubbed = JSON.stringify(scrubEvent(event));
    for (const needle of NEEDLES) expect(scrubbed).not.toContain(needle);
  });
});
