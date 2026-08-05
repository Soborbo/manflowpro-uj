/**
 * Reveal-on-scroll init. Progressive enhancement with three hard rules:
 *
 *  1. Content is NEVER hidden without JS — the hiding CSS is gated on the
 *     `js-reveal` class this module adds to <html>.
 *  2. Reduced motion → no class, no observer, everything just visible.
 *  3. Elements already in the first viewport are marked revealed
 *     synchronously, so the above-the-fold content (and the LCP hero's
 *     section) never plays an entrance animation on load.
 */
export function initReveal(): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  if (targets.length === 0) return;

  document.documentElement.classList.add('js-reveal');

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-revealed');
        io.unobserve(entry.target);
      }
    },
    // Fire slightly before the element fully enters, so the motion is felt
    // as arrival, not as content popping in late.
    { rootMargin: '0px 0px -8% 0px' },
  );

  const fold = window.innerHeight;
  for (const el of targets) {
    if (el.getBoundingClientRect().top < fold * 0.92) {
      el.classList.add('is-revealed');
    } else {
      io.observe(el);
    }
  }
}
