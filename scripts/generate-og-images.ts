#!/usr/bin/env tsx
/**
 * generate-og-images.ts — build OG/social images from each page's HERO image.
 *
 * Every key page gets all 5 required variants (og 1200x630, twitter 1200x600,
 * schema 16:9 / 4:3 / 1:1) generated from its hero master in src/assets/images,
 * smart-cropped ('attention'), written to public/images/og/.
 *
 * Incremental: a page is skipped when its -og.jpg exists and is newer than the
 * hero master. --force regenerates everything.
 *
 * The page → hero mapping mirrors the repo's image conventions; extend it when
 * a new page type gets its own hero.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { generateOGImages } from '../src/lib/og-image';

const SRC = 'src/assets/images';
const OUT = 'public/images/og';
const FORCE = process.argv.includes('--force');

async function main() {
  await fs.mkdir(OUT, { recursive: true });

  // slug (output basename) → hero master
  const pages: Record<string, string> = {
    home: `${SRC}/hero-main.jpg`,
    about: `${SRC}/about-hero.jpg`,
    services: `${SRC}/services-hero.jpg`,
  };
  for (const dir of ['services', 'areas', 'blog']) {
    const full = path.join(SRC, dir);
    let entries: string[] = [];
    try {
      entries = await fs.readdir(full);
    } catch {
      continue;
    }
    for (const f of entries) {
      if (!/\.(jpe?g|png|webp)$/i.test(f) || /-detail-/.test(f)) continue;
      const base = f.replace(/\.(jpe?g|png|webp)$/i, '').replace(/-hero$/, '');
      pages[`${dir}-${base}`] = path.join(full, f);
    }
  }

  let generated = 0;
  let skipped = 0;
  for (const [slug, hero] of Object.entries(pages)) {
    try {
      const heroStat = await fs.stat(hero);
      const marker = path.join(OUT, `${slug}-og.jpg`);
      if (!FORCE) {
        try {
          const outStat = await fs.stat(marker);
          if (outStat.mtimeMs >= heroStat.mtimeMs) {
            skipped++;
            continue;
          }
        } catch {
          /* not yet generated */
        }
      }
      await generateOGImages(hero, OUT, slug);
      generated++;
    } catch (err) {
      console.error(`✗ ${slug}: ${err instanceof Error ? err.message : err}`);
      process.exitCode = 1;
    }
  }
  console.log(`OG images: ${generated} pages generated (skipped ${skipped} up-to-date), 5 variants each`);
}

main();
