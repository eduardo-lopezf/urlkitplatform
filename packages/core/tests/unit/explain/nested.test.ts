/**
 * 012 FR-013, US3: a URL nested in the fragment. Same family as nested-url, and the same severity
 * (FR-008), with its own id because its text has to say the fragment never reaches the server.
 */
import { describe, expect, it } from 'vitest';
import { explain } from '../../../src/tools/explain/index.ts';
import { catalog, wrapper } from '../../fixtures/catalog.ts';
import { ids, signal } from './helpers.ts';

describe('nested-url-fragment (012 FR-013)', () => {
  it('finds a URL in the fragment (US3, scenario 3)', () => {
    expect(
      signal('https://example.com/visor#https://example.net/phish', 'nested-url-fragment'),
    ).toEqual({
      id: 'nested-url-fragment',
      severity: 'info',
      message: {
        code: 'explain.signal.nested-url-fragment',
        params: { nested: 'https://example.net/phish' },
      },
      evidence: 'https://example.net/phish',
    });
  });

  it('finds it after a route, as single-page applications write it', () => {
    expect(ids('https://example.com/#/salir?to=http://example.net/')).toContain(
      'nested-url-fragment',
    );
  });

  it('leaves a URL in the query to nested-url, without duplicating it', () => {
    const found = ids('https://example.com/r?u=https://example.net/');
    expect(found).toContain('nested-url');
    expect(found).not.toContain('nested-url-fragment');
  });

  it('gives both when there is one in the query and one in the fragment', () => {
    const found = ids('https://example.com/r?u=https://example.net/#https://example.org/');
    expect(found).toContain('nested-url');
    expect(found).toContain('nested-url-fragment');
  });

  it('gives nothing for an ordinary fragment', () => {
    for (const url of [
      'https://example.com/#/inbox',
      'https://example.com/doc#seccion-2',
      'https://example.com/#',
    ]) {
      expect(ids(url)).toEqual([]);
    }
  });

  it('keeps nested-url in the query and the path as before', () => {
    expect(signal('https://example.com/r?u=https://example.net/', 'nested-url')?.message).toEqual({
      code: 'explain.signal.nested-url',
      params: { nested: 'https://example.net/' },
    });
  });
});

/**
 * 012 FR-031, research R5: a destination written in base64 or as `//host`. Only when the value
 * decodes to a valid absolute http(s) URL, and never for a parameter a catalog wrapper carries.
 */
describe('encoded-destination (012 FR-031)', () => {
  const base64url = (text: string) =>
    btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  it('decodes a destination in standard base64 (scenario C1)', () => {
    expect(
      signal('https://example.com/r?u=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA==', 'encoded-destination'),
    ).toEqual({
      id: 'encoded-destination',
      severity: 'info',
      message: {
        code: 'explain.signal.encoded-destination',
        params: { nested: 'https://example.net/phish', encoding: 'base64' },
      },
      evidence: 'u=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA==',
    });
  });

  it('decodes base64 without padding', () => {
    expect(
      signal('https://example.com/r?u=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA', 'encoded-destination')
        ?.message.params,
    ).toEqual({ nested: 'https://example.net/phish', encoding: 'base64' });
  });

  it('decodes base64url, and names it', () => {
    const value = base64url('https://example.net/a?b=>>>~');
    expect(value).toMatch(/[-_]/);
    expect(
      signal(`https://example.com/r?u=${value}`, 'encoded-destination')?.message.params,
    ).toEqual({ nested: 'https://example.net/a?b=>>>~', encoding: 'base64url' });
  });

  it('reads a value that starts with // as an address on another site', () => {
    expect(
      signal('https://example.com/go?to=//example.net/', 'encoded-destination')?.message.params,
    ).toEqual({ nested: '//example.net/', encoding: 'relative' });
  });

  it('invents nothing when the value does not decode to an absolute URL (FR-031)', () => {
    for (const url of [
      'https://example.com/x?id=aGVsbG8gd29ybGQ=',
      `https://example.com/x?id=${btoa('ftp://example.net/file')}`,
      `https://example.com/x?id=${btoa('https://')}`,
      'https://example.com/go?to=///etc/passwd',
      'https://example.com/go?to=//',
      'https://example.com/go?next=/dashboard',
    ]) {
      expect(ids(url)).not.toContain('encoded-destination');
    }
  });

  it('gives way to a catalog wrapper that carries the parameter (FR-031)', () => {
    const r = explain({
      url: 'https://www.search.example/url?q=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA==',
      catalog: catalog({ version: '9.9.0', wrappers: { 'www.search.example': [wrapper('w')] } }),
    });
    expect(r.ok && r.value.signals.map((s) => s.id)).toEqual([]);
  });
});
