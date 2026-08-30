import { describe, it, expect, beforeEach } from 'vitest';
import {
  pushLeadConversion,
  pushContactConversion,
  trackCalculatorStart,
  trackCalculatorStep,
  trackCalculatorOption,
  trackAttributionSelected,
  trackAttributionSkipped,
  trackBookingClick,
  trackNewsletterSignup,
} from '../src/lib/tracking/events';
import { hasAnalyticsConsent, hasMarketingConsent, getConsentState, isConsentKnown } from '../src/lib/tracking/consent';
import { CODE_SHADOW_CONFLICTS, getErrorCodeDef, UNKNOWN_CODE_DEF, ALL_CODES } from '../src/lib/errors/codes';

// events.ts only touches `window` at call time, so a per-test stub is enough —
// no jsdom. `getCkyConsent` is CookieYes' real browser API and `advertisement`
// is its real name for the marketing category.
type TestWindow = {
  dataLayer: Record<string, unknown>[];
  getCkyConsent?: () => { categories: Record<string, unknown>; isUserActionCompleted: boolean };
  CookieYes?: { getConsent?: () => Record<string, unknown> };
};

function setWindow(win: Partial<TestWindow>): Record<string, unknown>[] {
  const layer: Record<string, unknown>[] = [];
  (globalThis as unknown as { window: TestWindow }).window = { dataLayer: layer, ...win } as TestWindow;
  return layer;
}

/** CookieYes present and answering, via its documented global. */
function setup(marketing = true, analytics = true): Record<string, unknown>[] {
  return setWindow({
    getCkyConsent: () => ({
      categories: { necessary: true, functional: true, analytics, advertisement: marketing },
      isUserActionCompleted: true,
    }),
  });
}

beforeEach(() => setup());

describe('consent gate', () => {
  it('reads CookieYes\' real getCkyConsent() API, mapping `advertisement` to marketing', () => {
    setup(true, false);
    expect(hasMarketingConsent()).toBe(true);
    expect(hasAnalyticsConsent()).toBe(false);
    expect(isConsentKnown()).toBe(true);
  });

  it('denies when the CMP answers with the category denied', () => {
    setup(false, false);
    expect(hasMarketingConsent()).toBe(false);
    expect(hasAnalyticsConsent()).toBe(false);
  });

  // The regression that swallowed every conversion: the old code called a
  // getConsent() that does not exist, got {}, and denied forever.
  it('GRANTS when no CMP answers at all — a missing/renamed vendor API must never deny forever', () => {
    setWindow({});
    expect(isConsentKnown()).toBe(false);
    expect(hasMarketingConsent()).toBe(true);
    expect(hasAnalyticsConsent()).toBe(true);
  });

  it('GRANTS when the CMP global exists but returns an empty category map', () => {
    setWindow({ getCkyConsent: () => ({ categories: {}, isUserActionCompleted: false }) });
    expect(isConsentKnown()).toBe(false);
    expect(hasMarketingConsent()).toBe(true);
  });

  it('falls back to the legacy window.CookieYes.getConsent() shape', () => {
    setWindow({ CookieYes: { getConsent: () => ({ analytics: true, marketing: false }) } });
    expect(isConsentKnown()).toBe(true);
    expect(hasAnalyticsConsent()).toBe(true);
    expect(hasMarketingConsent()).toBe(false);
  });

  it('accepts the cookie-style "yes"/"no" values the CMP writes', () => {
    setWindow({ CookieYes: { getConsent: () => ({ necessary: 'yes', analytics: 'no', advertisement: 'yes' }) } });
    expect(hasAnalyticsConsent()).toBe(false);
    expect(hasMarketingConsent()).toBe(true);
  });

  it('always reports `necessary` as granted', () => {
    setup(false, false);
    expect(getConsentState().necessary).toBe(true);
  });

  it('does not throw when the CMP global itself throws', () => {
    setWindow({ getCkyConsent: () => { throw new Error('cmp exploded'); } });
    expect(() => hasMarketingConsent()).not.toThrow();
    expect(hasMarketingConsent()).toBe(true);
  });
});

