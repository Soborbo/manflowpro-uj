/**
 * Brevo (Sendinblue) email provider — fallback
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

export async function sendViaBrevo(
  apiKey: string,
  params: SendEmailParams,
): Promise<{ success: boolean; error?: string }> {
  if (!apiKey) return { success: false, error: 'Brevo: no API key configured' };
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: params.from },
        to: [{ email: params.to }],
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text,
        replyTo: params.replyTo ? { email: params.replyTo } : undefined,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { success: false, error: `Brevo ${res.status}: ${body.slice(0, 200)}` };
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}
