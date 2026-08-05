/**
 * Input normalisation (ingestion) and HTML escaping (output).
 *
 * ESCAPING BELONGS AT THE OUTPUT BOUNDARY ONLY. `sanitizeInput` runs at
 * ingestion, so it must NOT produce entities: the value it returns is what the
 * CRM stores, what the Sheets row contains and what `escapeHtml` later escapes
 * in the email templates. Escaping here would store "O&#39;Brien" in the CRM
 * and render it double-escaped in both mails.
 */

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Output-boundary escape. The ONLY place entities are introduced. */
export function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] || char);
}

/**
 * Removes tag-shaped runs. Applied repeatedly because a single pass turns
 * `<<b>b>` back into a live `<b>`; bounded so a crafted input cannot spin.
 */
export function stripTags(str: string): string {
  let out = str;
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/<[^>]*>/g, '');
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * C0/C1 controls plus zero-width, BiDi and line/paragraph separators. Tab, CR
 * and LF are deliberately left in for the whitespace pass to fold. Built from a
 * string so the source file stays free of literal control characters.
 */
const CONTROL_CHARS = new RegExp(
  '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F' +
    '\\u200B-\\u200F\\u2028\\u2029\\u202A-\\u202E\\uFEFF]',
  'g',
);

function stripControlChars(str: string): string {
  return str.replace(CONTROL_CHARS, '');
}

/**
 * Single-line ingestion normalisation: no tags, no control characters, every
 * whitespace run (including CR/LF) folded to one space, trimmed. No entities —
 * see the file header.
 */
export function sanitizeInput(str: string): string {
  return stripControlChars(stripTags(str)).replace(/\s+/g, ' ').trim();
}

/**
 * Same, but paragraph breaks survive — the message field is the one place a
 * visitor's line breaks carry meaning. Runs of blank lines collapse to one.
 */
export function sanitizeMultiline(str: string): string {
  return stripControlChars(stripTags(str))
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

/**
 * A value safe to place in a mail header (subject, display name). CR/LF are
 * removed rather than escaped — they are the header-injection vector, and the
 * provider APIs take the subject as a JSON string field. Entities are NOT
 * stripped: "Tom & Jerry" must stay "Tom & Jerry", not become "Tom amp; Jerry".
 */
export function sanitizeHeaderValue(str: string, maxLength = 78): string {
  return sanitizeInput(str).slice(0, maxLength).trim();
}
