/**
 * Quote-loading interstitial — the fleet's "fake calculating" wait.
 * Canonical mechanics (painlessremovals QuoteLoadingScreen + olcsokontenerhaz
 * runLoadingInterstitial):
 *
 *   - Runs the FULL duration (default 8000 ms) regardless of interaction —
 *     the submit/fetch is deliberately deferred until it completes, so the
 *     attribution answer ships with the lead.
 *   - rAF-driven progress bar + one rotating message per fifth of the wait.
 *   - "While we calculate — how did you find us?" card grid. Optional;
 *     answering swaps the microcopy to a thank-you and disables re-picks,
 *     then resolves after a short "thanks" beat (600 ms, olcsokontenerhaz).
 *   - Answer → dataLayer `attribution_selected` { attribution_source },
 *     no answer → `attribution_skipped`; and written into a form's hidden
 *     `heard_about` field when a form is supplied (flows to the CRM as
 *     attribution.heard_about).
 *
 * Self-contained: builds its own overlay DOM, no framework, ~2KB.
 */

export interface InterstitialOptions {
  /** Total wait in ms. Fleet convention: 8000. */
  durationMs?: number;
  heading?: string;
  /** Rotating progress messages — one per fifth of the duration. */
  messages?: string[];
  question?: string;
  options?: Array<{ value: string; label: string }>;
  optionalNote?: string;
  thanksNote?: string;
  /** Form whose hidden `heard_about` field receives the answer. */
  form?: HTMLFormElement | null;
}

const DEFAULTS: Required<Omit<InterstitialOptions, 'form'>> = {
  durationMs: 8000,
  heading: 'Preparing your quote',
  messages: [
    'Checking your details…',
    'Calculating the price…',
    'Adding up the extras…',
    'Checking available dates…',
    'Finalising your quote…',
  ],
  question: 'While you wait — how did you find us?',
  options: [
    { value: 'google', label: 'Google search' },
    { value: 'friend', label: 'Recommendation' },
    { value: 'social', label: 'Social media' },
    { value: 'ad', label: 'Saw an ad' },
    { value: 'returning', label: 'Used you before' },
    { value: 'other', label: 'Other' },
  ],
  optionalNote: 'Completely optional — your quote is on its way regardless.',
  thanksNote: 'Thanks! That really helps us.',
};

function pushDataLayer(event: Record<string, unknown>): void {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(event);
}

/**
 * Shows the overlay, resolves with the chosen attribution value (or null)
 * AFTER the full wait — never before. Call right before the submit fetch.
 */
export function runLoadingInterstitial(opts: InterstitialOptions = {}): Promise<string | null> {
  const cfg = { ...DEFAULTS, ...opts };

  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:100;background:rgba(255,255,255,0.97);display:flex;align-items:center;justify-content:center;padding:1.5rem;';
  overlay.innerHTML = `
    <div style="max-width:34rem;width:100%;text-align:center;">
      <svg width="44" height="44" viewBox="0 0 50 50" style="margin:0 auto 1rem;animation:qlspin 1s linear infinite;display:block">
        <circle cx="25" cy="25" r="20" fill="none" stroke="var(--color-primary-600,#2563eb)" stroke-width="5" stroke-dasharray="70 37" stroke-linecap="round"/>
      </svg>
      <h2 style="font-size:1.4rem;font-weight:800;margin:0 0 .75rem;">${cfg.heading}</h2>
      <div style="height:8px;border-radius:4px;background:#e5e7eb;overflow:hidden;margin:0 0 .5rem;">
        <div data-ql-bar style="height:100%;width:0%;border-radius:4px;background:var(--color-primary-600,#2563eb);transition:width .2s linear;"></div>
      </div>
      <p data-ql-msg style="min-height:1.5rem;color:#6b7280;font-size:.95rem;margin:0 0 1.5rem;"></p>
      <p style="font-weight:700;margin:0 0 .75rem;">${cfg.question}</p>
      <div data-ql-grid style="display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem;margin:0 0 .75rem;"></div>
      <p data-ql-note style="color:#9ca3af;font-size:.85rem;margin:0;">${cfg.optionalNote}</p>
    </div>
    <style>@keyframes qlspin{to{transform:rotate(360deg)}}</style>
  `;

  const bar = overlay.querySelector<HTMLElement>('[data-ql-bar]')!;
  const msg = overlay.querySelector<HTMLElement>('[data-ql-msg]')!;
  const grid = overlay.querySelector<HTMLElement>('[data-ql-grid]')!;
  const note = overlay.querySelector<HTMLElement>('[data-ql-note]')!;
  if (window.matchMedia('(min-width: 640px)').matches) {
    grid.style.gridTemplateColumns = 'repeat(3,1fr)';
  }

  let selected: string | null = null;
  for (const opt of cfg.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.label;
    btn.style.cssText =
      'padding:.65rem .5rem;border:1px solid #d1d5db;border-radius:.5rem;background:#fff;font-size:.85rem;cursor:pointer;';
    btn.addEventListener('click', () => {
      if (selected) return;
      selected = opt.value;
      btn.style.borderColor = 'var(--color-primary-600,#2563eb)';
      btn.style.background = 'var(--color-primary-50,#eff6ff)';
      grid.querySelectorAll('button').forEach(b => { (b as HTMLButtonElement).disabled = true; });
      note.textContent = cfg.thanksNote;
      pushDataLayer({ event: 'attribution_selected', attribution_source: opt.value });
      const field = cfg.form ?? opts.form;
      const input = field?.querySelector<HTMLInputElement>('[name="heard_about"]');
      if (input) input.value = opt.value;
    });
    grid.appendChild(btn);
  }

  document.body.appendChild(overlay);

  return new Promise((resolve) => {
    const start = performance.now();
    const segment = cfg.durationMs / cfg.messages.length;
    let msgIndex = -1;

    function frame(now: number) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / cfg.durationMs, 1);
      bar.style.width = `${Math.round(progress * 100)}%`;

      const idx = Math.min(Math.floor(elapsed / segment), cfg.messages.length - 1);
      if (idx !== msgIndex) {
        msgIndex = idx;
        msg.textContent = cfg.messages[idx];
      }

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        if (!selected) pushDataLayer({ event: 'attribution_skipped' });
        // 600 ms thanks-beat when an answer arrived in the final stretch.
        const beat = selected ? 600 : 200;
        setTimeout(() => {
          overlay.remove();
          resolve(selected);
        }, beat);
      }
    }
    requestAnimationFrame(frame);
  });
}
