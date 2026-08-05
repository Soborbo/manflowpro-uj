/**
 * Resend email provider
 */

interface SendEmailParams {
  to: string;
  from: string;
  subject: string;
  html: string;
  /** text/plain alternative — always sent; HTML-only mail is spam-filtered. */
  text?: string;
  replyTo?: string;
}

export async function sendViaResend(
  apiKey: string,
  params: SendEmailParams,
): Promise<{ success: boolean; error?: string }> {
  if (!apiKey) return { success: false, error: 'Resend: no API key configured' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: params.from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
        reply_to: params.replyTo,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { success: false, error: `Resend ${res.status}: ${body.slice(0, 200)}` };
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}
