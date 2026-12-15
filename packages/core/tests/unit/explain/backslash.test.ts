/**
 * 012 FR-012, US2: a backslash in the authority is a signal of its own, on top of the URL Parser
 * warning, which stays (research R1: the warning says what the parser did; the signal, that someone
 * looked for it). The authority is the raw text between `//` and the first `/`, `?` or `#`: what a
 * program that does not treat `\` as `/` reads as the site.
 */
import { describe, expect, it } from 'vitest';
import { parseUrl } from '../../../src/url/parse.ts';
import { ids, run, signal } from './helpers.ts';

describe('backslash (012 FR-012)', () => {
  it('names the real site and keeps the URL Parser warning (US2, scenario 1)', () => {
    const url = 'https://example.net\\@banco.es/acceso';
    expect(signal(url, 'backslash')).toEqual({
      id: 'backslash',
      severity: 'caution',
      message: { code: 'explain.signal.backslash', params: { host: 'example.net' } },
      evidence: 'example.net\\@banco.es',
    });
    const r = run(url);
    expect(r.url.host.ascii).toBe('example.net');
    expect(r.url.path.decoded).toBe('/@banco.es/acceso');

    const parsed = parseUrl(url);
    expect(parsed.ok && parsed.value.warnings.map((w) => w.code)).toContain(
      'parse.warning.backslash',
    );
  });

  it('gives it when the backslash cuts the host short', () => {
    expect(signal('https://exa\\mple.net/', 'backslash')?.message.params).toEqual({ host: 'exa' });
  });

  it('works when the scheme was assumed', () => {
    expect(ids('example.net\\@banco.es/acceso')).toContain('backslash');
  });

  it('is not given for a backslash only in the path, the query or the fragment', () => {
    expect(ids('https://example.net/a\\b')).not.toContain('backslash');
    expect(ids('https://example.net/?q=a\\b')).not.toContain('backslash');
    expect(ids('https://example.net/#a\\b')).not.toContain('backslash');
  });
});
