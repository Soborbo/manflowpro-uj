/**
 * Postcode → settlement autofill (client-side).
 *
 * HU: exact 4-digit lookup against /postcodes.json (lazy-fetched on first
 *     focus — the trapezlemezes.hu pattern; ~60KB, cached by the browser).
 * GB: outward-code lookup via postcodes.io (free, keyless) → post town.
 *
 * Silent-fill rules: only fill a city field that is empty or that we filled
 * ourselves (data-autofilled="true") — never overwrite user input.
 */

type HuMap = Record<string, string>;

let huMapPromise: Promise<HuMap | null> | null = null;

function loadHuMap(): Promise<HuMap | null> {
  if (!huMapPromise) {
    huMapPromise = fetch('/postcodes.json')
      .then(r => (r.ok ? (r.json() as Promise<HuMap>) : null))
      .catch(() => null);
  }
  return huMapPromise;
}

async function lookupHu(postcode: string): Promise<string | null> {
  const zip = postcode.replace(/\D/g, '');
  if (zip.length !== 4) return null;
  const map = await loadHuMap();
  return map?.[zip] ?? null;
}

/**
 * postcodes.io returns ADMINISTRATIVE names, and a good few of them read
 * "Bristol, City of" / "Herefordshire, County of" / "Kingston upon Hull, City
 * of". A form asking for a town wants "Bristol". (There is no `post_town`
 * field in the response — an earlier version preferred one and so always fell
 * through to the raw administrative name.)
 */
function tidyTown(name: string): string {
  return name.replace(/,\s*(?:City|County|Borough|District)\s+of\s*$/i, '').trim();
}

async function lookupGb(postcode: string): Promise<string | null> {
  const cleaned = postcode.trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z]{1,2}\d[A-Z\d]?(\d[A-Z]{2})?$/.test(cleaned)) return null;
  // Full postcode → exact; outward code alone also resolves.
  const path = cleaned.length > 4
    ? `postcodes/${encodeURIComponent(cleaned)}`
    : `outcodes/${encodeURIComponent(cleaned)}`;
  try {
    const res = await fetch(`https://api.postcodes.io/${path}`);
    if (!res.ok) return null;
    const body = (await res.json()) as {
      result?: { admin_district?: string[] | string; parish?: string; region?: string };
    };
    const district = body.result?.admin_district;
    const town = Array.isArray(district) ? district[0] : district;
    return town ? tidyTown(town) : null;
  } catch {
    return null;
  }
}

export async function lookupCity(postcode: string, locale: string): Promise<string | null> {
  return locale.startsWith('hu') ? lookupHu(postcode) : lookupGb(postcode);
}

/**
 * Is this postcode complete enough to look up YET?
 *
 * Firing only on blur means a visitor who types the postcode and goes straight
 * for Continue never sees the town appear — the panel is gone before the
 * request lands. Callers debounce on `input` and use this to avoid a request
 * per keystroke.
 */
export function isLookupReady(postcode: string, locale: string): boolean {
  if (locale.startsWith('hu')) return /^\d{4}$/.test(postcode.trim());
  const cleaned = postcode.trim().toUpperCase().replace(/\s+/g, '');
  // Full postcode only — an outward code alone ("BS1") is a prefix of a longer
  // one the visitor is still typing, so looking it up mid-entry would fill the
  // wrong town and then have to correct itself.
  return /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(cleaned);
}

/**
 * Wire postcode → city autofill on a form. No-ops when the form has no
 * city field. `locale` comes from siteConfig (e.g. 'hu-HU' / 'en-GB').
 */
export function initPostcodeAutofill(form: HTMLFormElement, locale: string): void {
  const postcodeInput = form.querySelector<HTMLInputElement>('[name="postcode"]');
  const cityInput = form.querySelector<HTMLInputElement>('[name="city"]');
  if (!postcodeInput || !cityInput) return;

  // A city the visitor edited is theirs; stop claiming it.
  cityInput.addEventListener('input', () => {
    delete cityInput.dataset.autofilled;
  });

  const fill = async () => {
    const value = postcodeInput.value.trim();
    if (!value) return;
    if (cityInput.value && cityInput.dataset.autofilled !== 'true') return;
    const city = await lookupCity(value, locale);
    if (city) {
      cityInput.value = city;
      cityInput.dataset.autofilled = 'true';
      cityInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  // Fill AS THEY TYPE once the postcode is complete, not just on blur: on a
  // phone the next tap is usually the submit/continue button, and a fill the
  // visitor never saw reads as a broken field.
  let timer: number | undefined;
  postcodeInput.addEventListener('input', () => {
    window.clearTimeout(timer);
    if (!isLookupReady(postcodeInput.value, locale)) return;
    timer = window.setTimeout(fill, 350);
  });
  postcodeInput.addEventListener('blur', fill);
}
