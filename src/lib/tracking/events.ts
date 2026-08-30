/**
 * DataLayer event helpers — the ONLY place in the app that names a dataLayer
 * event. Every component and feature routes through here so a GTM trigger
 * matches exactly one producer.
 *
 * Event names are the fleet canon:
 *   contact_form_submitted
 *   quote_calculator_opened | _step_completed | _option_selected | _submitted
 *   phone_number_clicked, callback_click
 *   form_abandoned, scroll_depth
 *   attribution_selected, attribution_skipped
 *
 * MANFLOW additions to the fleet vocabulary, both needing a GTM trigger added
 * before they do anything (inert but recorded until then), same as
 * `whatsapp_clicked`:
 *   booking_click      — THE primary conversion on this site.
 *   newsletter_signup  — the secondary one.
 *
 * Consent is evaluated at EMIT time, never at init time — a visitor who
 * accepts the banner mid-session must not have the rest of their session
 * silently dropped because the initialiser ran before they clicked.
 */

import { hasAnalyticsConsent, hasMarketingConsent } from './consent';

function push(event: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(event);
}

// ── CALCULATOR ──

export function trackCalculatorStart(calculatorId: string): void {
  if (!hasAnalyticsConsent()) return;
  push({ event: 'quote_calculator_opened', calculator_name: calculatorId });
}

export function trackCalculatorStep(calculatorId: string, stepId: string, stepIndex: number): void {
  if (!hasAnalyticsConsent()) return;
  push({
    event: 'quote_calculator_step_completed',
    calculator_name: calculatorId,
    step: stepId,
    step_index: stepIndex,
  });
}

export function trackCalculatorOption(calculatorId: string, stepId: string, value: string): void {
  if (!hasAnalyticsConsent()) return;
  push({
    event: 'quote_calculator_option_selected',
    calculator_name: calculatorId,
    step: stepId,
    value,
  });
}

// ── ATTRIBUTION (the "how did you find us" interstitial) ──

export function trackAttributionSelected(source: string): void {
  if (!hasAnalyticsConsent()) return;
  push({ event: 'attribution_selected', attribution_source: source });
}

export function trackAttributionSkipped(): void {
  if (!hasAnalyticsConsent()) return;
  push({ event: 'attribution_skipped' });
}

// ── CONVERSIONS ──
//
// The dataLayer carries EVENT METADATA ONLY — never PII, not even hashed
// (CLAUDE.md invariant 4). Advanced Matching happens on the SERVER leg: the API route
// forwards name/email/phone to the CRM signed webhook, and the CRM hashes and
// dispatches to the gateway using the SAME event_id these events carry, so the
// browser Pixel event and the server CAPI event deduplicate.
//
// `eventId` MUST be the UUID the server returned for this submission. A
// client-minted quote id (`Q-<ts>-<rand>`) is a different value on each leg and
// breaks Pixel/CAPI dedup, double-counting every conversion.
//
// CONSENT: gated on ANALYTICS, not on advertising. A visitor who accepts
// analytics and rejects ads is a real, delivered lead — suppressing the whole
// event would throw the GA4 conversion away with the ad conversion and leave
// the owner reading the gap as broken tracking. The ad leg is decided where it
// belongs: `marketing_consent` rides on the payload and Consent Mode's
// `ad_storage` default (denied, set ahead of GTM in Tracking.astro) governs
// which tags actually fire.

export function pushLeadConversion(data: {
  eventId: string;
  formId: string;
  calculatorName?: string;
  value?: number;
  currency?: string;
}): void {
  if (!hasAnalyticsConsent()) return;
  const event: Record<string, unknown> = {
    event: 'quote_calculator_submitted',
    event_id: data.eventId,
    form_id: data.formId,
    marketing_consent: hasMarketingConsent(),
  };
  if (data.calculatorName) event.calculator_name = data.calculatorName;
  // CLAUDE.md invariant 3: omit `value` entirely when there is none, and `currency` is
  // mandatory whenever `value` is present. NEVER push value:0 — Meta logs it as
  // a real amount and skews ROAS. Currency comes from the caller (site config),
  // never hardcoded, so a non-GBP site is not silently mislabelled.
  if (typeof data.value === 'number' && data.value > 0 && data.currency) {
    event.value = data.value;
    event.currency = data.currency;
  }
  push(event);
}

