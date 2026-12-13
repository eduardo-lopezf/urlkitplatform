/**
 * Smart Check wording (011/T008, SC-005, FR-036): no text of Smart Check says or implies «safe».
 * The only exception is the fixed disclaimer, which must say it guarantees nothing.
 */
import { describe, expect, it } from 'vitest';
import de from '../src/de.json' with { type: 'json' };
import en from '../src/en.json' with { type: 'json' };
import es from '../src/es.json' with { type: 'json' };

const FORBIDDEN = /segur[oa]|fiable|de confianza|\bsafe|trusted|secure\b|reliable/i;
/**
 * German (014/T022, FR-031). `\bsicher` with its inflections, so «Sicherheit» (the name of Security
 * Analysis) and «unsicher» stay allowed.
 */
const FORBIDDEN_DE =
  /\bsicher(e[nrms]?)?\b|vertrauensw(ü|ue)rdig|unbedenklich|harmlos|ungef(ä|ae)hrlich/i;
const DISCLAIMER = 'check.disclaimer.no-signals';

const checkTexts = (catalog: Record<string, string>) =>
  Object.entries(catalog).filter(
    ([key]) => key.startsWith('check.') || key.startsWith('ui.check.'),
  );

describe('Smart Check wording', () => {
  it.each([
    ['es', es, FORBIDDEN],
    ['en', en, FORBIDDEN],
    ['de', de, FORBIDDEN_DE],
  ])('%s: no check text promises safety', (_lang, catalog, forbidden) => {
    const texts = checkTexts(catalog as Record<string, string>);
    expect(texts.length).toBeGreaterThan(50);
    for (const [key, text] of texts) {
      if (key === DISCLAIMER) continue;
      expect(text, key).not.toMatch(forbidden);
    }
  });

  it('the disclaimer says it guarantees nothing and names passwords and payment details', () => {
    expect(es[DISCLAIMER]).toMatch(/no garantiza/i);
    expect(es[DISCLAIMER]).toMatch(/contraseñas/i);
    expect(es[DISCLAIMER]).toMatch(/datos de pago/i);
    expect(en[DISCLAIMER]).toMatch(/doesn’t guarantee|does not guarantee/i);
    expect(en[DISCLAIMER]).toMatch(/passwords/i);
    expect(en[DISCLAIMER]).toMatch(/payment details/i);
    expect(de[DISCLAIMER]).toMatch(/keine Garantie|garantiert nicht/i);
    expect(de[DISCLAIMER]).toMatch(/Passw(ö|oe)rter/i);
    expect(de[DISCLAIMER]).toMatch(/Zahlungsdaten/i);
  });

  it('de: Swiss spelling, without ß anywhere (014 FR-031, SC-006)', () => {
    const withEszett = Object.entries(de).filter(([, text]) => text.includes('ß'));
    expect(withEszett.map(([key]) => key)).toEqual([]);
  });
});
