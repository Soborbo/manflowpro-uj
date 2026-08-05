---
name: new-area-page
description: Add a service area — config entry with postcode prefixes, a genuinely unique content file (never a town-name swap), hero image, verification.
---

# Add an area

1. Append to `config.areas` in `src/config/site.config.ts` (name, slug,
   county, postcodePrefixes, featured?).
2. Create `src/content/areas/<slug>.md`. THE RULE THAT MATTERS: the body must
   be genuinely about this area — building stock, parking/access quirks,
   typical job shapes, local landmarks. A body copied from another area with
   the town name swapped is the doorway-page pattern Google demotes, and the
   whole point of the collections layer is making that impossible to ship
   accidentally. Distinct FAQs and fact-box values too.
3. Hero master `src/assets/images/areas-<slug>.jpg` → `npm run images`.
4. `npm run build` + check the new page's breadcrumbs, FAQ parity and the
   nearby-areas/service links render.
