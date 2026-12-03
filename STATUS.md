# STATUS

Last updated: 2026-12-03

## What this is
A one-config website template for owner-run home-service shops (HVAC, plumbing, mini-split cleaning, etc.).
Fill in one `site.config.json` and `node scripts/build.js` builds the whole static site
(home, service pages, town pages, schema, sitemap, llms.txt). No npm packages needed (Node 18+).

## State: BUILT, NOT YET LIVE
- Built Dec 1, 2026 by Claude Code. Saved to this repo Dec 3, 2026.
- Tested ONLY on fake example businesses (Summit Air HVAC, Clearwater Mini-Split, Ridgeline Plumbing).
- NOT yet used for any real client. Gavin's and Kyle's sites were hand-built before this template existed.
- Quote form sends nothing until `formEndpoint` is real (preview mode otherwise). Mockups never send.

## What is done
- Build script, 4 looks (styles), layouts, schema/SEO, mockup mode (noindex + "Preview" banner), checker, example screenshots.

## What is left (new-client pipeline). Each item is its own PR (see open PRs):
1. Lead form -> Service Momentum Command Center using each client's own per-site form key
   (secret kept server-side in a Cloudflare Pages Function, never in browser code).
2. One-step publish to a per-client Cloudflare Pages project (script prepared; needs a scoped Cloudflare token Ryan creates once).
3. Onboarding answers -> `site.config.json` auto-fill (in the Command Center repo).

## Risks
- Nothing here is deployed. No real client data lives in this repo. Keep it that way:
  real client configs go in `clients/` which is git-ignored.
- Examples are fake and labelled as such. Do not put real customer names, reviews, or phone numbers in `examples/`.

## Open PRs (all UNMERGED)
- Form to Command Center (`feat/form-to-command-center`): consent box, `/api/request` Pages Function, tests.
- One-step publish (`feat/cloudflare-publish`, stacked on the form PR): `scripts/publish.js`, safe by default, plan only unless `--deploy --yes`.
- Onboarding auto-fill lives in the Command Center repo: `zentradesk-middleware` PR #106 (download a starting `site.config.json` from a client's onboarding answers; read-only, not merged).

- Layout patterns from a local-site study (`feat/layout-from-study`, stacked on the publish PR):
  photo hero with “see our work”, photo service cards, a “why people call” band,
  how-it-works beside the quote form, and a /work page with optional before/after.
  Colors still come from each shop's logo. No text or photos were copied from the
  site that was studied. Unmerged.
