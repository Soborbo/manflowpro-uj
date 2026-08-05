/**
 * Main form submission handler
 * Pipeline: validate → honeypot → turnstile → rate limit → dedupe → sheets → email → redirect
 */

import { contactSchema } from './schemas';
import { sanitizeInput } from './sanitize';
import { verifyTurnstile } from './turnstile';
import { checkRateLimit } from './rate-limit';
import { isDuplicate } from './dedupe';
import { appendRow } from './sheets';
import { sendEmail } from './email/send';
import { forwardToCrm, isCrmConfigured, type CrmEnv } from './crm';
import { config } from '../../config/siteConfig.example';
import type { FormSubmission } from './types';
import { correctEmailTypos } from './email-typos';
import { customerConfirmationHtml, adminSubject, adminNotificationHtml } from './email-templates';
import { reportServerError } from '../errors/report';

interface Env extends Partial<CrmEnv> {
  RATE_LIMIT_KV: KVNamespace;
  RESEND_API_KEY: string;
  BREVO_API_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL: string;
  GOOGLE_PRIVATE_KEY: string;
  GOOGLE_SHEET_ID: string;
}

interface SubmitResult {
  success: boolean;
  error?: string;
  code?: string;
  /**
   * The shared conversion event id (browser Pixel ↔ server CAPI dedup key). The
   * browser fires its conversion with THIS id after a successful response, so
   * the two legs deduplicate even if the hidden field was never populated.
   */
  eventId?: string;
  /** CRM lead id, when the inline CRM delivery returned one. */
  leadId?: string;
}

