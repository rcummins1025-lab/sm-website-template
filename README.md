# Home-Service Website Template

This folder makes a fast, good-looking website for a small home-service shop
(HVAC, plumbing, mini-split cleaning, pressure washing, and so on).

You fill in **one file**, `site.config.json`, and the computer builds the whole site.
Each site gets its own look from the shop's logo colors and a style that fits the trade:

- Home page (big call button, quote form, reviews, services, owner story, recent jobs, towns, FAQ)
- One page for each service
- One page for each town ("Heating & Cooling in Williston, VT")
- Services, Service Areas, About, and Contact / Get a Quote pages
- Behind-the-scenes info for Google and AI tools (schema, sitemap, robots.txt, llms.txt)

You only need **Node.js** (version 18 or newer). Nothing else has to be installed.

---

## Make a new client site

**1. Make a folder for the client.**

```
npm run new -- joes-plumbing
```

This makes `clients/joes-plumbing/` with a `site.config.json` you can fill in.

**2. Fill in the config.** Open `clients/joes-plumbing/site.config.json` and change every value.
The main ones:

| Field | What to put |
|---|---|
| `businessName`, `shortName` | Full name, and a short name for small phone screens |
| `trade`, `tradeLabel` | Short trade word ("Plumbing") and a friendlier label ("Plumbing & Drains") |
| `schemaType` | `HVACBusiness`, `Plumber`, `Electrician`, `RoofingContractor`, `HousePainter`, or `HomeAndConstructionBusiness` |
| `phone`, `email` | Exactly how the shop writes them |
| `primaryTown`, `state`, `regionName` | Home town, 2-letter state, and the area name ("Chittenden County") |
| `serviceTowns` | Other towns they serve. Each one gets its own page |
| `townNotes` | (Optional) one real sentence about a town. Makes town pages better for Google |
| `services` | Name, `icon`, `short` (1 line), `intro` (2–3 lines), `details` (bullet list), optional `faqs` |
| `brand` | `logo` (file name), `logoHasName`, and optional `primary` / `accent` colors. Leave the colors empty and they are taken from the logo |
| `style` | The look: `rugged`, `clean-fresh`, `classic-trust` or `modern-local`. Leave it out and it is picked from the trade (see below) |
| `layout` | (Optional) Change one part of the look, like `{ "hero": "photo" }`. See "Layouts" below |
| `photos` | `hero`, `owner`, `truck` file names, and `jobs` (a list of `{ "src": "", "caption": "Water heater swap, Colonie" }`). Empty ones show a drawn placeholder |
| `about` | `ownerName`, `ownerTitle`, `founded` (year), `note` (2–3 sentences in the owner's voice), `story` (paragraphs for the About page) |
| `hours` | Days use `Mo Tu We Th Fr Sa Su`. Times use 24-hour, like `"17:00"` |
| `google` | Link to their Google profile, star rating, and number of reviews |
| `reviews` | 3–5 real reviews **copied word for word** from Google, with the reviewer's `town` if shown. Remove `"sample": true` |
| `licenseLine` | Like `"Licensed & insured · MA Lic. #12345"` |
| `faqs` | 3–6 common questions with short answers |
| `formEndpoint` | Leave as `PLACEHOLDER_FORM_ENDPOINT` until the form service is set up |
| `siteUrl` | The real web address, once you know it |

Icon names you can use: `snowflake flame fan wind thermometer droplet wrench pipe tank camera gauge sparkle spray filter vent leaf home bolt shield tag calendar calendarCheck truck users clock`.

**3. Add the logo.** Put the logo file (**PNG or SVG**, not JPG) in the client folder and set `brand.logo` to the file name.
If the logo already has the business name written in it, set `"logoHasName": true`.
The site colors come from the logo automatically. To see which colors it found:

```
node scripts/brand.js clients/joes-plumbing/logo.png
```

**3b. Add real photos if you have them.** Owner, truck and job photos make the site feel like *their* site.
Put them in the client folder and list them under `photos`. No photos yet? The site shows drawn
placeholders in the brand colors (a van with their name on it, an owner outline), and in mockups each one has a small "Add photo" tag.

**4. Build a mockup and look at it.**

```
npm run mockup -- clients/joes-plumbing
npm run preview
```

Open **http://localhost:8080** in your browser. Press `Ctrl + C` to stop.
The mockup has a yellow **"Preview — not live"** bar and tells Google not to list it.

**5. (Optional) Make the share picture** — the image that shows when you text the link:

```
python3 scripts/make-og.py clients/joes-plumbing
```

Then set `"ogImage": "og.png"` in the config. (This needs Python with Playwright.)

**6. Check for problems.**

```
npm run check -- out-mockup
```

It tells you if anything is broken (bad schema, missing titles, broken links).
On a mockup it also lists any sample content still in it (the example business
name, sample reviews, example.com, `REPLACE:` text, a fake 555-01xx number) as
warnings: fine for a preview, but it must be gone before the real site.

**7. Build the real site** (no preview bar, Google allowed):

```
node scripts/build.js clients/joes-plumbing --out dist
npm run check -- dist --config clients/joes-plumbing
```

On a real build, any sample content left is a failure (✗ and a non-zero exit),
with a plain-English list of what to change. `scripts/publish.js --production`
uses the exact same rules (`scripts/sample-content.js`), so the two never disagree.

The finished site is in the `dist` folder.

### Putting it on Cloudflare Pages (later, when the client says yes)

**One step:** `npm run publish:site -- clients/joes-plumbing` plans it, and `--deploy --yes` uploads it. See [docs/publish.md](docs/publish.md).

Or by hand, make a Cloudflare Pages project and use:

- **Build command:** `node scripts/build.js clients/joes-plumbing --out dist`
- **Output folder:** `dist`

Before going live, make sure `siteUrl`, `formEndpoint` and the reviews are all real.

### Turning on the quote form

The form does **not** send anything until `formEndpoint` is real. Until then, pressing "Send" just shows a "preview mode" message,
and a **mockup** build never sends, whatever the setting is.

For Service Momentum clients, set `"formEndpoint": "/api/request"`. That is the Cloudflare Pages Function in
`functions/api/request.js`, which adds the client's own form key on the server and sends the lead to the Command Center.
The browser never sees the key. Full steps, setting names and gaps: [docs/lead-form.md](docs/lead-form.md).
The form has a required, un-ticked consent box. Its words come from `consent.text` (default: "I agree to be contacted by
<business> about this request by phone, text, or email. Message and data rates may apply.") and must match what is registered
in the Command Center.

(An `https://` address from another form service also still works, but then leads do **not** reach the Command Center.)

Tests: `npm test`.

---

## 15-minute mockup checklist

Open the shop's **Google Business Profile** (search their name on Google Maps) and grab:

- [ ] **Name** — exactly as shown on Google *(1 min)*
- [ ] **Phone number** *(1 min)*
- [ ] **Town + state**, and the **towns they serve** (look at "Service area" on the profile) *(2 min)*
- [ ] **Services** — from the profile's Services list or their Facebook page. Pick 4–6 *(3 min)*
- [ ] **Logo** — right-click the profile picture or Facebook logo and save it *(1 min)*
- [ ] **Star rating** and **number of reviews** *(1 min)*
- [ ] **3–5 real reviews** — pick ones that mention a service or a town. Copy the text **exactly**, with the first name and last initial. Remove `"sample": true` *(4 min)*
- [ ] **Hours** *(1 min)*
- [ ] **Owner's first name and the year they started** (About section on Google or Facebook) *(1 min)*
- [ ] **A truck or job photo** from their Google photos, if there's a good one *(optional)*

**Pick the look (1 min):**

1. Leave `style` out at first. It is picked from the trade:

   | Style | Feels like | Picked for |
   |---|---|---|
   | `rugged` | Bold tall capital letters, dark textured background, square corners, hazard stripes | Plumbing, drains, septic, excavation, roofing-type heavy work |
   | `clean-fresh` | Airy, soft rounded shapes, light blue-green backgrounds, wave edges | Mini-split cleaning, duct cleaning, pressure washing, window cleaning |
   | `classic-trust` | Serif headings, warm paper colors, thin rules, an "Est. 2014" seal | HVAC, heating oil, electrical, chimney |
   | `modern-local` | Clean bold sans-serif, big phone number, color blocks | Everything else (painting, handyman, landscaping) |

2. If the shop doesn't match the feel (a fancy plumber, a scrappy HVAC guy), change `style` by hand.
3. **Colors:** leave `brand.primary` and `brand.accent` empty and run the mockup. The terminal shows
   `colors: primary #1e5a7a (logo)`. If it picked wrong (for example a black-and-white logo), copy
   the main color off their truck or sign and put it in `brand.primary` like `"#1E5A7A"`.
   `brand.accent` is the button color. Leave it empty to let the style pick one that goes with the main color.
4. **Two shops in the same town and trade?** They already get different layouts (picked from the
   business name) and different colors (from their logos). To push them further apart, give one a
   different `style`, or set `layout` by hand.

Then:

```
npm run new -- shop-name
# fill in clients/shop-name/site.config.json
npm run mockup -- clients/shop-name
npm run preview
```

Look at it on your phone-size browser window too. Done!

**Rules:** never invent reviews, ratings, owner names, or license numbers for a real shop.
If you don't know something, leave it out.

**Writing tips:** write like the owner talks. Use real town names, streets and years ("off Central Ave since 2011").
Skip phrases every contractor uses ("quality service", "done right the first time", "your satisfaction is our priority").

### Layouts

Each style has two choices for each part of the home page. The business name picks one, so shops look different
even with the same style. To choose yourself, add for example `"layout": { "hero": "photo", "services": "list" }`.

| Part | Choices |
|---|---|
| `hero` | `split` (text + quote form), `photo` (big photo or drawn van), `offset` (photo on a color block with a seal), `soft` (rounded photo, wave edge) |
| `services` | `list` (numbered rows), `columns` (two text columns), `tiles` (one big photo tile + smaller tiles), `feature` (one big service + a list), `photos` (equal photo cards, one per service) |
| `reviews` | `feature` (one big quote + small ones), `wall` (mixed sizes), `dark` (three on a dark band) |
| `owner` | `letter` (a note from the owner with signature), `portrait` (owner photo + quote), `truck` (truck photo with owner photo on top) |

---


### Photo layouts, the work page, and "why people call"

These are layout patterns. Colors still come from each shop's logo, and the words still come from that shop's config. Nothing here copies another company's text or photos.

- **Photo hero:** when `photos.hero` is a real file and the layout is `photo`, the headline sits on the job photo. Buttons are "Get a free quote" and "See our work". The phone number stays in the header and on the phone sticky bar, plus a short "Or call" line under the buttons.
- **Photo service cards:** set `layout.services` to `photos`. Each service can have its own `photo` file. Missing photos show the usual drawn placeholder.
- **Why people call:** add `whyUs` (two to four `{ "title", "text" }` items). It shows as a simple three-column band. Leave it out and the band is not drawn.
- **How it works, next to the form:** the three steps sit beside the quote form on the home page (when the form is not already in the hero) and on the contact page. Override the wording with `process`.
- **Our work page:** if any job has a photo (or a before-and-after pair), the site gets `/work/` and an "Our work" menu link. A job can be `{ "src", "caption" }` or `{ "before", "after", "caption" }` for a drag-to-compare pair. Use real job photos, never stock.

## Try the examples

Three **fake** businesses are included so you can see how different they come out:

- `examples/summit-air-hvac`: Summit Air HVAC, Burlington VT. Style `classic-trust`, colors taken from its SVG logo
- `examples/clearwater-mini-split`: Clearwater Mini-Split Cleaning, Portland ME. Style `clean-fresh`, colors typed in by hand
- `examples/ridgeline-plumbing`: Ridgeline Plumbing & Drain, Albany NY. Style `rugged`, colors taken from its PNG logo

Their phone numbers are fake (555-01xx), owner names are made up, and their reviews are marked "Sample".

```
npm run examples        # builds all three into out-examples/
npm run check -- out-examples/summit-air-hvac out-examples/clearwater-mini-split out-examples/ridgeline-plumbing
npm run shots           # screenshots into shots/ (needs Python + Playwright)
```

---

## All commands

| Command | What it does |
|---|---|
| `npm run new -- name` | Start a new client folder |
| `npm run mockup -- clients/name` | Build a preview into `out-mockup/` (banner + noindex) |
| `npm run preview` | Show `out-mockup/` at http://localhost:8080 |
| `node scripts/build.js clients/name --out dist` | Build the real site into `dist/` |
| `npm run build` | Build the default `site.config.json` (the fake Summit Air sample) into `dist/`. `npm run check` then fails on purpose: it is sample content |
| `npm run check -- folder [--config clients/name]` | Check a built site for problems. A real build that still has sample content fails; a mockup only warns |
| `npm run examples` | Build the three example sites |
| `node scripts/brand.js logo.png` | Show the colors found in a logo |
| `npm run shots` | Take screenshots of the examples |

## What's in the folder

```
site.config.json          default config (a copy of the fake Summit Air example)
examples/                 three fake example businesses
clients/                  your real clients (made by `npm run new`)
template/styles.css       the layout used by every site
template/presets/         the four styles (fonts, shapes, colors, decoration)
template/main.js          menu + quote form behavior
template/assets/fonts/    self-hosted fonts (free licenses, see LICENSE.txt there)
scripts/build.js          turns the config into the website
scripts/brand.js          logo colors, color palette, and the style list
scripts/make-fonts.py     (developer only) rebuilds the font files
```
