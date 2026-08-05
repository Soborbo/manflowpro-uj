---
name: new-site
description: Interview the owner and turn this template into a new client site, working through every touchpoint of the CLAUDE.md runbook in order, finishing with the readiness check.
---

# New site from this template

You are guiding a marketer (not a developer) through cloning this starter into
a client site. Explain each step in their language before doing it. Follow
CLAUDE.md → "Creating a new site" IN ORDER; this skill adds the interview.

## 1. Interview (ask in one batch, conversationally)

Business name + legal name, domain, locale/country/currency, founding year,
phone (+display format), email, address, opening hours, services (name+slug+
one-liner each), areas served (featured first), people (owner/manager, photo?),
reviews (platform, rating, count, URL), USPs (3-8), brand colours + fonts,
response-time promise (SLA), price anchor ("from X"), WhatsApp?, GTM /
CookieYes / Turnstile ids if they exist.

## 2. Fill PROJECT.md, then execute the runbook

Write the interview answers into PROJECT.md FIRST (client facts, positioning
notes, wiring table) — it is the per-site fact sheet every later session
reads. Then work through CLAUDE.md "Creating a new site" steps 1-12.
Rules that bite here:

- `src/config/site.config.ts` is the ONLY data file; the zod schema shouts on
  bad values (E.164 phone, hex colours, trailing slashes).
- Non-English site → do step 2 (locale JSON) BEFORE content, so you never
  write English copy you must immediately replace.
- Every service/area slug needs a `src/content/**/<slug>.md` with UNIQUE
  content — the build fails on missing files by design. Write real, distinct
  copy per area (local streets, parking, building stock), never one body with
  the town name swapped.
- Images: masters into `src/assets/images/` (kebab-case, keyword-locality),
  then `npm run images`.

## 3. Exit criteria

Run `npm run check:site-readiness` and fix what it lists, then
`npm run check && npm test && npm run build`. Report anything that must be
done outside the repo (KV id, secrets, Cloudflare zone rules, CRM tenant) as
a short checklist for the owner.
