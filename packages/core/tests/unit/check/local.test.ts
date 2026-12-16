/** 011/T013: phase 1 of Smart Check, without network, with a synthetic catalog. */
import { describe, expect, it } from 'vitest';
import { checkLocal, type LocalCheck } from '../../../src/tools/check/local.ts';
import { checkTool } from '../../../src/tools/check/index.ts';
import type { RuleCatalog } from '../../../src/index.ts';
import { catalog, checkTable, param, proofpointWrappers, wrapper } from '../../fixtures/catalog.ts';

const rules: RuleCatalog = catalog({
  version: '7.0.0-test',
  prefixes: [{ prefix: 'utm_', rule: param('t.utm', { platform: 'UTM' }) }],
  exact: { fbclid: [param('t.fb', { platform: 'Meta' })] },
  wrappers: {
    'l.wrap.example': [wrapper('w.test', { platform: 'Wrap', path: '/l', params: ['u'] })],
  },
  abuseTlds: ['xyz'],
  shorteners: ['bit.ly', 'corto.example'],
  cloaked: [
    {
      id: 'cloaked.test',
      platform: 'Cloak',
      hosts: ['go.cloak.example'],
      fragmentPath: '/go',
      pagePattern: '^/go/[A-Za-z0-9_-]{40,}$',
      exitClass: 'destination',
    },
  ],
  check: checkTable(),
});

