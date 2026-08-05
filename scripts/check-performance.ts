#!/usr/bin/env node
/**
 * check-performance.ts
 *
 * Checks bundle size and performance metrics for the build.
 * Ensures pages load under 2 seconds and bundles stay under limits.
 *
 * Usage:
 *   npx ts-node scripts/check-performance.ts
 *   npx ts-node scripts/check-performance.ts --dist ./dist
 *
 * Exit codes:
 *   0 - All checks passed
 *   1 - Performance issues detected
 */

import * as fs from 'fs';
import * as path from 'path';
import { gzipSync } from 'zlib';

// =============================================================================
// Configuration
// =============================================================================

/** Maximum bundle sizes (gzipped) */
const SIZE_LIMITS = {
  /** Max size for individual JS files */
  jsFile: 50 * 1024, // 50KB
  /** Max size for individual CSS files */
  cssFile: 30 * 1024, // 30KB
  /** Max total JS size for initial page load */
  totalJs: 100 * 1024, // 100KB
  /** Max total CSS size for initial page load */
  totalCss: 50 * 1024, // 50KB
  /** Max HTML size */
  htmlFile: 100 * 1024, // 100KB
  /** Max image size (for non-optimized) */
  imageFile: 200 * 1024, // 200KB
};

/** Performance budget based on 2s load time */
const PERFORMANCE_BUDGET = {
  /** Estimated transfer rate (3G) */
  transferRate: 750 * 1024, // 750KB/s (fast 3G)
  /** Target load time in seconds */
  targetLoadTime: 2,
  /** Maximum total transfer size */
  get maxTransferSize() {
    return this.transferRate * this.targetLoadTime;
  },
};

