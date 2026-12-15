/**
 * 012 FR-032, research R6: four shapes used against servers, one code each. They describe a shape,
 * never claim a vulnerability, and decide without the network: a public name that resolves to an
 * internal address is not found, on purpose.
 */
import { describe, expect, it } from 'vitest';
import { ids, signal, signals } from './helpers.ts';

describe('payload-traversal (012 FR-032)', () => {
  it('finds an encoded directory traversal in a parameter (scenario C2)', () => {
    expect(signal('https://example.net/d?f=..%2f..%2fetc%2fpasswd', 'payload-traversal')).toEqual({
      id: 'payload-traversal',
      severity: 'info',
      message: {
        code: 'explain.signal.payload-traversal',
        params: { where: 'query', evidence: 'f=..%2f..%2fetc%2fpasswd' },
      },
      evidence: 'f=..%2f..%2fetc%2fpasswd',
    });
  });

  it('finds it in the path, where the parser does not resolve an encoded slash', () => {
    expect(
      signal('https://example.net/static/..%2f..%2fetc/passwd', 'payload-traversal')?.message
        .params,
    ).toEqual({ where: 'path', evidence: '/static/..%2f..%2fetc/passwd' });
  });

  it('finds the backslash and double-encoded forms', () => {
    for (const url of [
      'https://example.net/d?f=..%5c..%5cwindows%5cwin.ini',
      'https://example.net/d?f=%252e%252e%252fetc%252fpasswd',
    ]) {
      expect(ids(url)).toContain('payload-traversal');
    }
  });

  it('gives nothing for dots that are not a traversal', () => {
    for (const url of [
      'https://example.net/d?f=docs%2Fmanual.pdf',
      'https://example.net/v1.2..3/notas',
      'https://example.net/d?f=...',
    ]) {
      expect(ids(url)).not.toContain('payload-traversal');
    }
  });
});

describe('payload-crlf (012 FR-032)', () => {
  it('finds an encoded line break that starts a header (scenario C2)', () => {
    expect(
      signal('https://example.net/r?next=%0d%0aSet-Cookie:%20x=y', 'payload-crlf')?.message,
    ).toEqual({
      code: 'explain.signal.payload-crlf',
      params: { where: 'query', evidence: 'next=%0d%0aSet-Cookie:%20x=y' },
    });
  });

  it('finds it double encoded and in the path', () => {
    expect(ids('https://example.net/r?next=%250d%250aLocation:%20x')).toContain('payload-crlf');
    expect(ids('https://example.net/r%0d%0aSet-Cookie:x')).toContain('payload-crlf');
  });

  it('gives nothing for a line break in a text to share', () => {
    expect(ids('https://example.com/compartir?texto=Hola%0Aqu%C3%A9%20tal')).not.toContain(
      'payload-crlf',
    );
  });
});

describe('payload-repeated-param (012 FR-032)', () => {
  it('finds the same parameter with different values (scenario C2)', () => {
    expect(
      signal('https://example.net/api?rol=usuario&rol=admin', 'payload-repeated-param'),
    ).toEqual({
      id: 'payload-repeated-param',
      severity: 'info',
      message: { code: 'explain.signal.payload-repeated-param', params: { name: 'rol' } },
      evidence: 'rol=usuario&rol=admin',
    });
  });

  it('gives nothing for the same value twice, or for the array notation', () => {
    for (const url of [
      'https://example.net/api?a=1&a=1',
      'https://example.com/search?tags[]=rojo&tags[]=azul',
      'https://example.com/search?tags%5B%5D=rojo&tags%5B%5D=azul',
    ]) {
      expect(ids(url)).not.toContain('payload-repeated-param');
    }
  });
});

describe('payload-internal-target (012 FR-032, research R6)', () => {
  it('finds a cloud metadata address (scenario C2)', () => {
    expect(
      signal('https://example.net/p?url=http://169.254.169.254/', 'payload-internal-target'),
    ).toEqual({
      id: 'payload-internal-target',
      severity: 'info',
      message: {
        code: 'explain.signal.payload-internal-target',
        params: { name: 'url', target: '169.254.169.254' },
      },
      evidence: 'url=http://169.254.169.254/',
    });
  });

  it('reads the decimal, hexadecimal, octal and IPv4-in-IPv6 forms of an address', () => {
    for (const [value, target] of [
      ['http://2852039166/', '169.254.169.254'],
      ['http://0xa9fea9fe/', '169.254.169.254'],
      ['http://0251.0376.0251.0376/', '169.254.169.254'],
      ['http://[::ffff:169.254.169.254]/', '[::ffff:a9fe:a9fe]'],
      ['http%3A%2F%2F127.0.0.1%3A8080%2Fadmin', '127.0.0.1'],
      ['//10.0.0.5/', '10.0.0.5'],
      ['http://172.20.1.1/', '172.20.1.1'],
      ['http://192.168.1.1/', '192.168.1.1'],
      ['http://[::1]/', '[::1]'],
      ['http://[fd00::1]/', '[fd00::1]'],
    ]) {
      expect(
        signal(`https://example.net/p?u=${value}`, 'payload-internal-target')?.message.params,
      ).toEqual({ name: 'u', target });
    }
  });

  it('knows the short list of internal names', () => {
    for (const host of [
      'localhost',
      'api.localhost',
      'metadata.google.internal',
      'metadata.goog',
      'instance-data',
    ]) {
      expect(ids(`https://example.net/p?url=http://${host}/`)).toContain('payload-internal-target');
    }
  });

  it('does not resolve a public name, on purpose (research R6)', () => {
    expect(ids('https://example.net/p?url=http://127.0.0.1.nip.io/')).not.toContain(
      'payload-internal-target',
    );
  });

  it('gives nothing for public addresses', () => {
    for (const url of [
      'https://example.net/p?url=https://example.org/',
      'https://example.net/p?url=http://172.32.0.1/',
      'https://example.net/p?url=http://8.8.8.8/',
    ]) {
      expect(ids(url)).not.toContain('payload-internal-target');
    }
  });
});

describe('payload shapes, once each (Edge Cases)', () => {
  it('names a shape inside a nested ?url= once', () => {
    expect(
      signals(
        'https://example.net/r?url=https://example.org/d%3Ff%3D..%252f..%252fetc&f=..%2f',
        'payload-traversal',
      ),
    ).toHaveLength(1);
  });

  it('looks only at web addresses', () => {
    expect(ids('ftp://example.net/d?f=..%2f..%2fetc%2fpasswd')).not.toContain('payload-traversal');
  });
});
