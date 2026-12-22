/** Sitemap (001/T115). Each page already declares its languages, so it only lists addresses. */
import { LANGS } from '@urlkit/i18n';
import type { APIRoute } from 'astro';
import { pagePath, PUBLIC_PAGES } from '../lib/pages.ts';

export const GET: APIRoute = ({ site }) => {
  const urls = LANGS.flatMap((lang) =>
    PUBLIC_PAGES.map(
      (page) => `  <url><loc>${new URL(pagePath(lang, page), site).href}</loc></url>`,
    ),
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
  );
};
