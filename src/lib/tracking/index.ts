/**
 * Unified tracking entry point
 * Re-exports consent and events modules
 */

export { hasMarketingConsent, hasAnalyticsConsent, onConsentChange, waitForConsent } from './consent';
export { pushLeadConversion, pushContactConversion, trackCalculatorStart, trackPhoneClick, trackCallbackClick, initFormAbandonTracking, initScrollTracking } from './events';
export { initAttribution, getFirstTouch, getLastTouch } from './persistence';

import { getFirstTouch, getLastTouch } from './persistence';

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

/** Initialize tracking — call on page load */
export function initTracking(): void {
  window.dataLayer = window.dataLayer || [];
}

/** Populate hidden form fields with tracking data */
export function populateHiddenFields(form: HTMLFormElement): void {
  const eventId = generateEventId();
  const setField = (name: string, value: string) => {
    const input = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (input) input.value = value;
  };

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

  // Meta browser cookies — read at submit time; the CRM forwards them to the
  // gateway so the CAPI leg carries fbc/fbp (match quality).
  setField('fbc', readCookie('_fbc'));
  setField('fbp', readCookie('_fbp'));
  setField('session_id', getSessionId());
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

/** Build payload for Google Sheets */
export function buildSheetsPayload(form: HTMLFormElement): Record<string, string> {
  const data = new FormData(form);
  const payload: Record<string, string> = {};

  for (const [key, value] of data.entries()) {
    if (key !== 'website' && key !== 'cf-turnstile-response') {
      payload[key] = String(value);
    }
  }

  payload.timestamp = new Date().toISOString();
  payload.page = window.location.pathname;
  payload.referrer = document.referrer || '';

  return payload;
}

/** Send beacon to tracking endpoint */
export function sendBeacon(endpoint: string, data: Record<string, unknown>): void {
  if (navigator.sendBeacon) {
    navigator.sendBeacon(endpoint, JSON.stringify(data));
  } else {
    fetch(endpoint, {
      method: 'POST',
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
    }).catch(() => {});
  }
}
