/**
 * Resolve a public-style image path ('/images/hero-main.jpg') to its
 * src/assets master (ImageMetadata) — the input the Picture pipeline needs.
 *
 * The two trees mirror each other by convention:
 *   public/images/<path>  ← the committed original (raw <img> fallback)
 *   src/assets/images/<path> ← the master Picture/getImage derives
 *                              AVIF/WebP/srcset variants from
 *
 * A path with no master returns undefined and the caller keeps the raw
 * public <img> — so a clone that only dropped files into public/ still
 * renders; it just forgoes the responsive variants until the master exists.
 */
import type { ImageMetadata } from 'astro';

const masters = import.meta.glob<ImageMetadata>(
  '../assets/images/**/*.{jpg,jpeg,png,webp,avif}',
  { eager: true, import: 'default' },
);

const PUBLIC_PREFIX = '/images/';

export function assetImage(publicPath?: string): ImageMetadata | undefined {
  if (!publicPath?.startsWith(PUBLIC_PREFIX)) return undefined;
  return masters[`../assets/images/${publicPath.slice(PUBLIC_PREFIX.length)}`];
}
