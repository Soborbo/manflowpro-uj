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

export function initAttribution(): void {
  if (typeof window === 'undefined') return;

  const current = captureAttribution();

  // First touch — only set if not already present
  if (!sessionStorage.getItem(FIRST_TOUCH_KEY)) {
    sessionStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(current));
  }

  // Last touch — always update if UTM params or a click ID are present
  if (current.utm_source || current.gclid || current.fbclid || current.wbraid || current.gbraid || current.msclkid) {
    sessionStorage.setItem(LAST_TOUCH_KEY, JSON.stringify(current));
  }
}

export function getFirstTouch(): Attribution | null {
  try {
    const data = sessionStorage.getItem(FIRST_TOUCH_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

export function getLastTouch(): Attribution | null {
  try {
    const data = sessionStorage.getItem(LAST_TOUCH_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}
