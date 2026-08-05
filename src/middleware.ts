import { defineMiddleware } from 'astro:middleware';
import { config } from './config/siteConfig.example';

/**
 * URL canonicalisation at the HTTP layer — one 301, not a chain:
 *   http → https, www ↔ non-www (whichever the canonical base uses),
 *   and missing trailing slash on extensionless paths.
 *
 * The <link rel="canonical"> tag alone does not stop duplicate-URL crawling;
 * search engines want the redirect. Prerendered pages are served by the
 * Cloudflare asset layer (which already auto-redirects trailing slash);
 * this middleware covers every SSR route and any host/protocol variant.
 */

const canonical = new URL(config.seo?.canonicalBase || config.url);

export const onRequest = defineMiddleware((context, next) => {
  // Never redirect in dev — localhost is not the canonical host.
  if (import.meta.env.DEV) return next();

  const method = context.request.method;
  if (method !== 'GET' && method !== 'HEAD') return next();

  const url = new URL(context.request.url);
  let changed = false;

  if (url.protocol === 'http:') {
    url.protocol = 'https:';
    changed = true;
  }

  // Only swap between the canonical host and its www./bare twin — a preview
  // deployment (*.workers.dev) must keep its own host.
  const host = url.host;
  const bare = canonical.host.replace(/^www\./, '');
  if (host !== canonical.host && (host === `www.${bare}` || host === bare)) {
    url.host = canonical.host;
    changed = true;
  }

  const isFile = /\.[a-zA-Z0-9]{2,8}$/.test(url.pathname);
  if (!url.pathname.endsWith('/') && !isFile && !url.pathname.startsWith('/api')) {
    url.pathname += '/';
    changed = true;
  }

  if (changed) {
    return context.redirect(url.toString(), 301);
  }
  return next();
});
