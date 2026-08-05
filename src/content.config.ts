/**
 * Content Collections — the per-page EDITORIAL data.
 *
 * config.services / config.areas stay the single source of truth for WHICH
 * pages exist (routes, nav, footer, JSON-LD offer catalog). These collections
 * hold what each page SAYS. The split is the doorway-page insurance: a slug
 * added to config without an authored entry here fails the build (see the
 * guard in src/pages/services/[slug].astro and src/pages/areas/[slug].astro)
 * instead of shipping another interpolated clone of the same body.
 *
 * Entry id = filename without extension, and it MUST equal the config slug.
 */
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const faqItem = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
});

const services = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/services' }),
  schema: z.object({
    /** Optional override for the <title>/H1 pairing; default is composed via t(). */
    title: z.string().optional(),
    metaDescription: z.string().min(50).max(170),
    /** Hero paragraph — replaces the generic config shortDescription on-page. */
    intro: z.string().min(1),
    benefits: z
      .array(
        z.object({
          title: z.string().min(1),
          description: z.string().min(1),
          /** Defaults to /images/services/<slug>-detail-<n>.jpg in the page. */
          image: z.string().optional(),
          imageAlt: z.string().optional(),
        }),
      )
      .min(1),
    processSteps: z
      .array(z.object({ title: z.string().min(1), description: z.string().min(1) }))
      .min(1),
    pricingRows: z
      .array(
        z.object({
          label: z.string().min(1),
          price: z.string().min(1),
          note: z.string().optional(),
        }),
      )
      .min(1),
    faqs: z.array(faqItem).min(1),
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

export const collections = { services, areas };
