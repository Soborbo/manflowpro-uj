# PROJECT.md — this site's fact sheet

CLAUDE.md is the TEMPLATE's manual (invariants, runbook — same in every
clone). This file is the one thing that differs per site: who the client is,
what was decided, what is wired. `/new-site` fills it; every session reads it
first. Keep it short and current — stale facts here are worse than none.

**Open questions live in `TODO.md`**, grouped per page. Read that before
touching copy or prices: several numbers on the supplied price sheets
contradict each other and the site deliberately withholds them.

## Client

- Business: MANFLOW (legal: ATRIA NOX Kft. — TODO confirm this entity operates
  MANFLOW). **The brand name is not settled**: the price sheets are headed
  "BEAUTYFLOW — FOR MEN, EST. 2026". See TODO.md §1.1. The name is defined once,
  in `src/config/site.config.ts` → `name`, and hardcoded nowhere.
- Domain: https://manflow.pro
- Locale / currency: hu-HU / HUF
- Owner contact: Laszlo (Soborbo), golaxo@gmail.com
- Response-time promise (SLA): 24 órán belül
- Opens: **2026-09-14**. Price validity on the sheets says 2026-09-01 (TODO §1.9).
- Sister salon: Beautyflow (women's). Same owners.

## Positioning notes (why this copy says what it says)

- **Primary offer / price anchor:** laser hair removal from 7 000 Ft. Every
  service page overrides the anchor with its own cheapest row, derived from
  `src/data/pricing.json` — no "from" price is ever typed into a page.
- **The USP behind the USPs:** barber + men's cosmetics + laser under one roof.
  The scenario, not the claim, is what sells it: you come in for a haircut, the
  barber mentions your neck, and ten minutes later it's done. The owner believes
  this is the first such place in Hungary; the site does NOT say so, because
  that superlative cannot be checked (TODO §3).
- **Tone:** problem-solving, never wellness. These men do not want to be
  beautiful, they want to be **normal**. Naming the pain point with sympathy,
  never with shame: "Ismerjük ezt. Megoldható", not "Ne nézz ki így."
  Tegezés throughout. No "kényeztetés", "ellazulás", "megérdemled".
- **Demand does not exist yet.** "Lézeres szőrtelenítés férfiaknak" is ~0
  searches/month. The site cannot harvest demand, it has to create it — which is
  what the homepage's "Ismerős?" block is for, and why every line in it links to
  the page that solves the thing the reader just recognised.
- **Discretion is a selling point**, but the site only promises what is
  physically true: online booking, no questions asked. No claim about a separate
  entrance or private slots until someone confirms one exists.
- Openly LGBTQ-inclusive. One plain sentence on /rolunk/, not a campaign.

## Site structure

15 pages + homepage, at the URLs the brief specifies (no `/hu` prefix):

```
/                                    /csomagok/
/lezeres-szortelenites/              /tetovalas-eltavolitas/   (no prices yet)
  …/hat-vall/                        /ferfi-kozmetika/
  …/mellkas-has/                       …/problemas-bor/
  …/intim/                             …/last-minute/
  …/nyak-tarko/  ⟷ /barbershop/      /gyantazas/
/arlista/   /rolunk/   /kapcsolat/    /barbershop/   (thin until opening)
```

Pillar pages sit at the ROOT (`routes.service()` in `src/config/jsonld.ts`);
there is no `/services/` index. Page copy lives in `src/content/services/` and
`src/content/subservices/`, not in the `.astro` files.

The content schema makes the brief's §7 checklist **required fields**: a page
cannot ship without an h1 stating the problem, a concrete opening, one honest
caveat, one exclusion filter, and 5-7 FAQs.

## Prices

`src/data/pricing.json` is THE source. Integers in HUF; formatting happens once
in `src/data/pricing.ts`. Nothing anywhere else may contain a price.

Three things the site deliberately withholds, all reversible by one field:

| Withheld | Where | Why |
|---|---|---|
| ATHLETE package | `publish: false` | contents identical to BACK CLEAN, +30 000 Ft |
| Every percentage | `showDiscountBadge` / `showDiscounts` props, default off | printed "-20%" is really 16-19% |
| 5 struck prices | `listPriceDisputed: true` | the site's own laser table contradicts them |

`test/pricing-data.test.ts` locks all three down.

## Wiring status

| Leg | Status | Id / note |
|---|---|---|
| Notino booking | ⚠ | `contact.bookingUrl` is the generic notino.hu — needs the real deep link |
| `booking_click` | ✅ | outbound click IS the conversion; 157 CTAs, all attributed; needs a GTM trigger |
| `newsletter_signup` | ⚠ | event ready, **no newsletter form exists in this repo** |
| GTM | ☐ | placeholder id — container does not load, deliberately |
| CookieYes | ☐ | which CMP runs on this domain? |
| Turnstile | ☐ | placeholder sitekey |
| Email (Resend/Brevo) | ☐ | HU email strings now translated |
| Google Sheets backup | ☐ | |
| CRM tenant | ☐ | |
| KV namespace | ☐ | id not yet pasted into wrangler.jsonc |
| Cloudflare zone | ☐ | HTTPS + www↔bare redirect + workers_dev:false |

## Decisions log (append, never rewrite)

- 2026-08-30 — Built the 15 pages and rewrote the homepage from the owner's
  price brief. Every §1 contradiction encoded as a flag in `pricing.json`
  rather than silently resolved; see TODO.md.
- 2026-08-30 — No percentage discount anywhere on the site until §1.2 is
  settled (consumer-protection exposure: the printed figure does not match the
  two prices beside it). Two prices only, as the brief instructs.
- 2026-08-30 — Struck prices suppressed on GYM, BEACH READY, INTIMATE, ALPHA,
  ELITE. Not a choice between alternatives: publishing a "previous price" that
  the same site disproves one page away is the exact harm §1.2 describes.
  Reversible per package.
- 2026-08-30 — Removed unsupported claims that predated the brief: 5.0 Google
  rating, "díjnyertes", the one-use-instrument hygiene claim, the −40% opening
  discount, "ingyenes konzultáció". The Beautyflow 1500-guest figure was kept
  in the founder story (owner's own words) but taken out of the trust bar.
- 2026-08-30 — `/quote/` (the template's own funnel) noindexed and dropped from
  the sitemap: bookings run through Notino and the brief puts the salon's own
  calendar on hold. Route kept only so the e2e funnel contract still runs.
- 2026-08-30 — Blog registry emptied (it held a UK removals demo post) and
  `/blog/` self-noindexes while empty.
- 2026-08-30 — Translated the i18n keys that were falling back to English
  removals copy on /areas/, /areas/budapest/, /blog/ and the contact emails.
