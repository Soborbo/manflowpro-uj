/**
 * Service content lookup, and THE GUARD.
 *
 * CLAUDE.md invariant 12: every slug in config.services must have an authored
 * content entry, or the build fails. That guard used to live in the
 * getStaticPaths of src/pages/services/[slug].astro. The pillar pages now sit
 * at the root as individual routes (brief §3), so there is no single
 * getStaticPaths left to hold it — it lives here instead, and every pillar and
 * child page calls `serviceEntry()`/`subServiceEntry()`, which runs it.
 *
 * The point is unchanged: a service that exists in config but has nobody's
 * words behind it must not be able to ship as an interpolated clone of its
 * neighbour. That is precisely the scaled-content pattern Google demotes, and
 * on a five-page pillar cluster it is an easy mistake to make.
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { config } from '../config';

let checked = false;

/**
 * Runs once per build. Throws with the exact files to write, because "content
 * missing" without a filename is a five-minute detour every time.
 */
async function assertContentComplete(): Promise<void> {
  if (checked) return;

  const [serviceEntries, subEntries] = await Promise.all([
    getCollection('services'),
    getCollection('subservices'),
  ]);

  const bySlug = new Set(serviceEntries.map((e) => e.id));
  const missing = config.services.filter((s) => !bySlug.has(s.slug));

  if (missing.length > 0) {
    throw new Error(
      'Missing service content: every slug in config.services needs an authored entry.\n' +
        missing.map((s) => `  - src/content/services/${s.slug}.md (for "${s.name}")`).join('\n') +
        '\nWrite the entry (own h1, intro, caveat, exclusion and FAQs) before adding the service.',
    );
  }

  // A child page pointing at a pillar that does not exist would render a
  // breadcrumb and a Service.isPartOf edge that both resolve to a 404.
  const orphans = subEntries.filter((e) => !bySlug.has(e.data.parent));
  if (orphans.length > 0) {
    throw new Error(
      'Orphaned sub-service content: `parent` must be a slug in config.services.\n' +
        orphans.map((e) => `  - src/content/subservices/${e.id}.md → parent "${e.data.parent}"`).join('\n'),
    );
  }

  checked = true;
}

export async function serviceEntry(slug: string): Promise<CollectionEntry<'services'>> {
  await assertContentComplete();
  const entries = await getCollection('services');
  const entry = entries.find((e) => e.id === slug);
  if (!entry) throw new Error(`No src/content/services/${slug}.md`);
  return entry;
}

export async function subServiceEntry(slug: string): Promise<CollectionEntry<'subservices'>> {
  await assertContentComplete();
  const entries = await getCollection('subservices');
  const entry = entries.find((e) => e.id === slug);
  if (!entry) throw new Error(`No src/content/subservices/${slug}.md`);
  return entry;
}

/**
 * A pillar's children, in `order`. Drives the "what's on this pillar" grid and
 * the pillar → child half of the internal linking rule (brief §3), so adding a
 * child page to the collection links it from the pillar with no edit there.
 */
export async function childrenOf(parentSlug: string): Promise<CollectionEntry<'subservices'>[]> {
  await assertContentComplete();
  const entries = await getCollection('subservices');
  return entries
    .filter((e) => e.data.parent === parentSlug)
    .sort((a, b) => a.data.order - b.data.order);
}

/** The config record for a slug — name and serviceType for the schema graph. */
export function serviceConfig(slug: string) {
  const service = config.services.find((s) => s.slug === slug);
  if (!service) throw new Error(`Service "${slug}" not found in config.services`);
  return service;
}
