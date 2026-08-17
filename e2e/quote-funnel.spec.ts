import { test, expect, type Page } from '@playwright/test';

/**
 * The conversion contract, asserted in a real browser.
 *
 * Unit tests cover the server pipeline; `astro check` covers types. Neither can
 * see what this file sees: whether the funnel actually advances, whether the
 * POST actually leaves the tab, and what actually lands in `window.dataLayer`.
 * Every defect this file guards against shipped green once — a form `action`
 * missing its trailing slash (every lead 404'd), a conversion pushed for a
 * honeypot submission, a progress bar rendered inert, PII in the dataLayer.
 *
 * The network is stubbed at the boundary so the assertions are about the CLIENT
 * contract and do not need mail, KV or CRM credentials to run.
 */

const SERVER_EVENT_ID = '11111111-2222-4333-8444-555555555555';

/** Keys that must never appear in a dataLayer push, whatever the value. */
const PII_KEY = /(^|_)(email|phone|postcode|address|full_name|firstname|lastname)$/i;

interface DataLayerEntry {
  event?: string;
  event_id?: string;
  [key: string]: unknown;
}

/** Stub /api/contact and record what the client sent. Must run before submit. */
async function stubSubmit(page: Page, respondWith: Record<string, unknown> = {}) {
  await page.addInitScript(
    ({ eventId, extra }) => {
      const w = window as unknown as Record<string, unknown>;
      w.__posts = [];
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : String((input as Request)?.url ?? input);
        if (url.includes('/api/contact')) {
          const body =
            init?.body instanceof FormData
              ? Object.fromEntries(
                  [...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '[file]']),
                )
              : {};
          (w.__posts as unknown[]).push({
            at: Math.round(performance.now()),
            keepalive: Boolean(init?.keepalive),
            body,
          });
          return new Response(
            JSON.stringify({ success: true, eventId, leadId: 'LEAD-E2E-0001', ...extra }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return origFetch(input, init);
      };
    },
    { eventId: SERVER_EVENT_ID, extra: respondWith },
  );
}

/** Walk every step before the contact step, answering whatever it asks. */
async function advanceToContact(page: Page) {
  await page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const panel = () =>
      [...document.querySelectorAll<HTMLElement>('[data-step-panel]')]
        .filter((p) => p.offsetParent !== null)
        .pop() ?? null;

    for (let i = 0; i < 10; i++) {
      const p = panel();
      if (!p) break;
      const id = p.dataset.stepPanel;
      if (id === 'contact') break;

      const radio = p.querySelector<HTMLInputElement>('input[type=radio]');
      const checkbox = p.querySelector<HTMLInputElement>('input[type=checkbox]');
      const date = p.querySelector<HTMLInputElement>('input[type=date]');
      const text = p.querySelector<HTMLInputElement>('input[type=text], textarea');

      if (radio) (radio.closest('label') ?? radio).click();
      else if (checkbox) (checkbox.closest('label') ?? checkbox).click();
      else if (date) {
        date.value = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
        date.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (text) {
        // Hungarian: AddressInput puts pattern="[0-9]{4}" on the postcode
        // field for hu locales. A GB postcode fails that pattern, and because
        // the field lives on a step panel that is display:none by then, the
        // browser blocks the whole submit with "invalid form control ... is not
        // focusable" — no POST, no conversion, and nothing visibly wrong.
        text.value = '1135';
        text.dispatchEvent(new Event('input', { bubbles: true }));
        text.dispatchEvent(new Event('change', { bubbles: true }));
      }

      await sleep(320);
      if (panel()?.dataset.stepPanel === id) {
        const next = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
          (b) => b.offsetParent !== null && /continue|next/i.test(b.textContent ?? ''),
        );
        next?.click();
        await sleep(320);
      }
      if (panel()?.dataset.stepPanel === id) throw new Error(`stuck on step "${id}"`);
    }
  });

  await expect
    .poll(() => page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-step-panel]')]
        .filter((p) => p.offsetParent !== null)
        .pop()?.dataset.stepPanel,
    ))
    .toBe('contact');
}

