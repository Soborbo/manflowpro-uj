/**
 * The OG/Schema image filename convention — the ONE source shared by the
 * generator (og-image.ts), the pages and the JSON-LD builders (jsonld.ts).
 *
 * Deliberately a LEAF module: no sharp, no node:fs. og-image.ts is build-time
 * only (sharp at top level), but jsonld.ts is bundled with pages — it must be
 * able to spell a variant URL without dragging the generator along.
 */

export interface OGVariant {
  suffix: string;
  width: number;
  height: number;
  /** Description of what this variant is for */
  description: string;
}

/**
 * All required OG image variants.
 * Each page with a hero image needs all of these.
 */
export const OG_VARIANTS: OGVariant[] = [
  { suffix: 'og',        width: 1200, height: 630,  description: 'Facebook / LinkedIn / Generic og:image' },
  { suffix: 'twitter',   width: 1200, height: 600,  description: 'Twitter/X summary_large_image' },
  { suffix: 'schema-16', width: 1200, height: 675,  description: 'Schema.org 16:9' },
  { suffix: 'schema-4',  width: 1200, height: 900,  description: 'Schema.org 4:3' },
  { suffix: 'schema-1',  width: 1200, height: 1200, description: 'Schema.org 1:1 (also WhatsApp)' },
];

/** Every variant is written as progressive JPEG — og:image:type must say so. */
export const OG_IMAGE_EXTENSION = '.jpg';
export const OG_IMAGE_MIME = 'image/jpeg';

/** Where the generator writes, on disk and as a public URL. */
export const OG_OUTPUT_DIR = 'public/images/og';
export const OG_PUBLIC_DIR = '/images/og';

/**
 * Public URL of a generated variant — the single source of the filename
 * convention shared by the generator, the pages and the build check.
 *
 * @example ogImagePath('services-house-removals')            // '/images/og/services-house-removals-og.jpg'
 * @example ogImagePath('services-house-removals', 'twitter') // '/images/og/services-house-removals-twitter.jpg'
 */
export function ogImagePath(slug: string, suffix = 'og'): string {
  return `${OG_PUBLIC_DIR}/${slug}-${suffix}${OG_IMAGE_EXTENSION}`;
}
