/**
 * 012 FR-022 and FR-023, research R4: app schemes that pass arguments to an installed program. The
 * list comes from the catalog; this suite injects a synthetic one (CLAUDE.md, rule 2).
 */
import { describe, expect, it } from 'vitest';
import { explain } from '../../../src/tools/explain/index.ts';
import { catalog } from '../../fixtures/catalog.ts';

const rules = catalog({
  version: '9.9.0',
  appSchemes: [
    { scheme: 'ms-msdt', opens: 'Test Diagnostic Tool' },
    { scheme: 'intent', opens: 'Test OS' },
  ],
});

const ids = (url: string, withList = true) => {
  const r = explain({ url, catalog: withList ? rules : catalog({ version: '9.9.0' }) });
  if (!r.ok) throw new Error(`expected ok for ${JSON.stringify(url)}: ${r.error.code}`);
  return r.value.signals;
};

describe('app-scheme (012 FR-022)', () => {
  it('names the program a listed scheme opens', () => {
    expect(
      ids('ms-msdt:/id PCWDiagnostic /skip force').filter((s) => s.id === 'app-scheme'),
    ).toEqual([
      {
        id: 'app-scheme',
        severity: 'caution',
        message: {
          code: 'explain.signal.app-scheme',
          params: { scheme: 'ms-msdt', opens: 'Test Diagnostic Tool' },
        },
        evidence: 'ms-msdt:',
      },
    ]);
  });

  it('matches the scheme whatever its case', () => {
    expect(ids('INTENT://scan/#Intent;scheme=zxing;end').map((s) => s.id)).toContain('app-scheme');
  });

  it.each(['mailto:ana@example.com', 'tel:+34600000000', 'sms:+34600000000', 'geo:40.4,-3.7'])(
    'never for a common scheme: %s',
    (url) => {
      expect(ids(url).map((s) => s.id)).not.toContain('app-scheme');
    },
  );

  it('javascript: keeps giving only dangerous-scheme', () => {
    const found = ids('javascript:alert(1)').map((s) => s.id);
    expect(found).toContain('dangerous-scheme');
    expect(found).not.toContain('app-scheme');
  });

  it('without the list in the catalog, no signal', () => {
    expect(ids('ms-msdt:/id PCWDiagnostic', false).map((s) => s.id)).not.toContain('app-scheme');
  });
});
