/** Shared runner for the 012 signal suites: a synthetic catalog, as every core test (CLAUDE.md, rule 2). */
import { explain, type Explanation, type Signal } from '../../../src/tools/explain/index.ts';
import { catalog } from '../../fixtures/catalog.ts';

export const rules = catalog({ version: '9.9.0' });

export function run(url: string): Explanation {
  const r = explain({ url, catalog: rules });
  if (!r.ok) throw new Error(`expected ok for ${JSON.stringify(url)}: ${r.error.code}`);
  return r.value;
}

export const ids = (url: string): string[] => run(url).signals.map((s) => s.id);

export const signals = (url: string, id: string): Signal[] =>
  run(url).signals.filter((s) => s.id === id);

export const signal = (url: string, id: string): Signal | undefined => signals(url, id)[0];

/** `U+200B` for a code point, as the signals name it. */
export const cp = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
