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
 */
// Input type: fields with schema defaults may be omitted — the validating
// barrel (src/config/index.ts) parses this and fills them in.
import type { SiteConfigInput } from './site.schema';

// Referenced from more than one field, so they live here rather than being
// retyped — a second copy is a second thing to forget.
const RESPONSE_SLA  = 'within 2 working hours';
const PHONE_DISPLAY = '0117 123 4567';

export const config: SiteConfigInput = {

  // ── IDENTITY ────────────────────────────────────
  name:        'Painless Removals',
  legalName:   'Painless Removals Ltd',
  tagline:     "Bristol's Most Trusted Removal Company",
  description: 'Professional house removals in Bristol & South West. Fully insured, fixed prices, no hidden fees. Get your free quote today.',
  url:         'https://painlessremovals.co.uk',
  locale:      'en-GB',
  currency:    'GBP',
  foundedYear: 1978,
  schemaType:      'MovingCompany',
  googleMapsCid:   'https://www.google.com/maps?cid=10222747834737099273',
  priceRange:      '££',
  paymentAccepted: 'Cash, Credit Card, Bank Transfer',

  // ── PEOPLE ──────────────────────────────────────
  people: [
    {
      name:     'Jay Sheridan',
      slug:     'jay-sheridan',
      role:     'Managing Director',
      jobTitle: 'Managing Director',
      image:    '/images/jay-sheridan.webp',
      bio:      'Jay has been running Painless Removals for over 15 years, carrying on the family tradition his father started in 1978.',
      featured: true,
      sameAs: [
        'https://www.linkedin.com/in/jay-sheridan/',
        'https://find-and-update.company-information.service.gov.uk/officers/XXXXXXX/appointments',
      ],
    },
  ],

  // ── CONTACT ─────────────────────────────────────
  contact: {
    phone:        '+441171234567',
    phoneDisplay: PHONE_DISPLAY,
    email:        'hello@painlessremovals.co.uk',
    whatsapp:     '441171234567',
  },

  // ── ADDRESS ─────────────────────────────────────
  address: {
    street:   '42 Southmead Road',
    city:     'Bristol',
    region:   'South West England',
    postcode: 'BS10 5DL',
    country:  'GB',
    geo: { lat: 51.4945, lng: -2.6050 },
  },

  // ── SERVICE AREA ────────────────────────────────
  serviceArea: { radius: 50, unit: 'mi' },

  // ── GETTING HERE ────────────────────────────────
  // Directions as you would give them on the phone. The road names, bus
  // routes and landmarks here are what makes the contact page read as
  // genuinely local rather than as an address block.
  gettingHere: [
    {
      title: 'By car',
      body: 'Leave the M5 at junction 17 and follow the A4018 towards the city centre for about two miles. We are on the right just past the Southmead Hospital roundabout, and there is free customer parking for six cars in the yard.',
    },
    {
      title: 'By bus',
      body: 'The 1, 2 and 76 all stop at Southmead Road (Doncaster Road stop), a two-minute walk from our door. From Bristol Temple Meads the fastest route is the metrobus m1 to Cribbs Causeway, changing at Southmead.',
    },
    {
      title: 'What to look for',
      body: 'A blue roller-shutter unit with our vans parked outside, between the tyre garage and the Co-op. If the shutter is down we are on a job — ring the number above and we will call you straight back.',
    },
  ],

  // ── LEGAL ───────────────────────────────────────
  legal: {
    companyNumber:     '12345678',
    vatNumber:         'GB123456789',
    insuranceProvider: 'Basil Fry & Company',
    privacyPolicyPath: '/privacy/',
    termsPath:         '/terms/',
  },

  // ── BRAND ───────────────────────────────────────
  brand: {
    primary:   '#2563EB',
    secondary: '#1E40AF',
    accent:    '#F59E0B',
    dark:      '#1F2937',
    light:     '#F9FAFB',
  },

  // ── FONTS ───────────────────────────────────────
  fonts: { heading: 'Plus Jakarta Sans', body: 'Inter' },

  // ── ASSETS ──────────────────────────────────────
  assets: {
    logo:     '/images/logo.svg',
    logoDark: '/images/logo-dark.svg',
    favicon:  '/favicon.svg',
    ogImage:  '/images/og-default.jpg',
    ogWidth:  1200,
    ogHeight: 630,
  },

  // ── SEO ─────────────────────────────────────────
  seo: {
    titleTemplate: '%s | Painless Removals Bristol',
    defaultRobots: 'index,follow',
    twitterCard:   'summary_large_image',
  },

  // ── TRUST ───────────────────────────────────────
  trust: [
    { name: 'BAR Member',           image: '/images/trust/bar.svg',          url: 'https://www.bar.co.uk' },
    { name: 'Which? Trusted Trader', image: '/images/trust/which.svg',       url: 'https://trustedtraders.which.co.uk' },
    { name: 'Fully Insured',        image: '/images/trust/insurance.svg' },
  ],

  // ── REVIEWS ─────────────────────────────────────
  reviews: [
    { platform: 'Google',     rating: 4.9, count: 247, url: 'https://g.page/painless-removals/review', primary: true },
    { platform: 'Trustpilot', rating: 4.8, count: 89,  url: 'https://uk.trustpilot.com/review/painlessremovals.co.uk', primary: false },
    { platform: 'Facebook',   rating: 4.9, count: 52,  url: 'https://facebook.com/painlessremovals/reviews', primary: false },
  ],

  // ── TESTIMONIALS ────────────────────────────────
  testimonials: [
    {
      quote:    "Absolutely brilliant service. The lads were careful with everything and nothing was damaged. Best removal company I've used.",
      author:   'Sarah M.',
      location: 'BS6, Redland',
      service:  'house-removals',
      area:     'bristol',
    },
    {
      quote:    'Jay gave us an honest quote and the final price was exactly what he said. No surprises. Would recommend to anyone.',
      author:   'David T.',
      location: 'BA1, Bath',
      service:  'house-removals',
      area:     'bath',
    },
  ],

  // ── USPs ────────────────────────────────────────
  usps: [
    { icon: 'shield-check', text: 'Fully Insured' },
    { icon: 'pound-sign',   text: 'Fixed Prices, No Hidden Fees' },
    { icon: 'clock',        text: 'Same-Week Availability' },
    { icon: 'award',        text: 'BAR Accredited' },
    { icon: 'home',         text: 'Family Run Since 1978' },
  ],

  // ── CTAs ────────────────────────────────────────
  cta: {
    primary:          'Get Your Free Quote',
    secondary:        'Call Us Today',
    calculator:       'Get an Instant Estimate',
    callbackButton:   'Request a Callback',
    mobileCall:       'Call Now',
    mobileCalculator: 'Get Estimate',
    riskReversal:     'Free, no-obligation \u2022 Takes about a minute',
    priceAnchor:      'Local moves from \u00a3350 \u2014 fixed price, no hidden fees',
  },

  // ── SERVICES ────────────────────────────────────
  services: [
    { name: 'House Removals',  slug: 'house-removals',  shortDescription: 'Full house moves across Bristol and the South West.',  serviceType: 'House Moving Service',     icon: 'home',     featured: true },
    { name: 'Office Removals', slug: 'office-removals', shortDescription: 'Minimal disruption commercial moves.',                 serviceType: 'Office Moving Service',    icon: 'building', featured: true },
    { name: 'Packing Service', slug: 'packing-service', shortDescription: 'Professional packing to keep your belongings safe.',   serviceType: 'Packing Service',          icon: 'package',   featured: false },
    { name: 'Storage',         slug: 'storage',         shortDescription: 'Secure short and long-term storage solutions.',         serviceType: 'Storage Facility Service', icon: 'warehouse', featured: false },
    { name: 'Man & Van',       slug: 'man-and-van',     shortDescription: 'Affordable single-item and small moves.',              serviceType: 'Moving Service',           icon: 'truck',     featured: false },
    { name: 'Piano Removals',  slug: 'piano-removals',  shortDescription: 'Specialist piano moving with the right equipment.',     serviceType: 'Piano Moving Service',     icon: 'music',     featured: false },
  ],

  // ── AREAS ───────────────────────────────────────
  areas: [
    { name: 'Bristol',           slug: 'bristol',          county: 'Bristol',              postcodePrefixes: ['BS1','BS2','BS3','BS4','BS5','BS6','BS7','BS8','BS9','BS10'], featured: true },
    { name: 'Bath',              slug: 'bath',             county: 'Somerset',             postcodePrefixes: ['BA1','BA2'],     featured: true },
    { name: 'Weston-super-Mare', slug: 'weston-super-mare', county: 'Somerset',            postcodePrefixes: ['BS22','BS23','BS24'], featured: false },
    { name: 'Clevedon',          slug: 'clevedon',         county: 'North Somerset',       postcodePrefixes: ['BS21'], featured: false },
    { name: 'Keynsham',          slug: 'keynsham',         county: 'Bath and NE Somerset', postcodePrefixes: ['BS31'], featured: false },
  ],

  // ── HOURS ───────────────────────────────────────
  hours: [
    { days: ['Monday','Tuesday','Wednesday','Thursday','Friday'], opens: '07:00', closes: '19:00' },
    { days: ['Saturday'],                                         opens: '08:00', closes: '17:00' },
    { days: ['Sunday'],                                           opens: '09:00', closes: '14:00' },
  ],

  // ── SOCIAL ──────────────────────────────────────
  social: {
    facebook:  'https://facebook.com/painlessremovals',
    instagram: 'https://instagram.com/painlessremovals',
    google:    'https://g.page/painless-removals',
  },

  // ── TRACKING ────────────────────────────────────
  tracking: { gtmId: 'GTM-XXXXXXX' },

  // ── FORMS ───────────────────────────────────────
  forms: {
    notificationEmail: 'jay@painlessremovals.co.uk',
    turnstileSiteKey:  '0x4AAAAAAA...',
    quotePath:         '/quote/',
    thankYouPath:      '/thank-you/',
    responseSla:       RESPONSE_SLA,
    quotePromiseSeconds: 47,
    vatInclusive:      true,
    successMessage:    `Thank you! We'll get back to you ${RESPONSE_SLA}.`,
    errorMessage:      `Something went wrong. Please call us on ${PHONE_DISPLAY}.`,
    consentText:       'I agree to the privacy policy and consent to being contacted about my move.',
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
