/**
 * Server-side error reporting into the soborbo-error-pipeline.
 *
 * On Cloudflare Workers a `console.error` with the `__pipeline: 'error'`
 * marker is picked up by the error-notifier Tail Worker (severity resolved
 * from the fleet code catalogue there). Uncaught exceptions are captured
 * automatically — call this only for KNOWN error conditions you handle.
 */

export function reportServerError(
  code: string,
  message: string,
  source: string,
  context: Record<string, unknown> = {},
  url = '',
): void {
  // Callers on a request path put the route's id in context.requestId. Reuse it
  // as the top-level field so every report from ONE submission joins up in the
  // notifier; minting a fresh id per call made them look unrelated.
  const contextRequestId = typeof context.requestId === 'string' ? context.requestId : '';

  try {
    console.error(
      JSON.stringify({
        __pipeline: 'error',
        code,
        message: message.slice(0, 500),
        url,
        source,
        context,
        stack: '',
        ts: new Date().toISOString(),
        requestId: contextRequestId || crypto.randomUUID().slice(0, 12),
        fingerprint: `${code}:${source}`,
        pageLoadedAgo: 0,
        userAgent: '',
        viewport: '',
        connection: '',
        sessionId: '',
      }),
    );
  } catch {
    /* reporting must never throw */
  }
}
