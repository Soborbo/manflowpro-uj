# leadgen-starter — tracking & lead delivery

How a form submission turns into a stored lead **and** a deduplicated ad
conversion. Read this before wiring a new site's tracking.

## The two legs

A conversion has one shared `event_id`. It travels two ways:

```
                       ┌─ browser leg (metadata only) ─────────────────────────┐
form submit ──▶ /api/contact ──▶ backend validates, saves, forwards to CRM      │
                       │            │                                            │
                       │            └─ 200 { success, redirect, eventId, leadId }│
                       │                                                         ▼
                       │                                    dataLayer.push({ event, event_id })
                       │                                    (GTM → Pixel/GA4) — NO PII, ever
                       │
                       └─ server leg (matching) ───────────────────────────────┐
                                    │                                           │
              /api/webhooks/contact (signed) ──▶ CRM stores lead               │
                                    │              + writes initial_conversion  │
                                    │                outbox row (F3-C)          │
                                    ▼                                           │
                          CRM cron dispatch ──▶ event-gateway /conversion-server ─▶ Meta CAPI
```

- **Browser leg** (`src/lib/tracking/events.ts`): pushes **event metadata only**
  to the dataLayer — never PII, not even hashed (CLAUDE.md invariant 4). It fires
  **only after** the backend confirms a real, saved, non-spam submission, using
  the `eventId` the server returns, so the Pixel event and the server CAPI event
  deduplicate.
- **Server leg** (`src/lib/forms/crm.ts`): signs and POSTs the lead to the CRM
  signed `contact` webhook. The CRM stores it and — because we pass the shared
  `event_id` — writes an `initial_conversion` row into its durable outbox, which
  the CRM cron delivers to the event-gateway (retried, off the request path).
  The starter never talks to the gateway directly.

Best-effort: an unconfigured or unreachable CRM **never fails a submission** —
the notification email is the fallback record of the lead.

## Consent

Ad tracking is gated on real consent, fail-closed **on the server leg**:

```
CookieYes `marketing` ──▶ hidden `marketing_consent` field (set at submit)
   ──▶ crm.ts consent.marketing ──▶ CRM adAllowed ──▶ gateway
```

The privacy-policy checkbox is `consent.gdpr` (lawful basis to process the
lead); it does **not** imply ad consent. Without the CookieYes `marketing`
category the initial ad conversion is skipped.

The **browser leg** is gated on ANALYTICS consent, not on advertising. A
visitor who accepts analytics and rejects ads is still a real, delivered lead:
suppressing the whole dataLayer event would throw the GA4 conversion away with
the ad conversion and leave the owner reading the gap as broken tracking.
Instead the event carries `marketing_consent: true|false` and the ad decision
is made where it belongs — Consent Mode's `ad_storage` default (denied, set
ahead of GTM in `Tracking.astro`) plus whatever the container does with the
flag. With **no CMP configured** consent is unknown and reads as granted;
`consent.ts` can never latch permanently shut on a renamed vendor API.

A conversion is pushed **only** when the server returned an `eventId`, and
never when it returned `code: 'FORM-SUBMIT-003'` (a dedupe hit — already
counted). A honeypot submission is answered `200 {success:true}` with **no**
eventId, so a discarded submission can never become a counted lead.

## Wiring a new site

The server leg stays **dormant** until configured (submissions still work; only
the CRM/ad leg is off).

1. **CRM tenant.** The site delivers to a CRM deployment (its own D1 + Worker).
   Set its `SIGNED_WEBHOOK_SECRET`.
2. **Enable the module.** The signed webhook is gated behind the
   `painless_webhooks` module. Set it to `enabled` for that tenant
   (`module_settings`, via the CRM admin `POST /api/settings/modules`). Seeded
   `disabled` by default → until enabled the CRM returns 404 and no lead lands.
3. **KV namespace.** `wrangler kv namespace create RATE_LIMIT_KV` and paste the
   id into `wrangler.jsonc` (rate-limit + form dedupe store).
