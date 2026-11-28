/**
 * Canonical keys of URL Reputation (010/T012, research R5): the only way both the lists and the
 * checks compute what is looked up, so equivalent URLs always meet (FR-005, SC-004).
 */
import { describe, expect, it } from 'vitest';
import { listEntryKey, reputationKeys } from '../../../src/tools/reputation/keys.ts';

const keysOf = (url: string) => {
  const r = reputationKeys(url);
  if (!r.ok) throw new Error(`no keys for ${url}: ${r.error.code}`);
  return r.value;
};

describe('reputationKeys', () => {
  it('keeps host, path and query, and drops scheme, fragment and credentials', () => {
    expect(keysOf('https://login.example.com/a/b?x=1&y=2#frag')).toEqual({
      url: 'login.example.com/a/b?x=1&y=2',
      domains: ['login.example.com', 'example.com'],
      isIp: false,
    });
  });

  it('gives the same key to http and https, upper-case hosts and fragments', () => {
    const a = keysOf('HTTPS://Ejemplo.COM/a?b=1#x');
    const b = keysOf('http://ejemplo.com/a?b=1');
    expect(a).toEqual(b);
    expect(a.url).toBe('ejemplo.com/a?b=1');
  });

  it('gives the same key to a Unicode IDN and its Punycode', () => {
    expect(keysOf('https://bücher.example.org/verify')).toEqual(
      keysOf('https://xn--bcher-kva.example.org/verify'),
    );
    expect(keysOf('https://bücher.example.org/verify').url).toBe(
      'xn--bcher-kva.example.org/verify',
    );
  });

  it('writes an empty path as / and keeps a non-default port only', () => {
    expect(keysOf('https://example.com').url).toBe('example.com/');
    expect(keysOf('https://example.com:443/').url).toBe('example.com/');
    expect(keysOf('http://example.com:80/').url).toBe('example.com/');
    expect(keysOf('http://example.com:8080/').url).toBe('example.com:8080/');
  });

  it('walks from the host to the registrable domain, never to the public suffix', () => {
    expect(keysOf('https://user:pw@a.b.example.co.uk:8443/')).toEqual({
      url: 'a.b.example.co.uk:8443/',
      domains: ['a.b.example.co.uk', 'b.example.co.uk', 'example.co.uk'],
      isIp: false,
    });
  });

  it('gives a public IPv4 one domain key and isIp', () => {
    expect(keysOf('http://203.0.113.7/x')).toEqual({
      url: '203.0.113.7/x',
      domains: ['203.0.113.7'],
      isIp: true,
    });
  });

  it('rejects what is not an absolute http or https URL, never giving a partial key', () => {
    for (const bad of ['not a url', 'http://', '::::', 'https://exa mple.com/', 'example.com/a'])
      expect(reputationKeys(bad)).toMatchObject({ ok: false, error: { code: 'url.invalid' } });
    for (const other of ['javascript:alert(1)', 'ftp://example.com/x', 'mailto:a@example.com'])
      expect(reputationKeys(other)).toMatchObject({
        ok: false,
        error: { code: 'url.unsupported-scheme' },
      });
  });
});

describe('listEntryKey', () => {
  it('reads a url-lines entry with the same key as a check', () => {
    expect(listEntryKey('HTTPS://Upper.Example.COM/Path', 'url-lines')).toEqual({
      kind: 'url',
      key: keysOf('http://upper.example.com/Path').url,
    });
  });

  it('reads a domain-lines entry as its ASCII host', () => {
    expect(listEntryKey('Bad.Example.org', 'domain-lines')).toEqual({
      kind: 'domain',
      key: 'bad.example.org',
    });
    expect(listEntryKey('bücher.example.org', 'domain-lines')).toEqual({
      kind: 'domain',
      key: 'xn--bcher-kva.example.org',
    });
    expect(listEntryKey('203.0.113.7', 'domain-lines')).toEqual({
      kind: 'domain',
      key: '203.0.113.7',
    });
  });

  it('skips comments and blank lines, and rejects what it cannot read', () => {
    expect(listEntryKey('# comment', 'url-lines')).toBeNull();
    expect(listEntryKey('   ', 'domain-lines')).toBeNull();
    expect(listEntryKey('not a url', 'url-lines')).toEqual({ kind: 'invalid' });
    expect(listEntryKey('ftp://example.com/x', 'url-lines')).toEqual({ kind: 'invalid' });
    expect(listEntryKey('example.com/path', 'domain-lines')).toEqual({ kind: 'invalid' });
    expect(listEntryKey('x'.repeat(8193), 'url-lines')).toEqual({ kind: 'invalid' });
  });
});
