/** Languages of the web and of the API, and what each page needs (014/T003, data-model.md). */
import { describe, expect, it } from 'vitest';
import en from '../src/en.json' with { type: 'json' };
import es from '../src/es.json' with { type: 'json' };
import {
  catalogFor,
  FLAG_ORDER,
  isLang,
  LANG_NAMES,
  LANGS,
  LOCALE,
  toApiLang,
} from '../src/index.ts';

describe('languages', () => {
  it('sends the API only the languages of its contract', () => {
    expect(toApiLang('es')).toBe('es');
    expect(toApiLang('en')).toBe('en');
    expect(toApiLang('de')).toBe('en');
  });

  it('accepts German as a web language (014/T027)', () => {
    expect(LANGS).toEqual(['es', 'en', 'de']);
    expect(isLang('de')).toBe(true);
    expect(isLang('gsw')).toBe(false);
  });

  it('has a BCP 47 locale for each language', () => {
    expect(LOCALE.es).toBe('es');
    expect(LOCALE.en).toBe('en');
    expect(LOCALE.de).toBe('de-CH');
  });

  it('names each language in itself', () => {
    expect(LANG_NAMES.es).toBe('Español');
    expect(LANG_NAMES.en).toBe('English');
    expect(LANG_NAMES.de).toBe('Schwiizerdütsch');
  });

  it('orders the flags Switzerland, United Kingdom, Mexico (014/T013)', () => {
    expect(FLAG_ORDER).toEqual(['de', 'en', 'es']);
  });

  it('gives a page its own catalog with English as fallback', () => {
    const catalog = catalogFor('es');
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(en).sort());
    expect(catalog['ui.copy']).toBe(es['ui.copy']);
    expect(catalogFor('de')['ui.lang.label']).toBe('Sprache');
  });
});
