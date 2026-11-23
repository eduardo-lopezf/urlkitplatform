/**
 * One-time challenges of the accounts (006, research R2): a 6-digit code and a link token, mailed
 * together. Only their SHA-256 is stored; a challenge lives 15 minutes and allows 5 wrong codes,
 * which with the sign-in limits makes guessing a code hopeless.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const CHALLENGE_TTL_MS = 15 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;

export const generateCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const generateLinkToken = () => randomBytes(32).toString('base64url');

export const hashValue = (value: string) => createHash('sha256').update(value).digest();

/** Constant-time comparison of a typed code with the stored hash. */
export function codeMatches(code: string, stored: Buffer): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  return timingSafeEqual(hashValue(code), stored);
}
