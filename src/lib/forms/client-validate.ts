/**
 * Client-side contact-field validation, shared by the quote funnel's contact
 * step (and available to any form that follows the label→input→[data-error]
 * container structure).
 *
 * Deliberately LOOSER than the server (E.164 length bounds, not national
 * rules): a stricter client rule than the server's only costs leads. Its job
 * is catching the EXPENSIVE failure — in the funnel a typo'd phone number
 * otherwise costs the visitor the full 3–5.5s interstitial, the attribution
 * question and a server round trip before the error appears, twice if they
 * retry.
 */
import { correctEmailTypos } from './email-typos';

/**
 * Repair what people actually paste, rather than rejecting it: a national
 * trunk digit in international form ('+44 (0)117…'), an ISO prefix
 * ('0044…'), and any spacing or punctuation. Locale-neutral on purpose —
 * this template ships to more than one country.
 */
export function normalisePhone(raw: string): string {
  return raw
    .replace(/\(\s*0\s*\)/g, '')
    .replace(/[^\d+]/g, '')
    .replace(/^00/, '+')
    .replace(/(?!^)\+/g, '');
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** E.164 bounds only. The server owns the national rules. */
export const PHONE_PATTERN = /^\+?\d{7,15}$/;

/**
 * Validate one field by its `name`, normalising in place (the server should
 * see what we accepted): silent email-typo fix, phone cleanup.
 */
export function validateContactField(input: HTMLInputElement): boolean {
  const name = input.name;
  let valid = true;

  if (name === 'name') {
    valid = input.value.trim().length >= 2;
  } else if (name === 'email') {
    const fixed = correctEmailTypos(input.value.trim());
    if (fixed !== input.value) input.value = fixed;
    valid = EMAIL_PATTERN.test(input.value);
  } else if (name === 'phone') {
    if (input.value.trim()) input.value = normalisePhone(input.value);
    valid = PHONE_PATTERN.test(input.value);
  }

  return valid;
}

/** Show/hide the [data-error] element sharing the input's container div. */
export function toggleFieldError(input: HTMLInputElement, show: boolean): void {
  const el = input.closest('div')?.querySelector<HTMLElement>('[data-error]');
  el?.classList.toggle('hidden', !show);
  input.setAttribute('aria-invalid', show ? 'true' : 'false');
}

/**
 * Validate name/email/phone inside `form`. Toggles each field's inline error,
 * focuses the first failure. Returns true when everything passes — the ONLY
 * state in which the funnel is allowed to start the interstitial.
 */
export function validateContactFields(form: HTMLFormElement): boolean {
  let firstInvalid: HTMLInputElement | null = null;

  form
    .querySelectorAll<HTMLInputElement>('input[name="name"], input[name="email"], input[name="phone"]')
    .forEach((input) => {
      const valid = validateContactField(input);
      toggleFieldError(input, !valid);
      if (!valid && !firstInvalid) firstInvalid = input;
    });

  if (firstInvalid) (firstInvalid as HTMLInputElement).focus();
  return !firstInvalid;
}
