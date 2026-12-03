# Lead form: how a site's quote form reaches the Command Center

Same pattern as Gavin's site (`gavins-minisplit-site`, PR #28 / `functions/api/request.js`) and the
Command Center's client site kit (`zentradesk-middleware` PR #103). Hot Water Today's site uses the same idea.

```
visitor's browser  --FormData-->  /api/request (Cloudflare Pages Function, this repo)
                                       |  adds the client's OWN form key (server side only)
                                       v
                      Command Center  POST /api/v1/booking-requests
```

The browser never sees the key. The Command Center picks the client from the key alone, so a form
can never send a lead to the wrong client.

## One-time per client (Ryan, in order)

1. Make the client's form key (Command Center, `node scripts/issue-website-credential.mjs --tenant <short-name> --label website`;
   dry run first). It prints once. Paste it straight into Cloudflare. Nowhere else.
2. Register the client's consent wording in the Command Center (`consent_copy` row + the client's version in
   `src/lib/tenantConsent.js`, like `db/051` for Hot Water Today). The wording must match, word for word, what the
   form shows (copy it from the built page, or from `consent.text` in the config).
3. Set `"formEndpoint": "/api/request"` in the client's `site.config.json`, and `consent.version` to the registered version.
4. In the Cloudflare Pages project (Settings, Variables, **encrypted**), set these names:

| Name | What it is |
|---|---|
| `SM_INGEST_URL` | `https://<app host>/api/v1/booking-requests` |
| `WEBSITE_FORM_KEY` | the client's own key (`WEBSITE_INGEST_SECRET` is accepted as the same setting) |
| `RATE_LIMIT_HASH_SECRET` | any long random string |
| `SM_CONSENT_VERSION` | the consent version from step 2 |
| `BOOKING_FORM_ENABLED` | `true` only when ready |

5. Deploy, then check with ONE fake lead, only with Ryan's OK and after telling the client.

## What the Function does

- Needs name, phone, town and a real **ticked** consent box. Never pre-ticked, never assumed.
- Sends service + message as notes. Sends `units` only if the visitor picked one (mini-split style trades set `"form": {"units": true}`).
- Honeypot (`company_website`) filled: answers OK, sends nothing.
- Switched off or a setting missing: 503, sends nothing. Command Center refuses or is down: visitor sees "please call us", never "thanks".
- A 401 (key not recognised) logs one line with no key in it.
- Never logs the form or the key. The raw visitor IP is never sent (only an HMAC of it).

## Known gaps (not in this template yet)

- **Intake units rule:** a lead with no unit count is only accepted for non-mini-split trades after
  `zentradesk-middleware` PR #104 is merged **and** `db/050` is applied. Until then only unit-based sites work.
- **Per-client consent registration** is code in the Command Center (see step 2).
- No Turnstile bot check, no Meta tracking, no UTM capture. Gavin's site has them. Add per client if wanted.
- Not tested on real Cloudflare. First real use = one fake lead with Ryan's OK.
