/**
 * Form submission API endpoint
 * POST /api/contact
 */

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { handleFormSubmission } from '../../lib/forms/submit';
import { createLogger, newRequestId } from '../../lib/forms/logger';
import type { RateLimiterBinding } from '../../lib/forms/rate-limit';
import { reportServerError } from '../../lib/errors/report';
import { config } from '../../config';

const MAX_BODY_BYTES = 65536;

/** Result codes that deserve something more specific than a 400. */
const STATUS_BY_CODE: Record<string, number> = {
  'HTTP-429-001': 429,
  // TURN-TOKEN-001 (absent token) deliberately has no entry: submit.ts reports
  // it and lets the lead through — it is never returned as a failure code.
  'TURN-VERIFY-001': 403,
  'EMAIL-BOTH-001': 502,
};

/**
 * Same-origin (which covers a *.workers.dev preview posting to itself) and the
 * canonical host with its www twin. Deliberately NOT a blanket *.workers.dev /
 * *.pages.dev allowlist — that admitted any third party's workers.dev page as
 * a valid origin for THIS site's endpoint. A preview submission is same-origin,
 * so rule 1 already lets it through.
 */
function isAllowedOrigin(origin: string, requestHost: string): boolean {
  let host: string;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const bare = (h: string) => h.replace(/^www\./, '');
  const canonicalHost = new URL(config.seo?.canonicalBase || config.url).host.toLowerCase();

  if (bare(host) === bare(requestHost.toLowerCase())) return true;
  return bare(host) === bare(canonicalHost);
}

export const POST: APIRoute = async ({ request, locals }) => {
  const requestId = newRequestId();
  const logger = createLogger(requestId);
  logger.info('Form submission received');

  const requestHost = new URL(request.url).host;

  // CSRF: validate Origin, falling back to Referer. Neither header present is
  // NOT treated as an attack — some privacy tooling strips both, and Turnstile
  // plus the rate limit already stand behind this. Losing a real lead to a
  // missing header would cost more than the check is worth.
  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');
  const claimedOrigin = originHeader && originHeader !== 'null' ? originHeader : refererHeader;
  if (claimedOrigin && !isAllowedOrigin(claimedOrigin, requestHost)) {
    logger.warn('CSRF check failed', { origin: claimedOrigin });
    reportServerError('FORM-CORS-001', 'Cross-origin submission rejected', '/api/contact', {
      origin: claimedOrigin,
      endpoint: '/api/contact',
      requestId,
    });
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Payload size limit. Content-Length is a client-supplied hint, so the real
  // byte count is what decides.
  const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
  if (contentLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ error: 'Payload too large' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Content-Type validation
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.includes('multipart/form-data') && !contentType.includes('application/x-www-form-urlencoded')) {
    return new Response(JSON.stringify({ error: 'Invalid content type' }), {
      status: 415,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) {
      reportServerError('FORM-BODY-002', 'Body exceeds the size limit', '/api/contact', {
        bodySize: body.byteLength,
        requestId,
      });
      return new Response(JSON.stringify({ error: 'Payload too large' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Re-wrapping the bytes keeps the multipart boundary intact for the parser.
    const formData = await new Response(body, {
      headers: { 'Content-Type': contentType },
    }).formData();

    const workerEnv = {
      RATE_LIMIT_KV: env.RATE_LIMIT_KV as KVNamespace,
      // Optional Cloudflare Rate Limiting binding — atomic when present, KV
      // fallback when it is not. A missing binding is never an error.
      RATE_LIMITER: (env as unknown as Record<string, unknown>).RATE_LIMITER as RateLimiterBinding | undefined,
      RESEND_API_KEY: (env.RESEND_API_KEY as string) || '',
      BREVO_API_KEY: (env.BREVO_API_KEY as string) || '',
      TURNSTILE_SECRET_KEY: (env.TURNSTILE_SECRET_KEY as string) || '',
      GOOGLE_SERVICE_ACCOUNT_EMAIL: (env.GOOGLE_SERVICE_ACCOUNT_EMAIL as string) || '',
      GOOGLE_PRIVATE_KEY: (env.GOOGLE_PRIVATE_KEY as string) || '',
      GOOGLE_SHEET_ID: (env.GOOGLE_SHEET_ID as string) || '',
      // CRM signed-webhook config (dormant when unset — see lib/forms/crm.ts).
      CRM_BASE_URL: (env.CRM_BASE_URL as string) || '',
      CRM_WEBHOOK_SECRET: (env.CRM_WEBHOOK_SECRET as string) || '',
      CRM_COMPANY_ID: (env.CRM_COMPANY_ID as string) || '',
      CRM_WEBHOOK_SOURCE: (env.CRM_WEBHOOK_SOURCE as string) || '',
    };

    // `ctx.waitUntil` (Cloudflare adapter) lets a transient CRM re-delivery
    // finish in the background without holding the response open.
    const runtime = (locals as { runtime?: { ctx?: ExecutionContext } }).runtime;
    const waitUntil = runtime?.ctx
      ? runtime.ctx.waitUntil.bind(runtime.ctx)
      : undefined;

    const result = await handleFormSubmission(formData, workerEnv, request, { waitUntil, requestId });

    if (result.success) {
      logger.info('Form submission successful');
      // JSON, not a 302 — the browser reads {success, redirect, eventId} and
      // fires the conversion (with the SHARED event_id) only after this success,
      // then navigates. An opaque redirect would leave the client guessing.
      //
      // `code` travels with a success too: FORM-SUBMIT-003 means "this exact
      // lead was already delivered", and the client must show the thank-you
      // without pushing a SECOND conversion (Meta dedups on event_id, GA4 does
      // not). A honeypot success carries no eventId at all, so the client's
      // "push only on a server id" rule already discards it.
      return new Response(
        JSON.stringify({
          success: true,
          redirect: config.forms.thankYouPath,
          eventId: result.eventId,
          leadId: result.leadId,
          code: result.code,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    logger.warn('Form submission failed', { error: result.error, code: result.code });
    return new Response(JSON.stringify({ error: result.error }), {
      status: (result.code && STATUS_BY_CODE[result.code]) || 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    logger.error('Unexpected form error', { error: String(err) });
    reportServerError('FORM-SUBMIT-001', String(err), '/api/contact', {
      formId: 'contact',
      errorMessage: String(err),
      requestId,
    });
    return new Response(JSON.stringify({ error: config.forms.errorMessage }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
