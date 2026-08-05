/**
 * Session/attribution persistence
 * First touch + last touch UTM tracking via sessionStorage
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
function readStore(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string): void {
  try {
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

  // First touch — only set if not already present
  if (!readStore(FIRST_TOUCH_KEY)) {
    writeStore(FIRST_TOUCH_KEY, JSON.stringify(current));
  }

  // Last touch — always update if UTM params or a click ID are present
  if (current.utm_source || current.gclid || current.fbclid || current.wbraid || current.gbraid || current.msclkid) {
    writeStore(LAST_TOUCH_KEY, JSON.stringify(current));
  }
}

function readTouch(key: string): Attribution | null {
  const data = readStore(key);
  if (!data) return null;
  try {
    return JSON.parse(data) as Attribution;
  } catch {
    return null;
  }
}

export function getFirstTouch(): Attribution | null {
  return readTouch(FIRST_TOUCH_KEY);
}

export function getLastTouch(): Attribution | null {
  return readTouch(LAST_TOUCH_KEY);
}
