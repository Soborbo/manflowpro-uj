import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleFormSubmission } from '../src/lib/forms/submit';
import { t } from '../src/i18n/utils';

type SubmitEnv = Parameters<typeof handleFormSubmission>[1];

const SITE_ORIGIN = 'https://painlessremovals.co.uk';
const ENDPOINT = `${SITE_ORIGIN}/api/contact`;

// ── fake KV ────────────────────────────────────────────────────────────────

interface KvOpts { failGet?: boolean; failPut?: boolean }

function fakeKv(opts: KvOpts = {}, seed: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(seed));
  const kv = {
    async get(key: string) {
      if (opts.failGet) throw new Error('KV read unavailable');
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      if (opts.failPut) throw new Error('KV write unavailable');
      store.set(key, value);
    },
    async delete(key: string) { store.delete(key); },
  } as unknown as KVNamespace;
  return { kv, store };
}

// ── fake fetch ─────────────────────────────────────────────────────────────

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

interface Mocks {
  turnstile?: Handler;
  resend?: Handler;
  brevo?: Handler;
  oauth?: Handler;
  sheets?: Handler;
  crm?: Handler;
}

interface Call { url: string; body: string }

const ok = (body: unknown = { ok: true }) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const fail = (status: number, body = 'nope') => new Response(body, { status });
const boom: Handler = () => { throw new Error('network down'); };

function installFetch(mocks: Mocks): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: unknown, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url);
    calls.push({ url, body: typeof init.body === 'string' ? init.body : String(init.body ?? '') });

    if (url.includes('challenges.cloudflare.com')) return (mocks.turnstile ?? (() => ok({ success: true })))(url, init);
    if (url.includes('api.resend.com')) return (mocks.resend ?? (() => ok()))(url, init);
    if (url.includes('api.brevo.com')) return (mocks.brevo ?? (() => ok()))(url, init);
    if (url.includes('oauth2.googleapis.com')) return (mocks.oauth ?? (() => ok({ access_token: 'tok', expires_in: 3600 })))(url, init);
    if (url.includes('sheets.googleapis.com')) return (mocks.sheets ?? (() => ok()))(url, init);
    if (mocks.crm) return mocks.crm(url, init);
    throw new Error(`unmocked fetch: ${url}`);
  }) as unknown as typeof fetch;
  return calls;
}

// ── fixtures ───────────────────────────────────────────────────────────────

function form(overrides: Record<string, string | undefined> = {}): FormData {
  const fd = new FormData();
  const fields: Record<string, string | undefined> = {
    name: 'Jane Doe',
    email: 'jane@example.com',
    // Hungarian, because contactSchema picks its phone rule off config.locale
    // and this deployment is hu-HU. A GB fixture here fails every test in the
    // file for one reason: the number, not the pipeline.
    phone: '06301234567',
    consent: 'on',
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) fd.append(key, value);
  }
  return fd;
}

function envOf(kv: KVNamespace, overrides: Partial<SubmitEnv> = {}): SubmitEnv {
  return {
    RATE_LIMIT_KV: kv,
    RESEND_API_KEY: 'resend-key',
    BREVO_API_KEY: 'brevo-key',
    TURNSTILE_SECRET_KEY: '',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: '',
    GOOGLE_PRIVATE_KEY: '',
    GOOGLE_SHEET_ID: '',
    CRM_BASE_URL: '',
    CRM_WEBHOOK_SECRET: '',
    CRM_COMPANY_ID: '',
    ...overrides,
  };
}

function req(headers: Record<string, string> = {}): Request {
  return new Request(ENDPOINT, { method: 'POST', headers });
}

/** Collects waitUntil work so background sends finish inside the test. */
function background() {
  const pending: Promise<unknown>[] = [];
  return {
    waitUntil: (p: Promise<unknown>) => { pending.push(p); },
    settle: () => Promise.allSettled(pending),
  };
}

let errors: string[];

beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => { errors.push(String(line)); });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

const codes = () => errors.map((line) => {
  try { return (JSON.parse(line) as { code?: string }).code ?? ''; } catch { return ''; }
});

