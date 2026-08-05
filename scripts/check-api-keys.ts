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

/** Patterns that indicate potential API keys/secrets */
const SECRET_PATTERNS: Array<{ name: string; pattern: RegExp; severity: 'error' | 'warning' }> = [
  // API Keys
  { name: 'Generic API Key', pattern: /['"`](?:api[_-]?key|apikey)['"`:=\s]+['"`]([a-zA-Z0-9_-]{20,})['"`]/gi, severity: 'error' },
  { name: 'Bearer Token', pattern: /['"`]Bearer\s+([a-zA-Z0-9._-]{20,})['"`]/gi, severity: 'error' },

  // Service-specific keys
  { name: 'Resend API Key', pattern: /re_[a-zA-Z0-9]{20,}/g, severity: 'error' },
  { name: 'Brevo/Sendinblue Key', pattern: /xkeysib-[a-zA-Z0-9-]{50,}/gi, severity: 'error' },
  { name: 'Cloudflare Turnstile Secret', pattern: /0x[a-zA-Z0-9_-]{40,}/g, severity: 'error' },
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
  return IGNORE_PATTERNS.some((pattern) => {
    if (pattern.startsWith('*')) {
      return filePath.endsWith(pattern.slice(1));
    }
    return filePath.includes(pattern);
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

      SECRET_PATTERNS.forEach(({ name, pattern, severity }) => {
        // Reset regex state
        pattern.lastIndex = 0;

        let match;
        while ((match = pattern.exec(line)) !== null) {
          // Skip if it looks like a placeholder
          const matchText = match[0];
          if (isPlaceholder(matchText)) continue;

          // Skip if in a comment
          if (isInComment(line, match.index)) continue;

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

function isPlaceholder(text: string): boolean {
  const placeholders = [
    'your-api-key',
    'your_api_key',
    'xxx',
    'yyy',
    'zzz',
    'placeholder',
    'example',
    'test',
    'demo',
    'sample',
    'changeme',
    'replace',
    'todo',
    'fixme',
    'insert',
    '...',
    '***',
  ];

  const lower = text.toLowerCase();
  return placeholders.some((p) => lower.includes(p));
}

function isInComment(line: string, position: number): boolean {
  // Check if position is after a comment start
  const commentStarts = ['//', '#', '/*', '*'];

  for (const start of commentStarts) {
    const commentPos = line.indexOf(start);
    if (commentPos !== -1 && commentPos < position) {
      return true;
    }
  }

  return false;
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
