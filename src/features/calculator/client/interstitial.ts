/**
 * Quote-loading interstitial — the fleet's "we're calculating" wait, and the
 * moment the attribution question ("how did you find us?") is asked.
 *
 * The wait is a FLOOR, not a queue. The lead never waits behind the theatre:
 *
 *   const ui = startLoadingInterstitial({ form });
 *   const heardAbout = await ui.answered;   // ~1-2s typically, 5.5s worst case
 *   const res = await submitLead();         // ships with heard_about attached
 *   ui.finish();                            // or await ui.done for the floor
 *
 * `answered` settles at the EARLIEST moment the answer is final — an option
 * click, a skip, the cap, or the tab being hidden. That last one matters: a
 * visitor who switches away mid-wait used to lose the lead entirely, because
 * the submit was parked behind an 8-second animation.
 *
 * Timing is computed from wall-clock deltas with a setTimeout backstop, not
 * from requestAnimationFrame, which browsers freeze in background tabs — a
 * rAF-driven promise can simply never resolve.
 *
 * The answer ships as `heard_about` on the supplied form (→ CRM as
 * attribution.heard_about) and as `attribution_selected` / `attribution_
 * skipped` on the dataLayer. At most one of those two events is ever emitted
 * per page load — the guard lives in client/events.ts, because a failed submit
 * followed by a retry builds a SECOND interstitial and a per-instance
 * guarantee would let it report the same visitor twice.
 */

// Defaults come from the i18n layer (src/i18n/<locale>.json -> interstitial.*)
// so a site translation never has to touch this file. Pass every string
// explicitly to keep the site config out of this bundle entirely.
import { t, tArray } from '../../../i18n/utils';
import { trackAttribution } from './events';

export interface InterstitialOptions {
  /** Visual floor: the overlay stays at least this long. Default 3000. */
  minDurationMs?: number;
  /** Hard cap on waiting for an answer. Default 5500. */
  maxWaitMs?: number;
  heading?: string;
  /** Rotating progress messages. */
  messages?: string[];
  question?: string;
  options?: Array<{ value: string; label: string }>;
  optionalNote?: string;
  thanksNote?: string;
  skipLabel?: string;
  /** Form whose hidden `heard_about` field receives the answer. */
  form?: HTMLFormElement | null;
  /** Fired the instant the answer is final. */
  onAnswer?: (value: string | null) => void;
  /**
   * Set false on a RETRY: the visitor already answered (or declined) the
   * attribution question once — re-asking it after a failed submit is the
   * single most hostile moment to repeat it. The overlay becomes a plain
   * loading screen and `answered` resolves immediately with whatever the
   * form's `heard_about` field already holds. Default true.
   */
  askQuestion?: boolean;
}

export interface InterstitialHandle {
  /** Resolves as soon as `heard_about` is final. Await this, then submit. */
  answered: Promise<string | null>;
  /** Resolves once the visual floor has elapsed and the overlay is gone. */
  done: Promise<string | null>;
  /** The answer so far, readable synchronously. */
  readonly answer: string | null;
  /** Tear the overlay down now — e.g. to surface a submit error immediately. */
  finish: () => void;
}

const DEFAULT_MIN_DURATION_MS = 3000;
const DEFAULT_MAX_WAIT_MS = 5500;
/** Beat between the answer landing and the overlay leaving. */
const THANKS_BEAT_MS = 600;
const TICK_MS = 100;

type Strings = Required<
  Omit<InterstitialOptions, 'form' | 'onAnswer' | 'minDurationMs' | 'maxWaitMs' | 'askQuestion'>
>;

function defaults(): Strings {
  return {
    heading: t('interstitial.heading'),
    messages: tArray<string>('interstitial.messages'),
    question: t('interstitial.question'),
    options: tArray<{ value: string; label: string }>('interstitial.options'),
    optionalNote: t('interstitial.optionalNote'),
    thanksNote: t('interstitial.thanksNote'),
    skipLabel: t('interstitial.skip'),
  };
}

const OVERLAY_HTML = `
  <div data-ql-card style="max-width:34rem;width:100%;text-align:center;">
    <svg width="44" height="44" viewBox="0 0 50 50" aria-hidden="true" style="margin:0 auto 1rem;animation:qlspin 1s linear infinite;display:block">
      <circle cx="25" cy="25" r="20" fill="none" stroke="var(--color-primary-600,#2563eb)" stroke-width="5" stroke-dasharray="70 37" stroke-linecap="round"/>
    </svg>
    <h2 data-ql-heading style="font-size:1.4rem;font-weight:800;margin:0 0 .75rem;"></h2>
    <div data-ql-track role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" style="height:8px;border-radius:4px;background:#e5e7eb;overflow:hidden;margin:0 0 .5rem;">
      <div data-ql-bar style="height:100%;width:0%;border-radius:4px;background:var(--color-primary-600,#2563eb);transition:width .2s linear;"></div>
    </div>
    <p data-ql-msg aria-hidden="true" style="min-height:1.5rem;color:#6b7280;font-size:.95rem;margin:0 0 1.5rem;"></p>
    <p data-ql-question style="font-weight:700;margin:0 0 .75rem;"></p>
    <div data-ql-grid role="group" style="display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem;margin:0 0 .75rem;"></div>
    <button type="button" data-ql-skip style="background:none;border:0;padding:.25rem .5rem;color:#6b7280;font-size:.85rem;text-decoration:underline;cursor:pointer;"></button>
    <p data-ql-note style="color:#9ca3af;font-size:.85rem;margin:.5rem 0 0;"></p>
    <p data-ql-status role="status" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;"></p>
  </div>
  <style>@keyframes qlspin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){[data-ql-card] svg{animation:none}[data-ql-bar]{transition:none}}</style>
`;

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

