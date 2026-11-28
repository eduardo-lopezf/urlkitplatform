/**
 * Stripe-Signature verification (009/T010, research R4): HMAC-SHA256 of `<t>.<body>` with the
 * endpoint secret, constant-time comparison and a five-minute tolerance, as Stripe documents it.
 */
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyStripeSignature } from '../../../src/billing/signature.ts';

const SECRET = 'whsec_test_secreto';
const NOW = 1_795_000_000_000;
const BODY = '{"id":"evt_1","type":"customer.subscription.updated"}';
const sign = (t: number, body = BODY, secret = SECRET) =>
  createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
const header = (t: number, ...sigs: string[]) =>
  [`t=${t}`, ...sigs.map((s) => `v1=${s}`)].join(',');
const T = Math.floor(NOW / 1000);

describe('verifyStripeSignature (009)', () => {
  it('accepts a valid signature', () => {
    expect(verifyStripeSignature(BODY, header(T, sign(T)), SECRET, NOW)).toBe(true);
  });

  it('accepts a header with several v1 signatures when one is valid (secret rotation)', () => {
    expect(verifyStripeSignature(BODY, header(T, 'ab'.repeat(32), sign(T)), SECRET, NOW)).toBe(
      true,
    );
  });

  it('accepts the v0 test scheme only as an extra element, never alone', () => {
    expect(verifyStripeSignature(BODY, `t=${T},v0=${sign(T)}`, SECRET, NOW)).toBe(false);
  });

  it.each([
    ['a tampered body', BODY.replace('updated', 'deleted'), header(T, sign(T))],
    ['another secret', BODY, header(T, sign(T, BODY, 'whsec_otro'))],
    ['a timestamp older than five minutes', BODY, header(T - 301, sign(T - 301))],
    ['a timestamp more than five minutes ahead', BODY, header(T + 301, sign(T + 301))],
    ['no header', BODY, undefined],
    ['an empty header', BODY, ''],
    ['a header without v1', BODY, `t=${T}`],
    ['a header without t', BODY, `v1=${sign(T)}`],
    ['a short signature', BODY, header(T, 'abcd')],
    ['a non-hex signature', BODY, header(T, 'z'.repeat(64))],
  ])('rejects %s', (_name, body, value) => {
    expect(verifyStripeSignature(body, value, SECRET, NOW)).toBe(false);
  });

  it('rejects everything without a secret', () => {
    expect(verifyStripeSignature(BODY, header(T, sign(T)), '', NOW)).toBe(false);
  });
});
