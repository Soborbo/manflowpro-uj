---
name: translate-site
description: Localise the site to a new language — locale JSON + registration + config.locale, then the honest long tail (content files, legal pages, blog, demo copy in pages).
---

# Translate the site

The mechanical part is small; the honest scope is bigger. Do both.

## Mechanical (UI strings)

1. Copy `src/i18n/en.json` → `src/i18n/<lang>.json`, translate every value.
   Keep the `{sla}`, `{phone}`, `{companyName}`, `{count}`… placeholders
   intact. The `Record<string, typeof en>` type forces the same key shape.
2. Register it in `src/i18n/utils.ts`: import + add to the `translations`
   record (two lines).
3. Set `config.locale` (e.g. `hu-HU`) in `src/config/site.config.ts` — this
   drives `<html lang>`, og:locale, date formats, phone validation rules and
   which dictionary `t()` picks.

## The long tail (what "one JSON" does NOT cover)

- `src/content/services/*.md` + `src/content/areas/*.md` — rewrite, don't
  machine-translate; they are the SEO body copy.
- `src/pages/privacy.astro`, `terms.astro` — legal copy is hardcoded in the
  pages; translate and localise legally.
- `src/data/blog.ts` demo post; homepage/about demo blocks in
  `src/pages/index.astro` / `about.astro` if still present.
- en.json mixes template chrome ("Learn more") with BRAND copy ("since
  1978…") — brand keys need rewriting with the client's story, not
  translation.
- Verify with `npm run check:site-readiness` + click through every page in
  `npm run dev` looking for leftover English.
