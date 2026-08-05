/**
 * Deduplication — suppresses a repeat of the same email+formId inside a short
 * window (double-click, or a lost response the visitor retries), NOT a retry
 * after a failure.
 *
 * The fingerprint is written by `markSubmitted` AFTER the pipeline has actually
 * delivered the lead. Writing it at check time meant a failed pipeline ("please
 * call us") locked the visitor out of resubmitting for the whole window, and
 * that lead was simply gone.
 *
 * The stored value is the original submission's conversion event id, so a
 * duplicate can be answered with the SAME id: the visitor gets the normal
 * thank-you page and the browser conversion deduplicates against the first one
 * instead of double-counting.
 *
 * KV problems fail OPEN in both directions — a duplicate lead is cheaper than a
 * lost one.
 */

import { reportServerError } from '../errors/report';

async function sha256(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Hashed so no raw email address is ever stored as a KV key. */
async function dedupeKey(email: string, formId: string): Promise<string> {
  return `dedup:${await sha256(`${email.toLowerCase().trim()}:${formId}`)}`;
}

/**
 * The event id of a delivered submission for this email+formId still inside the
 * window, or null. Never throws.
 */
export async function findRecentSubmission(
  kv: KVNamespace | undefined,
  email: string,
  formId: string,
): Promise<string | null> {
  if (!kv) return null;
  try {
    return await kv.get(await dedupeKey(email, formId));
  } catch (err) {
    reportServerError('KV-READ-001', err instanceof Error ? err.message : String(err), 'forms/dedupe', {
      key: 'dedup',
      errorMessage: String(err),
    });
    return null;
  }
}

/** Call ONLY once the lead has been delivered. Never throws. */
export async function markSubmitted(
  kv: KVNamespace | undefined,
  email: string,
  formId: string,
  eventId: string,
  windowSeconds = 60,
): Promise<void> {
  if (!kv) return;
  try {
    // KV rejects an expirationTtl below 60s.
    await kv.put(await dedupeKey(email, formId), eventId, {
      expirationTtl: Math.max(60, windowSeconds),
    });
  } catch (err) {
    reportServerError('KV-WRITE-001', err instanceof Error ? err.message : String(err), 'forms/dedupe', {
      key: 'dedup',
      errorMessage: String(err),
    });
  }
}
