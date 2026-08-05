/**
 * check-site-readiness.ts — find the demo data still living in a clone.
 *
 * The new-site runbook (CLAUDE.md) has ~12 ordered touchpoints; five of them
 * are historically "invisible" (nothing failed when they were forgotten, the
 * site just shipped another business's facts). This turns "did I miss
 * anything?" into a command.
 *
 *   npm run check:site-readiness            # report, exit 0 (informational)
 *   npm run check:site-readiness -- --strict  # exit 1 when anything is found
 *
 * The fingerprints are the DEMO brand's, so a real site goes quiet naturally.
 * When rebranding the template itself, update FINGERPRINTS in step with the
 * demo content.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

const STRICT = process.argv.includes('--strict');

/** Demo-brand fingerprints. Case-insensitive where harmless. */
const FINGERPRINTS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /painlessremovals/i, label: 'demo domain (painlessremovals)' },
  { pattern: /Painless Removals/, label: 'demo brand name' },
  { pattern: /Sheridan/, label: 'demo people (Sheridan)' },
  { pattern: /Bristol/, label: 'demo locality (Bristol)' },
  { pattern: /REPLACE_WITH/, label: 'unfilled REPLACE_WITH placeholder' },
  { pattern: /GTM-XXXX/, label: 'placeholder GTM id' },
  { pattern: /0x4AAAAAAA\.\.\./, label: 'placeholder Turnstile sitekey' },
  { pattern: /£350/, label: 'demo price (£350)' },
  { pattern: /0117 123 4567|\+441171234567/, label: 'demo phone number' },
];

/** Where site-specific data lives. Directories are walked recursively. */
const SCAN_TARGETS = [
  'PROJECT.md',
  'src/config/site.config.ts',
  'src/i18n',
  'src/content',
  'src/data/blog.ts',
  'src/pages/index.astro',
  'src/pages/about.astro',
  'src/pages/quote.astro',
  'src/pages/privacy.astro',
  'src/pages/terms.astro',
  'wrangler.jsonc',
];

const SCAN_EXTENSIONS = new Set(['.ts', '.astro', '.json', '.jsonc', '.md', '.txt']);

async function collectFiles(target: string): Promise<string[]> {
  let stat;
  try {
    stat = await fs.stat(target);
  } catch {
    return []; // a clone may legitimately have emptied a target
  }
  if (stat.isFile()) return [target];

  const out: string[] = [];
  for (const entry of await fs.readdir(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) out.push(...(await collectFiles(full)));
    else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

async function main(): Promise<void> {
  const findings = new Map<string, string[]>(); // file → labels

  for (const target of SCAN_TARGETS) {
    for (const file of await collectFiles(target)) {
      const text = await fs.readFile(file, 'utf-8');
      for (const { pattern, label } of FINGERPRINTS) {
        if (pattern.test(text)) {
          const rel = path.relative('.', file).replaceAll('\\', '/');
          const list = findings.get(rel) ?? [];
          if (!list.includes(label)) list.push(label);
          findings.set(rel, list);
        }
      }
    }
  }

  // Static assets that every clone must replace but nothing else checks.
  const ASSET_NOTES = [
    ['public/favicon.svg', 'confirm this is the CLIENT favicon, not the demo one'],
    ['public/apple-touch-icon.png', 'confirm this is the client touch icon'],
  ] as const;

  if (findings.size === 0) {
    console.log('✅ site-readiness: no demo fingerprints found.');
  } else {
    console.log(`⚠️  site-readiness: demo data remains in ${findings.size} file(s):\n`);
    for (const [file, labels] of [...findings.entries()].sort()) {
      console.log(`  ${file}`);
      for (const label of labels) console.log(`    - ${label}`);
    }
    console.log('\nWork through the "Creating a new site" runbook in CLAUDE.md.');
  }

  console.log('\nManual checks (cannot be grepped):');
  for (const [file, note] of ASSET_NOTES) console.log(`  - ${file}: ${note}`);
  console.log('  - wrangler.jsonc: KV namespace id created and pasted');
  console.log('  - Cloudflare zone: Always Use HTTPS + www↔bare Bulk Redirect + workers_dev:false');
  console.log('  - secrets: wrangler secret put per .env.example');

  if (STRICT && findings.size > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
