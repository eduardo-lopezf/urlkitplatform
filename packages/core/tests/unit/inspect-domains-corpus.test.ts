/**
 * 016 SC-001: the number of distinct domains of a chain matches the one counted by hand. Each case
 * is a list of addresses, each redirecting to the next with a 302; the last one is a page. The
 * expected count was written by hand, by registrable domain (the host when there is none).
 */
import { describe, expect, it } from 'vitest';
import type { FetchHop, HopResponse } from '../../src/index.ts';
import { inspect } from '../../src/tools/inspect/index.ts';

const CORPUS: Array<{ name: string; urls: string[]; domains: number }> = [
  { name: 'a single page', urls: ['https://example.com/'], domains: 1 },
  { name: 'http to https', urls: ['http://example.com/', 'https://example.com/'], domains: 1 },
  {
    name: 'apex to www',
    urls: ['https://example.com/', 'https://www.example.com/'],
    domains: 1,
  },
  {
    name: 'deep subdomains of one site',
    urls: ['https://a.b.example.com/', 'https://c.example.com/', 'https://example.com/x'],
    domains: 1,
  },
  {
    name: 'a shortener to its destination',
    urls: ['https://bit.example/x', 'https://shop.example.org/p'],
    domains: 2,
  },
  {
    name: 'two shorteners and a destination',
    urls: ['https://bit.example/x', 'https://tiny.example/y', 'https://news.example.org/a'],
    domains: 3,
  },
  {
    name: 'a bounce through three trackers',
    urls: [
      'https://go.example.com/o',
      'https://t1.example.net/c',
      'https://t2.example.io/c',
      'https://t3.example.dev/c',
      'https://www.example.org/',
    ],
    domains: 5,
  },
  {
    name: 'back to the first domain',
    urls: ['https://a.example/1', 'https://b.example/', 'https://a.example/2'],
    domains: 2,
  },
  {
    name: 'back and forth twice',
    urls: [
      'https://a.example/1',
      'https://b.example/1',
      'https://a.example/2',
      'https://b.example/2',
    ],
    domains: 2,
  },
  {
    name: 'two-level public suffix, same site',
    urls: ['https://shop.example.co.uk/', 'https://www.example.co.uk/'],
    domains: 1,
  },
  {
    name: 'two-level public suffix, different sites',
    urls: ['https://one.co.uk/', 'https://two.co.uk/'],
    domains: 2,
  },
  {
    name: 'same label under different suffixes',
    urls: ['https://example.com/', 'https://example.es/', 'https://example.com.mx/'],
    domains: 3,
  },
  {
    name: 'a private suffix keeps each user apart',
    urls: ['https://alice.github.io/', 'https://bob.github.io/'],
    domains: 2,
  },
  { name: 'an IPv4 address', urls: ['http://192.0.2.10/', 'http://192.0.2.10/b'], domains: 1 },
  {
    name: 'a domain and an IPv4 address',
    urls: ['https://example.com/', 'http://192.0.2.10/'],
    domains: 2,
  },
  {
    name: 'two IPv4 addresses',
    urls: ['http://192.0.2.10/', 'http://198.51.100.7/'],
    domains: 2,
  },
  {
    name: 'an IPv6 address',
    urls: ['https://example.com/', 'http://[2001:db8::1]/'],
    domains: 2,
  },
  {
    name: 'port changes do not change the site',
    urls: ['https://example.com/', 'https://example.com:8443/'],
    domains: 1,
  },
  {
    name: 'a downgrade to http on another site',
    urls: ['https://a.example/', 'http://b.example/'],
    domains: 2,
  },
  {
    name: 'an internationalised domain and its punycode',
    urls: ['https://bücher.example/', 'https://xn--bcher-kva.example/x'],
    domains: 1,
  },
  {
    name: 'uppercase host',
    urls: ['https://EXAMPLE.com/', 'https://example.COM/x'],
    domains: 1,
  },
  {
    name: 'six different sites',
    urls: [
      'https://s1.example/',
      'https://s2.example/',
      'https://s3.example/',
      'https://s4.example/',
      'https://s5.example/',
      'https://s6.example/',
    ],
    domains: 6,
  },
];

function chainOf(urls: string[]): FetchHop {
  return async (url) => {
    const i = urls.findIndex((u) => new URL(u).href === url);
    const next = i >= 0 ? urls[i + 1] : undefined;
    const response: HopResponse = {
      kind: 'response',
      status: next ? 302 : 200,
      location: next ?? null,
      html: null,
      headers: [],
      durationMs: 1,
    };
    return response;
  };
}

describe('distinct domains: hand-counted corpus (016 SC-001)', () => {
  it('has at least 20 cases', () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(20);
  });

  it.each(CORPUS)('$name → $domains', async ({ urls, domains }) => {
    const r = await inspect(urls[0]!, chainOf(urls));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.stopReason).toBe('final');
    expect(r.value.hops).toHaveLength(urls.length);
    expect(r.value.domains).toBe(domains);
  });
});
