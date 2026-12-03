# One-step publish to Cloudflare Pages

`scripts/publish.js` builds ONE client's site and uploads it to that client's own Cloudflare Pages project
(`sm-<client-folder>` by default). It is **safe by default**: with no flags it only plans.

```
# 1. See the plan (builds + checks, sends nothing)
npm run publish:site -- clients/joes-plumbing

# 2. Print the Cloudflare variable names and the exact consent wording
npm run publish:site -- clients/joes-plumbing --print-settings

# 3. Preview for the client (mockup: noindex, "Preview" banner, form never sends)
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... \
  npm run publish:site -- clients/joes-plumbing --create-project --deploy --yes

# 4. The real site (refuses until the config is finished)
npm run publish:site -- clients/joes-plumbing --production --deploy --yes
```

(The `...` are typed by Ryan or set in CI secrets. They are never written in this repo.)

## What it does
- **Preview** (default): builds a mockup and deploys to the project's `preview` branch.
- **Production**: builds the real site and deploys to `main`. Refuses unless: form endpoint set, consent version
  registered, real `siteUrl`, no sample reviews, no `REPLACE:` / `PLACEHOLDER` fields, a logo, a real phone number.
- Runs `scripts/check.js` first and stops if the built site has problems.
- Uploads `functions/api/request.js` with the site (run from the repo root, so wrangler finds `./functions`).
- `--create-project` is a separate flag, and `--deploy` needs `--yes`, so nothing happens by accident.

## Ryan, once
Make a Cloudflare API token scoped to **only** `Account > Cloudflare Pages > Edit` for the one account.
Keep it in a password manager. Set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` when publishing.

## What it does NOT do
- Does not set the Pages variables (`WEBSITE_FORM_KEY` etc.). Set those by hand, encrypted. See `docs/lead-form.md`.
- No DNS or custom domain. Add the domain in Cloudflare Pages by hand, with the client's access.
- Client folders live in `clients/` (git-ignored; this repo is public). A GitHub Actions workflow is not included
  because the client configs are not in this repo. Add one in a private per-client repo if wanted.
- Not run against real Cloudflare yet. The tests use a fake runner. The first real preview deploy should be a fake shop.
