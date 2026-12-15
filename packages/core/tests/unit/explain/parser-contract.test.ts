/**
 * 012 research R2 and R11: what the WHATWG parser does with each code point the signals rely on.
 * The signals delegate to the parser instead of reimplementing IDNA (Principio II), so if a Node
 * release changes UTS46, this fails here and not in the explanation a person reads.
 */
import { describe, expect, it } from 'vitest';
import { cp } from './helpers.ts';

const host = (url: string): string | null => {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
};

/** Removed by IDNA: the URL goes to the site it looks like (invisible-char, FR-010). */
const REMOVED = [0x200b, 0x00ad, 0x2060, 0xfeff];
/** Make the URL invalid: url.invalid-char, never a signal (FR-011). */
const BLOCKING = [
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0xff0f, 0xff20, 0x200c,
  0x200d,
];

describe('the parser and the code points of stage A (research R2)', () => {
  it.each(REMOVED.map((c) => [cp(c), c] as const))('removes %s from the host', (_, code) => {
    const ch = String.fromCodePoint(code);
    expect(host(`https://exam${ch}ple.net/a`)).toBe('example.net');
    expect(host(`https://example${ch}.net/a`)).toBe('example.net');
  });

  it.each(BLOCKING.map((c) => [cp(c), c] as const))('rejects %s in the authority', (_, code) => {
    expect(host(`https://example${String.fromCodePoint(code)}.net/a`)).toBeNull();
  });
});

/** 012 research R3: the separators of stage B, and what the parser does with each one. */
describe('the parser and the separators of stage B (research R3)', () => {
  it.each([0x3002, 0xff0e, 0xff61].map((c) => [cp(c), c] as const))(
    'maps %s to a dot',
    (_, code) => {
      expect(host(`https://google${String.fromCodePoint(code)}com/a`)).toBe('google.com');
    },
  );

  it.each([
    [cp(0x2215), 0x2215, 'banco.xn--esacceso-zf7d'],
    [cp(0x2044), 0x2044, 'banco.xn--esacceso-f03d'],
  ] as const)('keeps %s inside the label', (_, code, expected) => {
    expect(host(`https://banco.es${String.fromCodePoint(code)}acceso`)).toBe(expected);
  });
});
