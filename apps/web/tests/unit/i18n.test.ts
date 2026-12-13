/**
 * Texts in the browser come from the page's `uk-texts` block, not from the bundled catalogs
 * (014/T002, research R1): each page carries only its own language as data.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BLOCK = { 'ui.copy': 'Copiar del bloque', 'ui.greet': 'Hola, {name}' };
let reads = 0;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('SSR', false);
  reads = 0;
  vi.stubGlobal('document', {
    getElementById: (id: string) => {
      if (id !== 'uk-texts') return null;
      reads += 1;
      return { textContent: JSON.stringify(BLOCK) };
    },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('useText in the browser', () => {
  it('reads the text from the page block, with {param} interpolation', async () => {
    const { useText } = await import('../../src/lib/i18n.ts');
    const { text } = useText('es');
    expect(text('ui.copy')).toBe('Copiar del bloque');
    expect(text({ code: 'ui.greet', params: { name: 'Ana' } })).toBe('Hola, Ana');
  });

  it('returns the key when the block has no text for it, without throwing', async () => {
    const { useText } = await import('../../src/lib/i18n.ts');
    expect(useText('es').text('ui.footer')).toBe('ui.footer');
  });

  it('reads the block only once', async () => {
    const { useText, text } = await import('../../src/lib/i18n.ts');
    useText('es').text('ui.copy');
    useText('en').text('ui.copy');
    text('es', 'ui.copy');
    expect(reads).toBe(1);
  });
});