export async function handleFormSubmission(
  formData: FormData,
  env: Env,
  request: Request,
  /**
   * `ctx.waitUntil` from the route, when available. Used to finish a durable
   * background CRM re-delivery after a transient failure without holding the
   * response open. Omit in tests / non-Workers runtimes.
   */
  waitUntil?: (promise: Promise<unknown>) => void,
): Promise<SubmitResult> {
  const raw = Object.fromEntries(formData);

  // 1. Honeypot check
  if (raw.website && String(raw.website).length > 0) {
    return { success: false, error: 'Spam detected', code: 'FORM-HONEY-001' };
  }

  // 2. Validate
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message, code: 'FORM-ZOD-003' };
  }

  const data = parsed.data;

  // 3. Turnstile verification (mandatory when secret key is configured)
  if (env.TURNSTILE_SECRET_KEY) {
    const token = data['cf-turnstile-response'];
    if (!token) {
      return { success: false, error: 'Security check failed — please try again', code: 'TURN-TOKEN-001' };
    }
    const ip = request.headers.get('CF-Connecting-IP') || undefined;
    const valid = await verifyTurnstile(token, env.TURNSTILE_SECRET_KEY, ip);
    if (!valid) {
      reportServerError('TURN-VERIFY-001', 'Turnstile server verification failed', '/api/contact', { errorCodes: 'verify-failed' });
      return { success: false, error: 'Security check failed', code: 'TURN-VERIFY-001' };
    }
  }

  // 4. Rate limit
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rateResult = await checkRateLimit(env.RATE_LIMIT_KV, ip);
  if (!rateResult.allowed) {
    return { success: false, error: 'Too many requests. Please try again later.', code: 'HTTP-429-001' };
  }

  // 5. Dedupe
  const dupe = await isDuplicate(env.RATE_LIMIT_KV, data.email, 'contact');
  if (dupe) {
    return { success: false, error: 'Duplicate submission detected', code: 'FORM-SUBMIT-003' };
  }

  // 6. Sanitize (including UTM params to prevent Sheets formula injection).
  //    The event id is the shared browser↔server dedup key: use the hidden
  //    field when present, otherwise mint one server-side (the response returns
  //    it so the browser conversion reuses the SAME id — never a fresh one,
  //    which would double-count the lead).
  const eventId = data.event_id ? sanitizeInput(data.event_id) : crypto.randomUUID();
  const submission: FormSubmission = {
    leadId: crypto.randomUUID(),
    formId: 'contact',
    sourcePage: sanitizeInput(data.source_page || ''),
    name: sanitizeInput(data.name),
    email: correctEmailTypos(data.email.toLowerCase().trim()),
    phone: sanitizeInput(data.phone),
    postcode: data.postcode ? sanitizeInput(data.postcode) : undefined,
    message: data.message ? sanitizeInput(data.message) : undefined,
    consent: true,
    marketingConsent: data.marketing_consent === 'true',
    utmSource: data.utm_source ? sanitizeInput(data.utm_source) : undefined,
    utmMedium: data.utm_medium ? sanitizeInput(data.utm_medium) : undefined,
    utmCampaign: data.utm_campaign ? sanitizeInput(data.utm_campaign) : undefined,
    utmContent: data.utm_content ? sanitizeInput(data.utm_content) : undefined,
    utmTerm: data.utm_term ? sanitizeInput(data.utm_term) : undefined,
    referrer: data.referrer ? sanitizeInput(data.referrer) : undefined,
    gclid: data.gclid ? sanitizeInput(data.gclid) : undefined,
    gbraid: data.gbraid ? sanitizeInput(data.gbraid) : undefined,
    wbraid: data.wbraid ? sanitizeInput(data.wbraid) : undefined,
    fbclid: data.fbclid ? sanitizeInput(data.fbclid) : undefined,
    msclkid: data.msclkid ? sanitizeInput(data.msclkid) : undefined,
    fbc: data.fbc ? sanitizeInput(data.fbc) : undefined,
    fbp: data.fbp ? sanitizeInput(data.fbp) : undefined,
    sessionId: data.session_id ? sanitizeInput(data.session_id) : undefined,
    heardAbout: data.heard_about ? sanitizeInput(data.heard_about) : undefined,
    eventId,
    timestamp: new Date().toISOString(),
    ip,
  };

  // 7. Save to Google Sheets (async, don't block)
  const sheetsPromise = env.GOOGLE_SHEET_ID ? appendRow(
    {
      serviceAccountEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      privateKey: env.GOOGLE_PRIVATE_KEY,
      sheetId: env.GOOGLE_SHEET_ID,
    },
    [
      submission.timestamp,
      submission.leadId,
      submission.name,
      submission.email,
      submission.phone,
      submission.postcode || '',
      submission.message || '',
      submission.sourcePage,
      submission.utmSource || '',
      submission.utmMedium || '',
      submission.utmCampaign || '',
    ],
  ).catch((err: unknown) => {
    // Non-blocking — report to the pipeline but don't fail the submission
    reportServerError('SHEETS-WRITE-001', err instanceof Error ? err.message : String(err), '/api/contact', { sheetName: 'leads' });
  }) : Promise.resolve();

  // 8. Send emails — use config for addresses, sanitize subject
  const safeSubjectName = submission.name.replace(/[&<>"']/g, '').slice(0, 50);
  const emailHtml = adminNotificationHtml({
    theme: 'regular',
    rows: [
      ['Name', submission.name],
      ['Email', submission.email],
      ['Phone', submission.phone],
      ['Postcode', submission.postcode || ''],
      ['Message', submission.message || ''],
      ['Page', submission.sourcePage],
      ['Source', [submission.utmSource, submission.utmMedium].filter(Boolean).join(' / ')],
      ['Campaign', submission.utmCampaign || ''],
      ['Heard about us', submission.heardAbout || ''],
      ['Referrer', submission.referrer || ''],
      ['Time', submission.timestamp],
    ],
  });

  const emailResult = await sendEmail(
    {
      to: config.forms.notificationEmail,
      from: `noreply@${new URL(config.url).hostname}`,
      subject: adminSubject('regular', safeSubjectName),
      html: emailHtml,
      replyTo: submission.email,
    },
    env.RESEND_API_KEY,
    env.BREVO_API_KEY,
  );

  // Wait for sheets write
  await sheetsPromise;

  // Customer confirmation (trapezlemezes minta) — best-effort in the
  // background; links carry utm_source=email so a return click registers
  // as email traffic in attribution.
  if (emailResult.success) {
    const confirmation = sendEmail(
      {
        to: submission.email,
        from: `noreply@${new URL(config.url).hostname}`,
        subject: `We got your request — ${config.name}`,
        html: customerConfirmationHtml({ name: submission.name }),
        replyTo: config.forms.notificationEmail,
      },
      env.RESEND_API_KEY,
      env.BREVO_API_KEY,
    ).then(() => undefined).catch(() => undefined);
    if (waitUntil) waitUntil(confirmation);
  }

  if (!emailResult.success) {
    // CRITICAL in the fleet catalogue: both providers failed — the lead may
    // be lost. This MUST reach the notifier.
    reportServerError('EMAIL-BOTH-001', 'Resend and Brevo both failed', '/api/contact', { formId: submission.formId });
    return { success: false, error: 'Failed to process your request. Please call us directly.', code: 'EMAIL-BOTH-001' };
  }

  // 9. Forward the lead to the CRM signed webhook. The CRM stores it AND — via
  //    the shared event_id — writes an initial_conversion outbox row that its
  //    cron dispatches to the event-gateway (durable ad conversion, off the
  //    request path). BEST-EFFORT: a CRM problem never fails the submission —
  //    the email above is the fallback record of the lead.
  //
  //    Inline: a single fast attempt so a healthy CRM returns the lead_id in
  //    the response. On a transient failure, hand a full-retry re-delivery to
  //    waitUntil so the lead still reaches the CRM (idempotent on event_id).
  let leadId: string | undefined;
  const crmEnv = env as Partial<CrmEnv>;
  if (isCrmConfigured(crmEnv as CrmEnv)) {
    try {
      const first = await forwardToCrm(submission, crmEnv as CrmEnv, {
        retryDelaysMs: [],
        timeoutMs: 3000,
      });
      if (first.ok) {
        leadId = first.leadId;
      } else if (!first.retriable) {
        reportServerError('CRM-WEBHOOK-002', first.error || 'non-retriable CRM response', '/api/contact', { status: first.status || 0 });
      } else if (first.retriable) {
        if (waitUntil) {
          waitUntil(forwardToCrm(submission, crmEnv as CrmEnv));
        } else {
          // No background executor — best-effort retry inline, ignore result.
          void forwardToCrm(submission, crmEnv as CrmEnv);
        }
      }
    } catch {
      // forwardToCrm never throws, but guard anyway — the lead is already saved.
    }
  }

  return { success: true, eventId, leadId };
}
