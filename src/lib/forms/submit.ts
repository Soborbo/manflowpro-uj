/**
 * Main form submission handler
 * Pipeline: parse → honeypot → validate → turnstile → rate limit → dedupe →
 *           sheets → email → CRM → mark dedupe
 *
 * Every gate that can fail for infrastructure reasons (Turnstile siteverify,
 * KV) fails OPEN and reports. The one thing this pipeline must never do is
 * lose a lead.
 */

import { contactSchema, exitCaptureSchema } from './schemas';
import { sanitizeInput, sanitizeMultiline, sanitizeHeaderValue } from './sanitize';
import { verifyTurnstile } from './turnstile';
import { checkRateLimit, type RateLimiterBinding } from './rate-limit';
import { findRecentSubmission, markSubmitted } from './dedupe';
import { appendRow } from './sheets';
import { sendEmail } from './email/send';
import { forwardToCrm, isCrmConfigured, type CrmEnv } from './crm';
import { config } from '../../config';
import type { FormSubmission } from './types';
import { correctEmailTypos } from './email-typos';
import {
  customerConfirmationHtml,
  customerConfirmationText,
  adminSubject,
  adminNotificationHtml,
  adminNotificationText,
} from './email-templates';
import { reportServerError } from '../errors/report';
import { newRequestId } from './logger';
import { t } from '../../i18n/utils';

interface Env extends Partial<CrmEnv> {
  RATE_LIMIT_KV: KVNamespace;
  /** Optional Cloudflare Rate Limiting binding — atomic when present. */
  RATE_LIMITER?: RateLimiterBinding;
  RESEND_API_KEY: string;
  BREVO_API_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL: string;
  GOOGLE_PRIVATE_KEY: string;
  GOOGLE_SHEET_ID: string;
  /**
   * Tab name inside the sheet. Defaults to 'Sheet1' — but a Google account in
   * a non-English locale creates 'Munkalap1'/'Feuille1'/…, and a mismatched
   * name 400s every append (SHEETS-WRITE-001; the lead itself is safe).
   */
  GOOGLE_SHEET_TAB?: string;
}

export interface SubmitOptions {
  /**
   * `ctx.waitUntil` from the route, when available. Used to finish a durable
   * background CRM re-delivery after a transient failure without holding the
   * response open. Omit in tests / non-Workers runtimes.
   */
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Correlation id shared with the route logger and every error report. */
  requestId?: string;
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

const SOURCE = '/api/contact';
const HONEYPOT_FIELD = 'website';

const SECURITY_CHECK_MESSAGE = t('form.errors.securityCheck');
const RATE_LIMITED_MESSAGE = t('form.errors.rateLimited');

/**
 * Cloudflare gives a Worker a limited post-response allowance. The default CRM
 * schedule (1s+5s+30s plus 4×6s timeouts ≈ 60s) overruns it, so the last retry
 * is killed mid-flight with no trace. This budget worst-cases at ~17s.
 */
const BACKGROUND_RETRY_DELAYS_MS = [1000, 4000];
const BACKGROUND_TIMEOUT_MS = 4000;

interface ParsedForm {
  raw: Record<string, string>;
  honeypot: boolean;
}

/**
 * `Object.fromEntries(formData)` hands zod a File object for any multipart file
 * part (surfacing as an unreadable type error) and silently keeps only the LAST
 * value of a repeated key — which lets a bot neutralise the honeypot by sending
 * `website=spam&website=`.
 */
/** IPv4: drop the last octet; IPv6: keep the first three hextets. */
function maskIp(ip: string): string {
  if (ip === 'unknown') return ip;
  if (ip.includes('.')) return ip.replace(/\.\d+$/, '.x');
  return `${ip.split(':').slice(0, 3).join(':')}::x`;
}

function parseFormData(formData: FormData): ParsedForm {
  const raw: Record<string, string> = {};
  let honeypot = false;

  for (const [key, value] of formData.entries()) {
    // A file part cannot satisfy any field in the schema; treat it as absent so
    // the visitor gets the real "please enter your name", not a type error.
    if (typeof value !== 'string') continue;
    if (key === HONEYPOT_FIELD && value.length > 0) honeypot = true;
    // The hidden-input + checkbox idiom means a later value wins, but an empty
    // repeat must never erase a real one.
    if (value !== '' || !(key in raw)) raw[key] = value;
  }

  return { raw, honeypot };
}

export async function handleFormSubmission(
  formData: FormData,
  env: Env,
  request: Request,
  options: SubmitOptions = {},
): Promise<SubmitResult> {
  const { waitUntil, requestId = newRequestId() } = options;
  const { raw, honeypot } = parseFormData(formData);

  // 1. Honeypot — answer exactly like a success so the trap is not confirmed to
  //    the bot. Nothing is stored, no mail is sent. NO eventId: the browser
  //    fires its conversion only on a server-returned id, so a discarded
  //    submission can never become a counted lead in GA4/Ads/Meta.
  if (honeypot) {
    reportServerError('FORM-HONEY-001', 'Honeypot filled', SOURCE, { fieldValue: 'redacted', requestId });
    return { success: true };
  }

  // 2. Validate — the exit prompt's schema differs in exactly one field:
  //    email is optional (asking a LEAVING visitor for an email is the
  //    friction that made them leave).
  const isExitCapture = raw.request_type === 'exit-callback';
  const parsed = (isExitCapture ? exitCaptureSchema : contactSchema).safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    reportServerError('FORM-ZOD-003', issue.message, SOURCE, {
      fieldName: String(issue.path[0] ?? ''),
      fieldType: issue.code,
      requestId,
    });
    return { success: false, error: issue.message, code: 'FORM-ZOD-003' };
  }

