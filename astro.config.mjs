import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
// Deliberately the RAW data file, not the validating barrel (src/config/index.ts):
// this module runs inside Astro's config loader, and a zod throw here would take
// the dev server down before it can render the friendly error overlay. Only
// `url`/`seo.canonicalBase` are read — value rules are enforced by the barrel
// the moment any page module imports it.
import { config as siteConfig } from './src/config/site.config.js';
// Pure data module (no imports) — safe inside the config loader.
import { posts as blogPosts } from './src/data/blog.js';

/**
 * wrangler.jsonc is JSON with comments and is the canonical home of the
 * worker's non-secret vars. Parsed here (string-aware comment strip, no new
 * dependency) so build-time values cannot drift from the runtime ones.
 */
function readWranglerConfig() {
  let raw;
  try {
    raw = readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf-8');
  } catch {
    return {};
  }

  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (char === '/' && raw[i + 1] === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += char;
  }

  try {
    return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
  } catch {
    return {};
  }
}

const wrangler = readWranglerConfig();

/**
 * Error-pipeline site id. BaseLayout reads it as `import.meta.env.PUBLIC_SITE_ID`
 * in a client script, which Vite inlines at BUILD time — the wrangler `vars`
 * entry is runtime-only and never reaches the browser bundle. Resolution order:
 * CI/deploy env override → wrangler.jsonc vars → worker name. Without this every
 * client-side error report is attributed to 'unknown'.
 */
const SITE_ID =
  process.env.PUBLIC_SITE_ID || wrangler.vars?.PUBLIC_SITE_ID || wrangler.name || 'unknown';

/**
 * Paths kept out of the sitemap — derived from the SAME config fields that
 * decide where these pages live, so renaming a thank-you path can't leak a
 * noindex'd URL into the sitemap. Prefix-matched, never substring-matched: a
 * substring rule would silently drop e.g. /blog/privacy-tips/.
 */
const SITEMAP_EXCLUDED_PREFIXES = [
  siteConfig.forms?.thankYouPath || '/thank-you/',
  siteConfig.legal?.privacyPolicyPath || '/privacy/',
  siteConfig.legal?.termsPath || '/terms/',
  // The built-in quote funnel is dead weight on a site that books through an
  // external system: nothing links to it, it still carries the template's demo
  // pricing copy, and the page noindexes itself on the same condition. It stays
  // routed only so the e2e funnel contract has something to run against.
  ...(siteConfig.contact?.bookingUrl ? [siteConfig.forms?.quotePath || '/quote/'] : []),
  // An empty blog index noindexes itself, and a noindexed URL has no business
  // being advertised in the sitemap. Drops out again with the first real post.
  ...(blogPosts.length === 0 ? ['/blog/'] : []),
].map((p) => p.replace(/\/$/, ''));

export default defineConfig({
  output: 'server',
  trailingSlash: 'always',
  adapter: cloudflare({
    platformProxy: { enabled: true },
    imageService: 'compile',
    // Astro sessions are unused here, but the adapter always wires a KV session
    // driver and would otherwise emit an id-less `SESSION` binding into
    // dist/server/wrangler.json that blocks `wrangler deploy`. Pointing the
    // driver at the namespace the site already creates keeps deploys to ONE
    // KV namespace and no undeclared bindings.
    sessionKVBindingName: 'RATE_LIMIT_KV',
  }),
  image: {
    service: { entrypoint: 'astro/assets/services/sharp' },
  },
  /**
   * ONE source for the host. `site` drives the sitemap and the request URL
   * Astro hands the middleware while prerendering; siteConfig drives every
   * canonical tag, the JSON-LD graph and the middleware's own canonical host.
   * A template that asks a clone to set its domain in two unlinked places gets
   * a www/non-www disagreement exactly where it hurts most.
   */
  site: siteConfig.seo?.canonicalBase || siteConfig.url,
  vite: {
    plugins: [tailwindcss()],
    define: {
      'import.meta.env.PUBLIC_SITE_ID': JSON.stringify(SITE_ID),
    },
  },
  integrations: [
    sitemap({
      filter: (page) => {
        let pathname;
        try {
          pathname = new URL(page).pathname;
        } catch {
          pathname = page;
        }
        return !SITEMAP_EXCLUDED_PREFIXES.some(
          (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
        );
      },
      // Cheap crawl-scheduling signal: blog entries carry real dates, so at
      // least those pages get a truthful <lastmod>. Everything else is omitted
      // rather than stamped with a build date that would claim daily changes.
      serialize: (item) => {
        let pathname;
        try {
          pathname = new URL(item.url).pathname;
        } catch {
          return item;
        }
        const post = blogPosts.find((p) => pathname === `/blog/${p.slug}/`);
        if (post) item.lastmod = post.lastModified || post.publishDate;
        return item;
      },
    }),
  ],
});
