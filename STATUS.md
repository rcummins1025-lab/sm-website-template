# STATUS

Last updated: 2026-12-05 (after opening the sample-content check PR; not merged)

## Latest task: Dec 5 — check.js fails real builds that still have sample content. Open, NOT merged

Branch `fix/sample-content-check`. Nothing published, deployed or uploaded
to Cloudflare. Fake businesses only.

### What changed (plain English)
- New `scripts/sample-content.js`: ONE rule for "is this still demo
  content?" — `"isSample": true`, sample reviews, example.com address or
  email, fake 555-01xx phone, `REPLACE:` / `PLACEHOLDER` text, or an example
  business name (including in the consent wording).
- `scripts/check.js`: a **real** build that still has sample content now
  FAILS with a plain-English list of what to change. A **mockup** (noindex +
  preview banner) passes but prints "! sample content (OK for a mockup, not
  for the real site)". New `--config` option also checks the config.
- `scripts/publish.js`: its go-live checks use the same rule, so publish and
  check can't disagree.
- Tests: `tests/sample-content.test.mjs` (default config, fresh `npm run new`
  scaffold, finished fake client, mockup vs real). `npm test`: 37 of 37 pass.
- New `.github/workflows/ci.yml` (the repo had no CI): runs `npm test` and a
  mockup build + check on every PR.
- README steps updated.

### What's left
- Ryan reviews and merges. Existing client folders that still have sample
  content will now fail `check` on a real build until fixed (that's the
  point; mockups are unaffected).

### Risks
- A real business whose name exactly matches an example business would be
  flagged; rename the example or adjust the list in `sample-content.js`.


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
