# CLAUDE.md — leadgen-starter

Astro 7 + Cloudflare Workers lead-generation starter. Demo data = "Painless
Removals" (a fictional Bristol removals firm); every clone becomes ONE client
site. The owner is a Hungarian-speaking marketer, not a developer: **explain
what you are about to do and why, in plain language (Hungarian when they write
Hungarian), before doing it.** Prefer small verified steps over big rewrites.

**Read PROJECT.md first** — this file is the template's manual (identical in
every clone); PROJECT.md is THIS site's fact sheet (client, decisions, wiring
status). Update PROJECT.md whenever a decision is made or a leg gets wired.

## Architecture map

```
src/config/site.config.ts   ← THE per-site data file (edit this for a new site)
src/config/site.schema.ts   ← zod value rules + isConfigured()
src/config/index.ts         ← validating barrel — the ONE import site (`from '../config'`)
src/config/jsonld.ts        ← JSON-LD generators + breadcrumb trails (`trail.*`)
src/i18n/<locale>.json      ← every user-facing UI string (t()/tArray)
src/content/{services,areas}/<slug>.md  ← unique per-page editorial content
src/data/blog.ts            ← blog registry (metadata; posts render via BlogLayout)
src/pages/                  ← routes; getStaticPaths derives from config.services/areas
src/pages/quote.astro       ← the /quote/ funnel (step machine + demo pricing)
src/features/calculator/    ← funnel engine: steps, pricing, state, interstitial
src/lib/forms/submit.ts     ← the submission pipeline (honeypot→zod→turnstile→
                              rate limit→dedupe→sheets→email→CRM→mark dedupe)
src/lib/tracking/           ← consent, dataLayer events, attribution capture
src/lib/errors/             ← client error tracker + /api/error-log + fleet codes
src/middleware.ts           ← SSR-only canonicalisation + security headers
scripts/                    ← image/OG pipeline + CI gates + site readiness
```

Generated at build (never hand-edit; they read config): `/robots.txt`,
`/site.webmanifest`, `/llms.txt` (endpoints in `src/pages/*.ts`), the sitemap,
`public/img/*` + `public/images/og/*` (from `npm run images`).

## Invariants (the canon — do not violate)

1. **One import site for config.** Everything imports `{ config } from
   '…/config'` (the barrel). Never import `site.config.ts` directly (only
   astro.config.mjs does, deliberately — a zod throw must not kill the config
   loader).
2. **Event names live in ONE file** — `src/lib/tracking/events.ts` is the only
   module allowed to name a dataLayer event. Canonical set:
   `contact_form_submitted`, `quote_calculator_{opened,step_completed,option_selected,submitted}`,
   `phone_number_clicked`, `whatsapp_clicked`, `callback_click`,
   `form_abandoned`, `scroll_depth`, `attribution_selected`,
   `attribution_skipped`. `event_id` is ALWAYS the server-returned UUID.
3. **Omit `value`/`currency` when there is no real value** (historically §3).
   Never invent a conversion value.
4. **No PII on the dataLayer, ever — not even hashed** (historically §15).
   Names, emails, phones, addresses never reach GTM.
5. **A conversion is pushed only after the server confirmed the lead** (an
   `eventId` came back) and never on `code: 'FORM-SUBMIT-003'` (dedupe hit —
   already counted).
6. **Fail open toward the lead.** Turnstile outages, replayed tokens, KV
   outages, CRM failures, email-provider failures: report and let the
   submission through. A lost lead is worse than accepted spam. (Deliberate
   security posture — see README "Security posture"; do not "harden" it.)
7. **`trailingSlash: 'always'` is load-bearing.** Internal links and form
   actions end with `/`; `/api/*` is exempt from the canonicalising 301
   because a 301 turns a POST into a GET.
8. **Hero image ends above the fold on desktop** — cap the `<img>`
   (max-height), never clip the section.
9. **Every user-facing string goes through `t()`/`tArray`** (src/i18n) or
   comes from config/content collections. A site translation = one locale
   JSON + one line in `src/i18n/utils.ts` + `config.locale`.
