/**
 * Browser side of Cloudflare Turnstile.
 *
 * A token is SINGLE-USE — siteverify consumes it on the first attempt. Any form
 * that can fail after the token was already spent (rate limit, an email
 * provider outage, a server-side validation rule the client does not mirror)
 * must mint a fresh one before the retry, or every further attempt replays the
 * spent token and is answered with the same rejection forever.
 */

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string | HTMLElement) => void };
  }
}

/** Mint a fresh token for the widget inside `form`. No-ops when there is none. */
export function resetTurnstileWidget(form: HTMLElement | null | undefined): void {
  const widget = form?.querySelector<HTMLElement>('.cf-turnstile');
  if (!widget) return;
  try {
    window.turnstile?.reset(widget);
  } catch {
    // api.js blocked or not loaded yet. The server treats an absent token as an
    // outage and lets the lead through rather than rejecting the visitor.
  }
}
