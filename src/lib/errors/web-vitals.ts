/**
 * Web Vitals monitoring — reports through the canonical error pipeline.
 * Only reports when metrics exceed poor thresholds. Codes are the fleet
 * SEO-PERF-* CWV codes (severity resolved by the notifier).
 *
 * Every metric is FINALISED when the page is hidden, never mid-flight. LCP,
 * CLS and INP all get worse as a page lives: an early buffered paint, the
 * first small shift or the first cheap interaction is not the score Google
 * records, so reporting on the first callback measures the wrong thing and
 * (worse) disconnects the observer before the real value arrives.
 */

import { trackError } from './tracker';

const THRESHOLDS = {
  LCP: 2500,
  CLS: 0.1,
  INP: 200,
  TTFB: 800,
};

let _started = false;

/**
 * Run the finaliser exactly once, when the page is hidden. `visibilitychange`
 * alone misses bfcache evictions and some mobile task-switch paths, so
 * `pagehide` is registered too and the first to fire wins.
 */
function onHidden(callback: () => void): void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    callback();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run();
  });
  window.addEventListener('pagehide', run);
}

/** Idempotent — safe to call from both the layout and an opt-in component. */
export function initWebVitals(): void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window) || _started) return;
  _started = true;

  // LCP — keep observing. Candidates arrive incrementally and the browser
  // stops emitting them by itself at the first interaction; the LAST entry is
  // the score.
  try {
    let lcpMs = 0;
    let lcpElement = '';
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries() as Array<PerformanceEntry & { element?: Element }>;
      const last = entries[entries.length - 1];
      if (!last) return;
      lcpMs = last.startTime;
      lcpElement = last.element?.tagName ?? lcpElement;
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });

    onHidden(() => {
      lcpObserver.disconnect();
      if (lcpMs <= THRESHOLDS.LCP) return;
      report('SEO-PERF-001', `LCP: ${Math.round(lcpMs)}ms`, {
        page: location.pathname,
        lcpMs: Math.round(lcpMs),
        element: lcpElement || 'unknown',
      });
    });
  } catch { /* observer type unsupported */ }

  // CLS — cumulative by definition; only the total at page-hide is the score.
  try {
    let clsValue = 0;
    const clsObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) clsValue += entry.value;
      }
    });
    clsObserver.observe({ type: 'layout-shift', buffered: true });

    onHidden(() => {
      clsObserver.disconnect();
      if (clsValue <= THRESHOLDS.CLS) return;
      report('SEO-PERF-002', `CLS: ${clsValue.toFixed(3)}`, {
        page: location.pathname,
        clsScore: Number(clsValue.toFixed(3)),
      });
    });
  } catch { /* observer type unsupported */ }

  // INP — the worst interaction wins, and the worst one is usually late.
  try {
    let maxInp = 0;
    const inpObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { duration: number }>) {
        if (entry.duration > maxInp) maxInp = entry.duration;
      }
    });
    inpObserver.observe({ type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit);

    onHidden(() => {
      inpObserver.disconnect();
      if (maxInp <= THRESHOLDS.INP) return;
      report('SEO-PERF-003', `INP: ${Math.round(maxInp)}ms`, {
        page: location.pathname,
        inpMs: Math.round(maxInp),
      });
    });
  } catch { /* observer type unsupported */ }

  // TTFB — available immediately from the navigation entry, no observer.
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const ttfb = nav?.responseStart ?? 0;
    if (ttfb > THRESHOLDS.TTFB) {
      report('SEO-PERF-004', `TTFB: ${Math.round(ttfb)}ms`, {
        page: location.pathname,
        ttfbMs: Math.round(ttfb),
      });
    }
  } catch { /* navigation timing unsupported */ }
}

function report(code: string, message: string, context: Record<string, string | number | boolean>): void {
  trackError(code, message, context, 'web-vitals');
}
