import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The dominant defect class in this template's history was not broken code —
 * it was CORRECT code with no caller. `initAttribution()`, `runLoadingInterstitial()`,
 * `initWebVitals()`, `initAsyncLoader()`, `initScrollTracking()` were all written,
 * reviewed and shipped; none of them ran. Attribution silently collected nothing
 * for every visitor, and the whole quote funnel was dead weight in the bundle.
 *
 * Type checking cannot see this: an exported function with no caller is valid
 * TypeScript. So this test walks the source and asserts that every entry-point
 * export is actually invoked somewhere.
 *
 * When this fails you have three honest options — call it, delete it, or add it
 * to PUBLIC_API below with the reason it is surface rather than wiring.
 */

const SRC = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/** Names that are deliberately uncalled: surface a cloned site wires up itself. */
const PUBLIC_API: Record<string, string> = {
  initResultFromHash:
    'Decoder half of the hashableResultUrl pair (navigation.ts encodes on navigate). ' +
    'The bundled /quote/ renders its result in-page and does not need it, but a site ' +
    'using a separate result URL calls it there. Exported from the calculator barrel.',
};

/** Prefixes that mark a function as an entry point rather than a helper. */
const ENTRY_PREFIXES = ['init', 'start', 'mount', 'register', 'setup'];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|astro)$/.test(entry) && !entry.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const files = walk(SRC);
const sources = new Map(files.map((f) => [f, readFileSync(f, 'utf-8')]));

const EXPORT_RE = new RegExp(
  `export\\s+(?:async\\s+)?(?:function|const)\\s+((?:${ENTRY_PREFIXES.join('|')})[A-Z]\\w*)`,
  'g',
);

interface EntryPoint {
  name: string;
  file: string;
}

const entryPoints: EntryPoint[] = [];
for (const [file, src] of sources) {
  for (const match of src.matchAll(EXPORT_RE)) {
    entryPoints.push({ name: match[1], file: relative(SRC, file).replace(/\\/g, '/') });
  }
}

/**
 * A call site is any `name(` that is not the declaration itself and not a bare
 * re-export. A barrel that only forwards the symbol does not make it wired —
 * that is precisely how these functions stayed dead while looking connected.
 */
function callSites(name: string): string[] {
  const callRe = new RegExp(`(?<![\\w.])${name}\\s*\\(`);
  const declRe = new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+${name}\\b`);
  const hits: string[] = [];

  for (const [file, src] of sources) {
    const rel = relative(SRC, file).replace(/\\/g, '/');
    for (const line of src.split('\n')) {
      if (declRe.test(line)) continue;
      if (callRe.test(line)) {
        hits.push(rel);
        break;
      }
    }
  }
  return hits;
}

describe('wiring', () => {
  it('finds the entry-point exports it is meant to police', () => {
    // A regex that silently matches nothing would make this whole file a
    // guardrail that guards nothing — the other failure mode this repo had.
    expect(entryPoints.length).toBeGreaterThan(10);
    expect(entryPoints.map((e) => e.name)).toContain('initSiteTracking');
  });

  it('every exported entry point is actually called', () => {
    const dangling = entryPoints
      .filter((e) => !PUBLIC_API[e.name])
      .filter((e) => callSites(e.name).length === 0)
      .map((e) => `${e.name} (exported from ${e.file}) has no call site`);

    expect(dangling).toEqual([]);
  });

  it('the public-API allowlist has no stale entries', () => {
    const stale = Object.keys(PUBLIC_API).filter(
      (name) => !entryPoints.some((e) => e.name === name),
    );

    expect(stale).toEqual([]);
  });
});
