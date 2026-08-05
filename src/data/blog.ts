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
  {
    slug: 'home-removals-guide',
    title: 'home removals guide for bristol & bath',
    visualTitle: 'The Complete Home Removals Guide',
    description: 'Everything you need to know about moving house in the Bristol area.',
    heroImage: '/images/blog/home-removals-guide.jpg',
    heroAlt: 'Painless Removals team during a home removal',
    authorSlug: 'jay-sheridan',
    publishDate: '2024-01-15',
    lastModified: '2024-12-10',
    readingTime: 8,
    faqs: [
      { question: 'When is the best time to move house?', answer: 'Mid-week moves (Tuesday to Thursday) are generally cheaper and easier to book. Avoid end-of-month if possible.' },
      { question: 'How long does a house move take?', answer: 'A typical 3-bedroom house takes 6-8 hours. We will give you a more accurate estimate when we quote.' },
    ],
    crossLinks: [
      { title: 'Our Services', href: '/services/', description: 'See the full range of removal services we offer.' },
      { title: 'Areas We Cover', href: '/areas/', description: 'Check if we cover your area.' },
    ],
    content: `<h2 id="planning">Planning Your Move</h2>
<p>Moving house is one of the most stressful things you can do. But with a bit of planning, it doesn't have to be. We have helped over 10,000 families move across Bristol and the South West, and here is what we have learned.</p>
<p>Start planning at least 4 weeks before your move date. The earlier you book your removal company, the more likely you are to get your preferred date.</p>

<h2 id="packing">Packing Tips</h2>
<p>Start with the rooms you use least. Guest bedrooms, lofts, and garages are good places to begin. Leave the kitchen and bathroom until last — you will need those right up to moving day.</p>
<p>Label every box on the top AND the side. When boxes are stacked, you can only see the sides, so labels on top alone are not much use.</p>

<h2 id="moving-day">Moving Day</h2>
<p>On the day itself, have a bag packed with essentials: phone charger, kettle, tea, toilet paper, and a change of clothes. You will thank yourself later.</p>
<p>Leave the heavy lifting to the professionals. Our crew knows how to handle everything from pianos to fish tanks, and our insurance covers every item.</p>`,
  },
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
