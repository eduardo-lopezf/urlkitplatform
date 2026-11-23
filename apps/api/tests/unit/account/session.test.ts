/** Session tokens of the accounts (006/T019, research R1). */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  SESSION_IDLE_MS,
  TOUCH_EVERY_MS,
  generateSessionToken,
  parseSessionToken,
  sessionAlive,
} from '../../../src/account/session.ts';

describe('session tokens (006, research R1)', () => {
  it('has the shape uks_<12 base32>_<43 base64url>, and parses back', () => {
    const token = generateSessionToken();
    expect(token.token).toMatch(/^uks_[0-9a-hjkmnp-tv-z]{12}_[A-Za-z0-9_-]{43}$/);
    expect(parseSessionToken(token.token)).toEqual({ id: token.id, secret: token.secret });
    expect(token.secretHash.equals(createHash('sha256').update(token.secret).digest())).toBe(true);
    expect(generateSessionToken().token).not.toBe(token.token);
  });

  it('refuses every other shape, API keys included', () => {
    const { token } = generateSessionToken();
    for (const bad of [
      '',
      'uks_',
      token.replace('uks_', 'uk_'),
      `${token}x`,
      token.slice(0, -1),
      'Bearer x',
    ])
      expect(parseSessionToken(bad), bad).toBeNull();
  });

  it('is alive for 30 days after its last use, and is touched at most once an hour', () => {
    const used = new Date('2026-11-19T10:00:00Z');
    expect(sessionAlive(used, new Date(used.getTime() + SESSION_IDLE_MS - 1))).toBe(true);
    expect(sessionAlive(used, new Date(used.getTime() + SESSION_IDLE_MS))).toBe(false);
    expect(SESSION_IDLE_MS).toBe(30 * 24 * 3600 * 1000);
    expect(TOUCH_EVERY_MS).toBe(3600 * 1000);
  });
});
