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
        requestId: crypto.randomUUID().slice(0, 12),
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