let overlayCount = 0;

/**
 * Show the overlay and return a handle. See the module header for the
 * recommended submit-in-parallel flow.
 */
export function startLoadingInterstitial(opts: InterstitialOptions = {}): InterstitialHandle {
  const cfg = { ...defaults(), ...opts };
  const minDurationMs = opts.minDurationMs ?? DEFAULT_MIN_DURATION_MS;
  const maxWaitMs = Math.max(opts.maxWaitMs ?? DEFAULT_MAX_WAIT_MS, minDurationMs);

  const start = Date.now();
  let answer: string | null = null;
  let answerSettled = false;
  let answerDelivered = false;
  let finished = false;

  let resolveAnswered: (value: string | null) => void = () => {};
  let resolveDone: (value: string | null) => void = () => {};
  const answered = new Promise<string | null>((resolve) => {
    resolveAnswered = resolve;
  });
  const done = new Promise<string | null>((resolve) => {
    resolveDone = resolve;
  });

  const overlay = document.createElement('div');
  const headingId = `ql-heading-${++overlayCount}`;
  const questionId = `ql-question-${overlayCount}`;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', headingId);
  overlay.tabIndex = -1;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:100;background:rgba(255,255,255,0.97);display:flex;align-items:center;justify-content:center;padding:1.5rem;';
  overlay.innerHTML = OVERLAY_HTML;

  const pick = <T extends HTMLElement>(selector: string) => overlay.querySelector<T>(selector)!;
  const bar = pick<HTMLElement>('[data-ql-bar]');
  const track = pick<HTMLElement>('[data-ql-track]');
  const msg = pick<HTMLElement>('[data-ql-msg]');
  const grid = pick<HTMLElement>('[data-ql-grid]');
  const note = pick<HTMLElement>('[data-ql-note]');
  const status = pick<HTMLElement>('[data-ql-status]');
  const heading = pick<HTMLElement>('[data-ql-heading]');
  const question = pick<HTMLElement>('[data-ql-question]');
  const skipButton = pick<HTMLButtonElement>('[data-ql-skip]');

  // textContent, not interpolation: a translated string containing markup must
  // never become markup.
  heading.id = headingId;
  heading.textContent = cfg.heading;
  question.id = questionId;
  question.textContent = cfg.question;
  note.textContent = cfg.optionalNote;
  skipButton.textContent = cfg.skipLabel;
  track.setAttribute('aria-label', cfg.heading);
  grid.setAttribute('aria-labelledby', questionId);

  if (window.matchMedia('(min-width: 640px)').matches) {
    grid.style.gridTemplateColumns = 'repeat(3,1fr)';
  }

  // ── answer handling ────────────────────────────────────────────────────────

  /** Release the caller — the lead must never wait on the UI. */
  function deliverAnswer(value: string | null): void {
    if (answerDelivered) return;
    answerDelivered = true;
    resolveAnswered(value);
  }

  function settleAnswer(value: string | null): void {
    // One terminal state: a skip fired at the cap can no longer race a click
    // that lands in the same beat, so exactly one attribution event is emitted.
    if (answerSettled) return;
    answerSettled = true;
    answer = value;

    grid.querySelectorAll('button').forEach((b) => {
      (b as HTMLButtonElement).disabled = true;
    });
    skipButton.disabled = true;
    skipButton.style.visibility = 'hidden';

    if (value) {
      note.textContent = cfg.thanksNote;
      status.textContent = cfg.thanksNote;
      const form = cfg.form ?? opts.form;
      const input = form?.querySelector<HTMLInputElement>('[name="heard_about"]');
      if (input) input.value = value;
    }

    // Once the answer has been DELIVERED the caller has already snapshotted the
    // form, so a late click can no longer reach `heard_about` in the payload.
    // Reporting it as the source would have GA4 attributing a lead the CRM
    // records as unattributed — the two legs must agree, so a late answer is
    // reported as what was actually sent: nothing.
    trackAttribution(answerDelivered ? null : value);
    opts.onAnswer?.(value);
    deliverAnswer(value);
    schedule();
  }

  for (const opt of cfg.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.label;
    btn.style.cssText =
      'padding:.65rem .5rem;border:1px solid #d1d5db;border-radius:.5rem;background:#fff;font-size:.85rem;cursor:pointer;';
    btn.addEventListener('click', () => {
      if (answerSettled) return;
      btn.style.borderColor = 'var(--color-primary-600,#2563eb)';
      btn.style.background = 'var(--color-primary-50,#eff6ff)';
      settleAnswer(opt.value);
    });
    grid.appendChild(btn);
  }

  skipButton.addEventListener('click', () => settleAnswer(null));

  // ── a11y: modal focus ──────────────────────────────────────────────────────

  const previouslyFocused = document.activeElement as HTMLElement | null;
  const backgroundNodes: HTMLElement[] = [];

  function trapFocus(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      settleAnswer(null);
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(overlay.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) {
      event.preventDefault();
      overlay.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === overlay)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openModal(): void {
    Array.from(document.body.children).forEach((child) => {
      if (child === overlay || !(child instanceof HTMLElement)) return;
      if (child.getAttribute('aria-hidden') === 'true') return;
      child.setAttribute('aria-hidden', 'true');
      child.inert = true;
      backgroundNodes.push(child);
    });
    document.addEventListener('keydown', trapFocus, true);
    overlay.focus({ preventScroll: true });
    status.textContent = cfg.heading;
  }

  function closeModal(): void {
    document.removeEventListener('keydown', trapFocus, true);
    backgroundNodes.forEach((child) => {
      child.removeAttribute('aria-hidden');
      child.inert = false;
    });
    backgroundNodes.length = 0;
    overlay.remove();
    previouslyFocused?.focus?.({ preventScroll: true });
  }

  // ── timing ─────────────────────────────────────────────────────────────────

  let tickTimer: number | undefined;
  let endTimer: number | undefined;
  let msgIndex = -1;

  /** When the overlay is allowed to leave, given what we know right now. */
  function endsAt(): number {
    if (!answerSettled) return start + maxWaitMs;
    return Math.max(start + minDurationMs, Date.now() + (answer ? THANKS_BEAT_MS : 0));
  }

  let plannedEnd = start + maxWaitMs;

  function render(): void {
    const now = Date.now();
    const span = Math.max(plannedEnd - start, 1);
    const progress = Math.min(Math.max((now - start) / span, 0), 1);
    bar.style.width = `${Math.round(progress * 100)}%`;
    track.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

    if (cfg.messages.length > 0) {
      const segment = span / cfg.messages.length;
      const idx = Math.min(Math.floor((now - start) / segment), cfg.messages.length - 1);
      if (idx !== msgIndex) {
        msgIndex = idx;
        // Visual only — aria-hidden, so a screen reader is not interrupted
        // every 1.6 seconds by copy that carries no new information.
        msg.textContent = cfg.messages[idx];
      }
    }

    if (now >= plannedEnd) finish();
  }

  function schedule(): void {
    if (finished) return;
    plannedEnd = endsAt();
    window.clearTimeout(endTimer);
    endTimer = window.setTimeout(finish, Math.max(plannedEnd - Date.now(), 0));
    render();
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      // The tab may not come back: release the caller so the lead is posted
      // now. The question stays live so the visitor is not left staring at a
      // dead card, but the payload has already been snapshotted — an answer
      // given after this point is reported as a skip, so the dataLayer and the
      // CRM agree on "unknown" rather than disagreeing.
      deliverAnswer(answer);
      return;
    }
    // Timers are throttled while hidden; recompute against the wall clock.
    schedule();
  }

  function finish(): void {
    if (finished) return;
    finished = true;

    window.clearInterval(tickTimer);
    window.clearTimeout(endTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);

    if (!answerSettled) settleAnswer(null);
    window.clearTimeout(endTimer);

    bar.style.width = '100%';
    closeModal();
    resolveDone(answer);
  }

  function onPageHide(): void {
    deliverAnswer(answer);
  }

  // Retry path: no question, no attribution event (the per-page guard in
  // events.ts would swallow a second one anyway), answered resolves NOW with
  // the value the first interstitial already captured. Only the visual floor
  // remains, so the retry feels like a quick re-check, not a second theatre.
  if (opts.askQuestion === false) {
    question.style.display = 'none';
    grid.style.display = 'none';
    skipButton.style.display = 'none';
    note.style.display = 'none';
    answerSettled = true;
    answer = opts.form?.querySelector<HTMLInputElement>('[name="heard_about"]')?.value || null;
    deliverAnswer(answer);
  }

  document.body.appendChild(overlay);
  openModal();
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  tickTimer = window.setInterval(render, TICK_MS);
  schedule();

  return {
    answered,
    done,
    get answer() {
      return answer;
    },
    finish,
  };
}

/**
 * One-shot form: show the overlay and resolve when it leaves.
 *
 * Prefer startLoadingInterstitial() — awaiting this before the submit means
 * the lead waits for the animation.
 */
export function runLoadingInterstitial(opts: InterstitialOptions = {}): Promise<string | null> {
  return startLoadingInterstitial(opts).done;
}