4. **Site config** — non-secret vars in `wrangler.jsonc`, secrets via
   `wrangler secret put`:

   | name | kind | purpose |
   |---|---|---|
   | `CRM_BASE_URL` | var | the CRM tenant base URL |
   | `CRM_COMPANY_ID` | var | tenant label (accepted, not authoritative) |
   | `CRM_WEBHOOK_SOURCE` | var | envelope `source` (default `website`) |
   | `CRM_WEBHOOK_SECRET` | secret | = the CRM tenant `SIGNED_WEBHOOK_SECRET` |
   | `RESEND_API_KEY` / `BREVO_API_KEY` | secret | transactional email |
   | `TURNSTILE_SECRET_KEY` | secret | form anti-spam (optional) |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` / `GOOGLE_SHEET_ID` | secret | Sheets backup (optional) |

   See `.env.example` for the full list.

## The signed webhook contract

Mirror of the CRM verifier (`soborbo-crm` `signed/verify.ts`) and the painless
`signer.ts`. Do not drift from it — the CRM re-implements the exact same base.

- Signature base: `` `${timestamp}.${version}.${rawBody}` `` → HMAC-SHA256,
  lowercase hex, header prefixed `sha256=`.
- Headers: `x-webhook-signature`, `x-webhook-timestamp` (unix **seconds**),
  `x-webhook-version` (`1.0`).
- Serialize the envelope **once**; sign that exact string; send that string.
  Re-sign on every retry (fresh timestamp; the body — and thus `event_id` — is
  byte-identical, which is what makes redelivery idempotent).
- `contact` surface envelope: `{ event_id, source, company_id, customer:{
  full_name, email, phone, postcode? }, message?, attribution?, consent:{ gdpr,
  marketing } }`.
- Response `200 { ok, lead_id, duplicate, attached }`; `400`/`401` = do not retry
  (except `401` stale timestamp → re-sign + retry); `5xx`/network → retry.

## Tests

```
npm test          # vitest run — signer parity, retry/stale/leadId, dataLayer guards
```

The signer test cross-checks the HMAC against `node:crypto` over the CRM
canonical base, so a drift in either implementation fails loudly.

## What this build adds on top of leadgen-starter-build (2026-08-05)

Base: `Soborbo/claudeskills/leadgen-starter-build` @ 2026-07-21 (the canonical
starter; `Soborbo/leadgentest` is an older snapshot of the same tree, and
`Soborbo/leadgen-monorepo` is the superseded package-based architecture).

- **Deps updated**: Astro 7.1, @astrojs/cloudflare 14, Tailwind 4.3, vitest 4,
  wrangler 4.118, TS 5.9 (+ @astrojs/check). Vite override dropped — Astro 7
  ships Vite 8.
- **Error pipeline (canonical)**: full fleet code registry in
  `src/lib/errors/codes.ts` (from the `error-pipeline` skill), canonical
  `tracker.ts` + `client-init.ts` + `/api/error-log`, wired in `BaseLayout`.
  `wrangler.jsonc` declares the `error-notifier` tail consumer. Old
  `client-catcher`/`/api/error-report` removed; submit codes remapped to fleet
  vocabulary (FORM-HONEY-001, FORM-ZOD-003, TURN-*, HTTP-429-001,
  FORM-SUBMIT-003, EMAIL-BOTH-001).
- **Calculator** (from the monorepo): config-driven multi-step quote quiz in
  `src/features/calculator/` — types, pricing engine, step components
  (radio/checkbox/dropdown/range/date/address/contact), GTM events, state +
  a single-page step machine (one page, one panel per step, no URL per step).
  Wired at `src/pages/quote.astro` (= `config.forms.quotePath`), which every
  quote-intent CTA on the site points at. The final contact step submits
  through `/api/contact` so the CRM/tracking legs fire exactly like the
  contact form. Compose a new funnel per site from `defineCalculator` + the
  step components against the DOM contract documented in `client/navigation.ts`.
- **CI**: `.github/workflows/ci.yml` (secrets scan → astro check → vitest →
  build → perf + og:image gates) and `deploy.yml`, which runs only after CI
  succeeds and deploys CI's own build artifact rather than rebuilding.
  Check scripts under `scripts/`, `lighthouse-budget.json` at root.
- **Fixes**: the 4 `getStaticPaths` pages now `prerender` (they 500'd under
  `output:'server'`); blog post metadata lives in one shared `src/data/blog.ts`
  (the index and the post page had drifted apart); hero image is capped to end
  above the fold on desktop
  (`Hero.astro` — never reintroduce a section-level max-height clip);
  calculator `require()` calls replaced with static imports (would have
  crashed in the browser).

Type checking is clean: `npm run check` (astro check) reports 0 errors, and
`npm run cf-typegen` regenerates Workers types after wrangler.jsonc changes.

## Conversion & attribution canon (2026-08-05 upgrade)

Cross-pollinated from painlessremovals + olcsokontenerhaz + trapezlemezes + beautyflow:

- **Quote-loading interstitial** (`src/features/calculator/client/interstitial.ts`):
  wall-clock progress (3s visual floor, 5.5s cap — never rAF, which freezes in
  a background tab) + rotating messages + "how did you find us?" card grid.
  The submit waits only for the ANSWER (`ui.answered` resolves on click, skip,
  Escape, the cap, or the tab being hidden), never for the animation; the
  remaining floor runs in parallel with the POST via `ui.done`. The answer
  ships as `heard_about` → CRM `attribution.heard_about`. Pushes exactly one of
  `attribution_selected` / `attribution_skipped`.
- **QuoteResult** (`src/features/calculator/components/QuoteResult.astro`):
  painless section order — price hero + social proof → what-happens-next →
  callback CTA (`[data-callback-cta]`, wire to /api/contact) → named human →
  tel fallback → breakdown + honesty note → meta bar.
- **Attribution capture** (persistence + hidden fields + CRM envelope):
  full UTM set (+utm_id/platform/creative/tactic), gclid/gbraid/wbraid,
  fbclid/msclkid, `_fbc`/`_fbp` cookies, referrer, session_id. LLM referrers
  (chatgpt/gemini/claude/perplexity/…) synthesize `utm_source=<llm>` +
  `utm_medium=llm` when no UTM present. Without these the CAPI leg ships
  with no fbc/fbp — silently.
- **Canonical dataLayer names** (= Serverside events.json / GTM container):
  `contact_form_submitted`, `quote_calculator_{opened,step_completed,option_selected,submitted}`,
  `phone_number_clicked`, `callback_click`, `form_abandoned`, `scroll_depth`,
  `attribution_selected`, `attribution_skipped` (+ `whatsapp_clicked`, newer
  than the original container vocabulary — add a GTM trigger to act on it).
  `src/lib/tracking/events.ts` is the ONLY place allowed to name an event, so
  a GTM trigger matches exactly one producer; a global delegated listener
  measures every `tel:`/`wa.me` link with no per-component wiring.
  `event_id` is always the server-returned UUID. Never push PII.
- **Forms**: email typo autocorrect (client+server, `email-typos.ts`),
  postcode→settlement autofill (`postcode-lookup.ts`: HU /postcodes.json,
  GB postcodes.io), phone normalised in schema, Turnstile verified server-side.
- **Observability**: client errors → tracker → /api/error-log; known server
  errors emit `__pipeline:'error'` JSON (EMAIL-BOTH-001, SHEETS-WRITE-001,
  TURN-VERIFY-001, CRM-WEBHOOK-002, FORM-SUBMIT-001) → error-notifier.
- **URL canon**: middleware 301s http→https, www↔bare to canonical host,
  trailing slash; `trailingSlash: 'always'`.
- **OG pipeline**: `npm run images` (runs in build, incremental) generates
  responsive variants (public/img) + 5 OG variants per page hero
  (public/images/og), wired per page with og:image:type + 2:1 twitter.

## The /quote/ funnel

`src/pages/quote.astro` is `config.forms.quotePath` and the target of every
quote-intent CTA. One page, one `<form>`, one step machine: every step is
rendered up front as a `[data-step-panel]` and `features/calculator/client`
shows exactly the one the state points at. No URL per step, no page load
between them, and the browser Back gesture lands on the previous STEP.

- **State is the single source of truth.** `initNavigation()` restores the
  step index *and* writes the stored answers back into the controls
  (`hydrateAnswers`), so a refresh or a Back never shows empty fields over a
  state that still holds values. Number/range steps seed from the markup only
  when the step has no stored answer.
- **The progress bar is live.** Every circle is a `<button
  data-progress-step>`; `renderProgress()` owns which are reachable via
  `aria-disabled`/`tabIndex`. Server-render cannot know the live step, so it
  never decides clickability.
- **Client pricing is data-only.** The config reaches the browser as JSON, so a
  `pricing.formula` function cannot survive; the page throws at build time
  rather than silently quoting the base price.
- The final step posts to `/api/contact/` — same pipeline, same dedupe, same
  CRM/Sheets/email legs, same server-returned `event_id`. **The trailing slash
  is load-bearing** (`trailingSlash: 'always'`), and `/api` is exempt from the
  canonicalising 301 because a 301 turns a POST into a GET.
- Both form POSTs use `keepalive: true` — the interstitial is exactly the
  window in which people close the tab.

## One promise, one place: `forms.responseSla`

`config.forms.responseSla` (e.g. `'within 2 working hours'`) is the ONE
response-time claim. Every UI string, FAQ answer, meta description and email
interpolates `{sla}` through `t()`; nothing hardcodes "within 2 hours" or "one
working day", so a site changes its promise in exactly one line.

Same rule for the host: `astro.config.mjs` derives `site` from
`config.seo.canonicalBase || config.url`, so the sitemap, the canonical tags,
the JSON-LD graph and the middleware's canonical host can never disagree. They
used to be two unlinked places, and the middleware runs **at build time** for
prerendered routes — a www/non-www mismatch replaced all 22 prerendered pages
with `noindex` meta-refresh stubs while the build still exited 0.
`canonicalUrl()` now returns null for prerendered routes, and
`check:performance` fails a build whose pages have no `<title>`/`<h1>`.

## Structured data

Every page that emits a `BreadcrumbList` also renders the visible trail, from
the same array — `trail.*` in `src/config/schema.ts` feeds both
`breadcrumbSchema()` and `components/navigation/Breadcrumbs.astro`. Marking up
a trail the reader cannot see is what the structured-data general guidelines
forbid. `sameAs` edges are filtered through `isConfigured()`, so a template
placeholder never ships as an identity claim pointing at a 404.

Known TODOs: card/benefit `<img>`s → `<Picture>` (heroes are done — the
asset-images resolver maps `/images/<path>` to its `src/assets` master),
why-us section, CRM `attached:true` CAPI gap, a funnel-specific exit prompt
on /quote/ (the generic overlays deliberately stay off form pages).

See CLAUDE.md for the invariant canon, the new-site runbook and the
`.claude/skills` catalogue (`/new-site`, `/translate-site`, `/deploy-site`…).

## Security posture (deliberate, not an oversight)

Proportional to what this site holds, which is nothing worth stealing. Security
must never cost a lead or a measurement hit.

- **No enforcing `Content-Security-Policy`, ever.** An enforcing policy
  reliably breaks tag management the first time a marketer adds a tag nobody
  allow-listed, and a broken GTM container costs conversions *and* the ability
  to see them. `src/middleware.ts` can emit
  `Content-Security-Policy-Report-Only` instead — off unless
  `config.security.cspReportOnly` is set, with GTM/GA/Ads/Meta/CookieYes/
  Turnstile/Fonts/YouTube allow-listed and `'unsafe-inline'`+`'unsafe-eval'`
  for scripts because GTM requires both. **Scope caveat**: middleware only sees
  SSR routes (`/404`, `/api/*`), so the report-only header never reaches the
  prerendered pages that actually load those tags. It is not a validation path
  for enforcement — and it does not need to be.
- **HSTS has exactly one home in code**: `src/middleware.ts`, gated on
  `config.security.hsts`, https only. It is deliberately NOT in
  `public/_headers`, which has no access to the flag and would have shipped
  `includeSubDomains; preload` from the layer that serves every prerendered
  page regardless. For the static layer, set HSTS at the Cloudflare zone.
- **Anti-abuse fails OPEN toward the lead.** A Turnstile siteverify outage, a
  bad secret key, a *replayed* token (`timeout-or-duplicate` — tokens are
  single-use, so any post-verify failure would otherwise 403 every retry
  forever), an absent token (blocked `challenges.cloudflare.com`) and a KV
  outage all report and let the submission through. Both forms call
  `resetTurnstileWidget()` on failure so the retry gets a fresh token. Only a
  verdict Cloudflare actually returned rejects a visitor.
- **Nothing durable is thrown away.** If both email providers are down but the
  CRM accepts the lead, the visitor gets a success and the operator gets the
  CRITICAL `EMAIL-BOTH-001` page. A lost lead is worse than an accepted spam
  message.
