// Fleet-standard error types — mirrors the soborbo-error-pipeline notifier's
// vocabulary. Severity is resolved by the notifier from its own codes.ts; the
// local catalogue (codes.ts here) is the type-safe reference for producers.

export type Severity = 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export type UserImpact = 'none' | 'degraded' | 'blocked';

export interface ErrorCodeDef {
  severity: Severity;
  retryable: boolean;
  userImpact: UserImpact;
  message: string;
  /**
   * Context fields REQUIRED when logging this code. Missing ones are noted
   * by the consumer, not enforced at the call site.
   */
  requiredContext?: string[];
}

/**
 * The payload shape the tracker sends to /api/error-log and server code emits
 * via `console.error(JSON.stringify(...))`. The Tail Worker keys off the
 * `__pipeline: 'error'` marker.
 */
export interface ErrorPipelinePayload {
  __pipeline: 'error';
  siteId?: string;
  code: string;
  message: string;
  url: string;
  source: string;
  context?: Record<string, unknown>;
  stack?: string;
  sessionId?: string;
  requestId?: string;
  userAgent?: string;
  viewport?: string;
  connection?: string;
  fingerprint: string;
  ts: string;
  pageLoadedAgo?: number;
}