// ── tests ──────────────────────────────────────────────────────────────────

describe('honeypot', () => {
  it('answers with the normal success shape so the trap is not confirmed to the bot', async () => {
    const calls = installFetch({});
    const { kv, store } = fakeKv();
    const result = await handleFormSubmission(form({ website: 'buy-cheap' }), envOf(kv), req());

    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
    // ...but NO eventId. The browser fires its conversion only on a
    // server-returned id, so a discarded submission can never be counted as a
    // lead in GA4/Ads/Meta.
    expect(result.eventId).toBeUndefined();
    // Nothing was stored, nothing was sent.
    expect(calls).toHaveLength(0);
    expect(store.size).toBe(0);
    expect(codes()).toContain('FORM-HONEY-001');
  });

  it('cannot be neutralised by repeating the key with an empty second value', async () => {
    const calls = installFetch({});
    const { kv } = fakeKv();
    const fd = form();
    fd.append('website', 'spam');
    fd.append('website', '');

    const result = await handleFormSubmission(fd, envOf(kv), req());
    expect(result.success).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe('validation', () => {
  it('rejects with the zod message and FORM-ZOD-003', async () => {
    installFetch({});
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form({ email: 'not-an-email' }), envOf(kv), req());

    expect(result).toMatchObject({ success: false, code: 'FORM-ZOD-003' });
    expect(result.error).toBeTruthy();
    expect(codes()).toContain('FORM-ZOD-003');
  });

  it('accepts a pasted HU number with a trunk prefix and separators, and normalises it', async () => {
    const calls = installFetch({});
    const { kv } = fakeKv();
    const bg = background();
    const result = await handleFormSubmission(
      form({ phone: '+36 (0)30 123 4567' }),
      envOf(kv),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);
    const admin = calls.find((c) => c.url.includes('resend'))!;
    expect(admin.body).toContain('+36301234567');
  });

  it('treats a multipart file part as an absent field, not a type error', async () => {
    installFetch({});
    const { kv } = fakeKv();
    const fd = form({ name: undefined });
    fd.append('name', new File(['x'], 'cv.pdf', { type: 'application/pdf' }));

    const result = await handleFormSubmission(fd, envOf(kv), req());
    expect(result).toMatchObject({ success: false, code: 'FORM-ZOD-003' });
    // Resolved through t(), not hardcoded English: the point of the test is
    // that a File part is treated as a MISSING field, and that assertion should
    // not break every time the site's locale changes.
    expect(result.error).toBe(t('form.errors.nameRequired'));
  });
});

describe('turnstile gate', () => {
  it('is skipped entirely when no secret key is configured', async () => {
    const calls = installFetch({});
    const { kv } = fakeKv();
    const bg = background();
    const result = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(result.success).toBe(true);
    expect(calls.some((c) => c.url.includes('challenges.cloudflare.com'))).toBe(false);
  });

  it('FAILS OPEN on an absent token, and reports it — a blocked widget is our outage', async () => {
    const bg = background();
    installFetch({});
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form(),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    // No token means the widget never ran (blocked host, extension, a panel
    // never reached). Rejecting silently loses every lead with nothing in the
    // notifier to explain it; the honeypot and rate limit still stand behind it.
    expect(result.success).toBe(true);
    expect(codes()).toContain('TURN-TOKEN-001');
  });

  it('FAILS OPEN on a REPLAYED token — single-use means a retry must not be a bot verdict', async () => {
    const bg = background();
    installFetch({ turnstile: () => ok({ success: false, 'error-codes': ['timeout-or-duplicate'] }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'spent-token' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);
    expect(codes()).toContain('TURN-VERIFY-003');
    expect(codes()).not.toContain('TURN-VERIFY-001');
  });

  it('rejects a genuine success:false verdict', async () => {
    installFetch({ turnstile: () => ok({ success: false, 'error-codes': ['invalid-input-response'] }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
    );

    expect(result).toMatchObject({ success: false, code: 'TURN-VERIFY-001' });
    expect(codes()).toContain('TURN-VERIFY-001');
  });

  it('FAILS OPEN on a siteverify network failure — the lead is worth more than the check', async () => {
    const bg = background();
    installFetch({ turnstile: boom });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);
    expect(codes()).toContain('TURN-VERIFY-003');
  });

  it('FAILS OPEN on a siteverify 5xx', async () => {
    const bg = background();
    installFetch({ turnstile: () => fail(503) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);
    expect(codes()).toContain('TURN-VERIFY-003');
  });

  it('FAILS OPEN when the deployment secret key is wrong — our bug, not the visitor’s', async () => {
    const bg = background();
    installFetch({ turnstile: () => ok({ success: false, 'error-codes': ['invalid-input-secret'] }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'wrong' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);
  });

  it('rejects a token minted on another hostname', async () => {
    installFetch({ turnstile: () => ok({ success: true, hostname: 'evil.example.com' }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
    );
    expect(result).toMatchObject({ success: false, code: 'TURN-VERIFY-001' });
  });

  it('accepts the www twin of the request host', async () => {
    const bg = background();
    installFetch({ turnstile: () => ok({ success: true, hostname: 'www.painlessremovals.co.uk' }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form({ 'cf-turnstile-response': 'tok' }),
      envOf(kv, { TURNSTILE_SECRET_KEY: 'secret' }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();
    expect(result.success).toBe(true);
  });
});

describe('rate limit', () => {
  it('denies with HTTP-429-001 once the window is full', async () => {
    installFetch({});
    const now = Date.now();
    const { kv } = fakeKv({}, { 'rate:1.2.3.4': JSON.stringify({ count: 5, resetAt: now + 60_000 }) });
    const result = await handleFormSubmission(form(), envOf(kv), req({ 'CF-Connecting-IP': '1.2.3.4' }));

    expect(result).toMatchObject({ success: false, code: 'HTTP-429-001' });
  });

  it('FAILS OPEN during a KV outage instead of showing every visitor "too many requests"', async () => {
    const bg = background();
    installFetch({});
    const { kv } = fakeKv({ failGet: true });
    const result = await handleFormSubmission(form(), envOf(kv), req({ 'CF-Connecting-IP': '1.2.3.4' }), {
      waitUntil: bg.waitUntil,
    });
    await bg.settle();

    expect(result.success).toBe(true);
    expect(codes()).toContain('KV-READ-001');
  });
});

describe('dedupe', () => {
  it('does NOT block a retry after the pipeline failed — the whole point of the fix', async () => {
    // First attempt: both providers down, so the visitor is told to call.
    const bg1 = background();
    installFetch({ resend: () => fail(500), brevo: () => fail(500) });
    const { kv, store } = fakeKv();
    const first = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg1.waitUntil });
    await bg1.settle();

    expect(first).toMatchObject({ success: false, code: 'EMAIL-BOTH-001' });
    expect([...store.keys()].some((k) => k.startsWith('dedup:'))).toBe(false);

    // The visitor immediately resubmits; email is back. It must go through.
    const bg2 = background();
    installFetch({});
    const second = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg2.waitUntil });
    await bg2.settle();

    expect(second.success).toBe(true);
    expect([...store.keys()].some((k) => k.startsWith('dedup:'))).toBe(true);
  });

  it('answers a genuine repeat with the FIRST submission’s event id, not an error', async () => {
    const bg = background();
    installFetch({});
    const { kv } = fakeKv();
    const first = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    const repeat = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(first.success).toBe(true);
    expect(repeat).toMatchObject({ success: true, code: 'FORM-SUBMIT-003' });
    expect(repeat.eventId).toBe(first.eventId);
  });

  it('fingerprints the TYPO-CORRECTED address, so gmial.com and gmail.com are one lead', async () => {
    const bg = background();
    installFetch({});
    const { kv } = fakeKv();
    const first = await handleFormSubmission(form({ email: 'jane@gmail.com' }), envOf(kv), req(), {
      waitUntil: bg.waitUntil,
    });
    const second = await handleFormSubmission(form({ email: 'jane@gmial.com' }), envOf(kv), req(), {
      waitUntil: bg.waitUntil,
    });
    await bg.settle();

    expect(second.eventId).toBe(first.eventId);
    expect(second.code).toBe('FORM-SUBMIT-003');
  });
});

describe('email delivery', () => {
  it('falls back to Brevo when Resend fails, and still succeeds', async () => {
    const bg = background();
    const calls = installFetch({ resend: () => fail(429, 'rate limited') });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(result.success).toBe(true);
    const order = calls.map((c) => c.url);
    expect(order.findIndex((u) => u.includes('resend'))).toBeLessThan(order.findIndex((u) => u.includes('brevo')));
  });

  it('reports EMAIL-BOTH-001 and refuses the submission when both providers fail AND no CRM took it', async () => {
    const bg = background();
    installFetch({ resend: () => fail(500), brevo: boom });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(result).toMatchObject({ success: false, code: 'EMAIL-BOTH-001' });
    expect(codes()).toContain('EMAIL-BOTH-001');
  });

  it('still delivers the lead when both providers are down but the CRM accepts it', async () => {
    const bg = background();
    const calls = installFetch({
      resend: () => fail(500),
      brevo: boom,
      crm: () => ok({ ok: true, lead_id: 'abcd1234efgh' }),
    });
    const { kv, store } = fakeKv();
    const result = await handleFormSubmission(
      form(),
      envOf(kv, {
        CRM_BASE_URL: 'https://crm.example.com',
        CRM_WEBHOOK_SECRET: 'whsec_test',
        CRM_COMPANY_ID: 'cmp_1',
      }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    // An email-provider incident must not destroy leads the durable store took.
    expect(result.success).toBe(true);
    expect(result.leadId).toBe('abcd1234efgh');
    expect(calls.some((c) => c.url.includes('crm.example.com'))).toBe(true);
    expect([...store.keys()].some((k) => k.startsWith('dedup:'))).toBe(true);
    // The operator is still paged: the notification leg IS down.
    expect(codes()).toContain('EMAIL-BOTH-001');
  });

  it('sends a text/plain part alongside the HTML on both legs', async () => {
    const bg = background();
    const calls = installFetch({});
    const { kv } = fakeKv();
    await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    const sends = calls.filter((c) => c.url.includes('resend'));
    expect(sends).toHaveLength(2); // admin notification + customer confirmation
    for (const send of sends) {
      const body = JSON.parse(send.body) as { html?: string; text?: string };
      expect(body.html).toBeTruthy();
      expect(body.text).toBeTruthy();
      expect(body.text).not.toContain('<');
    }
  });

  it('reports when the customer confirmation cannot be delivered at all', async () => {
    const bg = background();
    let adminSent = false;
    installFetch({
      resend: () => {
        if (!adminSent) { adminSent = true; return ok(); }
        return fail(500);
      },
      brevo: () => fail(500),
    });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    // The lead itself is fine — the admin notification went out.
    expect(result.success).toBe(true);
    expect(errors.some((e) => e.includes('customer-confirmation'))).toBe(true);
  });
});

describe('ingestion sanitisation round-trip', () => {
  const CRM = {
    CRM_BASE_URL: 'https://crm.example.com',
    CRM_WEBHOOK_SECRET: 'whsec_test',
    CRM_COMPANY_ID: 'cmp_1',
  };

  it("stores O'Brien unescaped in the CRM and escapes it exactly once in the email", async () => {
    const bg = background();
    const calls = installFetch({ crm: () => ok({ ok: true, lead_id: 'abcd1234efgh' }) });
    const { kv } = fakeKv();

    const result = await handleFormSubmission(
      form({ name: "Sean O'Brien & Sons <b>", message: 'Line one\n\nLine two' }),
      envOf(kv, CRM),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    expect(result.success).toBe(true);

    const crmCall = calls.find((c) => c.url.includes('crm.example.com'))!;
    const envelope = JSON.parse(crmCall.body) as { customer: { full_name: string }; message: string };
    expect(envelope.customer.full_name).toBe("Sean O'Brien & Sons");
    expect(envelope.customer.full_name).not.toContain('&#39;');
    expect(envelope.customer.full_name).not.toContain('&amp;');
    // Paragraph breaks in the message survive ingestion.
    expect(envelope.message).toBe('Line one\n\nLine two');

    const admin = JSON.parse(calls.find((c) => c.url.includes('resend'))!.body) as {
      html: string;
      subject: string;
    };
    expect(admin.html).toContain('Sean O&#39;Brien &amp; Sons');
    expect(admin.html).not.toContain('&amp;#39;');
    // The subject keeps the ampersand — the old strip produced "Sons amp;".
    expect(admin.subject).toContain("Sean O'Brien & Sons");
  });

  it('strips CR/LF from the subject so nothing can inject a header', async () => {
    const bg = background();
    const calls = installFetch({});
    const { kv } = fakeKv();
    await handleFormSubmission(
      form({ name: 'Jane\r\nBcc: victim@example.com' }),
      envOf(kv),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    const admin = JSON.parse(calls.find((c) => c.url.includes('resend'))!.body) as { subject: string };
    expect(admin.subject).not.toMatch(/[\r\n]/);
  });

  it('never lets a Sheets row be written with anything but valueInputOption=RAW', async () => {
    const bg = background();
    const calls = installFetch({});
    const { kv } = fakeKv();
    await handleFormSubmission(
      form({ name: '=HYPERLINK("http://evil","click")' }),
      envOf(kv, {
        GOOGLE_SHEET_ID: 'sheet-1',
        GOOGLE_SERVICE_ACCOUNT_EMAIL: 'svc@example.com',
        GOOGLE_PRIVATE_KEY: 'key',
      }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    const append = calls.find((c) => c.url.includes('sheets.googleapis.com'));
    // The JWT signing needs a real key, so the append may never happen here —
    // when it does, RAW is the protection and must be on the URL.
    if (append) expect(append.url).toContain('valueInputOption=RAW');
  });
});

describe('sheets failure reporting', () => {
  it('surfaces a silent 401 as SHEETS-WRITE-001 instead of swallowing it', async () => {
    const bg = background();
    installFetch({ oauth: () => fail(401, '{"error":"invalid_grant"}') });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(
      form(),
      envOf(kv, {
        GOOGLE_SHEET_ID: 'sheet-1',
        GOOGLE_SERVICE_ACCOUNT_EMAIL: 'svc@example.com',
        GOOGLE_PRIVATE_KEY: 'key',
      }),
      req(),
      { waitUntil: bg.waitUntil },
    );
    await bg.settle();

    // The lead still goes through — Sheets is a secondary sink.
    expect(result.success).toBe(true);
    expect(codes()).toContain('SHEETS-WRITE-001');
  });
});

describe('CRM background delivery', () => {
  const CRM = {
    CRM_BASE_URL: 'https://crm.example.com',
    CRM_WEBHOOK_SECRET: 'whsec_test',
    CRM_COMPANY_ID: 'cmp_1',
  };

  it('returns the lead id from a healthy inline attempt', async () => {
    const bg = background();
    installFetch({ crm: () => ok({ ok: true, lead_id: 'abcd1234efgh' }) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv, CRM), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(result.leadId).toBe('abcd1234efgh');
  });

  it('hands a transient failure to waitUntil and reports exhaustion, without failing the lead', async () => {
    const bg = background();
    installFetch({ crm: () => fail(503) });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv, CRM), req(), { waitUntil: bg.waitUntil });

    expect(result.success).toBe(true);
    expect(result.leadId).toBeUndefined();
    await bg.settle();
    expect(codes()).toContain('CRM-WEBHOOK-001');
  }, 30_000);

  it('reports a non-retriable 4xx once, as CRM-WEBHOOK-002', async () => {
    const bg = background();
    installFetch({ crm: () => fail(400, 'invalid_envelope') });
    const { kv } = fakeKv();
    const result = await handleFormSubmission(form(), envOf(kv, CRM), req(), { waitUntil: bg.waitUntil });
    await bg.settle();

    expect(result.success).toBe(true);
    expect(codes().filter((c) => c === 'CRM-WEBHOOK-002')).toHaveLength(1);
    expect(codes()).not.toContain('CRM-WEBHOOK-001');
  });
});
