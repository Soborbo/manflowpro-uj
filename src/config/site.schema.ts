import { z } from 'astro/zod';

// ── REUSABLE VALIDATORS ─────────────────────────
const hexColor = z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, 'Invalid hex color');
const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:mm format');
const phoneE164 = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use E.164 format: +44...');

const dayEnum = z.enum([
  'Monday', 'Tuesday', 'Wednesday', 'Thursday',
  'Friday', 'Saturday', 'Sunday',
]);

// ── SCHEMA ──────────────────────────────────────

export const siteConfigSchema = z.object({

  // ── IDENTITY ────────────────────────────────────
  name:         z.string(),
  legalName:    z.string(),
  tagline:      z.string(),
  description:  z.string(),
  url:          z.string().url(),
  locale:       z.string().default('en-GB'),
  currency:     z.string().default('GBP'),
  foundedYear:  z.number().int(),
  schemaType:       z.string().default('LocalBusiness'),
  googleMapsCid:    z.string().url().optional(),
  priceRange:       z.string().default('££'),
  paymentAccepted:  z.string().default('Cash, Credit Card, Bank Transfer'),

  // ── PEOPLE ──────────────────────────────────────
  people: z.array(z.object({
    name:     z.string(),
    slug:     z.string(),
    role:     z.string(),
    jobTitle: z.string().optional(),
    image:    z.string().optional(),
    bio:      z.string().optional(),
    featured: z.boolean().default(false),
    sameAs:   z.array(z.string().url()).default([]),
    // Certifications/awards → Person.hasCredential in JSON-LD (E-E-A-T).
    credentials: z.array(z.string()).default([]),
  })).min(1),

  // ── CONTACT ─────────────────────────────────────
  contact: z.object({
    phone:        phoneE164,
    phoneDisplay: z.string(),
    email:        z.string().email(),
    whatsapp:     z.string().optional(),
    bookingUrl:   z.string().url().optional(),
  }),

  // ── ADDRESS ─────────────────────────────────────
  address: z.object({
    street:   z.string(),
    city:     z.string(),
    region:   z.string(),
    postcode: z.string(),
    country:  z.string().default('GB'),
    geo: z.object({
      lat: z.number(),
      lng: z.number(),
    }).optional(),
  }),

  // ── SERVICE AREA ────────────────────────────────
  serviceArea: z.object({
    radius: z.number(),
    unit:   z.enum(['mi', 'km']).default('mi'),
  }).optional(),

  /**
   * "How to find us" — rendered on the contact page. Two jobs at once:
   * a real visitor gets parking/transport/landmark detail, and the page gains
   * the proximity language (roads, stops, landmarks, neighbouring districts)
   * that local search actually reads. Write it like directions you would give
   * on the phone, not like an address repeated.
   */
  gettingHere: z.array(z.object({
    title: z.string(),
    body:  z.string(),
  })).default([]),

  // ── LEGAL ───────────────────────────────────────
  legal: z.object({
    companyNumber:     z.string().optional(),
    vatNumber:         z.string().optional(),
    icoNumber:         z.string().optional(),
    insuranceProvider: z.string().optional(),
    // Must match an existing route — src/pages/privacy.astro serves /privacy/.
    privacyPolicyPath: z.string().default('/privacy/'),
    termsPath:         z.string().optional(),
    cookiePolicyPath:  z.string().optional(),
  }),

  // ── BRAND ───────────────────────────────────────
  brand: z.object({
    primary:    hexColor,
    secondary:  hexColor,
    accent:     hexColor,
    dark:       hexColor.default('#1F2937'),
    light:      hexColor.default('#F9FAFB'),
    surface:    hexColor.optional(),
  }),

  // ── FONTS ───────────────────────────────────────
  fonts: z.object({
    heading: z.string().default('Inter'),
    body:    z.string().default('Inter'),
  }),

  // ── ASSETS ──────────────────────────────────────
  assets: z.object({
    logo:      z.string(),
    logoDark:  z.string().optional(),
    favicon:   z.string().optional(),
    // Raster fallback (≥48px, ideally 96x96) — SERP favicons are far more
    // reliable from a PNG than from the SVG alone.
    faviconPng: z.string().optional(),
    ogImage:   z.string(),
    ogWidth:   z.number().default(1200),
    ogHeight:  z.number().default(630),
    heroImage: z.string().optional(),
  }),

  // ── SEO ─────────────────────────────────────────
  seo: z.object({
    // Homepage <title> WITHOUT the template suffix. Falls back to tagline —
    // but a tagline that names the brand doubles it once the template appends
    // the brand again, so give the homepage its own ~55-char title.
    homeTitle:          z.string().optional(),
    titleTemplate:      z.string().default('%s | Company Name'),
    defaultRobots:      z.string().default('index,follow'),
    twitterCard:        z.enum(['summary', 'summary_large_image']).default('summary_large_image'),
    canonicalBase:      z.string().url().optional(),
  }),

  // ── TRUST ───────────────────────────────────────
  trust: z.array(z.object({
    name:  z.string(),
    image: z.string().optional(),
    url:   z.string().url().optional(),
  })).default([]),

  // ── REVIEWS ─────────────────────────────────────
  reviews: z.array(z.object({
    platform: z.enum(['Google', 'Trustpilot', 'Facebook', 'Yell', 'Checkatrade', 'Bark']),
    rating:   z.number().min(1).max(5),
    count:    z.number().int().nonnegative(),
    url:      z.string().url(),
    primary:  z.boolean().default(false),
  })).min(1),

  // ── TESTIMONIALS ────────────────────────────────
  testimonials: z.array(z.object({
    quote:    z.string(),
    author:   z.string(),
    location: z.string().optional(),
    service:  z.string().optional(),
    area:     z.string().optional(),
  })).optional(),

  // ── USPs ────────────────────────────────────────
  usps: z.array(z.object({
    icon: z.string(),
    text: z.string(),
  })).min(3).max(8),

  // ── CTAs ────────────────────────────────────────
  cta: z.object({
    primary:          z.string(),
    secondary:        z.string(),
    calculator:       z.string().optional(),
    callbackButton:   z.string(),
    mobileCall:       z.string(),
    mobileCalculator: z.string().optional(),
    riskReversal:     z.string(),
    // Above-fold price anchor rendered in the hero, e.g.
    // "Moves from £350 — fixed-price quote in about a minute."
    priceAnchor:      z.string().optional(),
  }),

  // ── SERVICES ────────────────────────────────────
  services: z.array(z.object({
    name:             z.string(),
    slug:             z.string(),
    shortDescription: z.string(),
    serviceType:      z.string().optional(),
    icon:             z.string().optional(),
    featured:         z.boolean().default(false),
  })).min(1),

  // ── AREAS ───────────────────────────────────────
  areas: z.array(z.object({
    name:             z.string(),
    slug:             z.string(),
    county:           z.string().optional(),
    postcodePrefixes: z.array(z.string()).optional(),
    featured:         z.boolean().default(false),
  })).min(1),

  // ── HOURS ───────────────────────────────────────
  hours: z.array(z.object({
    days:   z.array(dayEnum),
    opens:  timeHHMM,
    closes: timeHHMM,
  })).min(1),

  // ── SOCIAL ──────────────────────────────────────
  social: z.object({
    facebook:  z.string().url().optional(),
    instagram: z.string().url().optional(),
    linkedin:  z.string().url().optional(),
    youtube:   z.string().url().optional(),
    tiktok:    z.string().url().optional(),
    google:    z.string().url().optional(),
  }),

  // ── TRACKING ────────────────────────────────────
  tracking: z.object({
    gtmId:       z.string().optional(),
    cookieYesId: z.string().optional(),
  }),

  // ── FORMS ──────────────────────────────────────
  forms: z.object({
    notificationEmail:  z.string().email(),
    // The Sheets backup target is GOOGLE_SHEET_ID (env secret), never config —
    // a config field here was dead surface that silently no-opped when filled.
    turnstileSiteKey:   z.string().optional(),
    quotePath:          z.string().default('/quote/'),
    thankYouPath:       z.string().default('/thank-you/'),
    // The single source for every response-time promise on the site.
    // UI, FAQ and email copy interpolate it as {sla} — never hardcode a duration.
    responseSla:        z.string().default('within 2 working hours'),
    // How long the quote funnel takes, in seconds — a SPECIFIC number ("47
    // seconds") converts better than "about a minute". Rendered wherever the
    // funnel is promised (quote page chip, homepage teaser); omit to hide.
    quotePromiseSeconds: z.number().int().positive().max(600).optional(),
    // B2C sites quote VAT-inclusive; flip to false only for B2B pricing.
    vatInclusive:       z.boolean().default(true),
    successMessage:     z.string().default('Thank you! We\'ll be in touch shortly.'),
    errorMessage:       z.string().default('Something went wrong. Please call us directly.'),
    consentText:        z.string().default('I agree to the privacy policy and consent to being contacted about my enquiry.'),
  }),

  // ── SECURITY ────────────────────────────────────
  // Proportional: nothing here may cost a lead or a measurement hit.
  // CSP is report-only and off unless a site opts in.
  security: z.object({
    hsts:          z.boolean().default(true),
    cspReportOnly: z.boolean().default(false),
    cspReportUri:  z.string().optional(),
  }).default({ hsts: true, cspReportOnly: false }),

});

