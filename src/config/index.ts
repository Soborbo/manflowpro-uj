/**
 * The ONE import site for site configuration.
 *
 *   site.config.ts — the per-site DATA (edit this when building a new site)
 *   site.schema.ts — the value rules (zod) + isConfigured()
 *   jsonld.ts      — the structured-data (JSON-LD) generators
 *
 * The parse runs HERE, in a consumer module — never as a side effect inside
 * the data module. astro.config.mjs imports site.config.ts directly, so the
 * config loader can never crash on a value rule; every page, component and
 * API route imports this barrel and gets a validated config. An invalid value
 * (bad E.164 phone, non-hex colour, path missing its trailing slash) fails the
 * build / dev render with a per-field message instead of shipping silently.
 */
import { siteConfigSchema } from './site.schema';
import { config as raw } from './site.config';

const parsed = siteConfigSchema.safeParse(raw);
if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  throw new Error(`src/config/site.config.ts is invalid:\n${issues}`);
}

export const config = parsed.data;

/**
 * Where every primary CTA goes.
 *
 * The template's default answer is its own quote funnel, so 30 call sites link
 * to config.forms.quotePath directly. A business that books through an external
 * platform has no funnel to send anyone into — MANFLOW books on Notino — and
 * those buttons say "Foglalás". Resolving it here rather than at each call site
 * means the booking destination is one value in one file, and a site that DOES
 * use the funnel keeps its old behaviour by simply not setting bookingUrl.
 */
export const bookingHref: string = config.contact.bookingUrl ?? config.forms.quotePath;

export { isConfigured, siteConfigSchema } from './site.schema';
export type { SiteConfig, SiteConfigInput } from './site.schema';