/** Files to analyze for entry points */
const ENTRY_PATTERNS = [
  'index.html',
  '404.html',
  'szolgaltatasok/index.html',
  'kapcsolat/index.html',
  'kalkulator/index.html',
];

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
        // Skip node_modules, hidden directories, and the SSR bundle — client
        // budgets only apply to what the browser downloads. With Astro
        // output:'server' on Cloudflare the worker code lives in dist/server
        // (and dist/_worker.js on older adapters); it never ships to clients.
        if (
          !entry.name.startsWith('.') &&
          entry.name !== 'node_modules' &&
          entry.name !== 'server' &&
          entry.name !== '_worker.js'
        ) {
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

function extractAssets(htmlPath: string, distDir: string): { js: string[]; css: string[] } {
  const js: string[] = [];
  const css: string[] = [];

  try {
    const html = fs.readFileSync(htmlPath, 'utf-8');

    // Extract script tags
    const scriptRegex = /<script[^>]+src=["']([^"']+)["'][^>]*>/g;
    let match;
    while ((match = scriptRegex.exec(html)) !== null) {
      const src = match[1];
      if (!src.startsWith('http')) {
        js.push(path.join(distDir, src.replace(/^\//, '')));
      }
    }

    // Extract link tags for CSS
    const linkRegex = /<link[^>]+href=["']([^"']+\.css)["'][^>]*>/g;
    while ((match = linkRegex.exec(html)) !== null) {
      const href = match[1];
      if (!href.startsWith('http')) {
        css.push(path.join(distDir, href.replace(/^\//, '')));
      }
    }
  } catch {
    // Skip if HTML can't be read
  }

  return { js, css };
}

function analyzeFile(file: FileInfo): string[] {
  const issues: string[] = [];
  const limit = SIZE_LIMITS[`${file.type}File` as keyof typeof SIZE_LIMITS];

  if (limit && file.gzipSize > limit) {
    issues.push(
      `${path.basename(file.path)} is ${formatBytes(file.gzipSize)} (limit: ${formatBytes(limit)})`
    );
  }

  return issues;
}

// =============================================================================
// Analyzer
// =============================================================================

function analyzePages(distDir: string, files: FileInfo[]): PageAnalysis[] {
  const pages: PageAnalysis[] = [];

  for (const pattern of ENTRY_PATTERNS) {
    const htmlPath = path.join(distDir, pattern);

    if (!fs.existsSync(htmlPath)) continue;

    const htmlFile = files.find((f) => f.path === htmlPath);
    if (!htmlFile) continue;

    const { js, css } = extractAssets(htmlPath, distDir);

    // Calculate sizes
    let jsSize = 0;
    let cssSize = 0;

    for (const jsPath of js) {
      const jsFile = files.find((f) => f.path === jsPath);
      if (jsFile) jsSize += jsFile.gzipSize;
    }

    for (const cssPath of css) {
      const cssFile = files.find((f) => f.path === cssPath);
      if (cssFile) cssSize += cssFile.gzipSize;
    }

    const totalSize = htmlFile.gzipSize + jsSize + cssSize;
    const estimatedLoadTime = totalSize / PERFORMANCE_BUDGET.transferRate;

    const issues: string[] = [];

    if (jsSize > SIZE_LIMITS.totalJs) {
      issues.push(`JS bundle too large: ${formatBytes(jsSize)} (limit: ${formatBytes(SIZE_LIMITS.totalJs)})`);
    }

    if (cssSize > SIZE_LIMITS.totalCss) {
      issues.push(`CSS bundle too large: ${formatBytes(cssSize)} (limit: ${formatBytes(SIZE_LIMITS.totalCss)})`);
    }

    if (estimatedLoadTime > PERFORMANCE_BUDGET.targetLoadTime) {
      issues.push(
        `Estimated load time: ${estimatedLoadTime.toFixed(2)}s (target: ${PERFORMANCE_BUDGET.targetLoadTime}s)`
      );
    }

    pages.push({
      path: pattern,
      htmlSize: htmlFile.gzipSize,
      jsSize,
      cssSize,
      totalSize,
      estimatedLoadTime,
      issues,
    });
  }

  return pages;
}

function runCheck(distDir: string): CheckResult {
  console.log(`Analyzing build output: ${distDir}\n`);

  if (!fs.existsSync(distDir)) {
    console.error(`Error: Directory not found: ${distDir}`);
    process.exit(1);
  }

  // Collect all files
  const files = walkDirectory(distDir);

  // Analyze individual files
  const oversizedFiles: string[] = [];
  for (const file of files) {
    const issues = analyzeFile(file);
    if (issues.length > 0) {
      oversizedFiles.push(...issues);
    }
  }

  // Analyze pages
  const pages = analyzePages(distDir, files);

  // Calculate summary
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

  // Determine if passed
  const hasOversizedFiles = oversizedFiles.length > 0;
  const hasPageIssues = pages.some((p) => p.issues.length > 0);
  const passed = !hasOversizedFiles && !hasPageIssues;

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

  // Page analysis
  console.log('Page Analysis');
  console.log('=============\n');

  for (const page of pages) {
    const status = page.issues.length === 0 ? 'PASS' : 'WARN';
    console.log(`[${status}] ${page.path}`);
    console.log(`  HTML: ${formatBytes(page.htmlSize)}`);
    console.log(`  JS: ${formatBytes(page.jsSize)}`);
    console.log(`  CSS: ${formatBytes(page.cssSize)}`);
    console.log(`  Total: ${formatBytes(page.totalSize)}`);
    console.log(`  Est. load time (3G): ${page.estimatedLoadTime.toFixed(2)}s`);

    if (page.issues.length > 0) {
      console.log('  Issues:');
      page.issues.forEach((issue) => console.log(`    - ${issue}`));
    }
    console.log();
  }

  // Oversized files
  if (summary.oversizedFiles.length > 0) {
    console.log('Oversized Files');
    console.log('===============\n');
    summary.oversizedFiles.forEach((issue) => console.log(`  - ${issue}`));
    console.log();
  }

  // Final status
  console.log('Result');
  console.log('======\n');

  if (result.passed) {
    console.log('All performance checks PASSED\n');
  } else {
    console.log('Performance checks FAILED\n');
    console.log('Recommendations:');
    console.log('  1. Enable code splitting for large bundles');
    console.log('  2. Use dynamic imports for non-critical code');
    console.log('  3. Optimize images with @astrojs/image');
    console.log('  4. Remove unused CSS with PurgeCSS');
    console.log('  5. Enable Brotli compression on Cloudflare\n');
  }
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

  // Resolve to absolute path
  distDir = path.resolve(process.cwd(), distDir);

  const result = runCheck(distDir);
  printResults(result);

  process.exit(result.passed ? 0 : 1);
}

main();
