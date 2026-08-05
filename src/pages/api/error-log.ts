// src/pages/api/error-log.ts
//
// Receives client-side error reports and forwards them via console.error.
// The Workers runtime captures the log; the error-notifier Tail Worker reads
// it and handles persistence + email.
//
// Critical-path goals:
//   - Return 204 in <5ms
//   - No awaits, no external fetches, no KV reads
//   - All heavy work happens in the Tail Worker, not here

import type { APIRoute } from 'astro';

// Required when the host site uses `output: 'static'` — without this Astro
// emits an empty placeholder asset at /api/error-log which the CF static-
// assets binding then serves (200 for GET, 405 for POST), shadowing the
// actual handler. With `prerender = false` the route runs server-side.
// Harmless on `output: 'server'` / 'hybrid' projects.
export const prerender = false;

const MAX_BODY_BYTES = 8 * 1024;
// CATEGORY-SUBCATEGORY-NNN. Sub-category len up to 12 to admit codes like
// JS-UNHANDLED-001 / NET-OFFLINE-001 / RESEND-SEND-001 already in use.
const CODE_PATTERN = /^[A-Z]{2,6}-[A-Z]{2,12}-\d{3}$/;

// Per-IP throttle. The endpoint is deliberately unauthenticated — a token or a
// challenge would suppress exactly the reports worth having — so the abuse to
// stop is volume: without a cap anyone can forge CRITICAL "LEAD MAY BE LOST"
// alerts until the on-call stops trusting them.
//
// In-isolate only: no KV, no await, and it resets whenever the isolate is
// recycled. That is the point — it must never block or slow a genuine report.
const THROTTLE_WINDOW_MS = 60_000;
const THROTTLE_MAX_PER_WINDOW = 20;
const THROTTLE_MAX_TRACKED_IPS = 5000;

const buckets = new Map<string, { count: number; resetAt: number }>();

/** True when this report should be dropped. Never throws, never awaits. */
function isThrottled(ip: string, now: number): boolean {
  const bucket = buckets.get(ip);

  if (!bucket || bucket.resetAt <= now) {
    // Bound the map so a spray of forged IPs cannot grow it without limit.
    if (buckets.size >= THROTTLE_MAX_TRACKED_IPS) buckets.clear();
    buckets.set(ip, { count: 1, resetAt: now + THROTTLE_WINDOW_MS });
    return false;
  }

  bucket.count += 1;
  return bucket.count > THROTTLE_MAX_PER_WINDOW;
}

export const POST: APIRoute = async ({ request }) => {
  // Quick body-size guard before allocating a string.
  const contentLength = parseInt(request.headers.get('content-length') ?? '0', 10);
  if (contentLength > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 });
  }

  let payload: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return new Response(null, { status: 413 });
    }
    payload = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  // Minimum viable validation. Everything else is the Tail Worker's problem.
  if (!payload || typeof payload !== 'object') {
    return new Response(null, { status: 400 });
  }
  if (typeof payload.code !== 'string' || !CODE_PATTERN.test(payload.code)) {
    return new Response(null, { status: 400 });
  }
  if (payload.__pipeline !== 'error') {
    return new Response(null, { status: 400 });
  }

  // Over the cap: drop the report, but still answer 204. A 429 would make a
  // legitimate client retry and slow its own error path for nothing.
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (isThrottled(ip, Date.now())) {
    return new Response(null, { status: 204 });
  }

  // The Tail Worker keys off this exact marker + structure.
  // Synchronous — no network round-trip, just a runtime log capture.
  console.error(JSON.stringify(payload));

  return new Response(null, { status: 204 });
};

// Block other methods with a 405 — keeps logs tidy.
export const GET: APIRoute = () =>
  new Response(null, { status: 405, headers: { Allow: 'POST' } });
