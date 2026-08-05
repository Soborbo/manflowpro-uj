/**
 * OG Image Generator
 *
 * Generates Open Graph and Schema.org image variants from a hero image.
 * All processing happens locally with Sharp at build time.
 *
 * Build-time only — imported by scripts/, never by a page or client bundle.
 *
 * Usage in a build script:
 * ```ts
 * import { generateOGImages, OG_OUTPUT_DIR } from '../src/lib/og-image';
 * await generateOGImages('src/assets/images/hero.jpg', OG_OUTPUT_DIR, 'home');
 * ```
 *
 * Usage in page frontmatter (reference pre-generated images):
 * ```astro
 * <BaseLayout ogImage={ogImagePath(`services-${slug}`)} />
 * ```
 */
import sharp from 'sharp';
import path from 'node:path';
import { promises as fs } from 'node:fs';

export interface OGVariant {
  /** File suffix (e.g. 'og', 'twitter', 'schema-16') */
  suffix: string;
  /** Output width in pixels */
  width: number;
  /** Output height in pixels */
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

/** On-disk path of a generated variant. */
function variantFile(outputDir: string, slug: string, suffix: string): string {
  return path.join(outputDir, `${slug}-${suffix}${OG_IMAGE_EXTENSION}`);
}

/**
 * Generate all OG image variants from a single hero image.
 *
 * Throws — with the page slug named — when the hero master is missing, so a
 * page can never end up referencing an og:image that was never generated.
 *
 * @param heroPath - Path to the source hero image
 * @param outputDir - Directory to write OG images to (e.g. OG_OUTPUT_DIR)
 * @param slug - Page slug used for filenames (e.g. 'home', 'about', 'areas-bristol')
 * @returns Record mapping variant suffix to output file path
 */
export async function generateOGImages(
  heroPath: string,
  outputDir: string,
  slug: string
): Promise<Record<string, string>> {
  try {
    await fs.access(heroPath);
  } catch {
    throw new Error(
      `hero master not found: ${heroPath} — "${slug}" would reference a 404 og:image`,
    );
  }

  await fs.mkdir(outputDir, { recursive: true });

  const results: Record<string, string> = {};

  for (const variant of OG_VARIANTS) {
    const outputPath = variantFile(outputDir, slug, variant.suffix);

    await sharp(heroPath)
      .resize(variant.width, variant.height, {
        fit: 'cover',
        // 'attention' uses Sharp's smart crop — detects faces and points of interest
        position: 'attention',
      })
      .jpeg({
        quality: 80, // Higher than content images — these are page "posters"
        progressive: true,
      })
      .toFile(outputPath);

    results[variant.suffix] = outputPath;
  }

  return results;
}

/**
 * Generate OG images for all pages in a batch.
 *
 * Every page is attempted, then a single error is thrown listing the failures —
 * a swallowed failure here ships a page whose og:image 404s.
 *
 * @param pages - Array of { heroPath, slug } pairs
 * @param outputDir - Shared output directory
 */
export async function generateAllOGImages(
  pages: Array<{ heroPath: string; slug: string }>,
  outputDir: string
): Promise<void> {
  const failures: string[] = [];

  for (const page of pages) {
    try {
      await generateOGImages(page.heroPath, outputDir, page.slug);
      console.log(`[OK] OG images: ${page.slug} (${OG_VARIANTS.length} variants)`);
    } catch (err) {
      failures.push(`${page.slug}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `OG image generation failed for ${failures.length} page(s):\n  ${failures.join('\n  ')}`,
    );
  }
}

/**
 * Verify every variant exists for every slug a page might reference.
 *
 * Generation is incremental and driven by whichever hero masters happen to be
 * on disk, so a new area or service whose hero was never added produces no
 * files and no error — the page then points at a missing og:image. Call this
 * with the slugs derived from the config to catch that before deploy.
 *
 * @returns The missing file paths (empty when everything is present)
 */
export async function verifyOGImages(
  outputDir: string,
  slugs: string[],
): Promise<string[]> {
  const missing: string[] = [];

  for (const slug of slugs) {
    for (const variant of OG_VARIANTS) {
      const file = variantFile(outputDir, slug, variant.suffix);
      try {
        await fs.access(file);
      } catch {
        missing.push(file);
      }
    }
  }

  return missing;
}
