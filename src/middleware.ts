import { defineMiddleware } from 'astro:middleware';
import { config } from './config';

/**
 * URL canonicalisation at the HTTP layer — one 301, not a chain:
 *   http → https, www ↔ non-www (whichever the canonical base uses),
 *   and missing trailing slash on extensionless paths.
 *
 * The <link rel="canonical"> tag alone does not stop duplicate-URL crawling;
 * search engines want the redirect. Prerendered pages are served by the
 * Cloudflare asset layer (which already auto-redirects trailing slash);
 * this middleware covers every SSR route and any host/protocol variant.
 *
 * SCOPE (same limit as the CSP note below): the asset layer serves the
 * prerendered pages WITHOUT invoking the Worker, so the www↔bare and
 * http→https 301s here never fire for the ~20 indexable pages. Host
 * canonicalisation for those MUST be a Cloudflare zone rule (Bulk Redirect +
 * "Always Use HTTPS"), and `workers_dev: false` in wrangler.jsonc kills the
 * *.workers.dev duplicate host. See the deploy checklist in CLAUDE.md.
 *
 * Security headers are added to the response on the way back out. They are
 * deliberately the cheap ones: nothing here may cost a lead or a measurement
 * hit on a site that stores nothing worth stealing. public/_headers covers the
 * static asset layer only, so an SSR page — including the lead form — would
 * otherwise ship with none of them.
 */

const canonical = new URL(config.seo?.canonicalBase || config.url);

/**
 * Only what this site genuinely never uses. NOT listed on purpose:
 * `fullscreen` (YouTube embeds), `autoplay` (the click-to-play embed),
 * `browsing-topics`/`attribution-reporting`/`join-ad-interest-group`
 * (ad measurement) — disabling those trades leads for nothing.
 */
const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

/**
 * CSP is REPORT-ONLY and off unless `config.security.cspReportOnly` is set.
 *
 * SCOPE, so nobody mistakes a quiet report endpoint for a validated policy:
 * this header only reaches SSR responses — /404 and /api/*. The 22 prerendered
 * pages, which are the ones that load GTM, GA, the Pixel, CookieYes and
 * Turnstile, are served by the Cloudflare asset layer and never see it. Turning
 * the flag on is therefore NOT a path to validating an enforcing policy, and
 * that is fine, because an enforcing policy is not something this template
 * wants (see below).
 *
 * Enforcement is deliberately never emitted: a lead-generation site holds
 * nothing worth stealing, while an enforcing policy reliably breaks tag
 * management the first time a marketer adds a tag nobody allow-listed — and a
 * broken GTM container costs conversions and the ability to see them. The
 * allowlist below therefore also carries `'unsafe-inline'` and `'unsafe-eval'`
 * for scripts, because GTM and its custom templates require both.
 */
function buildCsp(): string {
  const directives = [
    "default-src 'self'",
    // GTM/GA/Ads, Meta Pixel, CookieYes, Turnstile, YouTube.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.googletagmanager.com https://*.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://*.google.com https://connect.facebook.net https://cdn-cookieyes.com https://log.cookieyes.com https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com https://s.ytimg.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn-cookieyes.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    // Pixels and remote logos arrive from hosts nobody can enumerate up front.
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net https://*.facebook.com https://connect.facebook.net https://cdn-cookieyes.com https://log.cookieyes.com https://challenges.cloudflare.com https://api.postcodes.io",
    "frame-src 'self' https://*.googletagmanager.com https://td.doubleclick.net https://www.youtube-nocookie.com https://www.youtube.com https://challenges.cloudflare.com https://*.facebook.com",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ];

  if (config.security.cspReportUri) {
    directives.push(`report-uri ${config.security.cspReportUri}`);
  }

  return directives.join('; ');
}

const CSP_REPORT_ONLY = config.security.cspReportOnly ? buildCsp() : undefined;

function securityHeaders(url: URL, isHtml: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  // Meaningless on a JSON API response, and X-Frame-Options on /api/* would
  // only add bytes to every submission.
  if (isHtml) {
    headers['X-Frame-Options'] = 'SAMEORIGIN';
    headers['Permissions-Policy'] = PERMISSIONS_POLICY;
    if (CSP_REPORT_ONLY) headers['Content-Security-Policy-Report-Only'] = CSP_REPORT_ONLY;
  }

  // HSTS is only meaningful — and only safe — on https.
  if (config.security.hsts && url.protocol === 'https:') {
    headers['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
  }

  return headers;
}

/**
 * Astro hands back a mutable Response, but a runtime that returns a frozen one
 * (some asset paths) must not throw a 500 over a header nobody depends on.
 */
function withSecurityHeaders(response: Response, url: URL): Response {
  const isHtml = (response.headers.get('content-type') || '').includes('text/html');
  const headers = securityHeaders(url, isHtml);

  try {
    for (const [name, value] of Object.entries(headers)) {
      response.headers.set(name, value);
    }
    return response;
  } catch {
    const copy = new Headers(response.headers);
    for (const [name, value] of Object.entries(headers)) copy.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: copy,
    });
  }
}

/** The canonical URL for this request, or null when it is already canonical. */
function canonicalUrl(context: { request: Request; isPrerendered: boolean }): URL | null {
  // Never redirect in dev — localhost is not the canonical host.
  if (import.meta.env.DEV) return null;

  const hostname = new URL(context.request.url).hostname;
  // `wrangler dev` / `astro preview` serve the BUILT output, so DEV above is
  // false there — without this guard every SSR GET under local preview 301s to
  // https://localhost, which serves nothing.
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return null;

  // Astro runs middleware for prerendered routes AT BUILD TIME, with a request
  // URL derived from astro.config's `site`. A redirect here does not redirect
  // anything — it REPLACES the built page with a noindex meta-refresh stub, and
  // the build still exits 0. Canonicalisation is an HTTP-time job for SSR
  // routes; the asset layer already handles the static ones.
  if (context.isPrerendered) return null;

  const { request } = context;
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') return null;

  const url = new URL(request.url);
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

  return changed ? url : null;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const target = canonicalUrl(context);
  if (target) return context.redirect(target.toString(), 301);

  const response = await next();
  return withSecurityHeaders(response, new URL(context.request.url));
});
