/**
 * Web Vitals monitoring — reports through the canonical error pipeline.
 * Only reports when metrics exceed poor thresholds. Codes are the fleet
 * SEO-PERF-* CWV codes (severity resolved by the notifier).
 */

import { trackError } from './tracker';

const THRESHOLDS = {
  LCP: 2500,
  CLS: 0.1,
  INP: 200,
  TTFB: 800,
};

export function initWebVitals(): void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) return;

  // LCP
  try {
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1] as PerformanceEntry & { startTime: number };
      if (last.startTime > THRESHOLDS.LCP) {
        report('SEO-PERF-001', `LCP: ${Math.round(last.startTime)}ms`, {
          page: location.pathname,
          lcpMs: Math.round(last.startTime),
        });
      }
      lcpObserver.disconnect();
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}

  // CLS
  try {
    let clsValue = 0;
    const clsObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) clsValue += entry.value;
      }
    });
    clsObserver.observe({ type: 'layout-shift', buffered: true });

    // Report on visibilitychange
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && clsValue > THRESHOLDS.CLS) {
        report('SEO-PERF-002', `CLS: ${clsValue.toFixed(3)}`, {
          page: location.pathname,
          clsScore: Number(clsValue.toFixed(3)),
        });
        clsObserver.disconnect();
      }
    });
  } catch {}

  // INP
  try {
    let maxINP = 0;
    const inpObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { duration: number }>) {
        if (entry.duration > maxINP) maxINP = entry.duration;
      }
    });
    inpObserver.observe({ type: 'event', buffered: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && maxINP > THRESHOLDS.INP) {
        report('SEO-PERF-003', `INP: ${Math.round(maxINP)}ms`, {
          page: location.pathname,
          inpMs: Math.round(maxINP),
        });
        inpObserver.disconnect();
      }
    });
  } catch {}
}

function report(code: string, message: string, context: Record<string, string | number | boolean>): void {
  trackError(code, message, context, 'web-vitals');
}
