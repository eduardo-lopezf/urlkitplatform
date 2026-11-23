/** One-time challenges of the accounts (006/T018, research R2). */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_TTL_MS,
  MAX_FAILED_ATTEMPTS,
  codeMatches,
  generateCode,
  generateLinkToken,
  hashValue,
} from '../../../src/account/challenge.ts';

describe('challenges (006, research R2)', () => {
  it('makes 6-digit codes and 32-byte base64url link tokens, all different', () => {
    const codes = new Set(Array.from({ length: 200 }, generateCode));
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(190);
    const link = generateLinkToken();
    expect(link).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateLinkToken()).not.toBe(link);
  });

  it('stores only the SHA-256 of a code or a token', () => {
    expect(hashValue('123456').equals(createHash('sha256').update('123456').digest())).toBe(true);
    expect(hashValue('123456')).toHaveLength(32);
  });

  it('compares a code with its hash, and refuses anything else', () => {
    const stored = hashValue('012345');
    expect(codeMatches('012345', stored)).toBe(true);
    expect(codeMatches('012346', stored)).toBe(false);
    expect(codeMatches('12345', stored)).toBe(false);
    expect(codeMatches('', stored)).toBe(false);
  });

  it('lives 15 minutes and allows 5 failed attempts', () => {
    expect(CHALLENGE_TTL_MS).toBe(15 * 60 * 1000);
    expect(MAX_FAILED_ATTEMPTS).toBe(5);
  });
});
