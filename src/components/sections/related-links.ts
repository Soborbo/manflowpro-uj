/**
 * The shape of one internal link.
 *
 * In its own module rather than exported from RelatedLinks.astro: an exported
 * interface in an .astro frontmatter is hoisted out of the component scope, and
 * the `Props` interface that referenced it stopped typing `Astro.props` (every
 * callback parameter silently became `any`). A .ts module has no such rule and
 * both the component and its callers import from here.
 */
export interface RelatedLink {
  href: string;
  title: string;
  description: string;
}
