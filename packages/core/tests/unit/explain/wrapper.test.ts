/** 015/T018: Explain URL on Proofpoint URL Defense links, with a synthetic catalog. */
import { describe, expect, it } from 'vitest';
import { explain, type Explanation } from '../../../src/tools/explain/index.ts';
import { catalog, proofpointWrappers, wrapper } from '../../fixtures/catalog.ts';

const rules = catalog({
  version: '9.9.0',
  wrappers: {
    ...proofpointWrappers(),
    'safelinks.example': [
      wrapper('w.safe', { platform: 'Safe Links', path: '/*', params: ['url'] }),
    ],
  },
});
const platform = 'Proofpoint URL Defense';

function run(url: string): Explanation {
  const r = explain({ url, catalog: rules });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
const encoded = (url: string) =>
  run(url).parts.filter((p) => p.message.code === 'explain.part.wrapper-encoded');
/** Everything the result shows: part values, message params and signal evidence. */
const shown = (url: string) => JSON.stringify([run(url).parts, run(url).signals]);

const v1 =
  'https://urldefense.proofpoint.com/v1/url?u=https://example.net/acceso&k=kSecret&r=rSecret&m=mSecret&s=sSecret';
const v2 =
  'https://urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso-3Fid-3D7&d=dSecret&c=cSecret&r=rSecret&m=mSecret&s=sSecret&e=';
const v3 =
  'https://urldefense.com/v3/__https://example.net/acceso?id=7*token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijk__;Jg!!orgSecret!msgSecretAbCdEfGhIjKlMnOpQrStUvWxYz0123456789$';

describe('Explain URL on Proofpoint URL Defense (015, US2)', () => {
  it.each([
    ['v1', v1, 'https://example.net/acceso'],
    ['v2', v2, 'https://example.net/acceso?id=7'],
  ])('reads the destination of %s in one part (FR-005)', (_, url, destination) => {
    expect(encoded(url)).toEqual([
      expect.objectContaining({
        platform,
        message: {
          code: 'explain.part.wrapper-encoded',
          params: { platform, destination, domain: 'example.net' },
        },
      }),
    ]);
  });

  it('covers everything after /v3/ with one part, without the outer query', () => {
    const r = run(v3);
    expect(encoded(v3)).toHaveLength(1);
    expect(encoded(v3)[0]?.message.params).toMatchObject({ domain: 'example.net' });
    expect(r.parts.map((p) => p.component)).not.toContain('param');
  });

  it.each([
    ['v1', v1],
    ['v2', v2],
    ['v3', v3],
  ])('never shows the service data of %s (FR-010)', (_, url) => {
    for (const secret of [
      'kSecret',
      'rSecret',
      'mSecret',
      'sSecret',
      'dSecret',
      'cSecret',
      'orgSecret',
      'msgSecret',
    ])
      expect(shown(url)).not.toContain(secret);
  });

  it('gives no payload-*, secret-* or encoded-destination about the v3 tail', () => {
    const ids = run(v3).signals.map((s) => s.id);
    expect(ids.filter((id) => /^(payload-|secret-|encoded-destination)/.test(id))).toEqual([]);
    expect(ids).not.toContain('nested-url');
  });

  it('says that an unreadable link cannot be read (FR-011)', () => {
    const r = run('https://urldefense.com/v3/__https://example.net/acceso');
    expect(r.signals).toEqual([
      {
        id: 'wrapper-unreadable',
        severity: 'info',
        message: { code: 'explain.signal.wrapper-unreadable', params: { platform } },
        evidence: 'urldefense.com',
      },
    ]);
    expect(encoded('https://urldefense.com/v3/__https://example.net/acceso')).toEqual([]);
  });

  it('names the domain in ASCII when its letters imitate others', () => {
    const url = 'https://urldefense.com/v3/__https://xn--80ak6aa92e.com/__;!!A!B$';
    expect(encoded(url)[0]?.message.params).toMatchObject({ domain: 'xn--80ak6aa92e.com' });
  });

  it('keeps the clear destination of Safe Links as it was', () => {
    const url = `https://safelinks.example/?url=${encodeURIComponent('https://example.net/')}`;
    expect(run(url).parts.map((p) => p.message.code)).toContain(
      'explain.part.param.wrapper-destination',
    );
  });
});