export function pushContactConversion(data: {
  eventId: string;
  formId: string;
}): void {
  if (!hasAnalyticsConsent()) return;
  push({
    event: 'contact_form_submitted',
    event_id: data.eventId,
    form_id: data.formId,
    marketing_consent: hasMarketingConsent(),
  });
}

// ── CLICKS ──

const clickedIds = new Set<string>();

export function trackPhoneClick(phoneNumber: string): void {
  if (!hasAnalyticsConsent()) return;
  const dedup = `phone-${phoneNumber}`;
  if (clickedIds.has(dedup)) return;
  clickedIds.add(dedup);
  push({ event: 'phone_number_clicked', click_url: `tel:${phoneNumber}` });
}

export function trackCallbackClick(url: string): void {
  if (!hasAnalyticsConsent()) return;
  const dedup = `callback-${url}`;
  if (clickedIds.has(dedup)) return;
  clickedIds.add(dedup);
  push({ event: 'callback_click', click_url: url });
}

/**
 * Global delegated listener: every `tel:` link on the site is measured with
 * NO per-component wiring. This exists because the opt-in variant
 * ([data-tracking-phone] + a component-local listener) shipped with zero
 * call sites — and for a local-service business phone is plausibly half of
 * all conversions. Idempotent; trackPhoneClick's own dedup keeps it at one
 * event per number per page view even where a page also wires its link
 * manually.
 */
let _phoneListening = false;
export function initPhoneClickTracking(): void {
  if (_phoneListening || typeof document === 'undefined') return;
  _phoneListening = true;
  document.addEventListener('click', (event) => {
    const anchor = (event.target as Element | null)?.closest?.('a[href^="tel:"], a[href^="https://wa.me/"]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (href.startsWith('tel:')) {
      const number = decodeURIComponent(href.slice(4));
      if (number) trackPhoneClick(number);
    } else {
      trackWhatsAppClick(href);
    }
  });
}

/**
 * WhatsApp taps are phone-adjacent intent. NOTE: `whatsapp_clicked` is newer
 * than the original Serverside events.json vocabulary — a container that wants
 * to act on it needs a trigger added; until then it is inert but recorded.
 */
export function trackWhatsAppClick(url: string): void {
  if (!hasAnalyticsConsent()) return;
  const dedup = `whatsapp`;
  if (clickedIds.has(dedup)) return;
  clickedIds.add(dedup);
  push({ event: 'whatsapp_clicked', click_url: url.split('?')[0] });
}

// ── BOOKING (the primary conversion on this site) ──
//
// There is no thank-you page to fire a conversion on: booking happens in an
// external system (Notino), so the outbound click is the conversion event
// (brief §6.3). That has two consequences worth stating plainly.
//
// 1. It over-counts. A click is an intent to book, not a booking. Whoever
//    reads these numbers has to know that, and the ad-platform conversion
//    built on it should be valued accordingly. Nobody should be told this
//    counts confirmed appointments, because it does not.
// 2. `cta_location` is the only thing that makes it useful. Every CTA on the
//    site points at the same URL, so without knowing WHICH page and which slot
//    was clicked there is no way to tell what earns bookings. That is why the
//    attribute is mandatory on booking buttons rather than optional.
//
// No `value`/`currency`: there is no confirmed value at click time, and
// inventing one is CLAUDE.md invariant 3.

export function trackBookingClick(data: { url: string; location: string }): void {
  if (!hasAnalyticsConsent()) return;
  // Deduped per location, not per URL — every button shares one destination,
  // so a URL-keyed dedup would silently drop every CTA after the first.
  const dedup = `booking-${data.location}`;
  if (clickedIds.has(dedup)) return;
  clickedIds.add(dedup);
  push({
    event: 'booking_click',
    click_url: data.url.split('?')[0],
    cta_location: data.location,
    page_path: typeof location !== 'undefined' ? location.pathname : '',
    marketing_consent: hasMarketingConsent(),
  });
}

/**
 * Delegated listener for every booking link on the site. Button.astro stamps
 * `data-booking` on any anchor whose href IS the configured booking URL, so
 * this needs no per-component wiring and cannot miss a CTA someone adds later.
 *
 * Listens in the CAPTURE phase: the link opens a new tab, and on a slow device
 * the bubble-phase handler can lose the race with the navigation.
 */
