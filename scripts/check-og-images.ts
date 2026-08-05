#!/usr/bin/env node
/**
 * check-og-images.ts
 *
 * Verifies that all pages have og:image meta tags.
 * Scans built HTML files in the dist directory.
 *
 * Usage:
 *   npx ts-node scripts/check-og-images.ts
 *   npx ts-node scripts/check-og-images.ts --dist ./dist
 *
 * Exit codes:
 *   0 - All pages have og:image
 *   1 - Some pages missing og:image
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Configuration
// =============================================================================

/** Pages that don't need og:image (errors, redirects) */
const EXCLUDE_PATTERNS = [
  '404.html',
  '500.html',
  '410.html',
  '_',       // Astro internal pages
  '.astro',
];

// =============================================================================
// Types
// =============================================================================

interface PageCheck {
  path: string;
  hasOgImage: boolean;
  ogImageUrl?: string;
  issues: string[];
}

// =============================================================================
// Scanner
// =============================================================================

function shouldCheck(filePath: string): boolean {
  return EXCLUDE_PATTERNS.every((pattern) => !filePath.includes(pattern));
}

function checkHtmlFile(filePath: string): PageCheck {
  const issues: string[] = [];
  let hasOgImage = false;
  let ogImageUrl: string | undefined;

  try {
    const html = fs.readFileSync(filePath, 'utf-8');

    // Check for og:image meta tag
    const ogImageRegex = /<meta\s+(?:property|name)=["']og:image["']\s+content=["']([^"']+)["'][^>]*>/i;
    const match = html.match(ogImageRegex);

    if (match) {
      hasOgImage = true;
      ogImageUrl = match[1];

      // Validate URL format
      if (!ogImageUrl.startsWith('http') && !ogImageUrl.startsWith('/')) {
        issues.push(`og:image URL should be absolute: ${ogImageUrl}`);
      }

      // Check for empty value
      if (!ogImageUrl.trim()) {
        issues.push('og:image has empty value');
        hasOgImage = false;
      }
    } else {
      // Try alternate format: content before property
      const altRegex = /<meta\s+content=["']([^"']+)["']\s+(?:property|name)=["']og:image["'][^>]*>/i;
      const altMatch = html.match(altRegex);

      if (altMatch) {
        hasOgImage = true;
        ogImageUrl = altMatch[1];
      } else {
        issues.push('Missing og:image meta tag');
      }
    }

    // Additional checks
    if (hasOgImage && ogImageUrl) {
      // Check for placeholder values
      if (ogImageUrl.includes('placeholder') || ogImageUrl.includes('example')) {
        issues.push(`og:image appears to be a placeholder: ${ogImageUrl}`);
      }

      // Check image extension
      const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
      const hasValidExt = validExtensions.some((ext) =>
        ogImageUrl!.toLowerCase().includes(ext)
      );

      if (!hasValidExt && !ogImageUrl.includes('?')) {
        issues.push(`og:image may not be a valid image: ${ogImageUrl}`);
      }
    }

    // Check for twitter:image as well (optional but recommended)
    const hasTwitterImage = /<meta\s+(?:property|name)=["']twitter:image["']/i.test(html);
    if (!hasTwitterImage && hasOgImage) {
      // Minor issue - og:image should work for Twitter too
    }

  } catch (error) {
    issues.push(`Could not read file: ${error}`);
  }

  return {
    path: filePath,
    hasOgImage,
    ogImageUrl,
    issues,
  };
}

function walkHtmlFiles(dir: string, files: string[] = []): string[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
          walkHtmlFiles(fullPath, files);
        }
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        if (shouldCheck(fullPath)) {
          files.push(fullPath);
        }
      }
    }
  } catch {
    // Skip directories that can't be read
  }

  return files;
}

// =============================================================================
// Main
// =============================================================================

function main(): void {
  const args = process.argv.slice(2);

  // Find --dist argument
  const distIndex = args.indexOf('--dist');
  let distDir = './dist';

  if (distIndex !== -1 && args[distIndex + 1]) {
    distDir = args[distIndex + 1];
  }

  distDir = path.resolve(process.cwd(), distDir);

  console.log('Checking og:image tags...\n');
  console.log(`Directory: ${distDir}\n`);

  if (!fs.existsSync(distDir)) {
    console.error(`Error: Directory not found: ${distDir}`);
    process.exit(1);
  }

  const htmlFiles = walkHtmlFiles(distDir);

  if (htmlFiles.length === 0) {
    console.log('No HTML files found to check.\n');
    process.exit(0);
  }

  console.log(`Found ${htmlFiles.length} HTML files\n`);

  const results: PageCheck[] = [];

  for (const file of htmlFiles) {
    const result = checkHtmlFile(file);
    results.push(result);
  }

  // Output results
  const passed = results.filter((r) => r.hasOgImage && r.issues.length === 0);
  const failed = results.filter((r) => !r.hasOgImage || r.issues.length > 0);

  console.log('Results');
  console.log('=======\n');

  if (passed.length > 0) {
    console.log(`PASSED (${passed.length}):`);
    passed.forEach((r) => {
      const relativePath = path.relative(distDir, r.path);
      console.log(`  [OK] ${relativePath}`);
      if (r.ogImageUrl) {
        console.log(`       ${r.ogImageUrl}`);
      }
    });
    console.log();
  }

  if (failed.length > 0) {
    console.log(`FAILED (${failed.length}):`);
    failed.forEach((r) => {
      const relativePath = path.relative(distDir, r.path);
      console.log(`  [FAIL] ${relativePath}`);
      r.issues.forEach((issue) => {
        console.log(`         - ${issue}`);
      });
    });
    console.log();
  }

  // Summary
  console.log('Summary');
  console.log('=======\n');
  console.log(`Total pages: ${results.length}`);
  console.log(`With og:image: ${passed.length}`);
  console.log(`Missing/issues: ${failed.length}`);
  console.log();

  if (failed.length > 0) {
    console.log('Recommendations:');
    console.log('  1. Add ogImage prop to BaseLayout for each page');
    console.log('  2. Set ogImageFallback in site config for default');
    console.log('  3. Use absolute URLs for og:image (https://...)');
    console.log('  4. Recommended size: 1200x630 pixels\n');
    process.exit(1);
  }

  console.log('All pages have og:image tags!\n');
  process.exit(0);
}

main();
