import { describe, expect, it } from 'vitest';
import { clean, type CleanResult } from '../../src/tools/clean/clean.ts';
import { catalog, domainRule, param, wrapper } from '../fixtures/catalog.ts';

function run(
  url: string,
  options: Partial<Parameters<typeof clean>[0]> = {},
  rules = basic(),
): CleanResult {
  const result = clean({ url, catalog: rules, ...options });
  if (!result.ok) throw new Error(`expected ok: ${result.error.code}`);
  return result.value;
}

function basic() {
  return catalog({
    version: '3.2.1',
    exact: {
      fbclid: [param('t.fbclid', { platform: 'Meta', reason: 'clean.reason.ad-click' })],
      ref: [
        param('t.ref', {
          mode: 'max',
          reason: 'clean.reason.affiliate',
          exceptions: ['github.com'],
        }),
      ],
      si: [param('t.si', { domains: ['youtube.com'] })],
    },
    prefixes: [{ prefix: 'utm_', rule: param('t.utm', { platform: 'UTM' }) }],
    wrappers: {
      'www.google.com': [wrapper('w.google', { platform: 'Google' })],
      'safelinks.example': [wrapper('w.safe', { subdomains: true, path: '/*', params: ['url'] })],
    },
    domains: { 'tienda.example': [domainRule('c.tienda')] },
  });
}

