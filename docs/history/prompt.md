Build a reusable, premium website TEMPLATE for owner-run home-service shops (HVAC, plumbing, mini-split cleaning, pressure washing, 1-5 trucks) in this folder, so Ryan can spin up a client mockup or full site in minutes.

Requirements:
- Static site that deploys to Cloudflare Pages (plain HTML/CSS/JS or Astro — your pick, keep it simple and fast). Mobile-first, very fast, accessible.
- ALL business details come from ONE file: site.config.json (business name, trade, logo path, phone, email, primary town + list of service towns, services list with short descriptions, brand colors, hours, Google profile/review link, a few reviews {name, text, stars} copied verbatim from Google, license/insured line, form endpoint URL).
- Pages generated from config: Home, one page per service, one page per town ("[Service] in [Town], [State]"), About, Contact/Get a Quote. Max 5 core pages + service/town pages.
- Home: strong hero with tap-to-call + "Get a quote" buttons, trust bar (licensed/insured, reviews), services grid, reviews section, service-area list, simple quote form (name, phone, town, service, message), sticky mobile call button.
- SEO/AI-ready: unique titles + meta descriptions per page, LocalBusiness/HVACBusiness JSON-LD schema from config, sitemap.xml, robots.txt, clean headings, FAQ section with FAQPage schema, open graph tags. Make info clear so Google and AI tools can understand the business.
- Form posts to config.formEndpoint (leave a placeholder; do NOT wire any real endpoint or send anything).
- A MOCKUP mode: a script `npm run mockup` (or a simple node script) that builds the site from a given config into ./out-mockup and adds a small "Preview — not live" banner + noindex.
- Include 2 example configs with FAKE businesses (e.g., "Summit Air HVAC, Burlington VT" and "Clearwater Mini-Split Cleaning, Portland ME") — clearly fake names, fake phone 555 numbers, sample reviews marked as sample.
- README.md in plain 6th-grade English: how to make a new client site (copy config, fill it, build, preview), and a 15-minute mockup checklist (pull name, phone, services, towns, logo, and 3-5 real reviews from the shop's Google profile).

Rules: no real client data, no secrets/keys, no deploy, no git push, no purchases. Do not touch any other folder.
QA: build both example configs, screenshot the home page and one service page at 1440x900 and 390x844 into ./shots using headless Chromium/Playwright, look at every image, fix anything ugly/broken until it's 10/10 and looks like a premium modern contractor site. Validate the JSON-LD is valid JSON. End with a short plain-English summary.
