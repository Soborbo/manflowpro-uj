---
name: deploy-site
description: Deploy this site to Cloudflare Workers — KV, secrets, wrangler deploy, zone rules, and the post-deploy smoke test.
---

# Deploy

1. Preconditions: `npm run check && npm test && npm run build` green, and
   `npm run check:site-readiness` quiet (or the owner explicitly accepts the
   leftovers).
2. First deploy only: create the KV namespace
   (`wrangler kv namespace create RATE_LIMIT_KV`), paste the id into
   `wrangler.jsonc`; `wrangler secret put` everything in `.env.example`'s
   secret list; `npm run cf-typegen` after wrangler.jsonc edits.
3. Deploy: prefer pushing to main (CI builds, gates, deploy.yml ships CI's
   own artifact — deploys are serialized by a concurrency group). Manual
   fallback: `npx wrangler deploy` after a local build.
4. Zone (dashboard, once per site): Always Use HTTPS; Bulk Redirect www↔bare
   to the canonical host; `workers_dev: false` in wrangler.jsonc. Without
   these, every prerendered page is served 200 on duplicate hosts — the
   middleware CANNOT fix this (CLAUDE.md invariant 13).
5. Smoke test on production: canonical host + trailing slash redirects; a
   real contact-form submit (expect eventId + admin mail); the funnel to the
   result card; /robots.txt, /site.webmanifest, /llms.txt showing the
   CLIENT's data; sitemap-index.xml reachable.
