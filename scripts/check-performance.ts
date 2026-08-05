#!/usr/bin/env node
/**
 * check-performance.ts
 *
 * Static bundle-size / transfer-weight gate over the build output.
 *
 * The budget lives in lighthouse-budget.json — the SINGLE source of truth,
 * shared with any real Lighthouse run (`lighthouse --budget-path=...`). Nothing
 * in this file hardcodes a limit; changing a number there changes the gate.
 *
 * What this can enforce statically: per-page HTML/JS/CSS/image transfer weight,
 * script and stylesheet counts, and an estimated 3G load time derived from the
 * `interactive` timing budget. What it cannot: FCP, LCP and CLS need a real
 * browser — those entries exist for Lighthouse and are reported as unchecked.
 *
 * Pages come from whatever HTML the build actually emitted. A hardcoded page
 * list silently matches nothing the moment a route stops being prerendered, so
 * finding ZERO pages is a FAILURE, not a pass.
 *
 * Usage:
 *   tsx scripts/check-performance.ts
 *   tsx scripts/check-performance.ts --dist ./dist
 *
 * Exit codes:
 *   0 - All checks passed
 *   1 - Performance issues detected (or nothing to check)
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { gzipSync } from 'zlib';

// =============================================================================
// Budget (lighthouse-budget.json)
// =============================================================================

type ResourceType = 'document' | 'script' | 'stylesheet' | 'image' | 'total';

interface LighthouseBudget {
  path?: string;
  resourceSizes?: Array<{ resourceType: string; budget: number }>;
  resourceCounts?: Array<{ resourceType: string; budget: number }>;
  timings?: Array<{ metric: string; budget: number }>;
}

interface Budget {
  /** Per-page transfer weight in BYTES, keyed by resource type. */
  sizes: Partial<Record<ResourceType, number>>;
  /** Per-page request counts, keyed by resource type. */
  counts: Partial<Record<string, number>>;
  /** Target load time in seconds. */
  targetLoadTime: number;
  /** Metrics only a real Lighthouse run can measure. */
  unchecked: string[];
}

const BUDGET_PATH = fileURLToPath(new URL('../lighthouse-budget.json', import.meta.url));

/** Metrics that need a browser — reported, never enforced here. */
const RUNTIME_ONLY_METRICS = new Set([
  'first-contentful-paint',
  'largest-contentful-paint',
  'speed-index',
  'total-blocking-time',
  'max-potential-fid',
  'cumulative-layout-shift',
]);

function loadBudget(): Budget {
  let parsed: LighthouseBudget[];
  try {
    parsed = JSON.parse(fs.readFileSync(BUDGET_PATH, 'utf-8'));
  } catch (error) {
    console.error(`Error: could not read the budget at ${BUDGET_PATH}: ${error}`);
    process.exit(1);
  }

  const entry = parsed.find((b) => b.path === '/*') ?? parsed[0];
  if (!entry) {
    console.error(`Error: ${BUDGET_PATH} contains no budget entries.`);
    process.exit(1);
  }

  const sizes: Budget['sizes'] = {};
  for (const { resourceType, budget } of entry.resourceSizes ?? []) {
    // Lighthouse budgets are in KB.
    sizes[resourceType as ResourceType] = budget * 1024;
  }

  const counts: Budget['counts'] = {};
  for (const { resourceType, budget } of entry.resourceCounts ?? []) {
    counts[resourceType] = budget;
  }

  const timings = entry.timings ?? [];
  const interactive = timings.find((t) => t.metric === 'interactive');
  const lcp = timings.find((t) => t.metric === 'largest-contentful-paint');
  const targetMs = interactive?.budget ?? lcp?.budget ?? 2000;

  return {
    sizes,
    counts,
    targetLoadTime: targetMs / 1000,
    unchecked: timings.filter((t) => RUNTIME_ONLY_METRICS.has(t.metric)).map((t) => t.metric),
  };
}

const BUDGET = loadBudget();

/**
 * Estimated transfer rate used to turn bytes into the `interactive` budget.
 * Fast-3G, the same profile Lighthouse's mobile preset throttles to.
 */
const TRANSFER_RATE = 750 * 1024; // bytes/second

