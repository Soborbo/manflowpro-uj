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
    const body = (await res.json()) as { result?: { post_town?: string; admin_district?: string[] | string } };
    const town = body.result?.post_town
      || (Array.isArray(body.result?.admin_district) ? body.result?.admin_district[0] : body.result?.admin_district);
    return town || null;
  } catch {
    return null;
  }
}

export async function lookupCity(postcode: string, locale: string): Promise<string | null> {
  return locale.startsWith('hu') ? lookupHu(postcode) : lookupGb(postcode);
}

/**
 * Wire postcode → city autofill on a form. No-ops when the form has no
 * city field. `locale` comes from siteConfig (e.g. 'hu-HU' / 'en-GB').
 */
export function initPostcodeAutofill(form: HTMLFormElement, locale: string): void {
  const postcodeInput = form.querySelector<HTMLInputElement>('[name="postcode"]');
  const cityInput = form.querySelector<HTMLInputElement>('[name="city"]');
  if (!postcodeInput || !cityInput) return;

  postcodeInput.addEventListener('blur', async () => {
    const value = postcodeInput.value.trim();
    if (!value) return;
    if (cityInput.value && cityInput.dataset.autofilled !== 'true') return;
    const city = await lookupCity(value, locale);
    if (city) {
      cityInput.value = city;
      cityInput.dataset.autofilled = 'true';
      cityInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
}
