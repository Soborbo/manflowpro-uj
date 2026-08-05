/**
 * robots.txt — generated from config so the sitemap directive can never point
 * at another business's domain (the static file shipped the demo host to
 * every clone that forgot to edit it).
 *
 * /thank-you/ is deliberately NOT disallowed: it sends `noindex,follow`, and a
 * crawler blocked here could never read that tag — a shared conversion URL
 * would then still be eligible for a reference-only listing. Crawl it, obey
 * the meta.
 */
import type { APIRoute } from 'astro';
import { config } from '../config';

export const prerender = true;

export const GET: APIRoute = () => {
  const base = (config.seo?.canonicalBase || config.url).replace(/\/$/, '');
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${base}/sitemap-index.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
