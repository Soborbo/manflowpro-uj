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

// The filename convention lives in og-paths.ts (a sharp-free leaf so
// jsonld.ts can import it); re-exported here so existing script imports keep
// working unchanged.
export * from './og-paths';
import { OG_VARIANTS, OG_IMAGE_EXTENSION, OG_OUTPUT_DIR } from './og-paths';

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