  const data = parsed.data;
  // Typo-corrected address up front: it is what gets stored, emailed AND
  // fingerprinted, so jane@gmial.com and jane@gmail.com are one lead, not two.
  // Empty ONLY for exit-callback captures (email is optional there).
  const email = data.email ? correctEmailTypos(data.email.toLowerCase().trim()) : '';
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

  // Callback requests (quote-result CTA) and exit captures share the pipeline
  // but carry their own formId: it scopes the dedupe fingerprint (a callback
  // minutes after the quote POST must NOT be swallowed as a duplicate of it)
  // and flips the admin notification to the drop-everything red theme.
  const isCallback = data.request_type === 'callback' || isExitCapture;
  const formId = isExitCapture ? 'quote-exit' : data.request_type === 'callback' ? 'quote-callback' : 'contact';
  const adminTheme = isCallback ? ('callback' as const) : ('regular' as const);

  // Dedupe identity: email when we have one, otherwise the (already
  // normalised) phone number — an email-less exit capture must still not
  // double-deliver on a double click.
  const dedupeId = email || data.phone;

  // 3. Turnstile verification (mandatory when secret key is configured)
  if (env.TURNSTILE_SECRET_KEY) {
    const token = data['cf-turnstile-response'];
    if (!token) {
      // No token means the widget never ran — a blocked challenges.cloudflare.com,
      // an extension, a panel the visitor never reached. Doctrine: that is our
      // problem, not theirs. Report it (an absent token on EVERY submission is
      // an outage the operator has to be able to see) and let the lead through;
      // the honeypot and the rate limit still stand behind this.
      reportServerError('TURN-TOKEN-001', 'Turnstile token absent — widget never solved', SOURCE, {
        errorMessage: 'missing-input-response',
        requestId,
      });
    } else {
      const verdict = await verifyTurnstile(token, env.TURNSTILE_SECRET_KEY, ip === 'unknown' ? undefined : ip, {
        expectedHostname: new URL(request.url).hostname,
      });
      if (verdict.unavailable) {
        // Doctrine: a siteverify outage, a bad secret key or a replayed
        // (single-use) token is our problem, never the visitor's. Report it and
        // let the lead through.
        reportServerError('TURN-VERIFY-003', verdict.errorCodes.join(',') || 'siteverify unavailable', SOURCE, {
          errorMessage: verdict.errorCodes.join(',') || 'unknown',
          requestId,
        });
      } else if (!verdict.success) {
        reportServerError('TURN-VERIFY-001', 'Turnstile server verification failed', SOURCE, {
          errorCodes: verdict.errorCodes.join(',') || 'verify-failed',
          requestId,
        });
        return { success: false, error: SECURITY_CHECK_MESSAGE, code: 'TURN-VERIFY-001' };
      }
    }
  }

  // 4. Rate limit
  const rateResult = await checkRateLimit(env.RATE_LIMIT_KV, ip, 5, 3600, env.RATE_LIMITER);
  if (!rateResult.allowed) {
    // Masked IP: enough to tell one abuser from many in the report stream
    // without shipping a raw address — the one otherwise-unhashed identifier
    // in the pipeline — into console/tail logs.
    reportServerError('HTTP-429-001', 'Submission rate limit hit', SOURCE, { endpoint: SOURCE, ip: maskIp(ip), requestId });
    return { success: false, error: RATE_LIMITED_MESSAGE, code: 'HTTP-429-001' };
  }

  // 5. Dedupe — read-only here. The fingerprint is written at the very end,
  //    once the lead has actually been delivered, so a failed pipeline never
  //    locks the visitor out of retrying. A genuine repeat is answered as a
  //    success carrying the FIRST submission's event id: the visitor sees the
  //    thank-you page and the conversion deduplicates instead of double-counting.
  const alreadyDelivered = await findRecentSubmission(env.RATE_LIMIT_KV, dedupeId, formId);
  if (alreadyDelivered) {
    reportServerError('FORM-SUBMIT-003', 'Duplicate submission inside the dedupe window', SOURCE, {
      formId,
      timeSinceLast: 0,
      requestId,
    });
    return { success: true, eventId: alreadyDelivered, code: 'FORM-SUBMIT-003' };
  }