let _bookingListening = false;
export function initBookingClickTracking(): void {
  if (_bookingListening || typeof document === 'undefined') return;
  _bookingListening = true;
  document.addEventListener(
    'click',
    (event) => {
      const anchor = (event.target as Element | null)?.closest?.('a[data-booking]');
      if (!anchor) return;
      trackBookingClick({
        url: anchor.getAttribute('href') || '',
        // Explicit location wins; `data-cta` is the fallback every CTA in the
        // template already carries, so no button is reported as "unknown"
        // merely because nobody added a second attribute to it.
        location:
          anchor.getAttribute('data-cta-location') ||
          anchor.getAttribute('data-cta') ||
          'unknown',
      });
    },
    true,
  );
}

// ── NEWSLETTER (the secondary conversion) ──
//
// The hook exists; the form does not yet live in this repo (see TODO.md). Call
// this from the submit handler once it does.
export function trackNewsletterSignup(data: { eventId: string; location?: string }): void {
  if (!hasAnalyticsConsent()) return;
  push({
    event: 'newsletter_signup',
    event_id: data.eventId,
    ...(data.location && { cta_location: data.location }),
    marketing_consent: hasMarketingConsent(),
  });
}

// ── MEDIA ──

export function trackVideoStart(data: { videoId: string; title: string }): void {
  if (!hasAnalyticsConsent()) return;
  const dedup = `video-${data.videoId}`;
  if (clickedIds.has(dedup)) return;
  clickedIds.add(dedup);
  push({
    event: 'video_start',
    video_provider: 'youtube',
    video_title: data.title,
    video_url: `https://www.youtube.com/watch?v=${data.videoId}`,
  });
}

// ── FORM ABANDONMENT ──

export function initFormAbandonTracking(formEl: HTMLFormElement): () => void {
  let interacted = false;
  let submitted = false;

  const interactHandler = () => { interacted = true; };
  const submitHandler = () => { submitted = true; };

  formEl.addEventListener('input', interactHandler, { once: true });
  formEl.addEventListener('submit', submitHandler);

  let reported = false;

  // Reported on page-hide, NOT `beforeunload`: mobile browsers do not fire
  // beforeunload when a tab is backgrounded or closed, which is how most
  // abandonments actually happen. visibilitychange + pagehide covers both, and
  // the first to fire wins.
  const reportAbandon = () => {
    if (reported || !interacted || submitted) return;
    if (!hasAnalyticsConsent()) return;
    reported = true;

    // Field NAMES only. Values are PII and never leave the page.
    //
    // A radio or a checkbox carries its `value` attribute whether or not it is
    // selected, so `value.length > 0` counts every option in every group as
    // filled — a visitor who answered one question would report a dozen fields.
    // Selection state is what "filled" means for those, and a radio group
    // contributes its name at most once.
    const names = new Set<string>();
    for (const element of Array.from(formEl.elements)) {
      const el = element as { name?: string; type?: string; value?: string; checked?: boolean };
      if (!el.name || el.type === 'hidden') continue;
      const filled = el.type === 'radio' || el.type === 'checkbox'
        ? el.checked === true
        : typeof el.value === 'string' && el.value.length > 0;
      if (filled) names.add(el.name);
    }
    const filledFields = [...names];

    push({
      event: 'form_abandoned',
      form_id: formEl.dataset.formId || 'unknown',
      fields_filled: filledFields,
      fields_count: filledFields.length,
    });
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') reportAbandon();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', reportAbandon);

  return () => {
    formEl.removeEventListener('input', interactHandler);
    formEl.removeEventListener('submit', submitHandler);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', reportAbandon);
  };
}

// ── SCROLL DEPTH ──

export function initScrollTracking(): () => void {
  const thresholds = [25, 50, 75, 100];
  const reached = new Set<number>();

  const handler = () => {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (docHeight <= 0) return;
    const percent = Math.round((window.scrollY / docHeight) * 100);

    for (const t of thresholds) {
      // A threshold is only marked once it has actually been PUSHED, so depths
      // crossed before the banner was accepted still report on the next scroll.
      if (percent >= t && !reached.has(t) && hasAnalyticsConsent()) {
        reached.add(t);
        push({ event: 'scroll_depth', depth: t });
      }
    }
  };

  window.addEventListener('scroll', handler, { passive: true });
  return () => window.removeEventListener('scroll', handler);
}