// ── TYPE EXPORT ──────────────────────────────────
export type SiteConfig = z.infer<typeof siteConfigSchema>;
// Input shape: what site.config.ts writes — fields with defaults are optional.
export type SiteConfigInput = z.input<typeof siteConfigSchema>;

// ── PLACEHOLDER DETECTION ────────────────────────

/** Values shipped in siteConfig.example.ts that must never reach a real page. */
const PLACEHOLDER_VALUES = new Set([
  '1aBcDeFgHiJkLmNoPqRsTuVwXyZ',
]);

/**
 * Shapes a placeholder takes: an XXXX run (GTM-XXXXXXX, G-XXXXXXXXXX),
 * a truncating ellipsis (0x4AAAAAAA...), or a REPLACE_/TODO_ prefix.
 * Deliberately narrow — a false positive silently disables tracking.
 */
const PLACEHOLDER_PATTERN = /XXXX|\.\.\.|^(?:REPLACE|CHANGEME|TODO|YOUR)[_-]/i;

/**
 * True when a config value is a real, usable credential or id.
 * Gate GTM, Turnstile and Sheets rendering on this so a freshly cloned
 * template does not load a tag manager for GTM-XXXXXXX or paint a
 * Turnstile widget that can never solve.
 */
export function isConfigured(value?: string): boolean {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  if (PLACEHOLDER_VALUES.has(trimmed)) return false;
  return !PLACEHOLDER_PATTERN.test(trimmed);
}
