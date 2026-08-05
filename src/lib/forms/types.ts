export type Locale = 'en-GB' | 'hu-HU';

export interface FormSubmission {
  leadId: string;
  formId: string;
  sourcePage: string;
  name: string;
  email: string;
  phone: string;
  postcode?: string;
  message?: string;
  consent: boolean;
  /**
   * Marketing/ad-tracking consent (CookieYes `marketing` category), captured
   * from a hidden field the form populates at submit time. Gates whether the
   * CRM lets the initial ad conversion fire (`consent.marketing` → CRM
   * `adAllowed` → gateway). Distinct from `consent` (privacy-policy accept).
   */
  marketingConsent?: boolean;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  // Extended UTM set (GA4 vocabulary) — validated by the schema and carried
  // through to the CRM envelope like the classic five.
  utmId?: string;
  utmSourcePlatform?: string;
  utmCreativeFormat?: string;
  utmMarketingTactic?: string;
  /** Landing-page referrer (first touch), not the form page's referrer. */
  referrer?: string;
  // Ad click IDs — captured on the landing page, persisted, forwarded to the
  // CRM so the gateway can send fbc/fbp + Google click IDs with the CAPI leg.
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  msclkid?: string;
  /** Meta browser cookies (_fbc / _fbp), read at submit time. */
  fbc?: string;
  fbp?: string;
  sessionId?: string;
  /** Post-submit "how did you find us?" answer (attribution interstitial). */
  heardAbout?: string;
  eventId?: string;
  timestamp: string;
  ip?: string;
}