async function fillContactAndSubmit(page: Page) {
  await page.evaluate(() => {
    const p = [...document.querySelectorAll<HTMLElement>('[data-step-panel]')]
      .filter((e) => e.offsetParent !== null)
      .pop()!;
    const set = (sel: string, value: string) => {
      const el = p.querySelector<HTMLInputElement>(sel);
      if (!el) return;
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('[name=name]', 'E2E Person');
    set('[name=email]', 'e2e.person@example.com');
    // Hungarian: client-validate picks its phone rule off config.locale, so a
    // GB number never passes validation here and the form never submits.
    set('[name=phone]', '06 30 123 4567');
    const consent = p.querySelector<HTMLInputElement>('[name=consent]');
    if (consent && !consent.checked) consent.click();
    p.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
  });
}

const dataLayer = (page: Page) =>
  page.evaluate(
    () => JSON.parse(JSON.stringify((window as unknown as { dataLayer: unknown[] }).dataLayer ?? [])) as DataLayerEntry[],
  );

test.describe('quote funnel', () => {
  test('posts to a trailing-slash action and carries the attribution field', async ({ page }) => {
    await page.goto('/quote/');

    // Assert the RULE for EVERY lead form on the page, not a form count.
    // The page grew a second one (the exit prompt) and a hardcoded count only
    // tells you the number changed — it never checked the new form at all.
    const leadForms = page.locator('form[action^="/api/contact"]');
    expect(await leadForms.count()).toBeGreaterThan(0);

    const forms = await leadForms.evaluateAll((nodes) =>
      nodes.map((node) => ({
        // trailingSlash: 'always'. Without the slash the POST 301s, the
        // browser drops the body, and every lead here is silently lost.
        action: node.getAttribute('action'),
        // The interstitial writes the answer here; with no such field the
        // "how did you find us" answer can never reach the CRM.
        hasHeardAbout: !!node.querySelector('[name="heard_about"]'),
      })),
    );

    for (const form of forms) {
      expect(form.action).toBe('/api/contact/');
      expect(form.hasHeardAbout).toBe(true);
    }
  });

  test('a completed funnel pushes exactly one conversion, on the server event_id, with no PII', async ({ page }) => {
    await stubSubmit(page);
    await page.goto('/quote/');

    await advanceToContact(page);
    await fillContactAndSubmit(page);

    await expect
      .poll(async () => (await dataLayer(page)).filter((e) => e.event === 'quote_calculator_submitted').length, {
        timeout: 15_000,
      })
      .toBe(1);

    const entries = await dataLayer(page);
    const conversion = entries.find((e) => e.event === 'quote_calculator_submitted')!;

    // The Pixel and the server CAPI leg deduplicate on this id. A locally
    // minted one silently double-counts every lead.
    expect(conversion.event_id).toBe(SERVER_EVENT_ID);

    const leaked = entries.flatMap((entry) =>
      Object.entries(entry)
        .filter(([k, v]) => PII_KEY.test(k) && typeof v === 'string' && v.length > 0)
        .map(([k]) => `${entry.event}.${k}`),
    );
    expect(leaked).toEqual([]);

    // The server leg is the one that carries the customer's details.
    const posts = await page.evaluate(() => (window as unknown as { __posts: { body: Record<string, string> }[] }).__posts);
    expect(posts).toHaveLength(1);
    expect(posts[0].body.email).toBe('e2e.person@example.com');
  });

  test('a discarded (honeypot) submission pushes no conversion', async ({ page }) => {
    // The server answers 200 for a honeypot hit so the bot learns nothing, but
    // omits eventId. A client that pushes anyway reports spam as revenue.
    await page.addInitScript(() => {
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : String((input as Request)?.url ?? input);
        if (url.includes('/api/contact')) {
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return origFetch(input, init);
      };
    });
    await page.goto('/quote/');

    await advanceToContact(page);
    await fillContactAndSubmit(page);

    await page.waitForTimeout(7000);
    const entries = await dataLayer(page);
    expect(entries.filter((e) => e.event === 'quote_calculator_submitted')).toHaveLength(0);
  });

  test('leaving mid-interstitial still delivers the lead', async ({ page }) => {
    await stubSubmit(page);
    await page.goto('/quote/');

    await advanceToContact(page);
    await fillContactAndSubmit(page);

    // One second in — long before the ~5.5s no-answer cap — the visitor
    // switches tabs. The POST must already be on its way, with keepalive, or
    // closing the tab here loses a lead that was fully filled in.
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __posts: unknown[] }).__posts.length), { timeout: 3000 })
      .toBe(1);

    const post = await page.evaluate(
      () => (window as unknown as { __posts: { keepalive: boolean }[] }).__posts[0],
    );
    expect(post.keepalive).toBe(true);
  });
});
