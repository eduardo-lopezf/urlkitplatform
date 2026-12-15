/**
 * 012 FR-010, US1: invisible characters that IDNA removes from the host. The signal compares the
 * authority as written with the parsed one, because after IDNA the character is gone (research R2).
 */
import { describe, expect, it } from 'vitest';
import { cp, ids, run, signal, signals } from './helpers.ts';

const INVISIBLE: Array<[number, string]> = [
  [0x200b, 'ZERO WIDTH SPACE'],
  [0x00ad, 'SOFT HYPHEN'],
  [0x2060, 'WORD JOINER'],
  [0xfeff, 'ZERO WIDTH NO-BREAK SPACE'],
];

describe('invisible-char (012 FR-010)', () => {
  it.each(INVISIBLE.map(([code, name]) => [cp(code), code, name] as const))(
    'names %s, says the browser removes it, and gives the real site',
    (_, code, name) => {
      const ch = String.fromCodePoint(code);
      const url = `https://exam${ch}ple.net/acceso`;
      expect(signal(url, 'invisible-char')).toEqual({
        id: 'invisible-char',
        severity: 'caution',
        message: {
          code: 'explain.signal.invisible-char',
          params: { codePoint: cp(code), name, host: 'example.net' },
        },
        evidence: `exam${ch}ple.net`,
      });
      expect(run(url).url.host.ascii).toBe('example.net');
    },
  );

  it('also finds it next to a dot and in a subdomain', () => {
    expect(ids('https://example\u200B.net/')).toContain('invisible-char');
    expect(ids('https://www\u00AD.example.net/')).toContain('invisible-char');
  });

  it('gives one signal for a host with several, naming the first one', () => {
    const found = signals('https://ex\u00ADam\u200Bple.net/', 'invisible-char');
    expect(found).toHaveLength(1);
    expect(found[0]?.message.params).toMatchObject({ codePoint: 'U+00AD', name: 'SOFT HYPHEN' });
  });

  it('works when the scheme was assumed', () => {
    expect(ids('exam\u200Bple.net/acceso')).toContain('invisible-char');
  });

  it('leaves control characters to the URL Parser warning, without a signal (US1, scenario 3)', () => {
    // Inside the host, a tab splits the input in two URLs (input.multiple-urls), so the case is
    // written where the warning applies.
    for (const ch of ['\t', '\n', '\r']) {
      const r = run(`https://example.net/ac${ch}ceso`);
      expect(r.url.warnings.map((w) => w.code)).toContain('parse.warning.control-chars');
      expect(r.signals.map((s) => s.id)).not.toContain('invisible-char');
    }
  });

  it('does not hide a mixed-scripts signal, nor is hidden by it (Edge Cases)', () => {
    const found = ids('https://p\u0430y\u200Bpal.com/');
    expect(found).toContain('invisible-char');
    expect(found).toContain('mixed-scripts');
  });

  it('looks only at the host: an invisible character in the path or the query is not this signal', () => {
    expect(ids('https://example.net/ac\u200Bceso')).not.toContain('invisible-char');
    expect(ids('https://example.net/?q=a\u200Bb')).not.toContain('invisible-char');
  });

  it('gives nothing for a plain host', () => {
    expect(ids('https://example.net/acceso')).toEqual([]);
  });
});