/**
 * A single file can never be allowed to exceed its resource type's whole-page
 * budget, so the per-file ceiling IS the page budget. No second set of numbers.
 */
const FILE_LIMITS: Partial<Record<FileInfo['type'], number>> = {
  html: BUDGET.sizes.document,
  js: BUDGET.sizes.script,
  css: BUDGET.sizes.stylesheet,
  image: BUDGET.sizes.image,
};

/** Build directories that never reach a browser. */
const NON_CLIENT_DIRS = new Set(['server', '_worker.js', 'node_modules']);

// =============================================================================
// Types
// =============================================================================

interface FileInfo {
  path: string;
  size: number;
  gzipSize: number;
  type: 'js' | 'css' | 'html' | 'image' | 'other';
}

interface PageAnalysis {
  path: string;
  htmlSize: number;
  jsSize: number;
  cssSize: number;
  imageSize: number;
  scriptCount: number;
  stylesheetCount: number;
  totalSize: number;
  estimatedLoadTime: number;
  issues: string[];
}

interface CheckResult {
  passed: boolean;
  files: FileInfo[];
  pages: PageAnalysis[];
  summary: {
    totalFiles: number;
    totalSize: number;
    totalGzipSize: number;
    jsFiles: number;
    cssFiles: number;
    oversizedFiles: string[];
  };
}

// =============================================================================
// Utilities
// =============================================================================

function getFileType(filePath: string): FileInfo['type'] {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.js' || ext === '.mjs') return 'js';
  if (ext === '.css') return 'css';
  if (ext === '.html') return 'html';
  if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.svg'].includes(ext)) return 'image';
  return 'other';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function walkDirectory(dir: string, files: FileInfo[] = []): FileInfo[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        // Skip hidden directories and the SSR bundle — client budgets only
        // apply to what the browser downloads. With Astro output:'server' on
        // Cloudflare the worker code lives in dist/server (dist/_worker.js on
        // older adapters); it never ships to clients.
        if (!entry.name.startsWith('.') && !NON_CLIENT_DIRS.has(entry.name)) {
          walkDirectory(fullPath, files);
        }
      } else if (entry.isFile()) {
        try {
          const content = fs.readFileSync(fullPath);
          const gzipped = gzipSync(content);

          files.push({
            path: fullPath,
            size: content.length,
            gzipSize: gzipped.length,
            type: getFileType(fullPath),
          });
        } catch {
          // Skip files that can't be read
        }
      }
    }
  } catch {
    // Skip directories that can't be read
  }

  return files;
}

