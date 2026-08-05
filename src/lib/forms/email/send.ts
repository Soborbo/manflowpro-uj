/**
 * Unified email sender — Resend primary, Brevo fallback.
 *
 * Every message goes out multipart: a text/plain alternative is derived from
 * the HTML when the caller does not supply one, because HTML-only mail is
 * penalised by spam filters and unreadable in text-only clients.
 */

import { sendViaResend } from './resend';
import { sendViaBrevo } from './brevo';
import { reportServerError } from '../../errors/report';

interface EmailParams {
  to: string;
  from: string;
  subject: string;
  html: string;
  /** Explicit text/plain part. Derived from `html` when omitted. */
  text?: string;
  replyTo?: string;
}

export interface EmailResult {
  success: boolean;
  provider: 'resend' | 'brevo' | 'none';
  error?: string;
  /** Per-provider errors, for the EMAIL-BOTH-001 report context. */
  resendError?: string;
  brevoError?: string;
}

const BLOCK_TAGS = /<\/(?:p|div|tr|h[1-6]|li|table)>/gi;

/** Last-resort text part: block boundaries become newlines, tags disappear. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK_TAGS, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

export async function sendEmail(
  params: EmailParams,
  resendApiKey: string,
  brevoApiKey: string,
): Promise<EmailResult> {
  if (!resendApiKey && !brevoApiKey) {
    reportServerError('EMAIL-CFG-001', 'No email provider API key is configured', 'forms/email/send', {
      hasResendKey: false,
      hasBrevoKey: false,
    });
    return { success: false, provider: 'none', error: 'No email provider configured' };
  }

  const withText = { ...params, text: params.text || htmlToText(params.html) };

  // Try Resend first
  const resendResult = await sendViaResend(resendApiKey, withText);
  if (resendResult.success) {
    return { success: true, provider: 'resend' };
  }
  reportServerError('RESEND-SEND-001', resendResult.error || 'Resend send failed', 'forms/email/send', {
    statusCode: 0,
    attempt: 1,
  });

  // Fallback to Brevo
  const brevoResult = await sendViaBrevo(brevoApiKey, withText);
  if (brevoResult.success) {
    return { success: true, provider: 'brevo' };
  }

  // Both failed
  return {
    success: false,
    provider: 'none',
    error: `Resend: ${resendResult.error}. Brevo: ${brevoResult.error}`,
    resendError: resendResult.error,
    brevoError: brevoResult.error,
  };
}
