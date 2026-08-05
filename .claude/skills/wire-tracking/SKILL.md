---
name: wire-tracking
description: Wire GTM, CookieYes, Turnstile, CRM and the ad-conversion legs for a site — config ids, secrets, KV, and verification against the event canon.
---

# Wire tracking

Read README.md first (the two-leg architecture) and CLAUDE.md invariants 2-5.

1. Config ids in `src/config/site.config.ts`: `tracking.gtmId`,
   `tracking.cookieYesId`, `forms.turnstileSiteKey`. Placeholders self-gate
   via `isConfigured()` — nothing renders until a real id is set.
2. Secrets (`wrangler secret put`, `.dev.vars` locally): TURNSTILE_SECRET_KEY,
   RESEND_API_KEY / BREVO_API_KEY, GOOGLE_* (Sheets, incl. GOOGLE_SHEET_TAB
   for non-English Google accounts), CRM_WEBHOOK_SECRET.
3. `wrangler.jsonc` vars: CRM_BASE_URL, CRM_COMPANY_ID, CRM_WEBHOOK_SOURCE,
   PUBLIC_SITE_ID; create the RATE_LIMIT_KV namespace and paste its id.
4. CRM side: tenant `SIGNED_WEBHOOK_SECRET` must equal CRM_WEBHOOK_SECRET;
   enable the `painless_webhooks` module (seeded disabled → 404 until then).
5. GTM container triggers must match the event canon EXACTLY
   (`src/lib/tracking/events.ts` is the only producer): contact_form_submitted,
   quote_calculator_*, phone_number_clicked, whatsapp_clicked,
   attribution_selected/skipped, form_abandoned, scroll_depth.
6. Verify: submit the contact form and the funnel on the deployed site;
   confirm the server returns an eventId, the dataLayer event carries it, the
   CRM stored the lead, and the admin email arrived. A callback click on the
   quote result must produce the red CALLBACK REQUESTED admin mail.
