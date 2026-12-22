/**
 * Addresses of the pages as the hosting serves them: always with the final slash, because
 * `/es/clean` answers a 308 to `/es/clean/` (001/T115).
 */
import type { Lang } from '@urlkit/i18n';
import { TERMS_EFFECTIVE } from './terms.ts';
import { PUBLISHED_TOOLS } from './tools.ts';

/** Path of a page from its slug: `''` for home, `clean`, `account/sign-in`. */
export const pagePath = (lang: Lang, page: string) => `/${lang}/${page === '' ? '' : `${page}/`}`;

/** Slugs of the pages for search engines: all but the account, which shows nothing by itself. */
export const PUBLIC_PAGES: readonly string[] = [
  '',
  ...PUBLISHED_TOOLS,
  'about',
  'api',
  ...(TERMS_EFFECTIVE === null ? [] : ['terms']),
];
