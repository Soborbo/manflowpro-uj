/**
 * Content Collections — the per-page EDITORIAL data.
 *
 * config.services / config.areas stay the single source of truth for WHICH
 * pages exist (routes, nav, footer, JSON-LD offer catalog). These collections
 * hold what each page SAYS. The split is the doorway-page insurance: a slug
 * added to config without an authored entry fails the build (see the guard in
 * src/lib/services.ts) instead of shipping another interpolated clone of the
 * same body.
 *
 * Entry id = filename without extension, and it MUST equal the config slug.
 *
 * The shape below is the brief's §7 checklist turned into required fields, so
 * a page physically cannot ship without them:
 *
 *   h1        — states the PROBLEM, not the service.
 *   intro     — opens on a concrete situation, never a general wind-up.
 *   caveat    — one honest reservation per page. Required, not optional: this
 *               is a health-adjacent service and the reservation is what makes
 *               the rest of the page believable.
 *   exclusion — who this is NOT for. AI copy never excludes anyone; a clinic
 *               that treats everyone is a clinic that is not screening.
 *   faqs      — 5 to 7, from real questions. Bounded at both ends so nobody
 *               pads a page to eleven for the keywords.
 */
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const faqItem = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
});

/** A prose block: one h2 and its body. */
const section = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
});

/** Fields every service page carries, pillar or child. */
const servicePageFields = {
  /** <title> without the brand suffix — the template appends it. */
  title: z.string().min(1),
  metaDescription: z.string().min(50).max(170),
  /** The one h1. Names the problem (brief §7.1). */
  h1: z.string().min(1),
  /** First paragraph. Starts on a concrete situation (brief §7.2). */
  intro: z.string().min(1),
  sections: z.array(section).min(1),
  /** The honest reservation (brief §7.3). */
  caveat: z.string().min(1),
  /** Who this is not for (brief §7.4). */
  exclusion: z.string().min(1),
  faqs: z.array(faqItem).min(5).max(7),
};

const services = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/services' }),
  schema: z.object({
    ...servicePageFields,
    benefits: z
      .array(
        z.object({
          title: z.string().min(1),
          description: z.string().min(1),
          image: z.string().optional(),
          imageAlt: z.string().optional(),
        }),
      )
      .min(1),
    processSteps: z
      .array(z.object({ title: z.string().min(1), description: z.string().min(1) }))
      .min(1),
  }),
});

/**
 * Child pages: /lezeres-szortelenites/hat-vall/ and friends.
 *
 * `parent` must be a slug in config.services, checked by the same guard that
 * checks the pillars. `priceGroup` names the rows in pricing.json this page
 * lists, so a sub-page's price table is a filter over the one price source
 * rather than a second copy of four numbers.
 */
const subservices = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/subservices' }),
  schema: z.object({
    ...servicePageFields,
    parent: z.string().min(1),
    /** Crumb + nav label, shorter than the h1. */
    shortName: z.string().min(1),
    /** `pages` key in pricing.json's laser rows. Omit for a page with no table. */
    priceGroup: z.string().optional(),
    /** `category` in pricing.json's cosmetic rows. */
    cosmeticCategory: z.string().optional(),
    /** Ordering within the pillar's child list. */
    order: z.number().int().default(0),
  }),
});

const areas = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/areas' }),
  schema: z.object({
    metaDescription: z.string().min(50).max(170),
    factBox: z.object({
      crewSize: z.string().min(1),
      typicalDuration: z.string().min(1),
      priceFrom: z.string().min(1),
    }),
    faqs: z.array(faqItem).min(1),
    /** What makes this area operationally distinct: parking, street types, landmarks. */
    localNote: z.string().min(1),
    /**
     * Optional and per-area on purpose — the same quote stamped on every area
     * page is the fabricated-review pattern this collection exists to kill.
     * Neutral attribution only; never presented as collected on a named platform.
     */
    review: z
      .object({ quote: z.string().min(1), author: z.string().min(1) })
      .optional(),
  }),
});

export const collections = { services, subservices, areas };
