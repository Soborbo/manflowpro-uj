---
name: new-blog-post
description: Add a blog post to src/data/blog.ts with author, hero image, FAQs and cross-links, and verify OG images and article schema.
---

# Add a blog post

1. Append to `src/data/blog.ts`: slug, title (lowercase eyebrow),
   visualTitle (= H1 = SERP title — cards use this), description,
   publishDate, lastModified, authorSlug (must exist in `config.people`),
   heroImage, faqs, crossLinks (link related services/areas — and the funnel
   is added automatically).
2. Hero master named `blog-<slug>` in `src/assets/images/` → `npm run images`
   (the OG pipeline and the article JSON-LD 16:9/4:3/1:1 image array key off
   this slug).
3. `npm run build` — verify `/blog/<slug>/` renders, `check:og-images` green,
   sitemap picks up `lastmod` from the dates you set.
