/**
 * Email templates — ported from trapezlemezes.hu (src/emails/*) as the fleet
 * minta, generalised to siteConfig.
 *
 * Link tracking: every link back to the site carries
 *   ?utm_source=email&utm_medium=email&utm_campaign=<campaign>&src=email
 * so a click registers as email traffic end-to-end: the landing capture
 * (persistence.ts) picks up the utm_source and it flows into the CRM
 * attribution; `src=email` is kept for the trapezlemezes `from_email`
 * callback convention.
 */

import { config } from '../../config/siteConfig.example';
import { escapeHtml } from './sanitize';
import { t } from '../../i18n/utils';

export function withEmailTracking(url: string, campaign: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}utm_source=email&utm_medium=email&utm_campaign=${encodeURIComponent(campaign)}&src=email`;
}

interface ConfirmationProps {
  name: string;
  /** Link target — the quote result URL when there is one, else the site. */
  url?: string;
  campaign?: string;
}

/** Plain-text part (deliverability: always send text + HTML). */
export function customerConfirmationText({ name, url, campaign = 'lead-confirmation' }: ConfirmationProps): string {
  const tracked = withEmailTracking(url || config.url, campaign);
  const person = config.people[0];
  return `${t('emails.greeting', { name })}

${t('emails.intro')}

${tracked}

${t('emails.replyHint')}

${config.contact.phoneDisplay}

${t('emails.closing')}

--
${person ? `${person.name}\n${person.jobTitle || person.role || ''}\n` : ''}${config.name}`;
}

/** HTML part — trapezlemezes card layout: greeting → CTA button → reply hint → phone → signature. */
export function customerConfirmationHtml({ name, url, campaign = 'lead-confirmation' }: ConfirmationProps): string {
  const tracked = withEmailTracking(url || config.url, campaign);
  const person = config.people[0];
  const accent = '#2563eb';
  return `<!DOCTYPE html>
<html lang="${config.locale.split('-')[0]}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />
<meta name="x-apple-disable-message-reformatting" />
</head>
<body style="margin:0;padding:0;background-color:#f7f7f7;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#333;">
<div style="max-width:560px;margin:0 auto;padding:30px 15px;">
<div style="background:#ffffff;border-radius:8px;padding:30px 28px;border:1px solid #e8e8e8;">

<p style="margin:0 0 18px;">${escapeHtml(t('emails.greeting', { name }))}</p>

<p style="margin:0 0 18px;">${escapeHtml(t('emails.intro'))}</p>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 22px;">
<tr>
<td align="center" style="border-radius:6px;background-color:${accent};">
<a href="${tracked}" style="display:inline-block;padding:14px 30px;background-color:${accent};color:#ffffff;font-weight:bold;font-size:16px;text-decoration:none;border-radius:6px;mso-padding-alt:14px 30px;">${escapeHtml(t('emails.cta'))}</a>
</td>
</tr>
</table>

<p style="margin:0 0 18px;">${escapeHtml(t('emails.replyHint'))}</p>

<p style="margin:0 0 18px;">${escapeHtml(t('emails.phoneHint'))}</p>

<p style="margin:0 0 22px;text-align:center;">
<a href="tel:${config.contact.phone}" style="color:${accent};font-size:22px;font-weight:bold;text-decoration:none;">${escapeHtml(config.contact.phoneDisplay)}</a>
</p>

<p style="margin:0 0 18px;">${escapeHtml(t('emails.closing'))}</p>

${person ? `<div style="border-top:1px solid #eee;padding-top:20px;margin-top:24px;">
<table cellpadding="0" cellspacing="0" border="0" align="center" style="border-collapse:collapse;margin:0 auto;">
<tr>
<td style="vertical-align:middle;font-size:14px;line-height:1.5;color:#555;text-align:left;">
<strong style="color:#333;">${escapeHtml(person.name)}</strong><br />
${escapeHtml(person.jobTitle || person.role || '')}<br />
${escapeHtml(config.name)}
</td>
</tr>
</table>
</div>` : ''}

</div>
</div>
</body>
</html>`.trim();
}

/**
 * Admin notification themes — trapezlemezes convention:
 *   red = callback request (drop everything, call now)
 *   green = high-value lead
 *   blue = regular lead
 */
export type AdminTheme = 'callback' | 'high-value' | 'regular';

const THEME_COLORS: Record<AdminTheme, { bg: string; labelKey: 'callback' | 'highValue' | 'regular'; emoji: string }> = {
  callback: { bg: '#dc2626', labelKey: 'callback', emoji: '🔴' },
  'high-value': { bg: '#16a34a', labelKey: 'highValue', emoji: '🟢' },
  regular: { bg: '#2563eb', labelKey: 'regular', emoji: '🔵' },
};

function themeLabel(theme: AdminTheme): string {
  return t(('emails.adminThemes.' + THEME_COLORS[theme].labelKey) as Parameters<typeof t>[0]);
}

export function adminSubject(theme: AdminTheme, name: string): string {
  const c = THEME_COLORS[theme];
  return `${c.emoji} ${themeLabel(theme)} — ${name}`;
}

/** Plain-text part for the admin notification (deliverability: text + HTML). */
export function adminNotificationText(opts: {
  theme: AdminTheme;
  rows: Array<[string, string]>;
}): string {
  const body = opts.rows
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  return `${themeLabel(opts.theme)}\n\n${body}`;
}

export function adminNotificationHtml(opts: {
  theme: AdminTheme;
  rows: Array<[string, string]>;
}): string {
  const c = THEME_COLORS[opts.theme];
  // `white-space:pre-wrap` on the VALUE cell: sanitizeMultiline exists to keep
  // the line breaks in the message, and the /quote/ funnel puts its whole
  // answer summary in that one field — HTML would otherwise collapse both into
  // one unreadable run-on line, in the only email an admin actually reads.
  const rowsHtml = opts.rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#666;white-space:nowrap;vertical-align:top;"><strong>${escapeHtml(k)}</strong></td><td style="padding:6px 0;white-space:pre-wrap;">${escapeHtml(v)}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f7f7f7;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#333;">
<div style="max-width:600px;margin:0 auto;padding:24px 12px;">
<div style="background:${c.bg};color:#fff;border-radius:8px 8px 0 0;padding:14px 20px;font-weight:bold;font-size:16px;">${c.emoji} ${themeLabel(opts.theme)}</div>
<div style="background:#fff;border:1px solid #e8e8e8;border-top:0;border-radius:0 0 8px 8px;padding:20px;">
<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;">
${rowsHtml}
</table>
</div>
</div>
</body>
</html>`.trim();
}
