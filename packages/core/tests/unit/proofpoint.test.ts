import { describe, expect, it } from 'vitest';
import { decodeProofpoint } from '../../src/tools/clean/proofpoint.ts';
import type { WrapperEncoding } from '../../src/tools/clean/catalog.ts';
import fixture from '../fixtures/proofpoint.json' with { type: 'json' };

const v1 = (u: string) =>
  decodeProofpoint('proofpoint-v1', `https://urldefense.proofpoint.com/v1/url?u=${u}&k=x`);
const v2 = (u: string) =>
  decodeProofpoint('proofpoint-v2', `https://urldefense.proofpoint.com/v2/url?u=${u}&d=x&e=`);
const v3 = (body: string) => decodeProofpoint('proofpoint-v3', `https://urldefense.com/v3/${body}`);

describe('decodeProofpoint (015, research R1–R3)', () => {
  describe('version 1', () => {
    it('decodes the percent and then the HTML entities', () => {
      expect(v1('http://example.com/a%3Fb%3D1%26amp%3Bc%3D2')).toBe('http://example.com/a?b=1&c=2');
    });

    it('reads Proofpoint’s own example', () => {
      expect(v1('http://www.bouncycastle.org/')).toBe('http://www.bouncycastle.org/');
    });
  });

  describe('version 2', () => {
    it('turns - into % and _ into / before the percent', () => {
      expect(v2('https-3A__example.com_a-2Db-5Fc')).toBe('https://example.com/a-b_c');
    });

    it('decodes the HTML entities after the percent', () => {
      expect(v2('https-3A__example.com_-3Fa-3D1-26amp-3Bb-3D2')).toBe(
        'https://example.com/?a=1&b=2',
      );
    });
  });

  describe('version 3', () => {
    it('puts back a substituted byte', () => {
      expect(v3('__https://example.com/*newsletter__;Iw!!foo!bar$')).toBe(
        'https://example.com/#newsletter',
      );
    });

    it('reads Proofpoint’s own example', () => {
      expect(
        v3(
          '__https://google.com:443/search?q=a*test&gs=ps__;Kw!-612Flbf0JvQ3kNJkRi5Jg!Ue6tQudNKaShHg93trcdjqDP8se2ySE65jyCIe2K1D_uNjZ1Lnf6YLQERujngZv9UWf66ujQIQ$',
        ),
      ).toBe('https://google.com:443/search?q=a+test&gs=ps');
    });

    it('takes runs with the table of values, not halved (cardi, CC0)', () => {
      expect(v3('__http://example.com/?=*7B*7D**Aa1!b2@c3**D__;JSVbXSMjIyMj!!foo!bar$')).toBe(
        'http://example.com/?=%7B%7D[]a1!b2@c3#####',
      );
      const hashes = 'IyMj'.repeat(21) + 'IyM';
      expect(v3(`__http://www.example.com/**_test__;${hashes}!!foo!bar$`)).toBe(
        `http://www.example.com/${'#'.repeat(65)}test`,
      );
    });

    it('counts runs in UTF-8 bytes, as the real links do (T004)', () => {
      expect(v3('__https://example.com/mart**Anez__;w60!!foo!bar$')).toBe(
        'https://example.com/martínez',
      );
      expect(v3('__http://www.example.com/**E.html__;5L2g5aW9!!foo!bar$')).toBe(
        'http://www.example.com/你好.html',
      );
    });

    it('decodes the bytes together, so a run may split a character (cardi, CC0)', () => {
      expect(
        v3(
          '__http://www.example.com/**_**5.html__;w6DDqMOsw7LDucOAw4jDjMOSw5nDocOpw63Ds8O6w73DgcOJw43Dk8Oaw53DosOqw67DtMO7w4LDisOOw5TDm8Ojw7HDtcODw5HDlcOkw6vDr8O2w7zDv8OEw4vDj8OWw5zFuMOlw4XDpsOGxZPFksOnw4fDsMOQw7jDmA!!foo!bar$',
        ),
      ).toBe(
        'http://www.example.com/àèìòùÀÈÌÒÙáéíóúýÁÉÍÓÚÝâêîôûÂÊÎÔÛãñõÃÑÕäëïöüÿÄËÏÖÜŸåÅæÆœŒçÇðÐøØ.html',
      );
    });

    it('adds the second slash that real links lose after the scheme', () => {
      expect(v3('__https:/webaim.org/resources/__;!!foo!bar$')).toBe(
        'https://webaim.org/resources/',
      );
    });

    it('keeps the destination’s own %XX: Proofpoint substitutes every % (T004)', () => {
      expect(v3('__https://example.com/?q=*41__;JQ!!foo!bar$')).toBe('https://example.com/?q=%41');
    });

    it('does not need the final $ (T004)', () => {
      expect(v3('__https://example.com/*a__;Iw!!foo!bar')).toBe('https://example.com/#a');
    });
  });

  describe('the four checks of research R2 give null', () => {
    it('1. the whole form of its version', () => {
      expect(v1('')).toBeNull();
      expect(
        decodeProofpoint('proofpoint-v2', 'https://urldefense.proofpoint.com/v2/url?d=x'),
      ).toBeNull();
      expect(v3('__https://example.com/')).toBeNull();
      expect(v3('__https://example.com/*a__;Iw')).toBeNull();
    });

    it('2. valid percent, base64 and UTF-8', () => {
      expect(v2('https-3A__example.com_-ZZ')).toBeNull();
      expect(v3('__https://example.com/a%ZZ__;!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/*a__;I!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/*a__;I.w!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/**A__;__4!!foo!bar$')).toBeNull();
    });

    it('3. known runs and every substituted byte used exactly once', () => {
      expect(v3('__https://example.com/**.a__;IyM!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/*a*b__;Iw!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/*a__;IyM!!foo!bar$')).toBeNull();
      expect(v3('__https://example.com/*__;w60!!foo!bar$')).toBeNull();
    });

    it('4. an absolute http(s) URL', () => {
      expect(v3('__ftp://example.com/__;!!foo!bar$')).toBeNull();
      expect(v3('__/inicio__;!!foo!bar$')).toBeNull();
      expect(v2('javascript-3Aalert-281-29')).toBeNull();
    });
  });

  describe('the links of fixtures/proofpoint.json (SC-001, SC-002)', () => {
    it.each(fixture.real.map((r) => [r.input, r] as const))('reads %s', (_, real) => {
      const encoding = `proofpoint-v${real.version}` as WrapperEncoding;
      expect(decodeProofpoint(encoding, real.input)).toBe(real.expected);
    });

    it.each(fixture.broken.map((b) => [b.why, b] as const))('never reads %s', (_, broken) => {
      const version = /\/v([123])\//.exec(broken.input)?.[1];
      expect(
        decodeProofpoint(`proofpoint-v${version}` as WrapperEncoding, broken.input),
      ).toBeNull();
    });
  });
});