describe('clean', () => {
  it('echoes the version of the injected catalog', () => {
    expect(run('https://ejemplo.com/').catalogVersion).toBe('3.2.1');
    expect(run('https://ejemplo.com/', {}, catalog({ version: '9.0.0' })).catalogVersion).toBe(
      '9.0.0',
    );
  });

  it('removes tracking params with their reason and keeps functional ones', () => {
    const r = run('https://shop.example/p?id=7&utm_source=x&fbclid=y');
    expect(r.output).toBe('https://shop.example/p?id=7');
    expect(r.changed).toBe(true);
    expect(r.removed).toEqual([
      {
        kind: 'param',
        name: 'utm_source',
        value: 'x',
        location: 'query',
        ruleId: 't.utm',
        platform: 'UTM',
        reason: { code: 'clean.reason.campaign' },
      },
      {
        kind: 'param',
        name: 'fbclid',
        value: 'y',
        location: 'query',
        ruleId: 't.fbclid',
        platform: 'Meta',
        reason: { code: 'clean.reason.ad-click' },
      },
    ]);
  });

  it('matches names case-insensitively and keeps the original order and encoding', () => {
    const r = run('https://ejemplo.com/?b=%C3%A9&UTM_Medium=z&a=1+2');
    expect(r.output).toBe('https://ejemplo.com/?b=%C3%A9&a=1+2');
  });

  it('drops the "?" when every param is removed and keeps the fragment', () => {
    expect(run('https://ejemplo.com/a?utm_source=x#top').output).toBe('https://ejemplo.com/a#top');
  });

  it('honours the keep list', () => {
    const r = run('https://ejemplo.com/?utm_source=x&utm_medium=y', { keep: ['UTM_SOURCE'] });
    expect(r.output).toBe('https://ejemplo.com/?utm_source=x');
    expect(r.removed.map((i) => i.name)).toEqual(['utm_medium']);
  });

  it('applies domain-scoped rules only on their domains', () => {
    expect(run('https://www.youtube.com/watch?v=1&si=abc').output).toBe(
      'https://www.youtube.com/watch?v=1',
    );
    expect(run('https://ejemplo.com/?si=abc').output).toBe('https://ejemplo.com/?si=abc');
  });

  it('unwraps a known redirect wrapper', () => {
    const r = run(
      'https://www.google.com/url?q=https%3A%2F%2Fejemplo.com%2F%3Futm_medium%3Dz&sa=D',
    );
    expect(r.output).toBe('https://ejemplo.com/');
    expect(r.unwrapped).toEqual([
      'https://www.google.com/url?q=https%3A%2F%2Fejemplo.com%2F%3Futm_medium%3Dz&sa=D',
    ]);
    expect(r.removed[0]).toMatchObject({
      kind: 'wrapper',
      name: 'www.google.com',
      ruleId: 'w.google',
      reason: { code: 'clean.reason.wrapper', params: { platform: 'Google' } },
    });
    expect(r.removed[1]).toMatchObject({ kind: 'param', name: 'utm_medium' });
  });

  it('unwraps nested wrappers, outermost first', () => {
    const inner =
      'https://www.google.com/url?q=' + encodeURIComponent('https://destino.example/a?fbclid=1');
    const outer = 'https://eu.safelinks.example/x?url=' + encodeURIComponent(inner);
    const r = run(outer);
    expect(r.output).toBe('https://destino.example/a');
    expect(r.unwrapped).toEqual([outer, inner]);
  });

  it('does not unwrap when the destination is not an absolute http(s) URL', () => {
    expect(run('https://www.google.com/url?q=/search').output).toBe(
      'https://www.google.com/url?q=/search',
    );
    expect(run('https://www.google.com/url?q=javascript%3Aalert(1)').unwrapped).toEqual([]);
  });

  it('reports an already clean URL as unchanged', () => {
    const r = run('https://ejemplo.com/ruta?id=1');
    expect(r).toMatchObject({
      output: 'https://ejemplo.com/ruta?id=1',
      changed: false,
      removed: [],
      unwrapped: [],
    });
  });

  it('keeps max-mode params in safe mode and lists them in maxPreview', () => {
    const r = run('https://tienda.example/Nombre-Largo/dp/B000000001/?ref=abc&color=rojo');
    expect(r.mode).toBe('safe');
    expect(r.output).toBe('https://tienda.example/Nombre-Largo/dp/B000000001/?ref=abc&color=rojo');
    expect(r.maxPreview?.output).toBe('https://tienda.example/dp/B000000001');
    expect(r.maxPreview?.extra.map((i) => [i.kind, i.ruleId])).toEqual([
      ['param', 't.ref'],
      ['path', 'c.tienda'],
      ['param', 'c.tienda'],
    ]);
  });

  it('applies max rules in max mode and has no maxPreview', () => {
    const r = run('https://tienda.example/Nombre/dp/B000000001?ref=abc', { mode: 'max' });
    expect(r.output).toBe('https://tienda.example/dp/B000000001');
    expect(r.maxPreview).toBeNull();
    expect(r.removed.map((i) => i.ruleId)).toEqual(['t.ref', 'c.tienda']);
  });

  it('has maxPreview null in safe mode when max would add nothing', () => {
    expect(run('https://ejemplo.com/?utm_source=x').maxPreview).toBeNull();
  });

  it('respects functional-param exception domains', () => {
    expect(run('https://github.com/o/r/tree/main?ref=main', { mode: 'max' }).output).toBe(
      'https://github.com/o/r/tree/main?ref=main',
    );
    expect(run('https://ejemplo.com/?ref=newsletter', { mode: 'max' }).output).toBe(
      'https://ejemplo.com/',
    );
  });

  it('is deterministic', () => {
    const url =
      'https://www.google.com/url?q=' + encodeURIComponent('https://a.example/?utm_x=1&b=2');
    expect(run(url)).toEqual(run(url));
  });

  it('only cleans http(s) URLs', () => {
    const r = clean({ url: 'mailto:a@ejemplo.com?utm_source=x', catalog: basic() });
    expect(r).toMatchObject({
      ok: false,
      error: { code: 'url.unsupported-scheme', part: 'scheme' },
    });
  });

  it('returns parse errors instead of throwing', () => {
    expect(clean({ url: 'https://exa<mple.com', catalog: basic() })).toMatchObject({
      ok: false,
      error: { code: 'url.invalid' },
    });
  });
});

