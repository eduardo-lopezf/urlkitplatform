import { describe, expect, it } from 'vitest';
import { explain, explainTool, type Explanation } from '../../src/tools/explain/index.ts';
import { catalog, param, wrapper } from '../fixtures/catalog.ts';

const rules = catalog({
  version: '4.1.0',
  prefixes: [{ prefix: 'utm_', rule: param('t.utm', { platform: 'UTM' }) }],
  exact: { fbclid: [param('t.fb', { platform: 'Meta' })] },
  abuseTlds: ['xyz', 'zip'],
});

function run(url: string): Explanation {
  const r = explain({ url, catalog: rules });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
const ids = (url: string) => run(url).signals.map((s) => s.id);

describe('explain parts', () => {
  it('explains a campaign URL part by part, with the platform of each tracking param', () => {
    const r = run(
      'https://www.tienda.example.com/ofertas?utm_source=newsletter&fbclid=abc&color=rojo#top',
    );
    expect(r.catalogVersion).toBe('4.1.0');
    expect(r.parts.map((p) => [p.component, p.message.code])).toEqual([
      ['scheme', 'explain.part.scheme.https'],
      ['host', 'explain.part.host'],
      ['registrable-domain', 'explain.part.registrable-domain'],
      ['subdomain', 'explain.part.subdomain'],
      ['path', 'explain.part.path'],
      ['param', 'explain.part.param.tracking'],
      ['param', 'explain.part.param.tracking'],
      ['param', 'explain.part.param.functional'],
      ['fragment', 'explain.part.fragment'],
    ]);
    expect(r.parts.find((p) => p.value === 'example.com')?.component).toBe('registrable-domain');
    expect(r.parts.filter((p) => p.platform).map((p) => [p.value, p.platform])).toEqual([
      ['utm_source=newsletter', 'UTM'],
      ['fbclid=abc', 'Meta'],
    ]);
    expect(r.parts[5]?.message.params).toEqual({ name: 'utm_source', platform: 'UTM' });
  });

  it('explains other schemes without treating them as web pages', () => {
    expect(run('mailto:a@ejemplo.com').parts[0]?.message).toEqual({
      code: 'explain.part.scheme.other',
      params: { scheme: 'mailto' },
    });
    expect(run('javascript:alert(1)').parts[0]?.message.code).toBe('explain.part.scheme.dangerous');
  });
});

describe('explain signals', () => {
  it('userinfo-deception: names the real site (acceptance 2)', () => {
    const r = run('https://paypal.com@ejemplo-malo.xyz/login');
    const signal = r.signals.find((s) => s.id === 'userinfo-deception');
    expect(signal).toMatchObject({
      severity: 'caution',
      evidence: 'paypal.com',
      message: { params: { shown: 'paypal.com', real: 'ejemplo-malo.xyz' } },
    });
    expect(r.url.registrableDomain).toBe('ejemplo-malo.xyz');
  });

  it('ip-host for IPv4, IPv6 and unusual numeric forms', () => {
    expect(ids('http://192.168.1.1/')).toContain('ip-host');
    expect(ids('http://[2001:db8::1]/')).toContain('ip-host');
    expect(run('http://3232235777/').signals.find((s) => s.id === 'ip-host')?.evidence).toBe(
      '3232235777',
    );
  });

  it('homograph: a whole label in another script that looks Latin, with its Punycode (acceptance 3)', () => {
    const r = run('https://аррӏе.com/'); // Cyrillic
    const signal = r.signals.find((s) => s.id === 'homograph');
    expect(signal).toMatchObject({ severity: 'caution', evidence: r.url.host.ascii });
    expect(signal?.message.params).toEqual({ ascii: r.url.host.ascii });
    expect(r.url.host.ascii.startsWith('xn--')).toBe(true);
  });

  it('mixed-scripts: Latin mixed with Cyrillic in one label, but not legitimate CJK combinations', () => {
    expect(ids('https://pаypal.com/')).toContain('mixed-scripts'); // Cyrillic а
    expect(ids('https://münchen.de/')).toEqual([]);
    expect(ids('https://日本語テスト.jp/')).not.toContain('mixed-scripts');
    expect(ids('https://ελληνικά.gr/')).toEqual([]);
  });

  it('excessive-encoding and double-encoding', () => {
    expect(ids('https://ejemplo.com/%6C%6F%67%69%6E')).toContain('excessive-encoding');
    expect(ids('https://ejemplo.com/a?r=%2568%2574%2574%2570')).toContain('double-encoding');
    expect(ids('https://ejemplo.com/buscar?q=caf%C3%A9')).toEqual([]);
    // Text in another script is encoded by every browser: it is not hiding anything.
    expect(ids('https://ru.wikipedia.org/wiki/Москва')).toEqual([]);
    expect(ids('https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC%E9%83%BD')).toEqual([]);
    expect(ids('https://ejemplo.com/%3C%3E%22%27%3C%3E%22%27%3C%3E')).toContain(
      'excessive-encoding',
    );
  });

  it('dangerous-scheme, unusual-port, nested-url and abuse-tld', () => {
    expect(ids('javascript:alert(1)')).toContain('dangerous-scheme');
    expect(ids('data:text/html,hola')).toContain('dangerous-scheme');
    expect(ids('https://ejemplo.com:8081/')).toContain('unusual-port');
    expect(ids('https://ejemplo.com:8443/')).not.toContain('unusual-port');
    expect(
      run('https://ejemplo.com/r?to=https%3A%2F%2Fotro.example%2Fx').signals.find(
        (s) => s.id === 'nested-url',
      )?.evidence,
    ).toBe('https://otro.example/x');
    expect(ids('https://oferta.xyz/')).toContain('abuse-tld');
    expect(ids('https://oferta.xyz./')).toContain('abuse-tld');
  });

  it('never returns a verdict: severity is only info or caution, cautions first', () => {
    const r = run('https://paypal.com@ejemplo-malo.xyz:8081/a?u=https%3A%2F%2Fx.example');
    expect(r.signals.length).toBeGreaterThanOrEqual(3);
    expect(r.signals.every((s) => s.severity === 'info' || s.severity === 'caution')).toBe(true);
    const severities = r.signals.map((s) => s.severity);
    expect(severities).toEqual(
      [...severities].sort((x, y) => (x === y ? 0 : x === 'caution' ? -1 : 1)),
    );
  });

  it('is deterministic', () => {
    const url = 'https://pаypal.com@xn--80ak6aa92e.com:81/%2541?u=www.ejemplo.com';
    expect(run(url)).toEqual(run(url));
  });

  it('is registered with a shareable fragment', () => {
    expect(
      explainTool.share.decode(explainTool.share.encode({ url: 'https://a.example/?x=1' })),
    ).toEqual({ url: 'https://a.example/?x=1' });
  });
});

describe('cloaked links (FR-054a)', () => {
  const cloakedRules = catalog({
    version: '4.2.0',
    cloaked: [
      {
        id: 'cloaked.synthetic-search',
        platform: 'Synthetic Search',
        hosts: ['search.example'],
        fragmentPath: '/go/v1',
        pagePattern: '^/go/v1/[A-Za-z0-9_-]{40,}$',
        exitClass: 'destination',
      },
    ],
  });
  const token = 'AfU9R5AGWyjsaxiWBAHS0XEccwzvtpGPLjdoAWqRhACEyxZd_-';
  const explainWith = (url: string, rules = cloakedRules) => {
    const r = explain({ url, catalog: rules });
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  };

  it('warns that the destination is hidden and describes the fragment as such', () => {
    const r = explainWith(`https://search.example/go/v1#${token}`);
    expect(r.signals).toContainEqual({
      id: 'cloaked-link',
      severity: 'info',
      message: { code: 'explain.signal.cloaked-link', params: { platform: 'Synthetic Search' } },
      evidence: 'search.example/go/v1',
    });
    expect(r.parts.find((p) => p.component === 'fragment')).toEqual({
      component: 'fragment',
      value: token,
      message: {
        code: 'explain.part.fragment.cloaked',
        params: { platform: 'Synthetic Search' },
      },
      platform: 'Synthetic Search',
    });
  });

  it('also warns on the path form, where there is no fragment to describe', () => {
    const r = explainWith(`https://search.example/go/v1/${token}`);
    expect(r.signals.map((s) => s.id)).toContain('cloaked-link');
    expect(r.parts.some((p) => p.component === 'fragment')).toBe(false);
  });

  it('says nothing on other hosts, on a token of another shape or without rules', () => {
    for (const url of [
      `https://elsewhere.example/go/v1#${token}`,
      'https://search.example/go/v1#abc',
      'https://search.example/go/v1',
    ]) {
      const r = explainWith(url);
      expect(r.signals.map((s) => s.id)).not.toContain('cloaked-link');
    }
    const plain = explainWith(`https://search.example/go/v1#${token}`, rules);
    expect(plain.signals.map((s) => s.id)).not.toContain('cloaked-link');
    expect(plain.parts.find((p) => p.component === 'fragment')?.message.code).toBe(
      'explain.part.fragment',
    );
  });
});

describe('wrapper destination param (FR-051a)', () => {
  const wrapperRules = catalog({
    version: '4.3.0',
    wrappers: { 'www.search.example': [wrapper('w.search', { platform: 'Synthetic Search' })] },
  });
  const describeParams = (url: string) => {
    const r = explain({ url, catalog: wrapperRules });
    if (!r.ok) throw new Error(r.error.code);
    return r.value.parts.filter((p) => p.component === 'param').map((p) => p.message);
  };

  it('describes the param that carries the destination, with the platform of the rule', () => {
    expect(
      describeParams('https://www.search.example/url?q=https://dest.example/page&sa=D'),
    ).toEqual([
      {
        code: 'explain.part.param.wrapper-destination',
        params: { name: 'q', platform: 'Synthetic Search' },
      },
      { code: 'explain.part.param.functional', params: { name: 'sa' } },
    ]);
    expect(
      describeParams('https://www.search.example/url?url=http%3A%2F%2Fdest.example%2F'),
    ).toEqual([
      {
        code: 'explain.part.param.wrapper-destination',
        params: { name: 'url', platform: 'Synthetic Search' },
      },
    ]);
  });

  it('not on another path, another host, a value that is not a URL or an undeclared param', () => {
    for (const url of [
      'https://www.search.example/search?q=https://dest.example/',
      'https://www.elsewhere.example/url?q=https://dest.example/',
      'https://www.search.example/url?q=cats',
      'https://www.search.example/url?q=javascript:alert(1)',
      'https://www.search.example/url?dest=https://dest.example/',
    ])
      expect(
        describeParams(url).map((m) => m.code),
        url,
      ).not.toContain('explain.part.param.wrapper-destination');
  });
});

describe('params in the fragment (018, US3)', () => {
  it('describes each param of a query-shaped fragment after the fragment', () => {
    const r = run('https://example.com/#utm_source=x&seccion=3');
    expect(r.parts.slice(-3)).toEqual([
      {
        component: 'fragment',
        value: 'utm_source=x&seccion=3',
        message: { code: 'explain.part.fragment' },
      },
      {
        component: 'fragment-param',
        value: 'utm_source=x',
        message: {
          code: 'explain.part.param.tracking',
          params: { name: 'utm_source', platform: 'UTM' },
        },
        platform: 'UTM',
      },
      {
        component: 'fragment-param',
        value: 'seccion=3',
        message: { code: 'explain.part.fragment.param', params: { name: 'seccion' } },
      },
    ]);
  });

  it.each([
    'https://example.com/#instalacion',
    'https://example.com/#/ruta?utm_source=x',
    'https://example.com/#utm_source=x:~:text=frase',
    'https://example.com/#seccion&utm_source=x',
  ])('describes %s as before', (url) => {
    expect(run(url).parts.some((p) => p.component === 'fragment-param')).toBe(false);
  });
});
