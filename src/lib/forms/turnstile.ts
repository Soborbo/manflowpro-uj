/**
 * Cloudflare Turnstile server-side verification.
 *
 * The caller must be able to tell "this token is bad" from "we could not ask".
 * A siteverify outage, a 5xx, a timeout or a secret-key misconfiguration are
 * OUR problems — per the anti-abuse doctrine they fail OPEN toward the lead and
 * are reported. Only a verdict Cloudflare actually returned rejects a visitor.
 */

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * siteverify error codes that are NOT a bot verdict.
 *
 * `timeout-or-duplicate` is the one that matters most: a token is single-use,
 * so the moment any later stage of the pipeline fails and the visitor presses
 * submit again, the SAME token is replayed and Cloudflare answers with it. That
 * is a spent token, never evidence of a bot — treating it as one turns one
 * recoverable error into a permanent 403 for that visitor.
 */
const CONFIG_ERROR_CODES = new Set([
  'missing-input-secret',
  'invalid-input-secret',
  'bad-request',
  'internal-error',
  'timeout-or-duplicate',
]);

export interface TurnstileVerdict {
  /** True only when Cloudflare returned success AND the claims match. */
  success: boolean;
  /**
   * True when no verdict could be obtained (network, timeout, non-2xx, bad
   * JSON, or a secret-key/config error). The caller must let the lead through.
   */
  unavailable?: boolean;
  errorCodes: string[];
  /** Hostname the widget was solved on, when siteverify reported one. */
  hostname?: string;
  action?: string;
}

export interface VerifyOptions {
  /** Host the form was served from. Compared only when siteverify reports one. */
  expectedHostname?: string;
  /** Widget `data-action`. Compared only when both sides provide one. */
  expectedAction?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** `www.` and case are not a mismatch — the site answers on both. */
function hostMatches(reported: string, expected: string): boolean {
  const norm = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return norm(reported) === norm(expected);
}

export async function verifyTurnstile(
  token: string,
  secretKey: string,
  remoteip?: string,
  options: VerifyOptions = {},
): Promise<TurnstileVerdict> {
  if (!token) return { success: false, errorCodes: ['missing-input-response'] };
  // No secret configured is a deployment gap, never the visitor's fault.
  if (!secretKey) return { success: false, unavailable: true, errorCodes: ['missing-input-secret'] };

  const body = new URLSearchParams({ secret: secretKey, response: token });
  if (remoteip) body.set('remoteip', remoteip);

  const fetchImpl = options.fetchImpl ?? fetch;
  let result: { success?: boolean; hostname?: string; action?: string; 'error-codes'?: string[] };

  try {
    const res = await fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
    });
    if (!res.ok) {
      return { success: false, unavailable: true, errorCodes: [`http-${res.status}`] };
    }
    result = (await res.json()) as typeof result;
  } catch (err) {
    return {
      success: false,
      unavailable: true,
      errorCodes: [err instanceof Error ? err.name.toLowerCase() : 'network-error'],
    };
  }

  const errorCodes = Array.isArray(result['error-codes']) ? result['error-codes'] : [];
  const hostname = typeof result.hostname === 'string' && result.hostname ? result.hostname : undefined;
  const action = typeof result.action === 'string' && result.action ? result.action : undefined;

  if (result.success !== true) {
    return {
      success: false,
      unavailable: errorCodes.some((c) => CONFIG_ERROR_CODES.has(c)),
      errorCodes,
      hostname,
      action,
    };
  }

  // Claim checks. Both sides must supply a value — a siteverify response
  // without a hostname (or a caller without an expectation) is not a new
  // rejection path, it just skips the comparison.
  if (options.expectedHostname && hostname && !hostMatches(hostname, options.expectedHostname)) {
    return { success: false, errorCodes: [...errorCodes, 'hostname-mismatch'], hostname, action };
  }
  if (options.expectedAction && action && action !== options.expectedAction) {
    return { success: false, errorCodes: [...errorCodes, 'action-mismatch'], hostname, action };
  }

  return { success: true, errorCodes, hostname, action };
}