describe('cloaked links (FR-015a)', () => {
  const token = 'AfU9R5AGWyjsaxiWBAHS0XEccwzvtpGPLjdoAWqRhACEyxZd_-';
  const withCloaked = () => ({
    ...basic(),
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
  const notice = {
    code: 'clean.notice.cloaked-link',
    params: { platform: 'Synthetic Search' },
  };

  it('warns that the destination is hidden, in the fragment and in the path form', () => {
    for (const url of [
      `https://search.example/go/v1#${token}`,
      `https://search.example/go/v1/${token}`,
    ]) {
      const r = run(url, {}, withCloaked());
      expect(r, url).toMatchObject({ output: url, changed: false, notice });
    }
  });

  it('also inside a wrapper, after unwrapping', () => {
    const inner = `https://search.example/go/v1/${token}`;
    const r = run(`https://www.google.com/url?q=${encodeURIComponent(inner)}`, {}, withCloaked());
    expect(r).toMatchObject({ output: inner, changed: true, notice });
  });

  it('says nothing on other hosts, on a token of another shape or without rules', () => {
    for (const url of [
      `https://elsewhere.example/go/v1#${token}`,
      'https://search.example/go/v1#abc',
    ])
      expect(run(url, {}, withCloaked()), url).not.toHaveProperty('notice');
    expect(run(`https://search.example/go/v1#${token}`)).not.toHaveProperty('notice');
  });
});

describe('Proofpoint URL Defense (015, US1)', () => {
  const platform = 'Proofpoint URL Defense';
  const proofpoint = [
    wrapper('wrapper.proofpoint-v1', {
      platform,
      path: '/v1/url',
      params: ['u'],
      encoding: 'proofpoint-v1',
    }),
    wrapper('wrapper.proofpoint-v2', {
      platform,
      path: '/v2/url',
      params: ['u'],
      encoding: 'proofpoint-v2',
    }),
    wrapper('wrapper.proofpoint-v3', {
      platform,
      path: '/v3/*',
      params: [],
      encoding: 'proofpoint-v3',
    }),
  ];
  const rules = () =>
    catalog({
      prefixes: [{ prefix: 'utm_', rule: param('t.utm', { platform: 'UTM' }) }],
      wrappers: {
        'urldefense.com': proofpoint,
        'urldefense.proofpoint.com': proofpoint,
        'safelinks.example': [wrapper('w.safe', { subdomains: true, path: '/*', params: ['url'] })],
      },
    });
  const unwrapped = (ruleId: string, name: string) => ({
    kind: 'wrapper',
    name,
    ruleId,
    platform,
    reason: { code: 'clean.reason.wrapper', params: { platform } },
  });

  const q1 = 'https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$';

  it('reads the three versions to their destination (Q1, Q3, Q4)', () => {
    expect(run(q1, {}, rules())).toMatchObject({
      output: 'https://example.net/acceso',
      changed: true,
      removed: [unwrapped('wrapper.proofpoint-v3', 'urldefense.com')],
    });
    const q4 =
      'https://urldefense.proofpoint.com/v1/url?u=https://example.net/acceso&k=abc&r=def&m=ghi&s=jkl';
    expect(run(q4, {}, rules())).toMatchObject({
      output: 'https://example.net/acceso',
      removed: [unwrapped('wrapper.proofpoint-v1', 'urldefense.proofpoint.com')],
    });
  });

  it('then cleans the destination as always (Q3)', () => {
    const q3 =
      'https://urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso-3Fid-3D7-26utm-5Fsource-3Dx&d=DwMFAg&c=abc&r=def&m=ghi&s=jkl&e=';
    const r = run(q3, {}, rules());
    expect(r.output).toBe('https://example.net/acceso?id=7');
    expect(r.removed.map((item) => item.ruleId)).toEqual(['wrapper.proofpoint-v2', 't.utm']);
  });

  it('peels Safe Links around Proofpoint and Proofpoint around Safe Links', () => {
    const outer = `https://eur01.safelinks.example/?url=${encodeURIComponent(q1)}`;
    expect(run(outer, {}, rules()).removed.map((item) => item.ruleId)).toEqual([
      'w.safe',
      'wrapper.proofpoint-v3',
    ]);
    const inner =
      'https://urldefense.com/v3/__https://eur01.safelinks.example/?url=https*3A*2F*2Fexample.net*2Facceso__;JSUlJQ!!A!B$';
    const r = run(inner, {}, rules());
    expect(r.output).toBe('https://example.net/acceso');
    expect(r.removed.map((item) => item.ruleId)).toEqual(['wrapper.proofpoint-v3', 'w.safe']);
  });

  it('returns an unreadable link exactly as it came, without removing anything (FR-011)', () => {
    const cut = 'https://urldefense.com/v3/__https://example.net/acceso?utm_source=x';
    expect(run(cut, {}, rules())).toMatchObject({
      output: cut,
      changed: false,
      removed: [],
      unwrapped: [],
      maxPreview: null,
    });
  });

  it('does not take a lookalike host for Proofpoint', () => {
    const url = 'https://urldefense.com.example.net/v3/__https://example.net/__;!!A!B$';
    expect(run(url, {}, rules())).toMatchObject({ output: url, removed: [] });
  });

  it('leaves a wrapper without encoding as it was', () => {
    const r = run('https://eur01.safelinks.example/?data=1', {}, rules());
    expect(r).toMatchObject({ changed: false, removed: [] });
  });
});

describe('tracking in the fragment (018, US1)', () => {
  it('removes catalogued params from a query-shaped fragment and drops the empty "#"', () => {
    const r = run('https://ejemplo.com/articulo#utm_source=x&utm_medium=y');
    expect(r.output).toBe('https://ejemplo.com/articulo');
    expect(r.changed).toBe(true);
    expect(r.removed).toEqual([
      {
        kind: 'param',
        name: 'utm_source',
        value: 'x',
        location: 'fragment',
        ruleId: 't.utm',
        platform: 'UTM',
        reason: { code: 'clean.reason.campaign' },
      },
      {
        kind: 'param',
        name: 'utm_medium',
        value: 'y',
        location: 'fragment',
        ruleId: 't.utm',
        platform: 'UTM',
        reason: { code: 'clean.reason.campaign' },
      },
    ]);
  });

  it('removes a single global param', () => {
    const r = run('https://ejemplo.com/articulo#fbclid=RSS-1');
    expect(r.output).toBe('https://ejemplo.com/articulo');
    expect(r.removed.map((i) => [i.ruleId, i.location])).toEqual([['t.fbclid', 'fragment']]);
  });

  it('removes the same name from the query and from the fragment, each with its place', () => {
    const r = run('https://ejemplo.com/?utm_source=a#utm_source=b&seccion=3');
    expect(r.output).toBe('https://ejemplo.com/#seccion=3');
    expect(r.removed.map((i) => [i.name, i.value, i.location])).toEqual([
      ['utm_source', 'a', 'query'],
      ['utm_source', 'b', 'fragment'],
    ]);
  });

  it('keeps by name, in both places (research R4)', () => {
    const url = 'https://ejemplo.com/?utm_source=a#utm_source=b&seccion=3';
    const r = run(url, { keep: ['utm_source'] });
    expect(r.output).toBe(url);
    expect(r.removed).toEqual([]);
  });

  it('keeps a param scoped to other domains, as in the query', () => {
    const url = 'https://ejemplo.com/#si=abc';
    expect(run(url).output).toBe(url);
    expect(run('https://www.youtube.com/watch#si=abc').output).toBe(
      'https://www.youtube.com/watch',
    );
  });

  it('keeps what is not catalogued in its order and with its original text', () => {
    expect(run('https://ejemplo.com/#b=%41&utm_source=x&a+b=1+2&c=d;e').output).toBe(
      'https://ejemplo.com/#b=%41&a+b=1+2&c=d;e',
    );
  });

  it('applies max-mode params in the fragment, with the max preview', () => {
    const url = 'https://ejemplo.com/#ref=x&seccion=1';
    const safe = run(url);
    expect(safe.output).toBe(url);
    expect(safe.maxPreview?.output).toBe('https://ejemplo.com/#seccion=1');
    expect(safe.maxPreview?.extra.map((i) => [i.name, i.location])).toEqual([['ref', 'fragment']]);
    expect(run(url, { mode: 'max' }).output).toBe('https://ejemplo.com/#seccion=1');
  });

  it('does not let a site rule drop the fragment (research R3)', () => {
    const base = 'https://tienda.example/nombre/dp/B000000001?ref=x&color=rojo';
    expect(run(`${base}#utm_source=y&seccion=2`, { mode: 'max' }).output).toBe(
      'https://tienda.example/dp/B000000001#seccion=2',
    );
    expect(run(`${base}#opiniones`, { mode: 'max' }).output).toBe(
      'https://tienda.example/dp/B000000001#opiniones',
    );
  });

  it('cleans the fragment of an unwrapped destination', () => {
    const r = run('https://www.google.com/url?q=https%3A%2F%2Fejemplo.com%2Fa%23utm_source%3Dx');
    expect(r.output).toBe('https://ejemplo.com/a');
    expect(r.removed.map((i) => [i.kind, i.location])).toEqual([
      ['wrapper', undefined],
      ['param', 'fragment'],
    ]);
  });

  it('puts no location on wrappers and paths', () => {
    const r = run('https://tienda.example/nombre/dp/B000000001', { mode: 'max' });
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0]).not.toHaveProperty('location');
  });
});

describe('fragments used for something else stay whole (018, US2)', () => {
  it.each([
    'https://ejemplo.com/docs#instalacion',
    'https://app.ejemplo.com/#/carrito?utm_source=x',
    'https://ejemplo.com/#!/perfil',
    'https://ejemplo.com/articulo#:~:text=frase%20exacta',
    'https://ejemplo.com/#utm_source=x:~:text=frase',
    'https://ejemplo.com/#seccion&utm_source=x',
    'https://ejemplo.com/#access_token=abc&token_type=bearer&expires_in=3600',
    'https://ejemplo.com/#',
  ])('%s', (url) => {
    for (const mode of ['safe', 'max'] as const) {
      const r = run(url, { mode });
      expect(r.output).toBe(url);
      expect(r.removed).toEqual([]);
    }
  });
});
