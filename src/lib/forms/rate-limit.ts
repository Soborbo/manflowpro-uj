/**
 * Per-IP submission throttle. Default: 5 submissions per hour.
 *
 * Two backends:
 *   1. `env.RATE_LIMITER` — the Cloudflare Rate Limiting binding. Atomic and
 *      authoritative. Optional: a deployment without the binding is normal, not
 *      an error.
 *   2. KV fallback. HONESTLY ADVISORY ONLY — the read-modify-write is not
 *      atomic and KV reads are edge-cached, so concurrent requests (and
 *      requests hitting different colos) can each see a stale count. It stops a
 *      naive flood from one client; it is not a security control.
 *
 * Doctrine: anti-abuse fails OPEN. A KV or limiter outage must never show every
 * visitor "Too many requests" — it reports and lets the lead through.
 */

import { reportServerError } from '../errors/report';

export interface RateLimitResult {
  allowed: boolean;
  /** Undefined when the backend cannot report one (binding path, or degraded). */
  remaining?: number;
  /** True when the check could not run and the request was let through. */
  degraded?: boolean;
}

/** The subset of the Workers Rate Limiting binding this module needs. */
export interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Window {
  count: number;
  /** Unix ms at which the window ends. Fixed at window start — never slides. */
  resetAt: number;
}

function parseWindow(raw: string | null): Window | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Window>;
    if (typeof parsed.count !== 'number' || typeof parsed.resetAt !== 'number') return null;
    return { count: parsed.count, resetAt: parsed.resetAt };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  kv: KVNamespace | undefined,
  key: string,
  limit = 5,
  windowSeconds = 3600,
  limiter?: RateLimiterBinding,
): Promise<RateLimitResult> {
  if (limiter) {
    try {
      const { success } = await limiter.limit({ key });
      return { allowed: success, remaining: success ? undefined : 0 };
    } catch (err) {
      reportServerError('KV-READ-001', err instanceof Error ? err.message : String(err), 'forms/rate-limit', {
        key: 'ratelimiter-binding',
        errorMessage: String(err),
      });
      return { allowed: true, degraded: true };
    }
  }

  if (!kv) {
    reportServerError('KV-BIND-001', 'RATE_LIMIT_KV binding missing — throttle disabled', 'forms/rate-limit', {
      expectedBinding: 'RATE_LIMIT_KV',
    });
    return { allowed: true, degraded: true };
  }

  const kvKey = `rate:${key}`;
  const now = Date.now();

  let window: Window | null;
  try {
    window = parseWindow(await kv.get(kvKey));
  } catch (err) {
    reportServerError('KV-READ-001', err instanceof Error ? err.message : String(err), 'forms/rate-limit', {
      key: kvKey,
      errorMessage: String(err),
    });
    return { allowed: true, degraded: true };
  }

  // A window whose end has passed starts over. Storing resetAt (rather than
  // relying on the TTL) is what stops the hour sliding forward on every hit.
  if (!window || window.resetAt <= now) {
    window = { count: 0, resetAt: now + windowSeconds * 1000 };
  }

  if (window.count >= limit) {
    return { allowed: false, remaining: 0 };
  }

  const next: Window = { count: window.count + 1, resetAt: window.resetAt };
  try {
    await kv.put(kvKey, JSON.stringify(next), {
      // KV's floor is 60s; the stored resetAt keeps the logical window honest
      // even when the physical TTL outlives it.
      expirationTtl: Math.max(60, Math.ceil((next.resetAt - now) / 1000)),
    });
  } catch (err) {
    reportServerError('KV-WRITE-001', err instanceof Error ? err.message : String(err), 'forms/rate-limit', {
      key: kvKey,
      errorMessage: String(err),
    });
    return { allowed: true, degraded: true };
  }

  return { allowed: true, remaining: limit - next.count };
}
