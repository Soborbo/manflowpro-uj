/**
 * THE per-site data file — a new site rewrites every value here (CLAUDE.md
 * runbook step 1). The demo values double as FORMAT examples; when replacing
 * one, keep its shape:
 *
 *   contact.phone            '+441171234567'   E.164: +, country code, digits only
 *   contact.phoneDisplay     '0117 123 4567'   the pretty one humans see
 *   contact.whatsapp         '441171234567'    digits only (wa.me format)
 *   brand.*                  '#2563EB'         hex, 3 or 6 digits
 *   hours[].opens/closes     '08:00'           HH:mm, 24h
 *   url, seo.canonicalBase   'https://example.co.uk'   https, NO trailing slash
 *   forms.*Path, legal.*Path '/quote/'         leading AND trailing slash
 *   locale / currency        'en-GB' / 'GBP'   BCP-47 / ISO-4217
 *   tracking / turnstile ids real ids only — 'GTM-XXXXXXX'-style placeholders
 *                            deliberately render NOTHING (isConfigured gate)
 *
 * The zod schema (site.schema.ts) enforces these on dev/build start with a
 * per-field message, so a wrong shape fails loudly, never silently.
 *
 * ── MANFLOW ──
 * Values marked TODO(client) are the ones nobody has supplied yet. They are
 * either omitted (geo, googleMapsCid — a guessed coordinate is a wrong fact)
 * or carry a deliberately inert placeholder that the isConfigured() gate keeps
 * off the page. Opening hours and the Google review count are FACTUAL CLAIMS
 * that reach JSON-LD and the trust bar: confirm both before this goes live.
 */
// Input type: fields with schema defaults may be omitted — the validating
// barrel (src/config/index.ts) parses this and fills them in.
import type { SiteConfigInput } from './site.schema';

// Referenced from more than one field, so they live here rather than being
// retyped — a second copy is a second thing to forget.
const RESPONSE_SLA  = '24 órán belül';
const PHONE_DISPLAY = '+36 1 300 9414';

