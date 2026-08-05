import { describe, it, expect } from 'vitest';
import { siteConfigSchema, isConfigured } from '../src/config/siteConfig';
import { config } from '../src/config/siteConfig.example';

/**
 * The TypeScript type covers the shape; only the schema covers the value rules
 * (E.164 phone, hex colours, HH:mm times, array bounds, URL formats). This used
 * to be a dev-only guard inside siteConfig.example.ts, which broke `astro dev`
 * the moment astro.config.mjs started importing the config: side effects in a
 * config module run inside the config loader too. It belongs here, where it
 * runs in CI and can never take a server down.
 */
describe('siteConfig', () => {
  it('the shipped example config satisfies the schema', () => {
    const result = siteConfigSchema.safeParse(config);
    const issues = result.success
      ? []
      : result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);

    expect(issues).toEqual([]);
  });

  it('paths that the router resolves carry a trailing slash', () => {
    // trailingSlash: 'always' — a path without one costs a 301 on every hit,
    // and on a form `action` it costs the lead (the POST is not replayed).
    const paths = [
      config.forms.thankYouPath,
      config.forms.quotePath,
      config.legal.privacyPolicyPath,
      config.legal.termsPath,
      config.legal.cookiePolicyPath,
    ].filter((p): p is string => typeof p === 'string' && p.length > 0);

    for (const path of paths) {
      expect(path.endsWith('/'), `${path} must end with a slash`).toBe(true);
    }
  });

  it('treats the shipped placeholders as unconfigured', () => {
    // These gate whether a fresh clone renders a GTM loader or a Turnstile
    // widget it has no working key for.
    expect(isConfigured(config.tracking.gtmId)).toBe(false);
    expect(isConfigured(config.forms.turnstileSiteKey)).toBe(false);
    expect(isConfigured(undefined)).toBe(false);
    expect(isConfigured('')).toBe(false);
  });

  it('treats real credentials as configured', () => {
    expect(isConfigured('GTM-WXYZ123')).toBe(true);
    // Every production Turnstile sitekey begins 0x4AAAAAAA; only the truncating
    // '...' form in the example marks it as a placeholder.
    expect(isConfigured('0x4AAAAAAABkMYinukE8nzYd')).toBe(true);
  });
});