describe('pushLeadConversion', () => {
  it('omits value AND currency entirely when there is no positive value (CLAUDE.md invariant 3)', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'contact' });
    expect(layer).toHaveLength(1);
    expect(layer[0]).toEqual({
      event: 'quote_calculator_submitted',
      event_id: 'e1',
      form_id: 'contact',
      marketing_consent: true,
    });
    expect('value' in layer[0]).toBe(false);
    expect('currency' in layer[0]).toBe(false);
  });

  it('NEVER pushes value:0 even when a zero value is passed', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'contact', value: 0, currency: 'GBP' });
    expect('value' in layer[0]).toBe(false);
    expect('currency' in layer[0]).toBe(false);
  });

  it('includes value + the caller-provided currency when value > 0 (never hardcoded GBP)', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'contact', value: 250, currency: 'HUF' });
    expect(layer[0]).toMatchObject({ value: 250, currency: 'HUF' });
  });

  it('drops value when a positive amount has no currency (currency is mandatory with value)', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'contact', value: 250 });
    expect('value' in layer[0]).toBe(false);
  });

  it('carries calculator_name when the calculator funnel supplies one', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'quote', calculatorName: 'removals' });
    expect(layer[0]).toMatchObject({ calculator_name: 'removals' });
  });

  it('NEVER puts PII (hashed or raw) on the dataLayer (CLAUDE.md invariant 4)', () => {
    const layer = setup();
    pushLeadConversion({ eventId: 'e1', formId: 'contact', value: 250, currency: 'GBP' });
    const json = JSON.stringify(layer[0]);
    expect(json).not.toContain('user_data');
    expect(json).not.toContain('sha256');
  });

  it('still fires for an analytics-consented visitor who denied ads, flagged for GTM', () => {
    const layer = setup(false, true);
    pushLeadConversion({ eventId: 'e1', formId: 'contact' });
    // The lead is real and GA4 must count it; only the AD tag is gated, and
    // that decision belongs to GTM/Consent Mode, not to this push.
    expect(layer).toHaveLength(1);
    expect(layer[0]).toMatchObject({ marketing_consent: false });
  });

  it('pushes nothing without analytics consent', () => {
    const layer = setup(false, false);
    pushLeadConversion({ eventId: 'e1', formId: 'contact' });
    expect(layer).toHaveLength(0);
  });
});

describe('pushContactConversion', () => {
  it('pushes metadata only — no user_data / sha256', () => {
    const layer = setup();
    pushContactConversion({ eventId: 'e2', formId: 'contact' });
    expect(layer[0]).toEqual({
      event: 'contact_form_submitted',
      event_id: 'e2',
      form_id: 'contact',
      marketing_consent: true,
    });
  });

  it('still fires for an analytics-consented visitor who denied ads, flagged for GTM', () => {
    const layer = setup(false, true);
    pushContactConversion({ eventId: 'e2', formId: 'contact' });
    expect(layer).toHaveLength(1);
    expect(layer[0]).toMatchObject({ marketing_consent: false });
  });

  it('pushes nothing without analytics consent', () => {
    const layer = setup(false, false);
    pushContactConversion({ eventId: 'e2', formId: 'contact' });
    expect(layer).toHaveLength(0);
  });

  it('still fires when the CMP is absent — a consented lead must reach Google Ads', () => {
    const layer = setWindow({});
    pushContactConversion({ eventId: 'e3', formId: 'contact' });
    expect(layer).toHaveLength(1);
  });
});

describe('canonical event names', () => {
  it('uses the fleet-canonical calculator names and the shared calculator_name key', () => {
    const layer = setup();
    trackCalculatorStart('removals');
    trackCalculatorStep('removals', 'size', 1);
    trackCalculatorOption('removals', 'size', '3-bed');
    expect(layer.map(e => e.event)).toEqual([
      'quote_calculator_opened',
      'quote_calculator_step_completed',
      'quote_calculator_option_selected',
    ]);
    expect(layer.every(e => e.calculator_name === 'removals')).toBe(true);
  });

  it('emits attribution_selected / attribution_skipped', () => {
    const layer = setup();
    trackAttributionSelected('google');
    trackAttributionSkipped();
    expect(layer).toEqual([
      { event: 'attribution_selected', attribution_source: 'google' },
      { event: 'attribution_skipped' },
    ]);
  });

  it('gates analytics events on analytics consent, not marketing consent', () => {
    const layer = setup(true, false);
    trackCalculatorStart('removals');
    trackAttributionSkipped();
    expect(layer).toHaveLength(0);
  });
});