10. **One promise, one place:** the response-time claim interpolates `{sla}`
    (= `config.forms.responseSla`); the canonical host comes from
    `config.seo.canonicalBase || config.url` and nowhere else.
11. **Structured data ↔ visible content parity.** A BreadcrumbList/FAQ is
    emitted only when the page renders the same array (`trail.*`, shared FAQ
    arrays).
12. **Every service/area slug in config MUST have a content entry** in
    `src/content/` — the build fails otherwise. This is the doorway-page
    insurance: identical interpolated bodies across area pages is exactly
    what Google's scaled-content policy demotes.
13. **Host canonicalisation for prerendered pages is a Cloudflare zone job**
    (Bulk Redirect www↔bare + Always Use HTTPS + `workers_dev: false`). The
    middleware only sees SSR routes — do not "fix" redirects there.

## Creating a new site (runbook — follow in order)

1. `src/config/site.config.ts` — rewrite every field for the client
   (identity, people, contact, address, brand colours, fonts, assets,
   services, areas, hours, reviews, USPs, CTAs incl. `priceAnchor`, forms
   incl. `responseSla`, and `gettingHere` — real directions with roads, stops
   and landmarks; it is the contact page's local-SEO content, not decoration).
   The zod schema validates on dev/build start.
2. `src/i18n/` — for a non-English site: create `<locale>.json` from
   `en.json`, register it in `utils.ts` (`translations` record), set
   `config.locale`. Rewrite the brand-copy keys (hero, problemSolution…) for
   the client, not just translate them.
3. `src/content/services/*.md` + `src/content/areas/*.md` — one file per
   config slug, UNIQUE content each (the build fails on missing files;
   near-duplicate bodies are a Google penalty waiting to happen).
4. `src/data/blog.ts` — replace the demo post (or empty the list).
5. Homepage/about demo blocks — `src/pages/index.astro` (FAQs, benefits),
   `src/pages/about.astro` (timeline, origin story): rewrite for the client.
6. Legal pages — `src/pages/privacy.astro`, `terms.astro` (language + client
   facts + real "last updated").
7. Images — drop masters into `src/assets/images/` (kebab-case,
   keyword-locality names; hero masters per page), `npm run images`
   regenerates `public/img/` + OG variants. Replace `public/favicon.svg`,
   `public/apple-touch-icon.png`, logo files.
8. `wrangler.jsonc` — worker `name`, `PUBLIC_SITE_ID`, CRM vars; create the
   KV namespace (`wrangler kv namespace create RATE_LIMIT_KV`) and paste its
   id.
9. Secrets — `wrangler secret put` per `.env.example` (RESEND/BREVO,
   TURNSTILE, GOOGLE_*, CRM_WEBHOOK_SECRET); `.dev.vars` for local dev.
10. Tracking — real GTM + CookieYes ids in config (placeholders self-gate via
    `isConfigured()`); CRM tenant + `painless_webhooks` module per README.
11. Cloudflare zone — Always Use HTTPS, Bulk Redirect www↔bare to the
    canonical host, `workers_dev: false` (invariant 13).
12. `npm run check:site-readiness` — repeats until it reports no demo
    fingerprints. Then `npm run check && npm test && npm run build`.

## Section library (the canonical landing-page order)

A lead-gen landing page is 16 sections in a fixed order — proof before the
ask, objections handled before the FAQ, the close last. Every one has a
component in `src/components/sections/`; `src/pages/index.astro` mounts them
in order. **Never hand-roll a section that already exists here.**

| #  | Section          | Component               | Content lives in                     |
|----|------------------|-------------------------|--------------------------------------|
| 1  | Hero             | `Hero.astro`            | `hero.*` + `config.cta`              |
| 2  | USP strip        | `UspStrip.astro`        | `config.usps` (3-8)                  |
| 3  | Problem-solution | `ProblemSolution.astro` | `problemSolution.*`                  |
| 4  | Benefits         | `CheckeredBenefits.astro` | `items` prop (index.astro)         |
| 5  | How it works     | `HowItWorks.astro`      | `howItWorks.steps`                   |
| 6  | Social proof     | `Testimonials.astro`    | `config.testimonials`                |
| 7  | Calculator       | `CalcTeaser.astro`      | props — values MUST match /quote/    |
| 8  | Why choose us    | `WhyChooseUs.astro`     | `whyUs.points` (6-8)                 |
| 9  | Comparison       | `ComparisonTable.astro` | `comparison.rows`                    |
| 10 | Trust logos      | `Credentials.astro`     | `config.trust`                       |
| 11 | Common concerns  | `CommonConcerns.astro`  | `concerns.items` (4)                 |
| 12 | About            | `AboutTeaser.astro`     | `aboutTeaser.*` + `config.people`    |
| 13 | FAQ              | `FAQ.astro`             | `faqs` prop (index.astro)            |
| 14 | Showcase         | `CaseStudy.astro` / `BeforeAfter.astro` | props              |
| 15 | Final CTA        | `FinalCTA.astro`        | `finalCta.*` + `config.cta`          |
| 16 | Footer           | `Footer.astro`          | config                               |

`ServicesRoster.astro` is not one of the 16 — the canon assumes a
single-offer landing page. On a multi-service business it belongs at **3.5**,
straight after the problem-solution: "do you do my thing?" is the visitor's
first question, it self-qualifies them onto the right service page, and it is
the homepage's main internal-linking hub. A single-service client can drop it.

Rules that keep them portable:

- **Self-gating.** 8, 9, 11 and 12 render NOTHING when their i18n array is
  empty. Dropping a section from a client site = emptying its array, never
  editing `index.astro`.
- **i18n default + prop override.** Every section reads `t()`/`tArray()` as
  its default and accepts the same data as a prop, so the homepage version
  and a service-page version share one component (`<WhyChooseUs points={…}
  />`).
- **`SectionWrapper` + `SectionHeading` + `Icon` — always.** Background,
  padding, max-width and reveal-on-scroll come from `SectionWrapper`; the
  `<h2>` block from `SectionHeading`; every icon from `Icon.astro`'s
  registry. Never hand-inline an `<svg>` path or retype the heading classes.
- **Comparison tables name a CATEGORY, never a competitor** ("a typical cheap
  quote"). A row value of exactly `yes`/`no` renders a tick/cross.
- **One FAQPage per page.** `CommonConcerns` items are questions too — the
  page that mounts the section feeds the SAME array into `faqSchema()`
  alongside the FAQ items (invariant 11).

## Per-task recipes

- **Add a section**: reuse from the table above — new component only if it is
  genuinely a 17th shape. Then: `SectionWrapper` + `SectionHeading`, content
  via `tArray` with a prop override, self-gate on an empty array, and mount
  it in `index.astro` at its canonical position.
- **Add a service**: append to `config.services` + create
  `src/content/services/<slug>.md` + hero master
  `src/assets/images/services-<slug>.jpg` → page, OG images and sitemap entry
  appear automatically. Same pattern for areas (`config.areas` +
  `src/content/areas/<slug>.md`).
- **Add a blog post**: append to `src/data/blog.ts` (visualTitle = H1 = SERP
  title), hero master named `blog-<slug>`, author must exist in
  `config.people`.
- **Change brand look**: `config.brand` + `config.fonts` only — BaseLayout
  emits them as CSS vars; never hardcode a colour in a component.
- **Wire tracking**: config ids + GTM container triggers must match the event
  canon (invariant 2). The CAPI leg needs the CRM tenant (README).
- **Deploy**: push to main → CI (secrets scan → astro check → vitest → build
  → perf/OG gates) → deploy.yml ships CI's own artifact. Manual:
  `npx wrangler deploy` after `npm run build`.

## Commands

```
npm run dev / build / preview
npm run check                 # astro check (0 errors required)
npm test                      # vitest — signer parity, pricing, dataLayer guards…
npm run test:e2e              # playwright funnel contract (network stubbed)
npm run images[:force]        # image + OG pipeline (also runs inside build)
npm run check:site-readiness  # find remaining demo data in a clone
npm run check:performance / check:og-images / check:api-keys   # CI gates
npm run cf-typegen            # regen Workers types after wrangler.jsonc changes
```

README.md is the systems reference (tracking legs, consent, webhook contract,
security posture) — read it before touching `src/lib/forms/` or tracking.
