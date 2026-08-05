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
  to the dataLayer — never PII, not even hashed (CLAUDE.md §15). It fires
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

Ad tracking is gated on real consent, fail-closed:

```
CookieYes `marketing` ──▶ hidden `marketing_consent` field (set at submit)
   ──▶ crm.ts consent.marketing ──▶ CRM adAllowed ──▶ gateway
```

The privacy-policy checkbox is `consent.gdpr` (lawful basis to process the
lead); it does **not** imply ad consent. Without the CookieYes `marketing`
category the initial ad conversion is skipped.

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
  URL-per-step navigation. NOT yet wired to a page: compose a
  `/quote` (or `/kalkulator`) page per site from `defineCalculator` + the step
  components, and submit the final contact step through `/api/contact` so the
  CRM/tracking legs fire exactly like the contact form.
- **CI**: `.github/workflows/ci.yml` (secrets scan → astro check → vitest →
  build → perf + og:image gates) and `deploy.yml` (wrangler deploy on main).
  Check scripts under `scripts/`, `lighthouse-budget.json` at root.
- **Fixes**: the 4 `getStaticPaths` pages now `prerender` (they 500'd under
  `output:'server'`); blog posts array moved inside `getStaticPaths` (isolated
  scope); hero image is capped to end above the fold on desktop
  (`Hero.astro` — never reintroduce a section-level max-height clip);
  calculator `require()` calls replaced with static imports (would have
  crashed in the browser).

Type checking is clean: `npm run check` (astro check) reports 0 errors, and
`npm run cf-typegen` regenerates Workers types after wrangler.jsonc changes.

## Conversion & attribution canon (2026-08-05 upgrade)

Cross-pollinated from painlessremovals + olcsokontenerhaz + trapezlemezes + beautyflow:

- **Quote-loading interstitial** (`src/features/calculator/client/interstitial.ts`):
  8s rAF progress + rotating messages + "how did you find us?" card grid.
  Submit MUST be deferred until it resolves; the answer ships as
  `heard_about` → CRM `attribution.heard_about`. Pushes `attribution_selected`
  / `attribution_skipped`.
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
  `phone_number_clicked`, `form_abandoned`, `scroll_depth`. Never push PII.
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

Known TODOs: /quote page flow (compose steps + interstitial + QuoteResult per
site, event_id = f(quote signature)), plain-text part in send.ts, CSP header,
migrate raw `<img>`s to `<Picture>`, HU i18n strings, why-us section +
PricingTable render (layout spec), CRM `attached:true` CAPI gap.
