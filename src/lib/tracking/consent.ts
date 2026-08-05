/**
 * CMP consent state for gated dataLayer events.
 *
 * The signal is read through three layers, in order:
 *   1. `getCkyConsent()` — CookieYes' documented browser global.
 *   2. The `cookieyes-consent` cookie it writes — survives an API rename.
 *   3. `window.CookieYes.getConsent()` — the legacy shape.
 *
 * When NO layer answers, consent is UNKNOWN and every category reads as
 * granted. That one rule covers the three cases that must never cost a
 * conversion: no CMP configured (the CookieYes script is rendered only when
 * `tracking.cookieYesId` is set, so no signal can exist), the CMP blocked by
 * an extension, and the vendor renaming its API again. Tag firing is still
 * governed by the Consent Mode defaults set ahead of GTM, and these events
 * carry no PII — failing open here is free, failing closed silently swallows
 * every conversion.
 */

interface CkyConsent {
  categories?: Record<string, unknown>;
  isUserActionCompleted?: boolean;
}

declare global {
  interface Window {
    /** CookieYes' documented global — present once its script has run. */
    getCkyConsent?: () => CkyConsent | undefined;
    /** Pre-2023 shape, kept as a last-resort fallback. */
    CookieYes?: {
      getConsent?: () => Record<string, unknown>;
    };
  }
}

export type ConsentCategory = 'analytics' | 'marketing' | 'functional' | 'necessary';

export type ConsentState = Record<ConsentCategory, boolean>;

const CATEGORIES: ConsentCategory[] = ['analytics', 'marketing', 'functional', 'necessary'];

// CookieYes names the ad category `advertisement`; other CMPs use `marketing`
// or `targeting`. Matching on aliases means a CMP swap does not silently
// resolve to "denied" for a category that is actually granted.
const CATEGORY_ALIASES: Record<ConsentCategory, string[]> = {
  analytics:  ['analytics', 'analytical', 'statistics'],
  marketing:  ['advertisement', 'marketing', 'advertising', 'targeting'],
  functional: ['functional', 'preferences'],
  necessary:  ['necessary', 'essential'],
};

const CONSENT_COOKIE = 'cookieyes-consent';

const ALL_GRANTED: ConsentState = {
  analytics: true,
  marketing: true,
  functional: true,
  necessary: true,
};

const CONSENT_EVENT = 'cookieyes_consent_update';

function isGranted(value: unknown): boolean {
  return value === true || value === 'yes' || value === 'true' || value === 1 || value === '1';
}

/**
 * Normalise a raw category map onto the canonical categories. Returns null
 * when the map carries no recognisable category — an empty object is "no
 * signal", NOT "everything denied", which is exactly the distinction the old
 * `getConsent?.() || {}` collapsed.
 */
function normalise(raw: Record<string, unknown> | undefined | null): ConsentState | null {
  if (!raw || typeof raw !== 'object') return null;

  const state = {} as ConsentState;
  let recognised = false;

  for (const category of CATEGORIES) {
    const alias = CATEGORY_ALIASES[category].find((name) => name in raw);
    if (alias) recognised = true;
    state[category] = alias ? isGranted(raw[alias]) : false;
  }

  if (!recognised) return null;
  state.necessary = true;
  return state;
}

function readGlobal(): ConsentState | null {
  try {
    return normalise(window.getCkyConsent?.()?.categories);
  } catch {
    return null;
  }
}

function readCookie(): ConsentState | null {
  if (typeof document === 'undefined') return null;
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${CONSENT_COOKIE}=([^;]*)`));
    if (!match) return null;

    // Value shape: `consentid:abc,consent:yes,necessary:yes,analytics:no,...`
    const raw: Record<string, string> = {};
    for (const pair of decodeURIComponent(match[1]).split(',')) {
      const sep = pair.indexOf(':');
      if (sep > 0) raw[pair.slice(0, sep).trim()] = pair.slice(sep + 1).trim();
    }
    return normalise(raw);
  } catch {
    return null;
  }
}

function readLegacy(): ConsentState | null {
  try {
    return normalise(window.CookieYes?.getConsent?.());
  } catch {
    return null;
  }
}

/** The CMP's answer, or null when no CMP answered at all. */
function readConsent(): ConsentState | null {
  if (typeof window === 'undefined') return null;
  return readGlobal() ?? readCookie() ?? readLegacy();
}

/** Resolved consent — unknown reads as granted (see file header). */
export function getConsentState(): ConsentState {
  return readConsent() ?? ALL_GRANTED;
}

/** True when a CMP is present and has produced a readable answer. */
export function isConsentKnown(): boolean {
  return readConsent() !== null;
}

export function hasConsent(category: ConsentCategory): boolean {
  return getConsentState()[category];
}

export function hasAnalyticsConsent(): boolean {
  return hasConsent('analytics');
}

export function hasMarketingConsent(): boolean {
  return hasConsent('marketing');
}

/** Subscribe to CMP updates. Returns an unsubscribe function. */
export function onConsentChange(callback: (consent: ConsentState) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const handler = () => callback(getConsentState());
  document.addEventListener(CONSENT_EVENT, handler);
  return () => document.removeEventListener(CONSENT_EVENT, handler);
}

/**
 * Resolve once `category` is granted, or false at the timeout. The listener is
 * NOT `{ once: true }`: a CMP fires an update for every banner interaction, so
 * a first update that grants only "functional" must not consume the
 * subscription and blind us to the later grant.
 */
export function waitForConsent(category: ConsentCategory, timeoutMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    if (hasConsent(category)) {
      resolve(true);
      return;
    }
    if (typeof document === 'undefined') {
      resolve(false);
      return;
    }

    const settle = (granted: boolean) => {
      clearTimeout(timer);
      document.removeEventListener(CONSENT_EVENT, handler);
      resolve(granted);
    };
    const handler = () => {
      if (hasConsent(category)) settle(true);
    };
    const timer = setTimeout(() => settle(false), timeoutMs);

    document.addEventListener(CONSENT_EVENT, handler);
  });
}
