/**
 * blog.ts — the one blog registry.
 *
 * Both /blog/ and /blog/{slug}/ read this list. They previously held separate
 * copies of the same metadata and had already drifted apart (two different
 * titles for one post), so the index card and the page it linked to disagreed.
 *
 * Placeholder content for the template; in production this comes from Content
 * Collections. `title` is the lowercase eyebrow above the H1, `visualTitle` is
 * the H1 and the SERP title — index cards use `visualTitle` so the card and the
 * page it opens always read the same.
 */

export interface BlogFaq {
  question: string;
  answer: string;
}

export interface BlogCrossLink {
  title: string;
  href: string;
  description: string;
}

export interface BlogPost {
  slug: string;
  /** Lowercase eyebrow line above the H1. */
  title: string;
  /** H1 and SERP title. */
  visualTitle: string;
  description: string;
  heroImage: string;
  heroAlt: string;
  authorSlug: string;
  publishDate: string;
  lastModified?: string;
  readingTime: number;
  faqs: BlogFaq[];
  crossLinks: BlogCrossLink[];
  content: string;
}

export const posts: BlogPost[] = [
  // Empty for MANFLOW: the demo post was a Bristol removals guide bylined to
  // an author who no longer exists in config.people, which failed the build.
  // The blog routes stay wired and render an empty index until real posts land.
];

/** Newest first — the order the index and author pages list them in. */
export function sortedPosts(): BlogPost[] {
  return [...posts].sort(
    (a, b) => new Date(b.publishDate).getTime() - new Date(a.publishDate).getTime(),
  );
}

export function postsByAuthor(authorSlug: string): BlogPost[] {
  return sortedPosts().filter(p => p.authorSlug === authorSlug);
}
