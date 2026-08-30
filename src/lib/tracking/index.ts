/**
 * Unified tracking entry point.
 *
 * `initSiteTracking()` is the ONE call a layout makes; everything else here is
 * a helper for a specific component or feature.
 */

export {
  hasMarketingConsent,
  hasAnalyticsConsent,
  hasConsent,
  getConsentState,
  isConsentKnown,
  onConsentChange,
  waitForConsent,
} from './consent';
export type { ConsentCategory, ConsentState } from './consent';
export {
  pushLeadConversion,
  pushContactConversion,
  trackCalculatorStart,
  trackCalculatorStep,
  trackCalculatorOption,
  trackAttributionSelected,
  trackAttributionSkipped,
  trackPhoneClick,
  trackCallbackClick,
  trackBookingClick,
  trackNewsletterSignup,
  initPhoneClickTracking,
  initBookingClickTracking,
  initFormAbandonTracking,
  initScrollTracking,
} from './events';
export { initAttribution, getFirstTouch, getLastTouch } from './persistence';

import { initPhoneClickTracking, initScrollTracking, initBookingClickTracking } from './events';
import { getFirstTouch, getLastTouch, initAttribution } from './persistence';
import { initWebVitals } from '../errors/web-vitals';

declare global {
  interface Window {
    dataLayer: Record<string, unknown>[];
  }
}

/**
 * Generate a unique event ID shared between the browser conversion and the
 * server leg (Meta/gateway dedup key). A UUID — NOT a `${Date.now()}-<rand>`
 * string — so it matches the format the CRM/gateway expect and the skill
 * README documents. Falls back only on ancient runtimes without randomUUID.
 */
export function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

let _started = false;

/**
 * Start the measurement layer. Call ONCE per page load, from the layout.
 *
 * In order:
 *   1. `window.dataLayer` exists before anything can push to it.
 *   2. Landing-page attribution is captured — first touch into localStorage so
 *      a click id survives the visitor leaving for the booking system and
 *      coming back days later, last touch into sessionStorage. This must
 *      happen on the page the ad clicked, not on the form page.
 *   3. Scroll-depth listener (consent checked per event, not here).
 *   4. Booking-link listener — the primary conversion on this site is an
 *      outbound click, so this is not optional decoration.
 *   5. Web Vitals observers, reporting poor CWV through the error pipeline.
 *
 * Nothing here is consent-gated at init: the gate lives at emit time so a
 * visitor who accepts the banner later is still measured. Idempotent — safe
 * across view transitions and double-mounts.
 */
export function initSiteTracking(): void {
  if (typeof window === 'undefined' || _started) return;
  _started = true;

  window.dataLayer = window.dataLayer || [];
  initAttribution();
  initScrollTracking();
  initPhoneClickTracking();
  initBookingClickTracking();
  initWebVitals();
}

function setHiddenField(form: HTMLFormElement, name: string, value: string): void {
  const input = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (input) input.value = value;
}

/** Populate hidden form fields with tracking data. Runs at form init. */
export function populateHiddenFields(form: HTMLFormElement): void {
  const eventId = generateEventId();
  const setField = (name: string, value: string) => setHiddenField(form, name, value);

  setField('event_id', eventId);
  setField('source_page', window.location.pathname);

  // Attribution: prefer the persisted landing-page capture (ads land on a
  // marketing page; by the time the user reaches the form the URL is clean),
  // fall back to the current URL's params.
  const touch = getLastTouch() || getFirstTouch();
  const params = new URLSearchParams(window.location.search);
  const pick = (key: keyof NonNullable<ReturnType<typeof getFirstTouch>>) =>
    (touch && String(touch[key] || '')) || params.get(String(key)) || '';

  setField('utm_source', pick('utm_source'));
  setField('utm_medium', pick('utm_medium'));
  setField('utm_campaign', pick('utm_campaign'));
  setField('utm_content', pick('utm_content'));
  setField('utm_term', pick('utm_term'));
  setField('utm_id', pick('utm_id'));
  setField('utm_source_platform', pick('utm_source_platform'));
  setField('utm_creative_format', pick('utm_creative_format'));
  setField('utm_marketing_tactic', pick('utm_marketing_tactic'));
  setField('gclid', pick('gclid'));
  setField('gbraid', pick('gbraid'));
  setField('wbraid', pick('wbraid'));
  setField('fbclid', pick('fbclid'));
  setField('msclkid', pick('msclkid'));
  setField('referrer', (getFirstTouch()?.referrer) || document.referrer || '');

  // Meta browser cookies — best-effort at init; refreshVolatileFields() takes
  // the authoritative read at submit time (the Pixel may not have written them yet).
  setField('fbc', readCookie('_fbc'));
  setField('fbp', readCookie('_fbp'));
  setField('session_id', getSessionId());
}

/**
 * Re-read the volatile fields right before the FormData snapshot. `_fbc`/`_fbp`
 * do not exist until the Pixel (loaded via GTM, after consent) has written
 * them — which is AFTER populateHiddenFields ran at page load. A visitor who
 * lands from an ad directly on the form page and submits in the same visit
 * would otherwise ship the highest-value first-touch conversion with empty
 * fbc/fbp, degrading CAPI match quality silently. Deliberately does NOT touch
 * event_id (stable across retries) or the attribution fields (landing-page
 * capture is the source of truth). Call it in every submit handler, before
 * `new FormData(form)`.
 */
export function refreshVolatileFields(form: HTMLFormElement): void {
  setHiddenField(form, 'fbc', readCookie('_fbc'));
  setHiddenField(form, 'fbp', readCookie('_fbp'));
  if (!form.querySelector<HTMLInputElement>('[name="session_id"]')?.value) {
    setHiddenField(form, 'session_id', getSessionId());
  }
}

function readCookie(name: string): string {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

/** Stable per-tab session id, shared with the CRM attribution payload. */
export function getSessionId(): string {
  try {
    const k = '_lg_sid';
    let id = sessionStorage.getItem(k);
    if (!id) {
      id = generateEventId();
      sessionStorage.setItem(k, id);
    }
    return id;
  } catch {
    return '';
  }
}
