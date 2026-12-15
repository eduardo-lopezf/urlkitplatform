/**
 * 012 SC-001: the three signals of stage A are found in 100 % of a set of at least 30 URLs built
 * with each character and each form, with no network (the core has none).
 */
import { describe, expect, it } from 'vitest';
import { ids } from './helpers.ts';

const INVISIBLE = ['\u200B', '\u00AD', '\u2060', '\uFEFF'];

const invisible = INVISIBLE.flatMap((ch) => [
  `https://exam${ch}ple.net/acceso`,
  `https://${ch}example.net/`,
  `https://example${ch}.net/`,
  `https://www.ban${ch}co.example/login`,
  `exam${ch}ple.net/acceso`,
  `http://cuenta.exam${ch}ple.org:8080/`,
]);

const backslash = [
  'https://example.net\\@banco.es/acceso',
  'https://example.net\\banco.es/',
  'https://exa\\mple.net/',
  'http://example.net\\\\banco.es/',
  'https://example.net\\.banco.es/login?x=1',
  'example.net\\@banco.es/acceso',
];

const fragment = [
  'https://example.com/visor#https://example.net/phish',
  'https://example.com/#http://example.net/',
  'https://example.com/app#/salir?to=https://example.net/a',
  'https://example.com/x#redirect=https://example.net/',
  'https://example.com/#!https://example.net/login',
  'https://example.com/p?a=1#https://example.org/',
];

const SET: Array<[string, string]> = [
  ...invisible.map((url) => ['invisible-char', url] as [string, string]),
  ...backslash.map((url) => ['backslash', url] as [string, string]),
  ...fragment.map((url) => ['nested-url-fragment', url] as [string, string]),
];

describe('SC-001: stage A over the built set', () => {
  it('has at least 30 URLs', () => {
    expect(SET.length).toBeGreaterThanOrEqual(30);
  });

  it.each(SET)('finds %s in %j', (id, url) => {
    expect(ids(url)).toContain(id);
  });
});
