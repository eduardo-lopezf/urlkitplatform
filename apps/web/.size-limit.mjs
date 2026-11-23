/**
 * JS budget per page (001/T014, constitution: «JavaScript inicial < 150 KB comprimido» of a page).
 * Each entry is one built page and the JS it actually loads: the scripts and islands its HTML
 * references, and every module they import, followed through the chunks. Until 006 the check
 * summed every chunk of every page as an upper bound; with the account pages that sum passed
 * 150 KB while no page did (006/T056, research R7), so it now measures each page, as the
 * constitution says. Run after `pnpm build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const LIMIT = '150 KB';

function htmlPages(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlPages(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

/** `/_astro/x.js` references in a page, inline module scripts included. */
const pageScripts = (html) =>
  [...html.matchAll(/["'(](\/_astro\/[^"'()\s]+\.js)["')]/g)].map((m) => join(DIST, m[1] ?? ''));

/** Static and dynamic imports of a chunk, resolved next to it. */
const chunkImports = (file) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*["'](\.\/[^"']+\.js)["']/g)].map(
    (m) => join(DIST, '_astro', (m[1] ?? '').slice(2)),
  );

function loadedBy(page) {
  const seen = new Set();
  const queue = pageScripts(readFileSync(page, 'utf8'));
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    queue.push(...chunkImports(file));
  }
  return [...seen].sort();
}

if (!existsSync(DIST))
  throw new Error('size-limit: run `pnpm build` first (apps/web/dist is missing)');

export default htmlPages(DIST)
  .map((page) => ({ page, files: loadedBy(page) }))
  .filter(({ files }) => files.length > 0)
  .map(({ page, files }) => ({
    name: `/${relative(DIST, page).replace(/index\.html$/, '')}: JS inicial < ${LIMIT} comprimido`,
    path: files,
    limit: LIMIT,
    gzip: true,
    // The budget is the size; the headless timing of 27 pages would only slow the gate down.
    running: false,
  }));
