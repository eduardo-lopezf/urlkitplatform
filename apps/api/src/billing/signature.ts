/**
 * Verifies the `Stripe-Signature` header of a webhook (009, research R4), as Stripe documents it:
 * `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" with the endpoint secret>`, possibly with
 * several `v1` while a secret rotates. Constant-time comparison; five minutes of tolerance against
 * replays. It runs on the body exactly as received, before it is parsed.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;
const HEX_SHA256 = /^[0-9a-f]{64}$/;

export function verifyStripeSignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
  now: number,
): boolean {
  if (!header || !secret) return false;
  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [key, value = ''] = part.split('=', 2).map((s) => s.trim());
    if (key === 't' && /^\d+$/.test(value)) timestamp = Number(value);
    else if (key === 'v1' && HEX_SHA256.test(value)) signatures.push(value);
  }
  if (timestamp === undefined || signatures.length === 0) return false;
  if (Math.abs(Math.floor(now / 1000) - timestamp) > TOLERANCE_SECONDS) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some((s) => timingSafeEqual(Buffer.from(s, 'hex'), expected));
}
