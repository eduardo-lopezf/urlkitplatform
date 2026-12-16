/**
 * 012 FR-033, research R7: an apparent token or personal datum, by its shape. The signal says where
 * a URL gets written down; its evidence keeps the name and the start of the value, never the whole
 * value (data-model, «Regla de `evidence`»).
 */
import { describe, expect, it } from 'vitest';
import { explain } from '../../../src/tools/explain/index.ts';
import { catalog, param } from '../../fixtures/catalog.ts';
import { ids, run, signal } from './helpers.ts';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMiJ9.abc';
const HEX32 = 'f4c1b8e2a97d6035e1b4c82af70d9165';

describe('secret-jwt (012 FR-033)', () => {
  it('finds a JWT by its structure (scenario C3)', () => {
    expect(signal(`https://example.com/r?t=${JWT}`, 'secret-jwt')).toEqual({
      id: 'secret-jwt',
      severity: 'info',
      message: { code: 'explain.signal.secret-jwt', params: { name: 't' } },
      evidence: 't=eyJh…',
    });
  });

  it('finds it in the fragment, where sign-in flows leave it', () => {
    expect(
      signal(`https://app.example.com/callback#access_token=${JWT}&token_type=Bearer`, 'secret-jwt')
        ?.message.params,
    ).toEqual({ name: 'access_token' });
  });

  it('is not a generic token as well', () => {
    expect(ids(`https://example.com/r?t=${JWT}`)).not.toContain('secret-token');
  });

  it('needs a first part that decodes to JSON with alg', () => {
    const fake = `${btoa('{"typ":"x"}').replace(/=+$/, '')}.eyJzdWIiOiIxMiJ9.abc`;
    expect(ids(`https://example.com/r?t=${fake}`)).not.toContain('secret-jwt');
  });
});

describe('secret-email (012 FR-033)', () => {
  it('finds an address in a parameter (scenario C3)', () => {
    expect(
      signal('https://example.com/boletin?correo=alguien%40example.com', 'secret-email'),
    ).toEqual({
      id: 'secret-email',
      severity: 'info',
      message: { code: 'explain.signal.secret-email', params: { where: 'query' } },
      evidence: 'correo=algu…',
    });
  });

  it('finds it in the path', () => {
    expect(
      signal('https://example.com/u/alguien@example.com/perfil', 'secret-email')?.message.params,
    ).toEqual({ where: 'path' });
  });

  it('gives nothing for a mailto link or a handle', () => {
    expect(ids('mailto:alguien@example.com')).toEqual([]);
    expect(ids('https://medium.com/@alguien/un-articulo')).not.toContain('secret-email');
    // A chat thread id has the shape of an address, but its last label is not a top-level domain.
    expect(
      ids('https://teams.example.com/l/channel/19%3a4f0c2a%40thread.tacv2/General'),
    ).not.toContain('secret-email');
  });
});

describe('secret-token (012 FR-033)', () => {
  it('finds a long value with high entropy (scenario C3)', () => {
    expect(signal(`https://example.com/x?s=${HEX32}`, 'secret-token')).toEqual({
      id: 'secret-token',
      severity: 'info',
      message: { code: 'explain.signal.secret-token', params: { name: 's' } },
      evidence: 's=f4c1…',
    });
  });

  it('gives nothing for an ISBN, a short value or a repetitive one', () => {
    for (const url of [
      'https://example.com/p/9780306406157',
      'https://example.com/x?s=f4c1b8e2a97d6035',
      `https://example.com/x?s=${'ab'.repeat(16)}`,
      'https://example.com/x?q=como+limpiar+un+enlace+largo+de+verdad',
    ]) {
      expect(ids(url)).not.toContain('secret-token');
    }
  });

  it('leaves tracking parameters and their functional exceptions alone (research R7)', () => {
    const rules = catalog({
      version: '9.9.0',
      exact: {
        gclid: [param('t.gclid')],
        ref: [param('t.ref', { exceptions: ['example.com'] })],
      },
    });
    for (const url of [
      `https://example.com/x?gclid=${HEX32}`,
      `https://example.com/x?ref=${HEX32}`,
    ]) {
      const r = explain({ url, catalog: rules });
      expect(r.ok && r.value.signals.map((s) => s.id)).toEqual([]);
    }
  });

  it('counts a rule scoped to other sites as unknown here (catalog 1.11.0, tracking.x-share)', () => {
    const rules = catalog({
      version: '9.9.0',
      exact: { t: [param('t.x', { domains: ['x.com'] })] },
    });
    const found = (url: string) => {
      const r = explain({ url, catalog: rules });
      return r.ok && r.value.signals.map((s) => s.id);
    };
    expect(found(`https://x.com/a/status/1?t=${HEX32}`)).toEqual([]);
    expect(found(`https://example.com/x?t=${HEX32}`)).toEqual(['secret-token']);
  });
});

describe('the value never appears whole (FR-033, data-model)', () => {
  it('keeps every secret out of the evidence and the params', () => {
    const url = `https://example.com/x?t=${JWT}&s=${HEX32}&correo=alguien%40example.com`;
    const found = run(url).signals.filter((s) => s.id.startsWith('secret-'));
    expect(found.map((s) => s.id)).toEqual(['secret-jwt', 'secret-token', 'secret-email']);
    const shown = JSON.stringify(found);
    for (const secret of [JWT, HEX32, 'alguien@example.com', 'alguien%40example.com']) {
      expect(shown).not.toContain(secret);
    }
  });
});
