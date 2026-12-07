/**
 * `WEB_ORIGIN` is compared with the browser's `Origin` and starts every link of the mails and of
 * Stripe: the API refuses to start unless it is written exactly as a browser sends it.
 */
import { describe, expect, it } from 'vitest';
import { isWebOrigin } from '../../src/app.ts';

describe('isWebOrigin', () => {
  it('accepts an origin as a browser sends it, with or without a port', () => {
    for (const origin of [
      'https://example.com',
      'https://www.example.co.uk',
      'http://localhost:4321',
      'https://203.0.113.7.sslip.io',
    ])
      expect(isWebOrigin(origin), origin).toBe(true);
  });

  it('refuses what would never match the Origin header or would break the links', () => {
    for (const value of [
      '',
      'example.com',
      'https://example.com/',
      'https://example.com/es',
      'https://example.com?x=1',
      'https://Example.com',
      'https://example.com:443',
      'https://user@example.com',
      'ftp://example.com',
      ' https://example.com',
    ])
      expect(isWebOrigin(value), value).toBe(false);
  });
});