/**
 * booking_click is THE conversion on this site: booking happens on Notino, so
 * there is no thank-you page and the outbound click is all there is. That makes
 * these guards load-bearing rather than nice-to-have.
 */
describe('booking_click', () => {
  it('emits the event with the CTA location and no value', () => {
    const layer = setup();
    trackBookingClick({ url: 'https://www.notino.hu/salon?utm=x', location: 'hero:intim' });

    expect(layer).toHaveLength(1);
    const event = layer[0];
    expect(event.event).toBe('booking_click');
    expect(event.cta_location).toBe('hero:intim');
    // Query string stripped: it can carry personal data on a booking deep link.
    expect(event.click_url).toBe('https://www.notino.hu/salon');
    // CLAUDE.md invariant 3 — a click is intent, not a confirmed booking, so
    // there is no value to report and none may be invented.
    expect(event).not.toHaveProperty('value');
    expect(event).not.toHaveProperty('currency');
  });

  it('records marketing consent on the payload without gating the event on it', () => {
    const layer = setup(false, true);
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'consent-check' });
    expect(layer).toHaveLength(1);
    expect(layer[0].marketing_consent).toBe(false);
  });

  it('is gated on analytics consent', () => {
    const layer = setup(true, false);
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'gated' });
    expect(layer).toHaveLength(0);
  });

  it('dedupes per CTA location, not per URL', () => {
    const layer = setup();
    // Every CTA on the site shares one destination, so a URL-keyed dedup would
    // silently drop every button after the first one clicked.
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'dedupe:a' });
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'dedupe:a' });
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'dedupe:b' });

    expect(layer.map(e => e.cta_location)).toEqual(['dedupe:a', 'dedupe:b']);
  });

  it('carries no PII, hashed or otherwise', () => {
    const layer = setup();
    trackBookingClick({ url: 'https://www.notino.hu/', location: 'pii-check' });
    const keys = Object.keys(layer[0]);
    for (const banned of ['email', 'phone', 'name', 'address', 'em', 'ph', 'user_data']) {
      expect(keys).not.toContain(banned);
    }
  });
});

describe('newsletter_signup', () => {
  it('emits the secondary conversion with the server event id', () => {
    const layer = setup();
    trackNewsletterSignup({ eventId: 'abc-123', location: 'footer' });
    expect(layer).toEqual([
      { event: 'newsletter_signup', event_id: 'abc-123', cta_location: 'footer', marketing_consent: true },
    ]);
  });

  it('is gated on analytics consent', () => {
    const layer = setup(true, false);
    trackNewsletterSignup({ eventId: 'abc-123' });
    expect(layer).toHaveLength(0);
  });
});

describe('error code catalogue', () => {
  it('has no PROJECT_CODES key shadowing a global code', () => {
    expect(CODE_SHADOW_CONFLICTS).toEqual([]);
  });

  it('resolves a known code and falls back for an unknown one', () => {
    expect(getErrorCodeDef('CRM-WEBHOOK-001').severity).toBe('ERROR');
    expect(getErrorCodeDef('NOT-A-REAL-CODE-999')).toBe(UNKNOWN_CODE_DEF);
  });

  it('carries every code the client tracker can emit', () => {
    for (const code of ['IMG-LOAD-001', 'NET-RESOURCE-001', 'NET-OFFLINE-001', 'JS-UNHANDLED-001', 'JS-PROMISE-001', 'SEO-PERF-001', 'SEO-PERF-002', 'SEO-PERF-003', 'SEO-PERF-004']) {
      expect(ALL_CODES[code], code).toBeDefined();
    }
  });
});
