#!/usr/bin/env node
/**
 * check-api-keys.ts
 *
 * Scans the codebase for hardcoded API keys and secrets.
 * Should be run as part of CI/CD pipeline to prevent accidental commits.
 *
 * Usage:
 *   npx ts-node scripts/check-api-keys.ts
 *   npx ts-node scripts/check-api-keys.ts --fix (removes detected keys)
 *
 * Exit codes:
 *   0 - No issues found
 *   1 - Potential secrets detected
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Configuration
// =============================================================================

/**
 * A match is only reported when `accept` (if present) also returns true.
 * Use it to reject shapes a regex cannot exclude — hex digests, for instance,
 * are indistinguishable from a key by pattern alone but never are one.
 */
interface SecretPattern {
  name: string;
  pattern: RegExp;
  severity: 'error' | 'warning';
  accept?: (match: string) => boolean;
}

/** Patterns that indicate potential API keys/secrets */
const SECRET_PATTERNS: SecretPattern[] = [
  // API Keys
  { name: 'Generic API Key', pattern: /['"`](?:api[_-]?key|apikey)['"`:=\s]+['"`]([a-zA-Z0-9_-]{20,})['"`]/gi, severity: 'error' },
  { name: 'Bearer Token', pattern: /['"`]Bearer\s+([a-zA-Z0-9._-]{20,})['"`]/gi, severity: 'error' },

  // Service-specific keys
  { name: 'Resend API Key', pattern: /re_[a-zA-Z0-9]{20,}/g, severity: 'error' },
  { name: 'Brevo/Sendinblue Key', pattern: /xkeysib-[a-zA-Z0-9-]{50,}/gi, severity: 'error' },
  {
    name: 'Cloudflare Turnstile Secret',
    pattern: /0x[a-zA-Z0-9_-]{40,}/g,
    severity: 'error',
    // Turnstile keys are mixed-case base62. A long `0x…` run that is pure hex
    // is a digest, a colour ramp or a chain id — never a key. Requiring both
    // cases keeps the pattern from crying wolf over every sha256 in the repo.
    accept: (match) => {
      const body = match.slice(2);
      if (/^[0-9a-fA-F]+$/.test(body)) return false;
      return /[a-z]/.test(body) && /[A-Z]/.test(body);
    },
  },
  { name: 'HubSpot API Key', pattern: /(?:hubspot|hs)[_-]?(?:api[_-]?)?key['"`:=\s]+['"`]([a-zA-Z0-9-]{30,})['"`]/gi, severity: 'error' },
  { name: 'Pipedrive API Token', pattern: /(?:pipedrive)[_-]?(?:api[_-]?)?(?:key|token)['"`:=\s]+['"`]([a-zA-Z0-9]{30,})['"`]/gi, severity: 'error' },

  // Google
  { name: 'Google API Key', pattern: /AIza[0-9A-Za-z_-]{35}/g, severity: 'error' },
  { name: 'Google OAuth Client ID', pattern: /[0-9]+-[a-z0-9_]{32}\.apps\.googleusercontent\.com/g, severity: 'warning' },

  // AWS
  { name: 'AWS Access Key', pattern: /AKIA[0-9A-Z]{16}/g, severity: 'error' },
  { name: 'AWS Secret Key', pattern: /['"`][a-zA-Z0-9/+=]{40}['"`]/g, severity: 'warning' },

  // Generic secrets
  { name: 'Private Key', pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g, severity: 'error' },
  { name: 'Password in code', pattern: /(?:password|passwd|pwd)['"`:=\s]+['"`]([^'"]{8,})['"`]/gi, severity: 'warning' },
  { name: 'Secret in code', pattern: /(?:secret|token)['"`:=\s]+['"`]([a-zA-Z0-9_-]{20,})['"`]/gi, severity: 'warning' },

  // Environment variable assignments with values
  { name: 'Hardcoded env var', pattern: /(?:process\.env\.[A-Z_]+)\s*(?:\|\||=)\s*['"`]([a-zA-Z0-9_-]{20,})['"`]/g, severity: 'error' },
];

/** Files/directories to ignore */
const IGNORE_PATTERNS = [
  'node_modules',
  '.git',
  'dist',
  '.next',
  '.astro',
  'coverage',
  '.turbo',
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  '*.min.js',
  '*.min.css',
  '*.map',
  '.env.example',
  '.env.sample',
  'check-api-keys.ts', // Don't scan this file
];

/** File extensions to scan */
const SCAN_EXTENSIONS = [
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.astro', '.vue', '.svelte',
  '.json', '.yaml', '.yml',
  '.env', '.env.local', '.env.production',
  '.md', '.mdx',
];

// =============================================================================
// Types
// =============================================================================

interface Finding {
  file: string;
  line: number;
  column: number;
  pattern: string;
  match: string;
  severity: 'error' | 'warning';
}

// =============================================================================
// Scanner
// =============================================================================

function shouldIgnore(filePath: string): boolean {
  // Match whole path SEGMENTS, not substrings: `includes('dist')` would also
  // skip src/lib/distance.ts and never scan it.
  const segments = filePath.split(/[\\/]/);
  return IGNORE_PATTERNS.some((pattern) => {
    if (pattern.startsWith('*')) {
      return filePath.endsWith(pattern.slice(1));
    }
    return segments.includes(pattern);
  });
}

function shouldScan(filePath: string): boolean {
  const ext = path.extname(filePath);
  return SCAN_EXTENSIONS.includes(ext) || filePath.includes('.env');
}

function scanFile(filePath: string): Finding[] {
  const findings: Finding[] = [];

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((line, lineIndex) => {
      // Skip comments that look like examples or documentation
      if (line.trim().startsWith('//') && line.includes('example')) return;
      if (line.trim().startsWith('#') && line.includes('example')) return;
      if (line.trim().startsWith('*') && line.includes('example')) return;

      const commentAt = commentStartIndex(line);

      SECRET_PATTERNS.forEach(({ name, pattern, severity, accept }) => {
        // Reset regex state
        pattern.lastIndex = 0;

        let match;
        while ((match = pattern.exec(line)) !== null) {
          const matchText = match[0];

          // Shapes the regex cannot exclude (hex digests and friends)
          if (accept && !accept(matchText)) continue;

          // Skip if it looks like a placeholder
          if (isPlaceholder(matchText)) continue;

          // Skip if in a comment
          if (commentAt !== -1 && match.index >= commentAt) continue;

          findings.push({
            file: filePath,
            line: lineIndex + 1,
            column: match.index + 1,
            pattern: name,
            match: maskSecret(matchText),
            severity,
          });
        }
      });
    });
  } catch (error) {
    // Skip files that can't be read
  }

  return findings;
}

/** Markers that are placeholders wherever they appear. */
const PLACEHOLDER_MARKERS = [
  'your-api-key',
  'your_api_key',
  'yourapikey',
  'placeholder',
  'changeme',
  'change-me',
  'replace_with',
  'replace-with',
  'xxxx',
  'yyyy',
  'zzzz',
  '...',
  '***',
];

/**
 * Words that only mean "placeholder" as a whole segment. As substrings they
 * appear inside perfectly real random keys — `includes('test')` waves through
 * any secret that happens to contain those four characters, which is the one
 * failure mode this gate must not have.
 */
const PLACEHOLDER_TOKENS = ['test', 'demo', 'sample', 'example', 'dummy', 'fake', 'mock', 'todo', 'fixme', 'insert'];

function isPlaceholder(text: string): boolean {
  const lower = text.toLowerCase();

  if (PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker))) return true;

  return PLACEHOLDER_TOKENS.some((token) =>
    new RegExp(`(^|[^a-z0-9])${token}([^a-z0-9]|$)`).test(lower)
  );
}

/**
 * Index at which a comment begins on this line, or -1. Scanned left to right
 * with string tracking, because a `#` or `*` INSIDE a string literal starts no
 * comment — the naive `indexOf` version silently skipped every real key on a
 * line that also contained a hex colour or a multiplication.
 */
function commentStartIndex(line: string): number {
  // A leading `*` is a JSDoc/block-comment continuation: the whole line.
  if (/^\s*\*/.test(line)) return 0;

  let quote: string | null = null;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      continue;
    }

    if (char === '/' && (line[i + 1] === '/' || line[i + 1] === '*')) return i;
    if (char === '#') return i;
  }

  return -1;
}

function maskSecret(secret: string): string {
  if (secret.length <= 10) return '***';
  return secret.slice(0, 4) + '...' + secret.slice(-4);
}

function walkDirectory(dir: string): string[] {
  const files: string[] = [];

  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (shouldIgnore(fullPath)) continue;

      if (entry.isDirectory()) {
        files.push(...walkDirectory(fullPath));
      } else if (entry.isFile() && shouldScan(fullPath)) {
        files.push(fullPath);
      }
    }
  } catch (error) {
    // Skip directories that can't be read
  }

  return files;
}

// =============================================================================
// Main
// =============================================================================

function main(): void {
  const args = process.argv.slice(2);
  const rootDir = args.find((a) => !a.startsWith('-')) || process.cwd();
  const verbose = args.includes('--verbose') || args.includes('-v');

  console.log('Scanning for hardcoded API keys and secrets...\n');
  console.log(`Root directory: ${rootDir}\n`);

  const files = walkDirectory(rootDir);
  const allFindings: Finding[] = [];

  if (verbose) {
    console.log(`Scanning ${files.length} files...\n`);
  }

  for (const file of files) {
    const findings = scanFile(file);
    allFindings.push(...findings);
  }

  // Group by severity
  const errors = allFindings.filter((f) => f.severity === 'error');
  const warnings = allFindings.filter((f) => f.severity === 'warning');

  // Output results
  if (allFindings.length === 0) {
    console.log('No hardcoded secrets detected.\n');
    process.exit(0);
  }

  console.log(`Found ${allFindings.length} potential issues:\n`);

  if (errors.length > 0) {
    console.log(`ERRORS (${errors.length}):`);
    errors.forEach((f) => {
      console.log(`  ${f.file}:${f.line}:${f.column}`);
      console.log(`    ${f.pattern}: ${f.match}`);
    });
    console.log();
  }

  if (warnings.length > 0) {
    console.log(`WARNINGS (${warnings.length}):`);
    warnings.forEach((f) => {
      console.log(`  ${f.file}:${f.line}:${f.column}`);
      console.log(`    ${f.pattern}: ${f.match}`);
    });
    console.log();
  }

  // Recommendations
  console.log('Recommendations:');
  console.log('  1. Move secrets to environment variables (.env files)');
  console.log('  2. Use Cloudflare Pages environment variables for production');
  console.log('  3. Never commit .env files (add to .gitignore)');
  console.log('  4. Use secret management tools for sensitive data\n');

  // Exit with error if there are errors
  if (errors.length > 0) {
    console.log('Build failed: Hardcoded secrets detected.\n');
    process.exit(1);
  }

  // Exit with success but warn if only warnings
  console.log('Build passed with warnings.\n');
  process.exit(0);
}

main();
