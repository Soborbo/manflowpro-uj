---
name: new-service-page
description: Add a service to the site — config entry, unique content file, hero image, then verify the page, OG images and sitemap entry appear.
---

# Add a service

1. Append to `config.services` in `src/config/site.config.ts` (name, slug,
   shortDescription, serviceType for schema.org, icon, featured?).
2. Create `src/content/services/<slug>.md` — UNIQUE content: intro, benefits,
   processSteps, pricingRows, faqs (don't repeat FAQs that live on other
   service pages), editorial body. Missing file = build error, by design.
3. Hero master: `src/assets/images/services-<slug>.jpg` (or the naming the
   optimize script documents), then `npm run images`.
4. Verify: `npm run build` — the page, its OG variants and the sitemap entry
   are generated automatically; `npm run check:og-images` must stay green.
5. Consider: add the service to any hand-written copy that enumerates
   services (hero description, about page).
