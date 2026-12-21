/**
 * 018 FR-001, research R1: a fragment with the shape of a query, split with the same `parseQuery`
 * as the query, so a name decodes the same in both places and what is kept keeps its raw text.
 * Strict on purpose: an app route (`/`, `!`), a text directive (`:~:`) or any part without
 * `name=value` keeps the fragment whole.
 */
import type { QueryParam } from '../types.ts';
import { parseQuery } from './parse.ts';

export function fragmentParams(fragment: string | null): QueryParam[] | null {
  if (fragment === null || fragment === '') return null;
  if (fragment.startsWith('/') || fragment.startsWith('!') || fragment.includes(':~:')) return null;
  const pieces = fragment.split('&');
  if (pieces.some((piece) => piece.indexOf('=') < 1)) return null;
  return parseQuery(`?${fragment}`);
}