export const config: SiteConfigInput = {

  // ── IDENTITY ────────────────────────────────────
  name:        'MANFLOW',
  legalName:   'ATRIA NOX Kft.',
  tagline:     'Az ápolt férfi előnnyel indul.',
  description: 'Lézeres szőrtelenítés, wax, kozmetika és barber — férfiaknak, férfibőrre. 1135 Budapest, Reitter Ferenc utca 90. Foglalj időpontot online.',
  url:         'https://manflow.pro',
  locale:      'hu-HU',
  currency:    'HUF',
  foundedYear: 2026,
  schemaType:      'BeautySalon',
  // TODO(client): Google Business Profile CID once the listing is live.
  priceRange:      '$$',
  paymentAccepted: 'Készpénz, Bankkártya, Átutalás',

  // ── PEOPLE ──────────────────────────────────────
  // TODO(client): full names. The wireframe's founder story names them as
  // "Fanni és Gábor" only, and a surname is not something to invent.
  people: [
    {
      name:     'Fanni',
      slug:     'fanni',
      role:     'Alapító',
      jobTitle: 'Alapító, Beautyflow',
      image:    '/images/team/fanni.jpg',
      bio:      'Fanni évek óta vezeti a Beautyflow női szalont, ahol mára több mint 1500 elégedett vendég fordult meg.',
      featured: true,
    },
    {
      name:     'Gábor',
      slug:     'gabor',
      role:     'Alapító',
      jobTitle: 'Alapító, MANFLOW',
      image:    '/images/team/gabor.jpg',
      bio:      'Gábor a MANFLOW-val ugyanazt a minőséget hozza el a férfiaknak, amit a Beautyflow a nőknek.',
      featured: false,
    },
  ],

  // ── CONTACT ─────────────────────────────────────
  contact: {
    phone:        '+3613009414',
    phoneDisplay: PHONE_DISPLAY,
    email:        'hello@manflow.pro',
    // TODO(client): the real Notino booking deep-link. Every "Foglalás" button
    // on the site resolves to this one value (see bookingUrl in src/config).
    bookingUrl:   'https://www.notino.hu/',
  },

  // ── ADDRESS ─────────────────────────────────────
  // geo omitted on purpose: no surveyed coordinate for the unit, and an
  // approximate lat/lng in LocalBusiness JSON-LD is a wrong fact, not a rough one.
  address: {
    street:   'Reitter Ferenc utca 90.',
    city:     'Budapest',
    region:   'Budapest',
    postcode: '1135',
    country:  'HU',
  },

  // ── GETTING HERE ────────────────────────────────
  // Directions as you would give them on the phone. TODO(client): confirm the
  // parking and transport detail — this is drafted from the wireframe's FAQ.
  gettingHere: [
    {
      title: 'Parkolás',
      body: 'A Reitter Ferenc utcában ingyenes utcai parkolás áll rendelkezésre a szalon előtt. Ha megtelt, a párhuzamos utcákban általában találsz helyet egy percnyi sétára.',
    },
    {
      // TODO(client): the actual bus/tram numbers. Kept out of the body text on
      // purpose — everything in `body` renders to the visitor, so a TODO marker
      // written here is published, not filed.
      title: 'Tömegközlekedéssel',
      body: 'A szalon a XIII. kerületben van, a Lehel tér és az Árpád híd közötti szakaszon — mindkét irányból pár perc séta a megállóktól.',
    },
  ],

  // ── LEGAL ───────────────────────────────────────
  legal: {
    companyNumber:     '01 09 456681',
    vatNumber:         '33054245-1-43',
    privacyPolicyPath: '/privacy/',
    termsPath:         '/terms/',
  },

  // ── BRAND ───────────────────────────────────────
  // MANFLOW is monochrome + one wine accent — the same tokens manflow.pro
  // ships. `surface` being darker than `dark` is what flips the whole template
  // into its dark mode: global.css derives every ramp from these six values.
  brand: {
    primary:   '#8A0018',  // wine — CTA buttons, links, accents
    secondary: '#5C0010',  // deeper wine — gradients, hovers
    accent:    '#F5F5F6',  // paper — stars and highlights are white, not gold
    dark:      '#F0F1F2',  // "dark" = the text role → light on an ink ground
    light:     '#0B0C0E',  // "light" = the alternating section ground
    surface:   '#050506',  // ink — the page itself
  },

  // ── FONTS ───────────────────────────────────────
  fonts: { heading: 'Playfair Display', body: 'Montserrat' },

  // ── ASSETS ──────────────────────────────────────
  // The MANFLOW mark is a PNG, not the template's SVG — BaseLayout derives the
  // icon MIME from the file extension, so pointing at the real file is enough.
  assets: {
    logo:     '/images/logo.png',
    logoDark: '/images/logo-dark.png',
    favicon:  '/favicon.svg',
    ogImage:  '/images/og-default.jpg',
    ogWidth:  1200,
    ogHeight: 630,
  },

  // ── SEO ─────────────────────────────────────────
  seo: {
    homeTitle:     'MANFLOW — férfi szőrtelenítés, kozmetika és barber Budapesten',
    titleTemplate: '%s | MANFLOW',
    defaultRobots: 'index,follow',
    twitterCard:   'summary_large_image',
    canonicalBase: 'https://manflow.pro',
  },

  // ── TRUST ───────────────────────────────────────
  trust: [
    { name: 'Notino partner' },
    { name: 'Beautyflow — 1500+ elégedett vendég' },
  ],

  // ── REVIEWS ─────────────────────────────────────
  // TODO(client): the real count from the Google Business Profile. Left at 0
  // deliberately — a made-up review count is a fabricated claim, and the UI
  // gates the number on count > 0 rather than printing "0 vélemény".
  reviews: [
    { platform: 'Google', rating: 5.0, count: 0, url: 'https://www.google.com/maps/search/?api=1&query=MANFLOW+Budapest', primary: true },
  ],

  // ── TESTIMONIALS ────────────────────────────────
  // Empty on purpose. The wireframe marks every review slot [KITÖLTENDŐ]; the
  // components hide the section when there is nothing real to show.
  testimonials: [],

  // ── USPs ────────────────────────────────────────
  usps: [
    { icon: 'award',        text: 'Díjnyertes szalon · Notino partner' },
    { icon: 'users',        text: '1500+ elégedett vendég a Beautyflow-nál' },
    { icon: 'star',         text: '5.0 Google értékelés' },
    { icon: 'shield-check', text: 'Egyszer használatos eszköz minden vendégnél' },
    { icon: 'check-circle', text: 'Fix ár, rejtett költségek nélkül' },
  ],

  // ── CTAs ────────────────────────────────────────
  cta: {
    primary:          'Foglalás',
    secondary:        'Hívj minket',
    calculator:       'Árlista megtekintése',
    callbackButton:   'Visszahívást kérek',
    mobileCall:       'Hívás',
    mobileCalculator: 'Árlista',
    riskReversal:     'Ingyenes konzultáció • Kötelezettség nélkül',
    priceAnchor:      '−40% nyitási kedvezmény lézeres szőrtelenítésre',
  },

  // ── SERVICES ────────────────────────────────────
  services: [
    { name: 'Lézeres szőrtelenítés', slug: 'lezeres-szortelenites', shortDescription: 'Fájdalommentes, tartós megoldás minden testrészre — orvosi lézerrel.', serviceType: 'Laser Hair Removal', icon: 'zap',    featured: true },
    { name: 'Wax szőrtelenítés',     slug: 'wax-szortelenites',     shortDescription: 'Gyors, precíz szőrtelenítés arcra és testre, azonnali eredménnyel.', serviceType: 'Waxing',            icon: 'refresh', featured: true },
    { name: 'Kozmetika',             slug: 'kozmetika',             shortDescription: 'Arctisztítás, bőrmegújítás és problémás bőr kezelése, férfibőrre szabva.', serviceType: 'Facial Treatment', icon: 'smile',  featured: true },
    { name: 'Barber',                slug: 'barber',                shortDescription: 'Klasszikus és modern hajvágás, szakállformázás szakértő borbélyoktól.', serviceType: 'Barber Service',    icon: 'wrench', featured: true },
  ],

  // ── AREAS ───────────────────────────────────────
  // One walk-in salon, so this is a single entry rather than a coverage list.
  // The build guard in src/pages/areas/[slug].astro requires a matching
  // src/content/areas/budapest.md.
  areas: [
    { name: 'Budapest', slug: 'budapest', county: 'Budapest', postcodePrefixes: ['1135'], featured: true },
  ],

  // ── HOURS ───────────────────────────────────────
  // TODO(client): CONFIRM BEFORE LAUNCH. These reach LocalBusiness JSON-LD and
  // the footer as a factual claim; they are drafted, not supplied.
  hours: [
    { days: ['Monday','Tuesday','Wednesday','Thursday','Friday'], opens: '09:00', closes: '19:00' },
    { days: ['Saturday'],                                         opens: '09:00', closes: '14:00' },
  ],

  // ── SOCIAL ──────────────────────────────────────
  // TODO(client): MANFLOW's own profiles once they exist.
  social: {},

  // ── TRACKING ────────────────────────────────────
  // Placeholder shape on purpose — isConfigured() renders nothing for it.
  tracking: { gtmId: 'GTM-XXXXXXX' },

  // ── FORMS ───────────────────────────────────────
  forms: {
    notificationEmail: 'hello@manflow.pro',
    turnstileSiteKey:  '0x4AAAAAAA...',
    quotePath:         '/quote/',
    thankYouPath:      '/thank-you/',
    responseSla:       RESPONSE_SLA,
    vatInclusive:      true,
    successMessage:    `Köszönjük! ${RESPONSE_SLA} felvesszük veled a kapcsolatot.`,
    errorMessage:      `Valami hiba történt. Hívj minket a ${PHONE_DISPLAY} számon.`,
    consentText:       'Elfogadom az adatkezelési tájékoztatót, és hozzájárulok, hogy a megkeresésemmel kapcsolatban felvegyétek velem a kapcsolatot.',
  },

  // ── SECURITY ────────────────────────────────────
  security: {
    hsts:          true,
    cspReportOnly: false,
  },
};

// Value-level rules the types cannot express (E.164 phone, hex colours, HH:mm,
// array bounds) are asserted by test/site-config.test.ts. This module stays
// side-effect free on purpose: astro.config.mjs imports it to derive `site`,
// so anything that runs at import time runs inside the config loader too —
// a floating dynamic import here takes `astro dev` down before it starts.
