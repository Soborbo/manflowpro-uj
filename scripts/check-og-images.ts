#!/usr/bin/env node
/**
 * check-og-images.ts
 *
 * Verifies that every built page carries og:image and twitter:image, and that
 * the files those tags point at ACTUALLY EXIST in the build output.
 *
 * Existence is the point: generate-og-images.ts skips a page whose hero master
 * is missing (it logs and sets a non-zero exit code, but a stale run or a
 * renamed hero still leaves the tag pointing at a 404). A share card that
 * 404s is indistinguishable from having no card at all, and only a file check
 * catches it.
 *
 * This can only see PRERENDERED HTML — server-rendered routes never reach disk.
 * Finding zero pages is therefore a FAILURE, not a pass: a gate that scans
 * nothing must never report green.
 *
 * Usage:
 *   tsx scripts/check-og-images.ts
 *   tsx scripts/check-og-images.ts --dist ./dist
 *
 * Exit codes:
 *   0 - All pages have working og:image + twitter:image
 *   1 - Missing/broken tags, or nothing to check
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Configuration
// =============================================================================

/** Page basenames that don't need social cards (error pages). */
const EXCLUDE_BASENAMES = new Set(['404.html', '500.html', '410.html']);

/** Build directories that hold no pages. */
const EXCLUDE_DIRS = new Set(['_astro', '_worker.js', 'server', 'node_modules']);

/** Extensions a social card may legitimately have. */
const VALID_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

// =============================================================================
// Types
// =============================================================================

interface PageCheck {
  path: string;
  ogImageUrl?: string;
  twitterImageUrl?: string;
  issues: string[];
}

// =============================================================================
// Scanner
// =============================================================================

/** Both attribute orders, property= and name=. */
function findMetaContent(html: string, key: string): string | undefined {
  const forward = new RegExp(
    `<meta\\s+(?:property|name)=["']${key}["']\\s+content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const reverse = new RegExp(
    `<meta\\s+content=["']([^"']*)["']\\s+(?:property|name)=["']${key}["'][^>]*>`,
    'i'
  );
  const match = html.match(forward) ?? html.match(reverse);
  return match ? match[1] : undefined;
}

/**
 * Map a tag URL onto disk. Returns null when the URL points at another origin
 * (a CDN-hosted card is legitimate and cannot be verified from here).
 */
function resolveToDisk(url: string, assetRoot: string, siteOrigin: string | null): string | null {
  let pathname: string;

  if (/^https?:\/\//i.test(url)) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (siteOrigin && parsed.origin !== siteOrigin) return null;
    pathname = parsed.pathname;
  } else if (url.startsWith('/')) {
    pathname = url.split(/[?#]/)[0];
  } else {
    return null;
  }

  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // keep the raw form
  }

  return path.join(assetRoot, pathname.replace(/^\//, ''));
}

/** The origin the page declares as its own, taken from og:url. */
function pageOrigin(html: string): string | null {
  const ogUrl = findMetaContent(html, 'og:url');
  if (!ogUrl) return null;
  try {
    return new URL(ogUrl).origin;
  } catch {
    return null;
  }
}

function checkImageTag(
  label: string,
  url: string | undefined,
  html: string,
  assetRoot: string,
  issues: string[]
): string | undefined {
  if (url === undefined) {
    issues.push(`Missing ${label} meta tag`);
    return undefined;
  }

  if (!url.trim()) {
    issues.push(`${label} has an empty value`);
    return undefined;
  }

  if (!url.startsWith('http') && !url.startsWith('/')) {
    issues.push(`${label} must be an absolute URL: ${url}`);
    return url;
  }

  const lower = url.toLowerCase();
  if (lower.includes('placeholder') || lower.includes('example')) {
    issues.push(`${label} appears to be a placeholder: ${url}`);
  }

  if (!VALID_EXTENSIONS.some((ext) => lower.includes(ext)) && !url.includes('?')) {
    issues.push(`${label} may not be a valid image: ${url}`);
  }

  const diskPath = resolveToDisk(url, assetRoot, pageOrigin(html));
  if (diskPath && !fs.existsSync(diskPath)) {
    issues.push(`${label} points at a file that is not in the build: ${url}`);
  }

  return url;
}

function checkHtmlFile(filePath: string, assetRoot: string): PageCheck {
  const issues: string[] = [];

  let html: string;
  try {
    html = fs.readFileSync(filePath, 'utf-8');
  } catch (error) {
    return { path: filePath, issues: [`Could not read file: ${error}`] };
  }

  const ogImageUrl = checkImageTag(
    'og:image',
    findMetaContent(html, 'og:image'),
    html,
    assetRoot,
    issues
  );
  const twitterImageUrl = checkImageTag(
    'twitter:image',
    findMetaContent(html, 'twitter:image'),
    html,
    assetRoot,
    issues
  );

  return { path: filePath, ogImageUrl, twitterImageUrl, issues };
}

function walkHtmlFiles(dir: string, files: string[] = []): string[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !EXCLUDE_DIRS.has(entry.name)) {
          walkHtmlFiles(fullPath, files);
        }
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        if (!EXCLUDE_BASENAMES.has(entry.name)) {
          files.push(fullPath);
        }
      }
    }
  } catch {
    // Skip directories that can't be read
  }

  return files;
}