function run(url: string): LocalCheck {
  const r = checkLocal(url, rules);
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
const ids = (url: string) => run(url).conditions.map((c) => c.id);

describe('checkLocal conditions', () => {
  it.each([
    ['dangerous-scheme', 'javascript:alert(1)', 'red'],
    ['dangerous-scheme', 'data:text/html,x', 'red'],
    ['homograph', 'https://xn--80ak6aa92e.com/', 'red'],
    ['mixed-scripts', 'https://xn--pypal-4ve.com/', 'red'],
    ['userinfo-deception', 'https://paypal.com@pagos.example/', 'red'],
    ['ip-host', 'https://192.0.2.10/', 'yellow'],
    ['excessive-encoding', 'https://a.example/%70%61%67%6F', 'yellow'],
    ['double-encoding', 'https://a.example/?r=%252F', 'yellow'],
    ['abuse-tld', 'https://premios.xyz/', 'yellow'],
    ['unusual-port', 'https://a.example:8888/', 'info'],
    ['nested-url', 'https://a.example/salir?next=https://b.example/', 'info'],
    ['shortener', 'https://bit.ly/abc', 'info'],
    ['wrapper', 'https://l.wrap.example/l?u=https%3A%2F%2Fdestino.example%2Fx', 'info'],
    ['cloaked-link', `https://go.cloak.example/go#${'a'.repeat(48)}`, 'info'],
    ['tracking', 'https://tienda.example/?utm_source=sms', 'info'],
  ])('%s from %s', (id, url, effect) => {
    const condition = run(url).conditions.find((c) => c.id === id);
    const row = checkTable().levels.find((r) => r.id === id);
    expect(condition).toEqual({
      id,
      effect,
      item: row?.item,
      tool: row?.tool,
      where: 'link',
      reason:
        row && 'finding' in row.when
          ? { code: `check.reason.${id}`, params: { finding: row.when.finding } }
          : { code: `check.reason.${id}` },
    });
  });

  it('takes the shorteners from the catalog (research R12)', () => {
    expect(ids('https://corto.example/1a93d519')).toEqual(['shortener']);
    expect(ids('https://www.corto.example/1a93d519')).toEqual(['shortener']);
    expect(ids('https://lili.ly/1a93d519')).toEqual([]);
    const { shorteners: _shorteners, ...withoutList } = rules;
    const none = checkLocal('https://bit.ly/abc', withoutList);
    expect(none.ok && none.value.conditions).toEqual([]);
  });

  it('gives nothing for a plain link and never applies a phase-2 row', () => {
    expect(ids('https://www.example.com/')).toEqual([]);
    expect(ids('http://plain.example/')).toEqual([]);
  });

  it('keeps the table order', () => {
    expect(ids('https://user@premios.xyz/?fbclid=1')).toEqual([
      'userinfo-deception',
      'abuse-tld',
      'tracking',
    ]);
  });
});

describe('checkLocal facts', () => {
  it('gives the real domain in Unicode, and null for an IP or a scheme without host (FR-011)', () => {
    expect(run('https://www.xn--mnchen-3ya.de/').realDomain).toBe('münchen.de');
    // A homograph keeps its ASCII form: the Unicode one reads as the site it imitates.
    expect(run('https://shop.xn--80ak6aa92e.com/').realDomain).toBe('xn--80ak6aa92e.com');
    expect(run('https://192.0.2.10/').realDomain).toBeNull();
    expect(run('javascript:alert(1)').realDomain).toBeNull();
  });

  it('gives the apparent domain only when there is text before @', () => {
    expect(run('https://paypal.com@pagos.example/').apparentDomain).toBe('paypal.com');
    expect(run('https://pagos.example/').apparentDomain).toBeNull();
  });

  it('reports tracking as the safe clean does, or null (FR-012)', () => {
    expect(run('https://tienda.example/a?utm_source=sms&fbclid=1&id=3').tracking).toEqual({
      removed: 2,
      platforms: ['UTM', 'Meta'],
      cleaned: 'https://tienda.example/a?id=3',
    });
    expect(run('https://tienda.example/a?id=3').tracking).toBeNull();
  });

  it('a wrapper fills wrapped without network; a shortener and a cloaked link do not (FR-013)', () => {
    const wrapped = run('https://l.wrap.example/l?u=https%3A%2F%2Fwww.destino.example%2Fx');
    expect(wrapped.wrapped).toEqual({
      destination: 'https://www.destino.example/x',
      domain: 'destino.example',
      platform: 'Wrap',
    });
    expect(wrapped.conditions.map((c) => c.id)).toEqual(['wrapper']);
    expect(run('https://bit.ly/abc').wrapped).toBeNull();
    expect(run(`https://go.cloak.example/go#${'a'.repeat(48)}`).wrapped).toBeNull();
  });

  it('returns the parse error of an invalid input', () => {
    expect(checkLocal('https://', rules)).toMatchObject({
      ok: false,
      error: { code: 'url.invalid' },
    });
  });
});

describe('wrapped destination (FR-011, FR-015, research R11)', () => {
  const wrap = (destination: string) =>
    `https://l.wrap.example/l?u=${encodeURIComponent(destination)}`;
  const at = (url: string) => run(url).conditions.map((c) => `${c.where}:${c.id}`);

  it('marks every condition of a link without wrapper as link', () => {
    for (const c of run('https://user@premios.xyz/?fbclid=1').conditions)
      expect(c.where).toBe('link');
  });

  it('applies the phase-1 rows to the destination with where: destination', () => {
    expect(at(wrap('https://correos-entrega.xyz/pago?ref=1'))).toEqual([
      'destination:abuse-tld',
      'link:wrapper',
    ]);
    expect(at(wrap('https://xn--80ak6aa92e.com/'))).toContain('destination:homograph');
    expect(at(wrap('https://xn--pypal-4ve.com/'))).toContain('destination:mixed-scripts');
    expect(at(wrap('https://bbva.es@pagos.example/'))).toContain('destination:userinfo-deception');
  });

  it('gives the level of the destination signals', async () => {
    const level = async (url: string) => {
      const r = await checkTool.run({ url }, { catalog: rules });
      return r.ok ? r.value.level : r.error.code;
    };
    expect(await level(wrap('https://correos-entrega.xyz/'))).toBe('yellow');
    expect(await level(wrap('https://xn--80ak6aa92e.com/'))).toBe('red');
    expect(await level(wrap('https://bbva.es@pagos.example/'))).toBe('red');
    expect(await level(wrap('https://destino.example/'))).toBe('pending');
  });

  // Unencoded on purpose: encoding twice is itself a signal of the pasted link.
  const raw = (destination: string) => `https://l.wrap.example/l?u=${destination}`;

  it('analyses the innermost destination of nested wrappers', () => {
    const nested = raw(raw('https://premios.xyz/'));
    expect(run(nested).wrapped?.destination).toBe('https://premios.xyz/');
    expect(at(nested)).toEqual(['destination:abuse-tld', 'link:wrapper']);
  });

  it('says a destination on a shortener, and keeps the nested-url of the destination only', () => {
    expect(at(wrap('https://bit.ly/abc'))).toEqual(['destination:shortener', 'link:wrapper']);
    expect(at(raw('https://b.example/salir?next=https://c.example/'))).toEqual([
      'destination:nested-url',
      'link:wrapper',
    ]);
  });

  it('takes the real and the apparent domain from the destination', () => {
    expect(run(wrap('https://www.correos-entrega.xyz/')).realDomain).toBe('correos-entrega.xyz');
    expect(run(wrap('https://shop.xn--80ak6aa92e.com/')).realDomain).toBe('xn--80ak6aa92e.com');
    const deceptive = run(wrap('https://bbva.es@pagos.example/'));
    expect(deceptive.realDomain).toBe('pagos.example');
    expect(deceptive.apparentDomain).toBe('bbva.es');
    expect(run(wrap('https://192.0.2.10/')).realDomain).toBeNull();
  });

  it('keeps the destination conditions in phase 2', async () => {
    const url = wrap('https://correos-entrega.xyz/');
    const r = await checkTool.run({ url, follow: true }, {
      catalog: rules,
      fetchChain: async (input: string) => ({
        ok: true,
        value: {
          chain: {
            input,
            hops: [
              {
                index: 0,
                url: input,
                status: 200,
                type: 'final',
                location: null,
                durationMs: 1,
                flags: [],
              },
            ],
            final: input,
            stopReason: 'final',
            totalMs: 1,
          },
          finalResponse: null,
        },
      }),
    } as never);
    expect(r.ok && r.value.phase).toBe('full');
    expect(r.ok && r.value.reasons.map((c) => `${c.where}:${c.id}`)).toContain(
      'destination:abuse-tld',
    );
    expect(r.ok && r.value.realDomain).toBe('correos-entrega.xyz');
  });
});

describe('Proofpoint URL Defense (015, US2)', () => {
  const pp = catalog({ ...rules, wrappers: { ...rules.wrappers, ...proofpointWrappers() } });
  const local = (url: string) => {
    const r = checkLocal(url, pp);
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  };
  const readable = 'https://urldefense.com/v3/__https://example-banco.xyz/acceso__;!!AbCd!EfGh$';
  const cut = 'https://urldefense.com/v3/__https://example-banco.xyz/acceso';

  it('reads the destination and gives its conditions as destination (scenario 1)', () => {
    const r = local(readable);
    expect(r.wrapped).toEqual({
      destination: 'https://example-banco.xyz/acceso',
      domain: 'example-banco.xyz',
      platform: 'Proofpoint URL Defense',
    });
    expect(r.realDomain).toBe('example-banco.xyz');
    expect(r.conditions.map((c) => `${c.where}:${c.id}`)).toEqual([
      'destination:abuse-tld',
      'link:wrapper',
    ]);
  });

  it('says an unreadable link is pending, without a destination (FR-011)', async () => {
    const r = local(cut);
    expect(r.wrapped).toBeNull();
    expect(r.conditions.map((c) => `${c.where}:${c.id}`)).toEqual(['link:wrapper-unreadable']);
    const tool = await checkTool.run({ url: cut }, { catalog: pp });
    expect(tool.ok && tool.value.level).toBe('pending');
  });

  it('never names urldefense.com as the real site of an unreadable link (FR-011)', async () => {
    const tool = await checkTool.run({ url: cut }, { catalog: pp });
    const item = tool.ok ? tool.value.items.find((i) => i.id === 'real-domain') : undefined;
    expect(item?.message).toEqual({
      code: 'check.item.real-domain.unreadable',
      params: { platform: 'Proofpoint URL Defense' },
    });
    expect(JSON.stringify(item)).not.toContain('urldefense');
  });

  it('does not say nested-url twice', () => {
    expect(local(readable).conditions.map((c) => c.id)).not.toContain('nested-url');
    expect(local(cut).conditions.map((c) => c.id)).not.toContain('nested-url');
  });
});

describe('checkTool phase 1', () => {
  it('never calls the network adapters (SC-004)', async () => {
    const boom = () => {
      throw new Error('network');
    };
    const r = await checkTool.run(
      { url: 'https://bit.ly/abc' },
      { catalog: rules, fetchChain: boom, lookupReputation: boom, fetchHop: boom },
    );
    expect(r).toMatchObject({ ok: true, value: { phase: 'local', level: 'pending' } });
  });

  it('follow: true needs the network adapter, which only the server injects', async () => {
    await expect(
      checkTool.run({ url: 'https://a.example/', follow: true }, { catalog: rules }),
    ).rejects.toThrow('fetchChain');
  });

  it('shares only the link, never follow', () => {
    const fragment = checkTool.share.encode({ url: 'https://a.example/', follow: true });
    expect(fragment).not.toContain('follow');
    expect(checkTool.share.decode(fragment)).toEqual({ url: 'https://a.example/' });
  });
});
