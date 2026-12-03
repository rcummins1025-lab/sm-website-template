#!/usr/bin/env node
// Start a new client: node scripts/new-client.js joes-plumbing [example-to-copy]
const fs = require('fs');
const path = require('path');
const { slugify } = require('./build');

const ROOT = path.resolve(__dirname, '..');
const name = slugify(process.argv[2] || '');
const from = process.argv[3] || 'summit-air-hvac';
if (!name) { console.error('Usage: npm run new -- client-name   (example: npm run new -- joes-plumbing)'); process.exit(1); }

const src = path.join(ROOT, 'examples', from);
const dest = path.join(ROOT, 'clients', name);
if (!fs.existsSync(src)) { console.error(`No example called "${from}". Pick one from the examples folder.`); process.exit(1); }
if (fs.existsSync(dest)) { console.error(`clients/${name} already exists. Not overwriting it.`); process.exit(1); }

fs.mkdirSync(dest, { recursive: true });
const cfg = JSON.parse(fs.readFileSync(path.join(src, 'site.config.json'), 'utf8'));
cfg._note = 'Fill in every field with the real business info. Copy reviews word-for-word from Google.';
delete cfg.isSample;
delete cfg.style;   // picked from the trade until you set it
delete cfg.layout;  // picked from the business name until you set it
cfg.ogImage = '';
cfg.brand = { logo: '', logoHasName: false, primary: '', accent: '' };
cfg.photos = { hero: '', owner: '', truck: '', jobs: [] };
cfg.about = { ownerName: '', ownerTitle: 'Owner', founded: '', note: '', story: [] };
cfg.reviews = cfg.reviews.map((r) => ({ name: 'REPLACE: reviewer name', town: '', stars: 5, text: 'REPLACE: paste the review text exactly as written on Google.', sample: true }));
fs.writeFileSync(path.join(dest, 'site.config.json'), JSON.stringify(cfg, null, 2) + '\n');
console.log(`✓ Created clients/${name}/
  1) Open clients/${name}/site.config.json and fill it in
  2) Put the shop's logo (PNG or SVG) in clients/${name}/ and set brand.logo to its file name
  3) npm run mockup -- clients/${name}
  4) npm run preview   →  open http://localhost:8080`);
