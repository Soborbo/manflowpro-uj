import { describe, it, expect } from 'vitest';
import {
  escapeHtml,
  stripTags,
  sanitizeInput,
  sanitizeMultiline,
  sanitizeHeaderValue,
} from '../src/lib/forms/sanitize';
import { htmlToText } from '../src/lib/forms/email/send';
import { adminSubject, adminNotificationHtml, adminNotificationText } from '../src/lib/forms/email-templates';

describe('sanitizeInput', () => {
  it('does NOT entity-escape — escaping belongs at the output boundary', () => {
    // The returned value is what the CRM stores and what the Sheet row holds.
    expect(sanitizeInput("Sean O'Brien & Sons")).toBe("Sean O'Brien & Sons");
    expect(sanitizeInput('5" pipe, 3 > 2 & rising')).toBe('5" pipe, 3 > 2 & rising');
  });

  it('strips tags and leaves nothing tag-shaped behind', () => {
    expect(sanitizeInput('<b>Jane</b>')).toBe('Jane');
    expect(sanitizeInput('<script>alert(1)</script>Jane')).toBe('alert(1)Jane');
    expect(sanitizeInput('<<b>b>Jane<</b>/b>')).not.toContain('<');
  });

  it('folds every whitespace run — CR/LF included — into a single space', () => {
    expect(sanitizeInput('Jane\r\nDoe')).toBe('Jane Doe');
    expect(sanitizeInput('  Jane \t  Doe  ')).toBe('Jane Doe');
  });

  it('removes control characters and zero-width/BiDi marks', () => {
    const nul = String.fromCharCode(0);
    const zeroWidth = String.fromCharCode(0x200b);
    const rtlOverride = String.fromCharCode(0x202e);
    expect(sanitizeInput(`Ja${nul}ne${zeroWidth}Doe${rtlOverride}`)).toBe('JaneDoe');
  });
});

describe('sanitizeMultiline', () => {
  it('keeps paragraph breaks (the message field is the one place they matter)', () => {
    expect(sanitizeMultiline('Line one\n\nLine two')).toBe('Line one\n\nLine two');
  });

  it('collapses runs of blank lines and normalises CRLF', () => {
    expect(sanitizeMultiline('a\r\n\r\n\r\n\r\nb')).toBe('a\n\nb');
  });

  it('still strips tags and never escapes', () => {
    expect(sanitizeMultiline("<i>It's</i> fine")).toBe("It's fine");
  });
});

describe('sanitizeHeaderValue', () => {
  it('keeps ampersands intact — the old [&<>"\'] strip turned "Tom & Jerry" into "Tom amp; Jerry"', () => {
    expect(sanitizeHeaderValue('Tom & Jerry')).toBe('Tom & Jerry');
    expect(sanitizeHeaderValue("O'Brien")).toBe("O'Brien");
  });

  it('removes CR/LF so nothing can inject into the provider header field', () => {
    expect(sanitizeHeaderValue('Jane\r\nBcc: victim@example.com')).toBe('Jane Bcc: victim@example.com');
    expect(sanitizeHeaderValue('Jane\nDoe')).not.toContain('\n');
  });

  it('truncates to the requested length', () => {
    expect(sanitizeHeaderValue('a'.repeat(80), 50)).toHaveLength(50);
  });
});

describe('escapeHtml / stripTags', () => {
  it('escapes exactly once at the output boundary', () => {
    expect(escapeHtml("O'Brien & Co")).toBe('O&#39;Brien &amp; Co');
    // Double application is what the old ingest-time escaping produced.
    expect(escapeHtml(escapeHtml("O'Brien"))).toBe('O&amp;#39;Brien');
  });

  it('stripTags leaves text content', () => {
    expect(stripTags('<p>hello</p>')).toBe('hello');
  });
});

describe('email templates', () => {
  it('escapes an ingested apostrophe EXACTLY once in the admin HTML', () => {
    const name = sanitizeInput("Sean O'Brien & Sons");
    const html = adminNotificationHtml({ theme: 'regular', rows: [['Name', name]] });
    expect(html).toContain('Sean O&#39;Brien &amp; Sons');
    expect(html).not.toContain('&amp;#39;');
  });

  it('subject carries the raw name — provider APIs take it as a JSON string field', () => {
    expect(adminSubject('regular', sanitizeHeaderValue('Tom & Jerry'))).toContain('Tom & Jerry');
  });

  it('renders a plain-text admin part with the same rows and no markup', () => {
    const text = adminNotificationText({ theme: 'regular', rows: [['Name', 'Jane'], ['Postcode', '']] });
    expect(text).toContain('Name: Jane');
    expect(text).not.toContain('Postcode');
    expect(text).not.toContain('<');
  });
});

describe('htmlToText', () => {
  it('derives a readable text part so no mail goes out HTML-only', () => {
    const text = htmlToText('<div><p>Hello Jane</p><p>Bye &amp; thanks</p></div>');
    expect(text).toBe('Hello Jane\nBye & thanks');
  });

  it('drops script/style bodies', () => {
    expect(htmlToText('<style>p{color:red}</style><p>Hi</p>')).toBe('Hi');
  });
});
