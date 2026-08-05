import { z } from 'astro/zod';

// UK phone: 0 + 10 digits, or +44 + 10 digits (spaces/dashes stripped before validation)
const ukPhoneRegex = /^(\+44\d{10}|0\d{10})$/;

export const contactSchema = z.object({
  name: z.string().min(2, 'Please enter your name').max(100),
  email: z.string().email('Please enter a valid email'),
  phone: z.string()
    .transform(v => v.replace(/[\s\-()]/g, ''))
    .pipe(z.string().regex(ukPhoneRegex, 'Please enter a valid UK phone number')),
  // CRM requires min 2 chars; a 1-char postcode would fall into the CRM's
  // salvage path which force-drops marketing consent. Drop it instead.
  postcode: z.string().max(10).optional()
    .transform(v => {
      const t = v?.trim();
      return t && t.length >= 2 ? t : undefined;
    }),
  message: z.string().max(2000).optional(),
  consent: z.literal('on', { message: 'Please accept the privacy policy' }),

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
