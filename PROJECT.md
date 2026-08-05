# PROJECT.md — this site's fact sheet

CLAUDE.md is the TEMPLATE's manual (invariants, runbook — same in every
clone). This file is the one thing that differs per site: who the client is,
what was decided, what is wired. `/new-site` fills it; every session reads it
first. Keep it short and current — stale facts here are worse than none.

## Client

- Business: REPLACE_WITH_BUSINESS_NAME (legal: REPLACE_WITH_LEGAL_NAME)
- Domain: REPLACE_WITH_DOMAIN
- Locale / currency: REPLACE_WITH_LOCALE / REPLACE_WITH_CURRENCY
- Owner contact: REPLACE_WITH_OWNER_NAME, REPLACE_WITH_OWNER_EMAIL
- Response-time promise (SLA): REPLACE_WITH_SLA

## Positioning notes (why this copy says what it says)

- Primary offer / price anchor: REPLACE_WITH_OFFER
- What makes them different (the USP behind the USPs): REPLACE_WITH
- Tone: REPLACE_WITH (e.g. családias / prémium / gyors-praktikus)

## Wiring status

| Leg | Status | Id / note |
|---|---|---|
| GTM | ☐ | GTM-… |
| CookieYes | ☐ | |
| Turnstile | ☐ | sitekey in config, secret on worker |
| Email (Resend/Brevo) | ☐ | which provider(s) |
| Google Sheets backup | ☐ | sheet + tab name |
| CRM tenant | ☐ | base URL + company id; painless_webhooks enabled? |
| KV namespace | ☐ | id pasted into wrangler.jsonc |
| Cloudflare zone | ☐ | HTTPS + www↔bare redirect + workers_dev:false |

## Decisions log (append, never rewrite)

- YYYY-MM-DD — decision, reason, who asked for it.