/** Resolve a document-root-relative asset URL onto disk. */
function resolveAsset(url: string, assetRoot: string): string | null {
  if (/^(?:https?:)?\/\//i.test(url) || url.startsWith('data:')) return null;
  const clean = url.split(/[?#]/)[0];
  if (!clean) return null;
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    // keep the raw form
  }
  return path.join(assetRoot, decoded.replace(/^\//, ''));
}

interface PageAssets {
  js: string[];
  css: string[];
  images: string[];
}

/**
 * The `src` of every <img> plus the referenced scripts and stylesheets.
 * srcset candidates are deliberately NOT summed: the browser downloads exactly
 * one of them, so adding them all would invent weight that is never transferred.
 */
function extractAssets(htmlPath: string, assetRoot: string): PageAssets {
  const js: string[] = [];
  const css: string[] = [];
  const images: string[] = [];

  let html: string;
  try {
    html = fs.readFileSync(htmlPath, 'utf-8');
  } catch {
    return { js, css, images };
  }

  const collect = (regex: RegExp, into: string[]) => {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const resolved = resolveAsset(match[1], assetRoot);
      if (resolved && !into.includes(resolved)) into.push(resolved);
    }
  };

  collect(/<script[^>]+src=["']([^"']+)["'][^>]*>/g, js);
  collect(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/g, css);
  collect(/<img[^>]+src=["']([^"']+)["'][^>]*>/g, images);

  return { js, css, images };
}

/**
 * A page has to actually BE a page.
 *
 * Every budget here is an upper bound, so an emptier build always scores
 * better: a middleware bug that replaced all 22 prerendered pages with
 * 300-byte meta-refresh stubs passed this gate with "All performance checks
 * PASSED". A gate that green-lights a completely broken build measures the
 * wrong thing, so the floor is checked too.
 */
function structuralIssues(htmlPath: string): string[] {
  let html: string;
  try {
    html = fs.readFileSync(htmlPath, 'utf-8');
  } catch {
    return ['unreadable'];
  }

  const issues: string[] = [];
  if (!/<title[^>]*>[^<]*\S[^<]*<\/title>/i.test(html)) issues.push('No non-empty <title>');
  if (!/<h1[\s>]/i.test(html)) issues.push('No <h1>');
  if (/<meta[^>]+http-equiv=["']refresh["']/i.test(html)) {
    issues.push('Meta-refresh stub instead of a page');
  }
  return issues;
}

// =============================================================================
// Analyzer
// =============================================================================

function findHtmlPages(files: FileInfo[]): FileInfo[] {
  return files.filter((f) => f.type === 'html').sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * The asset root for a page's absolute URLs. Astro's Cloudflare adapter writes
 * the browser-facing tree to dist/client; older layouts put it at dist/ itself.
 */
function findAssetRoot(distDir: string): string {
  const clientDir = path.join(distDir, 'client');
  return fs.existsSync(clientDir) ? clientDir : distDir;
}

function sumGzip(paths: string[], files: FileInfo[]): number {
  let total = 0;
  for (const p of paths) {
    const file = files.find((f) => f.path === p);
    if (file) total += file.gzipSize;
  }
  return total;
}

function analyzePages(distDir: string, files: FileInfo[]): PageAnalysis[] {
  const assetRoot = findAssetRoot(distDir);

  return findHtmlPages(files).map((htmlFile) => {
    const { js, css, images } = extractAssets(htmlFile.path, assetRoot);

    const jsSize = sumGzip(js, files);
    const cssSize = sumGzip(css, files);
    const imageSize = sumGzip(images, files);
    const totalSize = htmlFile.gzipSize + jsSize + cssSize + imageSize;
    const estimatedLoadTime = totalSize / TRANSFER_RATE;

    const issues: string[] = structuralIssues(htmlFile.path);

    const check = (label: string, actual: number, limit: number | undefined) => {
      if (limit !== undefined && actual > limit) {
        issues.push(`${label}: ${formatBytes(actual)} (budget: ${formatBytes(limit)})`);
      }
    };

    check('HTML too large', htmlFile.gzipSize, BUDGET.sizes.document);
    check('JS bundle too large', jsSize, BUDGET.sizes.script);
    check('CSS bundle too large', cssSize, BUDGET.sizes.stylesheet);
    check('Images too heavy', imageSize, BUDGET.sizes.image);
    check('Page transfer too large', totalSize, BUDGET.sizes.total);

    if (BUDGET.counts.script !== undefined && js.length > BUDGET.counts.script) {
      issues.push(`Too many scripts: ${js.length} (budget: ${BUDGET.counts.script})`);
    }
    if (BUDGET.counts.stylesheet !== undefined && css.length > BUDGET.counts.stylesheet) {
      issues.push(`Too many stylesheets: ${css.length} (budget: ${BUDGET.counts.stylesheet})`);
    }

    if (estimatedLoadTime > BUDGET.targetLoadTime) {
      issues.push(
        `Estimated load time: ${estimatedLoadTime.toFixed(2)}s (budget: ${BUDGET.targetLoadTime}s)`
      );
    }

    return {
      path: path.relative(assetRoot, htmlFile.path).replace(/\\/g, '/'),
      htmlSize: htmlFile.gzipSize,
      jsSize,
      cssSize,
      imageSize,
      scriptCount: js.length,
      stylesheetCount: css.length,
      totalSize,
      estimatedLoadTime,
      issues,
    };
  });
}

function analyzeFile(file: FileInfo): string[] {
  const issues: string[] = [];
  const limit = FILE_LIMITS[file.type];

  if (limit !== undefined && file.gzipSize > limit) {
    issues.push(
      `${path.basename(file.path)} is ${formatBytes(file.gzipSize)} (budget: ${formatBytes(limit)})`
    );
  }

  return issues;
}

function runCheck(distDir: string): CheckResult {
  console.log(`Analyzing build output: ${distDir}`);
  console.log(`Budget: ${BUDGET_PATH}\n`);

  if (!fs.existsSync(distDir)) {
    console.error(`Error: Directory not found: ${distDir}`);
    process.exit(1);
  }

  const files = walkDirectory(distDir);

  const oversizedFiles: string[] = [];
  for (const file of files) {
    oversizedFiles.push(...analyzeFile(file));
  }

  const pages = analyzePages(distDir, files);

  const jsFiles = files.filter((f) => f.type === 'js');
  const cssFiles = files.filter((f) => f.type === 'css');

  const summary = {
    totalFiles: files.length,
    totalSize: files.reduce((sum, f) => sum + f.size, 0),
    totalGzipSize: files.reduce((sum, f) => sum + f.gzipSize, 0),
    jsFiles: jsFiles.length,
    cssFiles: cssFiles.length,
    oversizedFiles,
  };

  // A gate that matches nothing must never report green.
  const passed =
    pages.length > 0 && oversizedFiles.length === 0 && pages.every((p) => p.issues.length === 0);

  return { passed, files, pages, summary };
}

// =============================================================================
// Output
// =============================================================================

function printResults(result: CheckResult): void {
  const { summary, pages } = result;

  console.log('Build Size Summary');
  console.log('==================\n');
  console.log(`Total files: ${summary.totalFiles}`);
  console.log(`Total size: ${formatBytes(summary.totalSize)}`);
  console.log(`Total gzipped: ${formatBytes(summary.totalGzipSize)}`);
  console.log(`JS files: ${summary.jsFiles}`);
  console.log(`CSS files: ${summary.cssFiles}`);
  console.log();

  console.log('Page Analysis');
  console.log('=============\n');

  if (pages.length === 0) {
    console.log('No HTML pages found in the build output.\n');
    console.log('Every route is server-rendered, so this gate measured nothing.');
    console.log('Prerender at least the static pages, or point --dist at a build');
    console.log('that emits HTML. Refusing to report a green gate over zero pages.\n');
  }

  for (const page of pages) {
    const status = page.issues.length === 0 ? 'PASS' : 'FAIL';
    console.log(`[${status}] /${page.path}`);
    console.log(`  HTML: ${formatBytes(page.htmlSize)}`);
    console.log(`  JS: ${formatBytes(page.jsSize)} (${page.scriptCount} files)`);
    console.log(`  CSS: ${formatBytes(page.cssSize)} (${page.stylesheetCount} files)`);
    console.log(`  Images: ${formatBytes(page.imageSize)}`);
    console.log(`  Total: ${formatBytes(page.totalSize)}`);
    console.log(`  Est. load time (3G): ${page.estimatedLoadTime.toFixed(2)}s`);

    if (page.issues.length > 0) {
      console.log('  Issues:');
      page.issues.forEach((issue) => console.log(`    - ${issue}`));
    }
    console.log();
  }

  if (summary.oversizedFiles.length > 0) {
    console.log('Oversized Files');
    console.log('===============\n');
    summary.oversizedFiles.forEach((issue) => console.log(`  - ${issue}`));
    console.log();
  }

  if (BUDGET.unchecked.length > 0) {
    console.log('Not checked here (needs a real Lighthouse run):');
    BUDGET.unchecked.forEach((metric) => console.log(`  - ${metric}`));
    console.log();
  }

  console.log('Result');
  console.log('======\n');

  if (result.passed) {
    console.log(`All performance checks PASSED (${pages.length} pages)\n`);
  } else {
    console.log('Performance checks FAILED\n');
    console.log('Recommendations:');
    console.log('  1. Enable code splitting for large bundles');
    console.log('  2. Use dynamic imports for non-critical code');
    console.log('  3. Serve responsive variants instead of full-size originals');
    console.log('  4. Remove unused CSS');
    console.log('  5. Enable Brotli compression on Cloudflare\n');
  }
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

  const result = runCheck(distDir);
  printResults(result);

  process.exit(result.passed ? 0 : 1);
}

main();
