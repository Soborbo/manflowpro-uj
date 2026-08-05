---
name: site-readiness
description: Run the demo-data readiness check and explain every remaining item in plain marketer language, with the exact file and what to write there.
---

# Site readiness

1. Run `npm run check:site-readiness`.
2. For every finding, tell the owner — in their language, plainly — WHAT is
   still demo data, WHERE it lives (clickable file path), and what the
   replacement should look like. Group by runbook step (CLAUDE.md → "Creating
   a new site"), not by file.
3. Walk the manual checks the script prints (favicon, touch icon, KV id,
   zone rules, secrets) and ask the owner for what only they know.
4. Offer to fix the findings one group at a time; re-run the script after
   each group until it is quiet, then finish with
   `npm run check && npm test && npm run build`.
