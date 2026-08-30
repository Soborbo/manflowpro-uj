/**
 * Attribution persistence: first touch + last touch.
 *
 * The two touches use DIFFERENT storage, on purpose.
 *
 * FIRST TOUCH → localStorage, 90 days. This site's conversion happens in an
 * external booking system: the visitor leaves for Notino and may come back to
 * confirm, compare or book days later. A sessionStorage gclid is gone by then,
 * and gclid is exactly what Google Ads needs to attribute the booking. 90 days
 * matches the Ads click-to-conversion window; older records are dropped on
 * read rather than kept forever.
 *
 * LAST TOUCH → sessionStorage. "Which campaign brought them THIS visit" is a
 * per-visit fact by definition, and persisting it would make the last touch
 * outlive the visit it describes.
 *
 * Both degrade to the current URL's params if storage is blocked.
 */

interface Attribution {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  utm_term: string;
  utm_id: string;
  utm_source_platform: string;
  utm_creative_format: string;
  utm_marketing_tactic: string;
  gclid: string;
  gbraid: string;
  wbraid: string;
  fbclid: string;
  msclkid: string;
  referrer: string;
  landing_page: string;
  timestamp: string;
}

const FIRST_TOUCH_KEY = 'ft_attribution';
const LAST_TOUCH_KEY = 'lt_attribution';

// AI-assistant referrers — a visit from one of these with no UTM gets a
// synthetic utm_source/utm_medium so LLM traffic is visible end-to-end
// (GA4 channel, CRM attribution, Sheets) instead of drowning in "referral".
const LLM_REFERRERS: Array<[RegExp, string]> = [
  [/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/, 'chatgpt'],
  [/(^|\.)gemini\.google\.com$|(^|\.)bard\.google\.com$/, 'gemini'],
  [/(^|\.)claude\.ai$/, 'claude'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)copilot\.microsoft\.com$/, 'copilot'],
  [/(^|\.)poe\.com$/, 'poe'],
  [/(^|\.)you\.com$/, 'you'],
  [/(^|\.)meta\.ai$/, 'meta-ai'],
  [/(^|\.)chat\.mistral\.ai$/, 'mistral'],
  [/(^|\.)grok\.com$|(^|\.)x\.ai$/, 'grok'],
];

function classifyLlmReferrer(referrer: string): string {
  try {
    const host = new URL(referrer).hostname;
    for (const [re, name] of LLM_REFERRERS) {
      if (re.test(host)) return name;
    }
  } catch { /* not a URL */ }
  return '';
}

function captureAttribution(): Attribution {
  const params = new URLSearchParams(window.location.search);
  const referrer = document.referrer || '';
  const llm = params.get('utm_source') ? '' : classifyLlmReferrer(referrer);
  return {
    utm_source: params.get('utm_source') || llm || '',
    utm_medium: params.get('utm_medium') || (llm ? 'llm' : ''),
    utm_campaign: params.get('utm_campaign') || '',
    utm_content: params.get('utm_content') || '',
    utm_term: params.get('utm_term') || '',
    utm_id: params.get('utm_id') || '',
    utm_source_platform: params.get('utm_source_platform') || '',
    utm_creative_format: params.get('utm_creative_format') || '',
    utm_marketing_tactic: params.get('utm_marketing_tactic') || '',
    gclid: params.get('gclid') || '',
    gbraid: params.get('gbraid') || '',
    wbraid: params.get('wbraid') || '',
    fbclid: params.get('fbclid') || '',
    msclkid: params.get('msclkid') || '',
    referrer,
    landing_page: window.location.pathname,
    timestamp: new Date().toISOString(),
  };
}

// Every storage access is wrapped: Safari private mode and "block all cookies"
// throw on setItem, and this runs first in the init chain — an uncaught throw
// here would take scroll depth, web vitals and the rest of the page's scripts
// down with it.
/** 90 days, the Google Ads click-to-conversion window. */
const FIRST_TOUCH_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function readStore(key: string, persistent = false): string | null {
  try {
    if (!persistent) return sessionStorage.getItem(key);

    const raw = localStorage.getItem(key);
    if (!raw) return null;
    // Envelope: { exp, v }. An older, un-enveloped value is treated as valid
    // rather than thrown away, so upgrading does not wipe live attribution.
    try {
      const parsed = JSON.parse(raw) as { exp?: number; v?: string };
      if (parsed && typeof parsed.exp === 'number' && typeof parsed.v === 'string') {
        if (Date.now() > parsed.exp) {
          localStorage.removeItem(key);
          return null;
        }
        return parsed.v;
      }
    } catch {
      /* not an envelope — fall through and return it as-is */
    }
    return raw;
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string, persistent = false): void {
  try {
    if (persistent) {
      localStorage.setItem(key, JSON.stringify({ exp: Date.now() + FIRST_TOUCH_TTL_MS, v: value }));
      return;
    }
    sessionStorage.setItem(key, value);
  } catch {
    /* storage blocked — attribution degrades to the current URL's params */
  }
}

/**
 * Capture landing-page attribution. MUST run on every page view, as early as
 * possible: an ad click lands on a marketing page, and by the time the visitor
 * reaches the form the URL is clean, so a submit-time read of
 * `location.search` finds nothing.
 */
export function initAttribution(): void {
  if (typeof window === 'undefined') return;

  const current = captureAttribution();

  // First touch — only set if not already present. Persistent: see the note at
  // the top of this file about the visitor leaving for the booking system.
  if (!readStore(FIRST_TOUCH_KEY, true)) {
    writeStore(FIRST_TOUCH_KEY, JSON.stringify(current), true);
  }

  // Last touch — always update if UTM params or a click ID are present
  if (current.utm_source || current.gclid || current.fbclid || current.wbraid || current.gbraid || current.msclkid) {
    writeStore(LAST_TOUCH_KEY, JSON.stringify(current));
  }
}

function readTouch(key: string, persistent = false): Attribution | null {
  const data = readStore(key, persistent);
  if (!data) return null;
  try {
    return JSON.parse(data) as Attribution;
  } catch {
    return null;
  }
}

export function getFirstTouch(): Attribution | null {
  return readTouch(FIRST_TOUCH_KEY, true);
}

export function getLastTouch(): Attribution | null {
  return readTouch(LAST_TOUCH_KEY);
}
