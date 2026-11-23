/**
 * Session tokens of the accounts (006, research R1): `uks_<id>_<secret>`, like the API keys
 * (`uk_`, 003 research R2) but never valid where a key is. Only the id and the SHA-256 of the
 * secret are stored. A session lives 30 days after its last use, written at most once an hour.
 */
import { generateKey, hashSecret } from '../auth/key-format.ts';

export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export const TOUCH_EVERY_MS = 60 * 60 * 1000;

const TOKEN = /^uks_([0-9a-hjkmnp-tv-z]{12})_([A-Za-z0-9_-]{43})$/;

export function generateSessionToken() {
  const { id, secret } = generateKey();
  return { token: `uks_${id}_${secret}`, id, secret, secretHash: hashSecret(secret) };
}

export function parseSessionToken(token: string): { id: string; secret: string } | null {
  const match = TOKEN.exec(token);
  return match?.[1] && match[2] ? { id: match[1], secret: match[2] } : null;
}

export const sessionAlive = (lastUsedAt: Date, now: Date) =>
  now.getTime() - lastUsedAt.getTime() < SESSION_IDLE_MS;