  // 6. Normalise inputs. NO entity escaping here — the email templates escape
  //    at the output boundary, and Sheets formula injection is prevented by
  //    valueInputOption=RAW in sheets.ts, not by anything done to the string.
  //    The event id is the shared browser↔server dedup key: use the hidden
  //    field when present, otherwise mint one server-side (the response returns
  //    it so the browser conversion reuses the SAME id — never a fresh one,
  //    which would double-count the lead).
  const eventId = data.event_id ? sanitizeInput(data.event_id) : crypto.randomUUID();
  const submission: FormSubmission = {
    leadId: crypto.randomUUID(),
    formId,
    sourcePage: sanitizeInput(data.source_page || ''),
    name: sanitizeInput(data.name),
    email,
    phone: sanitizeInput(data.phone),
    postcode: data.postcode ? sanitizeInput(data.postcode) : undefined,
    message: data.message ? sanitizeMultiline(data.message) || undefined : undefined,
    consent: true,
    marketingConsent: data.marketing_consent === 'true',
    utmSource: data.utm_source ? sanitizeInput(data.utm_source) : undefined,
    utmMedium: data.utm_medium ? sanitizeInput(data.utm_medium) : undefined,
    utmCampaign: data.utm_campaign ? sanitizeInput(data.utm_campaign) : undefined,
    utmContent: data.utm_content ? sanitizeInput(data.utm_content) : undefined,
    utmTerm: data.utm_term ? sanitizeInput(data.utm_term) : undefined,
    utmId: data.utm_id ? sanitizeInput(data.utm_id) : undefined,
    utmSourcePlatform: data.utm_source_platform ? sanitizeInput(data.utm_source_platform) : undefined,
    utmCreativeFormat: data.utm_creative_format ? sanitizeInput(data.utm_creative_format) : undefined,
    utmMarketingTactic: data.utm_marketing_tactic ? sanitizeInput(data.utm_marketing_tactic) : undefined,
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
    env.GOOGLE_SHEET_TAB || 'Sheet1',
  ).catch((err: unknown) => {
    // Non-blocking — report to the pipeline but don't fail the submission
    reportServerError('SHEETS-WRITE-001', err instanceof Error ? err.message : String(err), SOURCE, {
      sheetName: 'leads',
      requestId,
    });
  }) : Promise.resolve();

  // 8. Send emails — use config for addresses, sanitize subject
  const adminRows: Array<[string, string]> = [
    [t('emails.adminLabels.name'), submission.name],
    [t('emails.adminLabels.email'), submission.email],
    [t('emails.adminLabels.phone'), submission.phone],
    [t('emails.adminLabels.postcode'), submission.postcode || ''],
    [t('emails.adminLabels.message'), submission.message || ''],
    [t('emails.adminLabels.page'), submission.sourcePage],
    [t('emails.adminLabels.source'), [submission.utmSource, submission.utmMedium].filter(Boolean).join(' / ')],
    [t('emails.adminLabels.campaign'), submission.utmCampaign || ''],
    [t('emails.adminLabels.heardAbout'), submission.heardAbout || ''],
    [t('emails.adminLabels.referrer'), submission.referrer || ''],
    [t('emails.adminLabels.time'), submission.timestamp],
  ];

  const emailResult = await sendEmail(
    {
      to: config.forms.notificationEmail,
      from: `noreply@${new URL(config.url).hostname}`,
      subject: adminSubject(adminTheme, sanitizeHeaderValue(submission.name, 50)),
      html: adminNotificationHtml({ theme: adminTheme, rows: adminRows }),
      text: adminNotificationText({ theme: adminTheme, rows: adminRows }),
      replyTo: submission.email || undefined,
    },
    env.RESEND_API_KEY,
    env.BREVO_API_KEY,
  );

  // Wait for sheets write
  await sheetsPromise;

