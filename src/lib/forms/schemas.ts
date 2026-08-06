import { z } from 'astro/zod';
import { config } from '../../config';
import { t } from '../../i18n/utils';

/**
 * Phone validation is locale-aware off `config.locale` — a UK-only regex
 * rejects every valid number on an hu-HU deployment.
 *
 * Deliberately permissive per the no-new-friction doctrine: pasted formats
 * ("+44 (0)117 496 0000", "0044…", non-breaking spaces, en dashes) are
 * NORMALISED, not rejected. The transform's output is what reaches the CRM and
 * the Sheet, so validation doubles as canonicalisation.
 */
interface PhoneRule {
  normalise: (value: string) => string;
  pattern: RegExp;
}

const SEPARATORS = new RegExp('[\\s().\\-\\u00a0\\u2010-\\u2015\\u2212/]', 'g');

const PHONE_RULES: Record<'gb' | 'hu', PhoneRule> = {
  gb: {
    normalise: (v) =>
      v.replace(SEPARATORS, '')
        .replace(/^00/, '+')
        // "+44 (0)117…" collapses to "+440117…" — drop the trunk prefix.
        .replace(/^\+440+/, '+44'),
    // National significant number is 9 or 10 digits (01xxx landlines and 07xxx mobiles).
    pattern: /^(\+44\d{9,10}|0\d{9,10})$/,
  },
  hu: {
    normalise: (v) =>
      v.replace(SEPARATORS, '')
        .replace(/^00/, '+')
        // Domestic trunk prefix 06 → country code.
        .replace(/^06/, '+36')
        .replace(/^\+360+/, '+36'),
    // 8 digits for Budapest (1 + 7), 9 for mobiles and other areas.
    pattern: /^\+36\d{8,9}$/,
  },
};

const phoneRule = config.locale.toLowerCase().startsWith('hu') ? PHONE_RULES.hu : PHONE_RULES.gb;

export const contactSchema = z.object({
  // `error` (not just the min/regex message) so an absent field says "please
  // enter your name" rather than zod's raw "expected string, received undefined".
  name: z.string({ error: t('form.errors.nameRequired') }).min(2, t('form.errors.nameRequired')).max(100),
  email: z.email({ error: t('form.errors.emailInvalid') }),
  phone: z.string({ error: t('form.errors.phoneInvalid') })
    .transform(phoneRule.normalise)
    .pipe(z.string().regex(phoneRule.pattern, t('form.errors.phoneInvalid'))),
  // CRM requires min 2 chars; a 1-char postcode would fall into the CRM's
  // salvage path which force-drops marketing consent. Drop it instead.
  postcode: z.string().max(10).optional()
    .transform(v => {
      const t = v?.trim();
      return t && t.length >= 2 ? t : undefined;
    }),
  message: z.string().max(2000).optional(),
  consent: z.literal('on', { message: t('form.errors.consentRequired') }),

  // Callback requests (quote-result CTA) run the same pipeline but get their
  // own dedupe scope, admin-email theme and formId — without this a callback
  // sent right after the quote POST would be swallowed as a duplicate.
  // 'exit-callback' is the funnel's exit prompt: name+phone only, no email.
  request_type: z.enum(['regular', 'callback', 'exit-callback']).optional(),

  // Hidden fields
  website: z.string().max(0).optional(), // honeypot
  // Gateway hard limit is 40 chars — anything longer sails through the CRM
  // and is then silently dropped by the gateway.
  event_id: z.string().max(40).optional(),
  // Ad-tracking consent snapshot at submit time (CookieYes `marketing`
  // category), forwarded to the CRM so the initial ad conversion is gated on
  // real consent. String because form fields are strings; absent = not granted.
  marketing_consent: z.enum(['true', 'false']).optional(),
  source_page: z.string().max(200).optional(),
  utm_source: z.string().max(200).optional(),
  utm_medium: z.string().max(200).optional(),
  utm_campaign: z.string().max(200).optional(),
  utm_content: z.string().max(200).optional(),
  utm_term: z.string().max(200).optional(),
  utm_id: z.string().max(200).optional(),
  utm_source_platform: z.string().max(200).optional(),
  utm_creative_format: z.string().max(200).optional(),
  utm_marketing_tactic: z.string().max(200).optional(),
  referrer: z.string().max(500).optional(),
  gclid: z.string().max(200).optional(),
  gbraid: z.string().max(200).optional(),
  wbraid: z.string().max(200).optional(),
  fbclid: z.string().max(200).optional(),
  msclkid: z.string().max(200).optional(),
  fbc: z.string().max(200).optional(),
  fbp: z.string().max(200).optional(),
  session_id: z.string().max(64).optional(),
  heard_about: z.string().max(40).optional(),

  // Turnstile
  'cf-turnstile-response': z.string().optional(),
});

export type ContactFormData = z.infer<typeof contactSchema>;

/**
 * The funnel's exit prompt captures name + phone ONLY — asking a leaving
 * visitor for an email address is exactly the friction that made them leave.
 * Everything else (consent, honeypot, tracking fields, phone rules) is the
 * contact schema unchanged. submit.ts picks this schema when
 * `request_type === 'exit-callback'` and skips the legs that need an email
 * (customer confirmation, CRM — its intake contract requires customer.email).
 */
export const exitCaptureSchema = contactSchema.extend({
  email: z.email().optional(),
});