/** Astro's Cloudflare adapter writes the browser-facing tree to dist/client. */
function findAssetRoot(distDir: string): string {
  const clientDir = path.join(distDir, 'client');
  return fs.existsSync(clientDir) ? clientDir : distDir;
}

// =============================================================================
// Main
// =============================================================================

function main(): void {
  const args = process.argv.slice(2);

  const distIndex = args.indexOf('--dist');
  let distDir = './dist';

  if (distIndex !== -1 && args[distIndex + 1]) {
    distDir = args[distIndex + 1];
  }

  distDir = path.resolve(process.cwd(), distDir);

  console.log('Checking og:image / twitter:image tags...\n');
  console.log(`Directory: ${distDir}\n`);

  if (!fs.existsSync(distDir)) {
    console.error(`Error: Directory not found: ${distDir}`);
    process.exit(1);
  }

  const assetRoot = findAssetRoot(distDir);
  const htmlFiles = walkHtmlFiles(assetRoot);

  if (htmlFiles.length === 0) {
    console.log('No HTML pages found in the build output.\n');
    console.log('Only prerendered routes reach disk, so this gate scanned nothing.');
    console.log('Prerender at least the static pages before relying on it. Refusing');
    console.log('to report a green gate over zero pages.\n');
    process.exit(1);
  }

  console.log(`Found ${htmlFiles.length} HTML pages\n`);

  const results = htmlFiles.map((file) => checkHtmlFile(file, assetRoot));

  const passed = results.filter((r) => r.issues.length === 0);
  const failed = results.filter((r) => r.issues.length > 0);

  console.log('Results');
  console.log('=======\n');

  if (passed.length > 0) {
    console.log(`PASSED (${passed.length}):`);
    passed.forEach((r) => {
      console.log(`  [OK] ${path.relative(assetRoot, r.path).replace(/\\/g, '/')}`);
      if (r.ogImageUrl) console.log(`       og:      ${r.ogImageUrl}`);
      if (r.twitterImageUrl) console.log(`       twitter: ${r.twitterImageUrl}`);
    });
    console.log();
  }

  if (failed.length > 0) {
    console.log(`FAILED (${failed.length}):`);
    failed.forEach((r) => {
      console.log(`  [FAIL] ${path.relative(assetRoot, r.path).replace(/\\/g, '/')}`);
      r.issues.forEach((issue) => console.log(`         - ${issue}`));
    });
    console.log();
  }

  console.log('Summary');
  console.log('=======\n');
  console.log(`Total pages: ${results.length}`);
  console.log(`Passing: ${passed.length}`);
  console.log(`Missing/issues: ${failed.length}`);
  console.log();

  if (failed.length > 0) {
    console.log('Recommendations:');
    console.log('  1. Pass ogImage/twitterImage to BaseLayout for each page');
    console.log('  2. Set config.assets.ogImage as the fallback card');
    console.log('  3. Run `npm run images:force` if a generated card is missing');
    console.log('  4. Recommended size: 1200x630 (og) / 1200x600 (twitter)\n');
    process.exit(1);
  }

  console.log('All pages have working og:image and twitter:image tags.\n');
  process.exit(0);
}

main();