  if (!emailResult.success) {
    // CRITICAL in the fleet catalogue: both providers failed. Reported here
    // whatever happens next — but NOT returned yet: the CRM below is the
    // durable lead store, and abandoning the pipeline at this line is what
    // turns one email-provider incident into every lead of its duration being
    // lost outright.
    reportServerError('EMAIL-BOTH-001', emailResult.error || 'Resend and Brevo both failed', SOURCE, {
      resendError: emailResult.resendError || '',
      brevoError: emailResult.brevoError || '',
      formId: submission.formId,
      stage: 'admin-notification',
      requestId,
    });
  } else if (!isCallback) {
    // No customer confirmation for a callback request — the visitor already
    // has the quote email; a second mail saying "we'll call you" adds nothing.
    // Customer confirmation (trapezlemezes minta) — best-effort in the
    // background; links carry utm_source=email so a return click registers
    // as email traffic in attribution. Its failure never fails the lead, but it
    // is no longer swallowed: both providers being down is a CRITICAL condition
    // that will hit the NEXT lead's admin notification too. Skipped entirely
    // when the admin leg already proved both providers are down — a second
    // certain failure only doubles the paging.
    const confirmation = sendEmail(
      {
        to: submission.email,
        from: `noreply@${new URL(config.url).hostname}`,
        subject: t('emails.confirmSubject'),
        html: customerConfirmationHtml({ name: submission.name }),
        text: customerConfirmationText({ name: submission.name }),
        replyTo: config.forms.notificationEmail,
      },
      env.RESEND_API_KEY,
      env.BREVO_API_KEY,
    )
      .then((result) => {
        if (!result.success) {
          reportServerError('EMAIL-BOTH-001', result.error || 'Resend and Brevo both failed', SOURCE, {
            resendError: result.resendError || '',
            brevoError: result.brevoError || '',
            formId: submission.formId,
            stage: 'customer-confirmation',
            requestId,
          });
        }
      })
      .catch(() => undefined);
    if (waitUntil) waitUntil(confirmation);
  }

  // 9. Forward the lead to the CRM signed webhook. The CRM stores it AND — via
  //    the shared event_id — writes an initial_conversion outbox row that its
  //    cron dispatches to the event-gateway (durable ad conversion, off the
  //    request path). BEST-EFFORT: a CRM problem never fails the submission —
  //    the email above is the fallback record of the lead. The reverse is also
  //    true, which is why this runs even when the email leg failed: an accepted
  //    CRM lead IS the lead, and telling the visitor to call us instead would
  //    throw away a submission that is already stored.
  //
  //    Inline: a single fast attempt so a healthy CRM returns the lead_id in
  //    the response. On a transient failure, hand a budgeted re-delivery to
  //    waitUntil so the lead still reaches the CRM (idempotent on event_id).
  let leadId: string | undefined;
  let crmAccepted = false;
  const crmEnv = env as Partial<CrmEnv>;
  // Email-less exit captures skip the CRM leg entirely: the intake contract
  // requires customer.email, so the POST would only 400 and page the operator.
  // The admin notification IS the delivery for these.
  if (submission.email && isCrmConfigured(crmEnv as CrmEnv)) {
    try {
      const first = await forwardToCrm(submission, crmEnv as CrmEnv, {
        retryDelaysMs: [],
        timeoutMs: 3000,
        requestId,
      });
      if (first.ok) {
        leadId = first.leadId;
        crmAccepted = true;
      } else if (first.retriable) {
        if (waitUntil) {
          waitUntil(forwardToCrm(submission, crmEnv as CrmEnv, {
            retryDelaysMs: BACKGROUND_RETRY_DELAYS_MS,
            timeoutMs: BACKGROUND_TIMEOUT_MS,
            requestId,
          }));
        } else {
          // No background executor: a floating promise is cancelled the moment
          // the response returns, so this one bounded retry is awaited.
          const retry = await forwardToCrm(submission, crmEnv as CrmEnv, {
            retryDelaysMs: [],
            timeoutMs: 2000,
            requestId,
          });
          if (!retry.ok && retry.retriable) {
            reportServerError('CRM-WEBHOOK-001', retry.error || 'CRM delivery failed with no background executor', SOURCE, {
              status: retry.status ?? 0,
              attempts: first.attempts + retry.attempts,
              requestId,
            });
          }
        }
      }
      // Non-retriable responses are reported by forwardToCrm itself
      // (CRM-WEBHOOK-002) — reporting again here would double-page.
    } catch {
      // forwardToCrm never throws, but guard anyway — the lead is already saved.
    }
  }

  // 10. The lead is delivered when SOMETHING durable accepted it. Only if the
  //     notification email failed AND no CRM took it is there genuinely no
  //     record, and only then is the visitor asked to call. The CRITICAL
  //     EMAIL-BOTH-001 report is already out either way, so the operator learns
  //     the notification leg is down without the visitor paying for it.
  if (!emailResult.success && !crmAccepted) {
    return { success: false, error: config.forms.errorMessage, code: 'EMAIL-BOTH-001' };
  }

  // 11. Only now is the lead genuinely delivered, so the dedupe fingerprint is
  //     safe to write: a failed pipeline above leaves it unset and the visitor
  //     can resubmit immediately.
  await markSubmitted(env.RATE_LIMIT_KV, dedupeId, formId, eventId);

  return { success: true, eventId, leadId };
}
