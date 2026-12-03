#!/usr/bin/env node
/*
 * Static site builder for home-service shops.
 * Everything comes from ONE config file (site.config.json).
 *
 *   node scripts/build.js [config.json | client-folder] [--out dist] [--mockup]
 *
 * No dependencies. Output is plain HTML/CSS/JS that deploys to Cloudflare Pages.
 * The look comes from a style preset (template/presets/*.css) + colors from the brand/logo (scripts/brand.js).
 */
const fs = require('fs');
const path = require('path');
const { icon, stars, GOOGLE_G } = require('./icons');
const { PRESETS, pickPreset, seedOf, makePalette, cssVars, extractLogoColors, isHex } = require('./brand');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE = path.join(ROOT, 'template');

// ---------- CLI ----------
function parseArgs(argv) {
  const args = { config: 'site.config.json', out: 'dist', mockup: false, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = argv[++i];
    else if (a === '--mockup') args.mockup = true;
    else if (a === '--quiet') args.quiet = true;
    else if (!a.startsWith('--')) args.config = a; // last one wins (lets `npm run mockup -- my.json` work)
  }
  return args;
}

// ---------- small helpers ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const listJoin = (arr) => (arr.length <= 1 ? arr.join('') : arr.length === 2 ? `${arr[0]} and ${arr[1]}` : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`);
const lc = (s) => String(s).split(' ').map((w) => (/^[A-Z]{2,}/.test(w) ? w : w.toLowerCase())).join(' ');
const clip = (s, n = 158) => { s = String(s).replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n - 1); return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,.;:—-]+$/, '') + '…'; };
const pad2 = (n) => String(n).padStart(2, '0');
const firstName = (n) => String(n || '').trim().split(/\s+/)[0];
const licShort = (c) => (c.licenseLine ? c.licenseLine.split('·')[0].trim() : '');

// ---------- hours ----------
const DAY = { Mo: ['Mon', 'Monday'], Tu: ['Tue', 'Tuesday'], We: ['Wed', 'Wednesday'], Th: ['Thu', 'Thursday'], Fr: ['Fri', 'Friday'], Sa: ['Sat', 'Saturday'], Su: ['Sun', 'Sunday'] };
const ORDER = Object.keys(DAY);
function fmtTime(t) { const [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; const hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; }
function dayLabel(days) {
  const idx = days.map((d) => ORDER.indexOf(d)).sort((a, b) => a - b);
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (idx.length > 2 && consecutive) return `${DAY[ORDER[idx[0]]][0]}–${DAY[ORDER[idx[idx.length - 1]]][0]}`;
  return idx.map((i) => DAY[ORDER[i]][0]).join(', ');
}
function hoursRows(hours) {
  const rows = (hours || []).map((h) => ({ label: dayLabel(h.days), value: `${fmtTime(h.opens)} – ${fmtTime(h.closes)}` }));
  const covered = new Set((hours || []).flatMap((h) => h.days));
  const closed = ORDER.filter((d) => !covered.has(d));
  if (closed.length) rows.push({ label: dayLabel(closed), value: 'Closed' });
  return rows;
}
const hoursDl = (c, cls = 'hours') => `<dl class="${cls}">${hoursRows(c.hours).map((r) => `<div><dt>${r.label}</dt><dd>${r.value}</dd></div>`).join('')}</dl>`;

// ---------- load + normalize config ----------
function loadConfig(file) {
  let abs = path.resolve(file);
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) abs = path.join(abs, 'site.config.json');
  if (!fs.existsSync(abs)) throw new Error(`Config not found: ${abs}`);
  let c;
  try { c = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (e) { throw new Error(`site.config.json is not valid JSON: ${e.message}`); }
  c._dir = path.dirname(abs);

  const required = ['businessName', 'trade', 'phone', 'primaryTown', 'state', 'services'];
  const missing = required.filter((k) => !c[k] || (Array.isArray(c[k]) && !c[k].length));
  if (missing.length) throw new Error(`site.config.json is missing: ${missing.join(', ')}`);

  c.tradeLabel = c.tradeLabel || c.trade;
  c.shortName = c.shortName || c.businessName;
  c.schemaType = c.schemaType || 'HomeAndConstructionBusiness';
  c.siteUrl = (c.siteUrl || 'https://www.example.com').replace(/\/+$/, '');
  c.serviceTowns = (c.serviceTowns || []).filter((t) => t && t !== c.primaryTown);
  c.towns = [c.primaryTown, ...c.serviceTowns].map((name) => ({ name, slug: slugify(name), note: (c.townNotes || {})[name] || '' }));
  c.regionName = c.regionName || `${c.primaryTown} area`;
  c.services = c.services.map((s) => ({ ...s, slug: s.slug || slugify(s.name), details: s.details || [], faqs: s.faqs || [] }));
  c.reviews = (c.reviews || []).filter((r) => r && r.text);
  c.faqs = c.faqs || [];
  c.highlights = c.highlights || [];
  c.whyUs = (c.whyUs || []).filter((x) => x && x.title && x.text).slice(0, 4);
  c.process = c.process || null;
  c.about = c.about || {};
  c.photos = c.photos || { hero: '', owner: '', truck: '', jobs: [] };
  c.hasWork = ((c.photos.jobs) || []).some((j) => j && (j.src || j.before || j.after));
  c.google = c.google || {};
  c.address = c.address || {};
  const digits = String(c.phone).replace(/\D/g, '');
  c.tel = '+' + (digits.length === 10 ? '1' + digits : digits);
  const ep = String(c.formEndpoint || '').trim();
  // A real endpoint is an https:// address, or a same-site path like /api/request (the
  // Cloudflare Pages Function in functions/api/request.js, which holds the form key).
  c.formLive = (/^https:\/\//.test(ep) || /^\/[A-Za-z0-9/_-]+$/.test(ep)) && !/placeholder|example\.(com|org)/i.test(ep);
  c.formAction = c.formLive ? ep : '#';
  // Consent line shown next to the required checkbox. The exact words and the version must be
  // registered in the Command Center (consent_copy) BEFORE the form goes live. See docs/lead-form.md.
  c.consent = Object.assign({ version: '', text: '' }, c.consent || {});
  c.consent.text = String(c.consent.text || '').trim() || `I agree to be contacted by ${c.businessName} about this request by phone, text, or email. Message and data rates may apply.`;
  // Optional "How many units?" select, for trades the Command Center prices per unit (mini-splits).
  c.formUnits = !!(c.form && c.form.units);
  c.year = new Date().getFullYear();
  c.founded = c.about.founded || (c.yearsInBusiness ? c.year - c.yearsInBusiness : null);

  // brand: new "brand" block, with the older top-level "logo" / "colors" still working
  const b = c.brand || {};
  const col = c.colors || {};
  c.logo = b.logo || c.logo || '';
  c.logoHasName = b.logoHasName ?? c.logoHasName ?? false;

  // style preset + layout picks
  c.style = pickPreset(c);
  c.preset = PRESETS[c.style];
  // layout: each preset has a main layout and an alternate for each slot. The business name decides
  // which one (so two shops in the same trade still differ). "layout" in the config overrides any slot.
  const seed = seedOf(c.businessName);
  const want = c.layout && typeof c.layout === 'object' ? c.layout : {};
  c.layout = {};
  Object.entries(c.preset.layouts).forEach(([slot, opts], i) => {
    c.layout[slot] = want[slot] || opts[(seed >> i) & 1];
  });

  // colors: config first, then the logo
  let primary = b.primary || col.primary, accent = b.accent || col.accent;
  c.colorSource = primary ? 'config' : 'default';
  if ((!primary || !accent) && c.logo) {
    const lp = path.resolve(c._dir, c.logo);
    if (fs.existsSync(lp)) {
      try {
        const found = extractLogoColors(lp);
        if (!primary && found.primary) { primary = found.primary; c.colorSource = 'logo'; }
        if (!accent && found.accent && found.accent !== primary) accent = found.accent;
      } catch (e) { console.warn(`  ! could not read colors from the logo (${e.message}). Set brand.primary by hand.`); }
    }
  }
  if (primary && !isHex(primary)) { console.warn(`  ! brand.primary "${primary}" is not a hex color like #1F5FAD. Using the default.`); primary = null; }
  if (accent && !isHex(accent)) accent = null;
  c.theme = makePalette(primary, accent, c.style, b.dark || col.dark);
  return c;
}
// ---------- assets ----------
function copyAsset(c, rel, outDir, baseName) {
  if (!rel) return '';
  const src = path.resolve(c._dir, rel);
  if (!fs.existsSync(src)) { console.warn(`  ! file not found, skipping: ${rel}`); return ''; }
  const name = `${baseName}${path.extname(src).toLowerCase()}`;
  fs.copyFileSync(src, path.join(outDir, 'assets', name));
  return `/assets/${name}`;
}

// ---------- photo slots ----------
// Real photos (owner, truck, job photos) beat stock photos. Until the shop sends some,
// each slot shows a drawn placeholder in the brand colors. In mockups it also gets a small "add photo" tag.
function vanArt(c, ctx) {
  const name = c.shortName.length > 16 ? c.shortName.slice(0, 16) : c.shortName;
  const big = name.length > 11 ? 30 : 38;
  return `<svg class="art art-van" viewBox="0 0 640 360" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMax meet">
  <defs><clipPath id="vanclip"><path d="M60 118q0-30 30-30h336q26 0 42 18l70 80q50 6 62 28 6 10 6 24v34q0 12-12 12H72q-12 0-12-12z"/></clipPath></defs>
  <path class="art-house" d="M8 300V196l92-66 92 66v104z M398 300V168l70-48 70 48v132z"/>
  <ellipse class="art-shadow" cx="330" cy="318" rx="290" ry="12"/>
  <g clip-path="url(#vanclip)">
    <rect class="van-body" x="40" y="80" width="580" height="240"/>
    <rect class="van-skirt" x="40" y="244" width="580" height="80"/>
    <rect class="van-stripe" x="40" y="232" width="580" height="9"/>
  </g>
  <path class="van-glass" d="M440 108h10l64 78h-74z"/>
  <path class="van-line" d="M430 96v188M240 96v140"/>
  <rect class="van-light" x="590" y="218" width="12" height="14" rx="3"/>
  ${ctx.logo ? `<image href="${ctx.logo}" x="84" y="114" width="58" height="58"/>` : ''}
  <text class="van-name" x="${ctx.logo ? 154 : 88}" y="152" font-size="${big}">${esc(name)}</text>
  <text class="van-sub" x="${ctx.logo ? 156 : 90}" y="180">${esc(c.tradeLabel)}</text>
  <text class="van-tel" x="88" y="220">${esc(c.phone)}</text>
  <circle class="van-well" cx="166" cy="290" r="44"/><circle class="van-tire" cx="166" cy="290" r="34"/><circle class="van-rim" cx="166" cy="290" r="14"/>
  <circle class="van-well" cx="500" cy="290" r="44"/><circle class="van-tire" cx="500" cy="290" r="34"/><circle class="van-rim" cx="500" cy="290" r="14"/>
</svg>`;
}
const ownerArt = () => `<svg class="art art-owner" viewBox="0 0 400 480" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMax slice">
  <circle class="art-fig" cx="200" cy="190" r="84"/>
  <path class="art-fig" d="M48 480c0-96 68-160 152-160s152 64 152 160z"/>
  <path class="art-cap" d="M112 168c4-52 42-82 88-82s84 30 88 82z M104 164h192v16H104z"/>
</svg>`;
const jobArt = (ic) => `<span class="art art-job" aria-hidden="true">${icon(ic || 'wrench', 'ic art-ic')}</span>`;

function photo(c, ctx, kind, opts = {}) {
  const src = opts.src !== undefined ? opts.src : ctx.photos[kind];
  const cls = `ph ph-${kind}${opts.cls ? ' ' + opts.cls : ''}`;
  if (src) return `<figure class="${cls} has-img"><img src="${src}" alt="${esc(opts.alt || '')}" loading="${opts.eager ? 'eager' : 'lazy'}"${opts.w ? ` width="${opts.w}" height="${opts.h}"` : ''}>${opts.caption ? `<figcaption>${esc(opts.caption)}</figcaption>` : ''}</figure>`;
  const art = kind === 'owner' ? ownerArt() : kind === 'job' ? jobArt(opts.icon) : vanArt(c, ctx);
  const tag = ctx.mockup ? `<span class="ph-tag">${icon('camera')} ${esc(opts.tag || { owner: 'Add owner photo', truck: 'Add truck photo', hero: 'Add a real job or truck photo', job: 'Add job photo' }[kind])}</span>` : '';
  return `<figure class="${cls}"><div class="ph-art">${art}${tag}</div>${opts.caption ? `<figcaption>${esc(opts.caption)}</figcaption>` : ''}</figure>`;
}

// round "est." seal used by the classic + rugged looks
function seal(c, cls = '') {
  if (!c.founded) return '';
  const ring = `${c.primaryTown} · ${c.state} · ${c.tradeLabel} · `.toUpperCase();
  return `<svg class="seal ${cls}" viewBox="0 0 160 160" role="img" aria-label="Established ${c.founded}">
  <defs><path id="sealpath" d="M80 80m-58 0a58 58 0 1 1 116 0a58 58 0 1 1-116 0"/></defs>
  <circle cx="80" cy="80" r="78" class="seal-bg"/><circle cx="80" cy="80" r="70" class="seal-ring"/><circle cx="80" cy="80" r="44" class="seal-ring"/>
  <text class="seal-txt"><textPath href="#sealpath" textLength="360">${esc(ring.slice(0, 44))}</textPath></text>
  <text x="80" y="74" text-anchor="middle" class="seal-est">EST.</text>
  <text x="80" y="102" text-anchor="middle" class="seal-yr">${c.founded}</text>
</svg>`;
}

// ---------- page shell ----------
function fontCss(c) {
  const f = c.preset.fonts;
  const face = (key, style = 'normal') => (f[key] ? `@font-face{font-family:"${f[key][1]}";src:url(/assets/fonts/${f[key][0]}.woff2) format("woff2");font-weight:${f[key][2]};font-style:${style};font-display:swap}` : '');
  return face('display') + face('body') + face('sign') + face('italic', 'italic') +
    `:root{--fd:"${f.display[1]}",${c.preset.fallback.display};--fb:"${f.body[1]}",${c.preset.fallback.body};--fs:"${f.sign[1]}",cursive}`;
}

function shell(c, ctx, page) {
  const url = c.siteUrl + page.path;
  const t = c.theme;
  const ogImg = ctx.ogImage ? c.siteUrl + ctx.ogImage : '';
  const robots = ctx.mockup || page.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
  const f = c.preset.fonts;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${esc(url)}">
<meta name="theme-color" content="${t.dark}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(c.businessName)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="en_US">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${esc(page.title)}">
<meta name="twitter:description" content="${esc(page.description)}">
${ctx.logo ? `<link rel="icon" href="${ctx.logo}">` : ''}
<link rel="preload" href="/assets/fonts/${f.display[0]}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/${f.body[0]}.woff2" as="font" type="font/woff2" crossorigin>
<style>${fontCss(c)}:root{${cssVars(t)}}
${ctx.css}</style>
${(page.schema || []).map(jsonLd).join('\n')}
</head>
<body class="${['preset-' + c.style, page.bodyClass].filter(Boolean).join(' ')}">
<a class="skip" href="#main">Skip to content</a>
${ctx.mockup ? `<div class="mockbar" role="note"><strong>Preview — not live.</strong> <span class="mb-long">This is a design mockup for ${esc(c.businessName)}. Not indexed by search engines.</span><span class="mb-short">Design mockup only.</span></div>` : ''}
${c.preset.topbar ? topbar(c) : ''}
${header(c, ctx, page)}
<main id="main">
${page.body}
</main>
${footer(c, ctx)}
${stickyBar(c)}
<script>${ctx.js}</script>
</body>
</html>
`;
}

function topbar(c) {
  const rows = hoursRows(c.hours).filter((r) => r.value !== 'Closed');
  return `<div class="topbar"><div class="wrap topbar-in">
  <span>${c.founded ? `Serving ${esc(c.regionName)} since ${c.founded}` : `Serving ${esc(c.regionName)}`}</span>
  <span>${rows.length ? `${esc(rows[0].label)} ${esc(rows[0].value)}` : ''}${c.hoursNote ? `<span class="tb-mid"> · ${esc(c.hoursNote)}</span>` : ''}</span>
</div></div>`;
}

function brandBlock(c, ctx, light = false) {
  const img = ctx.logo ? `<img src="${ctx.logo}" alt="${c.logoHasName ? esc(c.businessName) : ''}" width="48" height="48" class="brand-logo${c.logoHasName ? ' wide' : ''}"${light ? ' loading="lazy"' : ''}>` : `<span class="brand-mark" aria-hidden="true">${esc(c.businessName.charAt(0))}</span>`;
  const txt = c.logoHasName ? '' : `<span class="brand-txt"><span class="brand-name">${c.shortName !== c.businessName ? `<span class="bn-full">${esc(c.businessName)}</span><span class="bn-short">${esc(c.shortName)}</span>` : esc(c.businessName)}</span>${light ? '' : `<span class="brand-sub">${esc(c.tradeLabel)}<span class="brand-town"> · ${esc(c.primaryTown)}, ${esc(c.state)}</span></span>`}</span>`;
  return `<a class="brand${light ? ' brand-light' : ''}" href="/" aria-label="${esc(c.businessName)} home">${img}${txt}</a>`;
}

function header(c, ctx, page) {
  const nav = [['/services/', 'Services'], ...(c.hasWork ? [['/work/', 'Work']] : []), ['/areas/', 'Service Areas'], ['/about/', 'About'], ['/contact/', 'Contact']];
  const cur = (href) => (page.path === href || (href !== '/' && page.path.startsWith(href)) ? ' aria-current="page"' : '');
  return `<header class="hdr">
  <div class="wrap hdr-in">
    ${brandBlock(c, ctx)}
    <nav class="nav" id="site-nav" aria-label="Main">
      <ul>${nav.map(([h, l]) => `<li><a href="${h}"${cur(h)}>${l}</a></li>`).join('')}</ul>
      <a class="btn btn-accent nav-cta" href="/contact/#quote">Get a free quote</a>
    </nav>
    <div class="hdr-actions">
      <a class="hdr-phone" href="tel:${c.tel}">${icon('phone')}<span><small>Call or text</small>${esc(c.phone)}</span></a>
      <a class="btn btn-accent hdr-quote" href="/contact/#quote">Free quote</a>
      <button class="menu-btn" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Open menu">${icon('menu', 'ic i-open')}${icon('close', 'ic i-close')}</button>
    </div>
  </div>
</header>`;
}

function footer(c, ctx) {
  return `<footer class="ftr">
  <div class="wrap ftr-grid">
    <div class="ftr-brand">
      ${brandBlock(c, ctx, true)}
      <p>${esc(c.tagline || `${c.tradeLabel} in ${c.primaryTown}, ${c.state}.`)}</p>
      ${c.licenseLine ? `<p class="ftr-lic">${icon('shield')} ${esc(c.licenseLine)}</p>` : ''}
    </div>
    <div>
      <h2 class="ftr-h">Services</h2>
      <ul>${c.services.map((s) => `<li><a href="/services/${s.slug}/">${esc(s.name)}</a></li>`).join('')}</ul>
    </div>
    <div>
      <h2 class="ftr-h">Service areas</h2>
      <ul>${c.towns.map((t) => `<li><a href="/areas/${t.slug}/">${esc(t.name)}, ${esc(c.state)}</a></li>`).join('')}</ul>
    </div>
    <div>
      <h2 class="ftr-h">Contact</h2>
      <ul class="ftr-contact">
        <li><a href="tel:${c.tel}">${icon('phone')} ${esc(c.phone)}</a></li>
        ${c.email ? `<li><a href="mailto:${esc(c.email)}">${icon('mail')} ${esc(c.email)}</a></li>` : ''}
        <li>${icon('pin')} ${c.address.street ? `${esc(c.address.street)}, ` : ''}${esc(c.address.city || c.primaryTown)}, ${esc(c.address.state || c.state)}${c.address.zip ? ` ${esc(c.address.zip)}` : ''}</li>
      </ul>
      ${hoursDl(c)}
      ${c.hoursNote ? `<p class="ftr-note">${esc(c.hoursNote)}</p>` : ''}
    </div>
  </div>
  <div class="wrap ftr-bottom">
    <p>© ${c.year} ${esc(c.businessName)}${c.founded ? ` · Est. ${c.founded}` : ''}</p>
    ${c.isSample ? '<p>Sample business for demo purposes. Not a real company.</p>' : ''}
  </div>
</footer>`;
}

function stickyBar(c) {
  return `<div class="sticky-cta" role="region" aria-label="Quick contact">
  <a class="btn btn-accent" href="tel:${c.tel}">${icon('phone')} Call now</a>
  <a class="btn btn-light" href="/contact/#quote">Free quote</a>
</div>`;
}

// ---------- small pieces ----------
function ratingLine(c, cls = '') {
  const g = c.google;
  if (!g.rating) return '';
  return `<a class="rating ${cls}" href="${esc(g.profileUrl || '#reviews')}"${g.profileUrl ? ' target="_blank" rel="noopener"' : ''}>${GOOGLE_G}${stars(g.rating)}<span><strong>${Number(g.rating).toFixed(1)}</strong>${g.reviewCount ? ` from ${g.reviewCount} Google reviews` : ' on Google'}</span></a>`;
}

function callButtons(c, quoteHref = '#quote', ghost = 'btn-ghost') {
  return `<div class="btn-row">
    <a class="btn btn-accent btn-lg" href="tel:${c.tel}">${icon('phone')} Call ${esc(c.phone)}</a>
    <a class="btn ${ghost} btn-lg" href="${quoteHref}">Get a free quote ${icon('arrow')}</a>
  </div>`;
}

function kicker(c) {
  return `<p class="kicker"><span>${esc(c.tradeLabel)}</span><span>${esc(c.primaryTown)}, ${esc(c.state)}</span>${c.founded ? `<span>Since ${c.founded}</span>` : ''}</p>`;
}

/** Photo-style hero CTAs: quote + "see the work", with the phone as a text line.
 *  The number stays in the header and the phone sticky bar, so the hero can lead with the photo. */
function workHref(c) { return c.hasWork ? '/work/' : '#services'; }
function photoHeroButtons(c) {
  return `<div class="btn-row">
    <a class="btn btn-accent btn-lg" href="#quote">Get a free quote ${icon('arrow')}</a>
    <a class="btn btn-ghost btn-lg" href="${workHref(c)}">See our work</a>
  </div>
  <p class="hero-or">Or call <a href="tel:${c.tel}">${esc(c.phone)}</a></p>`;
}

function processSteps(c) {
  const owner = c.about.ownerName && !c.isSample && !/sample/i.test(c.about.ownerName) ? firstName(c.about.ownerName) : '';
  return c.process || [
    { title: 'Tell us what you need', text: 'Name, phone, town and a few words about the job. Takes less than a minute.' },
    { title: 'We get back to you fast', text: owner
      ? `${owner} looks at every request. ${c.responseTime || 'We reply the same business day.'}`
      : (c.responseTime || 'We reply the same business day, with a straight price.') },
    { title: 'We do the work', text: 'You approve the price first. We show up, finish the job, and clean up.' },
  ];
}

function stepsOl(c) {
  return `<ol class="steps">${processSteps(c).map((s, i) => `<li class="step"><span class="step-n">${i + 1}</span><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join('')}</ol>`;
}

function quoteForm(c, opts = {}) {
  const sel = opts.service || '';
  const townSel = opts.town || '';
  return `<form class="qform" action="${esc(c.formAction)}" method="POST" data-live="${c.formLive}">
  <input type="hidden" name="_subject" value="New quote request from the ${esc(c.businessName)} website">
  <div class="hp" aria-hidden="true"><label>Leave this empty<input type="text" name="company_website" tabindex="-1" autocomplete="off"></label></div>
  <div class="f-row">
    <div class="f"><label for="q-name">Your name</label><input id="q-name" name="name" type="text" autocomplete="name" required></div>
    <div class="f"><label for="q-phone">Phone</label><input id="q-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" required></div>
  </div>
  <div class="f-row">
    <div class="f"><label for="q-town">Town</label>
      <select id="q-town" name="town" required>
        <option value="">Choose your town</option>
        ${c.towns.map((t) => `<option${t.name === townSel ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}
        <option>Other / not listed</option>
      </select></div>
    <div class="f"><label for="q-service">Service</label>
      <select id="q-service" name="service" required>
        <option value="">What do you need?</option>
        ${c.services.map((s) => `<option value="${esc(s.name)}" data-slug="${s.slug}"${s.slug === sel ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
        <option>Something else</option>
      </select></div>
  </div>
  ${c.formUnits ? `<div class="f"><label for="q-units">How many units? <span class="opt">(optional)</span></label>
      <select id="q-units" name="units"><option value="">Not sure</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}</option>`).join('')}<option value="7">7 or more</option></select></div>` : ''}
  <div class="f"><label for="q-msg">What's going on? <span class="opt">(optional)</span></label><textarea id="q-msg" name="message" rows="3" placeholder="A few words about the job"></textarea></div>
  <div class="f f-consent"><label class="consent" for="q-consent"><input id="q-consent" name="consent" type="checkbox" value="yes" required><span>${esc(c.consent.text)}</span></label></div>
  <button class="btn btn-accent btn-lg btn-block" type="submit">Send my request ${icon('arrow')}</button>
  <p class="f-fine">${c.responseTime ? esc(c.responseTime) + ' ' : ''}Rather talk? <a href="tel:${c.tel}">Call ${esc(c.phone)}</a>.</p>
  <div class="f-status" role="status" aria-live="polite"></div>
</form>`;
}

function quoteCard(c, opts = {}) {
  return `<div class="qcard" id="quote">
  <div class="qcard-head">
    <h2 class="qcard-title">${esc(opts.title || 'Get a free quote')}</h2>
    <p>${esc(opts.sub || `Goes straight to ${c.about.ownerName && !c.isSample ? firstName(c.about.ownerName) : 'the owner'}. No sales team, no spam.`)}</p>
  </div>
  ${quoteForm(c, opts)}
</div>`;
}

function secHead(eyebrow, title, lead, cls = '') {
  return `<div class="sec-head ${cls}">
  ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
  <h2>${title}</h2>
  ${lead ? `<p class="lead">${lead}</p>` : ''}
</div>`;
}

// ---------- home sections ----------
function heroSection(c, ctx) {
  const L = c.layout.hero;
  const h1 = esc(c.heroHeadline || `${c.tradeLabel} in ${c.primaryTown}, ${c.state}`);
  const sub = c.heroSubhead || c.tagline || '';
  const proof = `<div class="hero-proof">${ratingLine(c)}${licShort(c) ? `<span class="meta-item">${icon('shield')} ${esc(licShort(c))}</span>` : ''}</div>`;
  if (L === 'photo') {
    return `<section class="hero hero-photo${ctx.photos.hero ? ' has-img' : ''}">
  <div class="hero-media">${photo(c, ctx, 'hero', { alt: `${c.businessName} at work in ${c.primaryTown}`, eager: true, tag: 'Add a real truck or job photo' })}</div>
  <div class="wrap hero-in">
    ${kicker(c)}
    <h1>${h1}</h1>
    ${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}
    ${photoHeroButtons(c)}
    ${proof}
  </div>
</section>`;
  }
  if (L === 'offset') {
    return `<section class="hero hero-offset">
  <div class="wrap hero-grid">
    <div class="hero-txt">
      ${kicker(c)}
      <h1>${h1}</h1>
      ${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}
      ${callButtons(c, '#quote', 'btn-outline')}
      ${proof}
    </div>
    <div class="hero-fig">
      <div class="hero-block" aria-hidden="true"></div>
      ${photo(c, ctx, ctx.photos.hero ? 'hero' : 'truck', { alt: `${c.businessName} truck`, eager: true })}
      ${seal(c, 'hero-seal')}
    </div>
  </div>
</section>`;
  }
  if (L === 'soft') {
    const chip2 = c.highlights[0] ? `<div class="float-chip fc-2">${icon('check')}<span>${esc(c.highlights[0])}</span></div>` : '';
    return `<section class="hero hero-soft">
  <div class="wrap hero-grid">
    <div class="hero-txt">
      ${kicker(c)}
      <h1>${h1}</h1>
      ${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}
      ${callButtons(c, '#quote', 'btn-outline')}
      ${licShort(c) ? `<p class="hero-note">${icon('shield')} ${esc(licShort(c))}</p>` : ''}
    </div>
    <div class="hero-fig">
      ${photo(c, ctx, ctx.photos.hero ? 'hero' : 'truck', { alt: `${c.businessName} van`, eager: true })}
      ${c.google.rating ? `<div class="float-chip fc-1">${GOOGLE_G}<span><strong>${Number(c.google.rating).toFixed(1)}</strong> ${stars(c.google.rating)}<small>${c.google.reviewCount ? `${c.google.reviewCount} Google reviews` : 'Google reviews'}</small></span></div>` : ''}
      ${chip2}
    </div>
  </div>
  <svg class="wave" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 34c160-26 320-26 480 0s320 26 480 0 320-26 480 0v26H0z"/></svg>
</section>`;
  }
  // split (default): text + quote form
  return `<section class="hero hero-split">
  <div class="wrap hero-grid">
    <div class="hero-txt">
      ${kicker(c)}
      <h1>${h1}</h1>
      ${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ''}
      ${callButtons(c)}
      ${proof}
    </div>
    ${quoteCard(c)}
  </div>
</section>`;
}

function trustSection(c) {
  const g = c.google, items = [];
  if (g.rating) items.push({ big: `${Number(g.rating).toFixed(1)}<span class="star">★</span>`, small: g.reviewCount ? `${g.reviewCount} Google reviews` : 'on Google' });
  if (c.founded) items.push({ big: `${c.founded}`, small: `Founded in ${c.primaryTown}` });
  items.push({ big: `${c.towns.length}`, small: `Towns in ${c.regionName}` });
  if (licShort(c)) items.push({ big: esc(licShort(c).replace(/^Licensed & /i, 'Licensed &\u00a0')), small: (c.licenseLine.split('·')[1] || 'Proof on request').trim(), text: true });
  return `<section class="trust" aria-label="Quick facts">
  <div class="wrap"><ul class="facts">
    ${items.slice(0, 4).map((i) => `<li${i.text ? ' class="t"' : ''}><strong>${i.big}</strong><span>${esc(i.small)}</span></li>`).join('')}
  </ul></div>
</section>`;
}

function whyUsSection(c) {
  if (c.whyUs.length < 2) return '';
  return `<section class="sec sec-why" aria-labelledby="why-h">
  <div class="wrap why-wrap">
    ${secHead(c.whyEyebrow || 'Why people call', `<span id="why-h">${esc(c.whyTitle || `A small crew, close to home`)}</span>`, esc(c.whyLead || ''))}
    <ul class="why">${c.whyUs.map((i) => `<li><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join('')}</ul>
  </div>
</section>`;
}

function servicesBlock(c, ctx, list, opts = {}) {
  const L = opts.layout || c.layout.services;
  const town = opts.town ? ` <span class="vh">in ${esc(opts.town)}</span>` : '';
  if (L === 'list') {
    return `<ol class="svc-list">${list.map((s, i) => `<li><a href="/services/${s.slug}/"><span class="n">${pad2(i + 1)}</span><span class="nm">${esc(s.name)}${town}</span><span class="ds">${esc(s.short || '')}</span><span class="go">${icon('arrow')}</span></a></li>`).join('')}</ol>`;
  }
  if (L === 'columns') {
    return `<div class="svc-cols">${list.map((s) => `<article class="svc-entry"><h3><a href="/services/${s.slug}/">${esc(s.name)}${town}</a></h3><p>${esc(s.short || '')}</p><span class="more" aria-hidden="true">Read more ${icon('arrow')}</span></article>`).join('')}</div>`;
  }
  if (L === 'tiles') {
    const [first, ...rest] = list;
    return `<div class="svc-tiles n${list.length}">
  <article class="tile tile-big"><a href="/services/${first.slug}/" class="tile-link"><span class="vh">${esc(first.name)}</span></a>
    ${photo(c, ctx, 'job', { src: first.photo ? ctx.asset(first.photo) : '', icon: first.icon, alt: first.name, tag: 'Add job photo' })}
    <div class="tile-txt"><h3>${esc(first.name)}${town}</h3><p>${esc(first.short || '')}</p></div></article>
  ${rest.map((s) => `<article class="tile"><a href="/services/${s.slug}/" class="tile-link"><span class="vh">${esc(s.name)}</span></a><span class="tile-ic">${icon(s.icon || 'wrench')}</span><div class="tile-txt"><h3>${esc(s.name)}${town}</h3><p>${esc(s.short || '')}</p></div></article>`).join('')}
</div>`;
  }
  if (L === 'photos') {
    return `<ul class="svc-photos">${list.map((s, i) => {
      const src = s.photo ? ctx.asset(s.photo) : ((c.photos.jobs || [])[i] || {}).src ? ctx.asset(c.photos.jobs[i].src) : '';
      return `<li>
        <article class="svc-photo">
          <a class="svc-photo-media" href="/services/${s.slug}/" tabindex="-1" aria-hidden="true">${photo(c, ctx, 'job', { src, icon: s.icon, alt: s.name, tag: 'Add a job photo' })}</a>
          <div class="svc-photo-txt">
            <h3><a href="/services/${s.slug}/">${esc(s.name)}${town}</a></h3>
            <p>${esc(s.short || '')}</p>
            <a class="more" href="/services/${s.slug}/">See details ${icon('arrow')}</a>
          </div>
        </article>
      </li>`;
    }).join('')}</ul>`;
  }
  // feature: first service big, the rest as a compact list
  const [first, ...rest] = list;
  return `<div class="svc-feature">
  <article class="feat">
    <span class="feat-ic">${icon(first.icon || 'wrench')}</span>
    <p class="feat-k">Most requested</p>
    <h3><a href="/services/${first.slug}/">${esc(first.name)}${town}</a></h3>
    <p>${esc(first.intro || first.short || '')}</p>
    ${first.details.length ? `<ul class="ticks">${first.details.slice(0, 3).map((d) => `<li>${icon('check')} ${esc(d)}</li>`).join('')}</ul>` : ''}
    <span class="more" aria-hidden="true">Details and pricing ${icon('arrow')}</span>
  </article>
  <ul class="feat-rest">${rest.map((s) => `<li><a href="/services/${s.slug}/"><span class="fr-ic">${icon(s.icon || 'wrench')}</span><span><strong>${esc(s.name)}${town}</strong><small>${esc(s.short || '')}</small></span>${icon('arrow', 'ic fr-go')}</a></li>`).join('')}</ul>
</div>`;
}

function servicesSection(c, ctx) {
  const region = c.regionName.includes(c.primaryTown) ? c.regionName : `${c.primaryTown} and ${c.regionName}`;
  const title = `<span id="svc-h">${esc(c.servicesTitle || `${c.tradeLabel} services in ${region}`)}</span>`;
  const intro = esc(c.servicesIntro || '');
  if (c.layout.services === 'columns') {
    return `<section class="sec sec-services" id="services" aria-labelledby="svc-h"><div class="wrap svc-cols-wrap">
  <div class="svc-aside">${secHead('What we do', title, intro)}<a class="call-link" href="tel:${c.tel}">${icon('phone')} ${esc(c.phone)}</a></div>
  ${servicesBlock(c, ctx, c.services)}
</div></section>`;
  }
  return `<section class="sec sec-services" id="services" aria-labelledby="svc-h"><div class="wrap">
  ${secHead('What we do', title, intro, 'split')}
  ${servicesBlock(c, ctx, c.services)}
</div></section>`;
}

function reviewFig(r, cls = 'rev') {
  return `<figure class="${cls}">
    <div class="rev-top">${stars(r.stars || 5)}${r.sample ? '<span class="chip">Sample review</span>' : `<span class="rev-src">${GOOGLE_G}</span>`}</div>
    <blockquote><p>${esc(r.text)}</p></blockquote>
    <figcaption><strong>${esc(r.name || 'Google reviewer')}</strong>${r.town ? `<span>${esc(r.town)}</span>` : ''}<small>${r.sample ? 'Sample. Replace with a real Google review.' : 'Google review'}</small></figcaption>
  </figure>`;
}

function reviewsSection(c, opts = {}) {
  if (!c.reviews.length) return '';
  const g = c.google;
  const L = opts.layout || c.layout.reviews;
  const list = c.reviews.slice(0, opts.limit || 5);
  const head = opts.title || (g.rating ? `${Number(g.rating).toFixed(1)} stars from ${g.reviewCount ? `${g.reviewCount} ` : ''}neighbors` : 'What customers say');
  const link = g.profileUrl ? `<a class="text-link" href="${esc(g.profileUrl)}" target="_blank" rel="noopener">${GOOGLE_G} Read them all on Google ${icon('arrow')}</a>` : '';
  let body;
  if (L === 'feature' && list.length > 1) {
    const [top, ...rest] = list;
    body = `<div class="rev-feature">${reviewFig(top, 'rev rev-big')}<div class="rev-side">${rest.slice(0, 3).map((r) => reviewFig(r)).join('')}</div></div>`;
  } else if (L === 'wall') {
    body = `<div class="rev-wall">${list.map((r, i) => reviewFig(r, `rev${i === 0 ? ' rev-hi' : ''}`)).join('')}</div>`;
  } else {
    body = `<div class="rev-row n${Math.min(list.length, 3)}">${list.slice(0, 3).map((r) => reviewFig(r)).join('')}</div>`;
  }
  return `<section class="sec sec-reviews revs-${L}" id="reviews" aria-labelledby="reviews-h">
  <div class="wrap">
    <div class="rev-head"><div><p class="eyebrow">Reviews</p><h2 id="reviews-h">${esc(head)}</h2></div>${link}</div>
    ${body}
  </div>
</section>`;
}

function ownerSection(c, ctx, opts = {}) {
  const a = c.about;
  if (!a.ownerName && !opts.force) return '';
  const L = opts.layout || c.layout.owner;
  const fn = firstName(a.ownerName);
  const heading = esc(a.homeHeading || (c.founded ? `Owner-run since ${c.founded}` : fn ? `Meet ${fn}` : `Who we are`));
  const paras = (opts.full ? a.story || [] : [a.note || (a.story || [])[0] || `${c.businessName} is a local, owner-run ${c.trade} company in ${c.primaryTown}, ${c.state}.`]).map((p) => `<p>${esc(p)}</p>`).join('');
  const sign = a.ownerName ? `<div class="sign"><span class="sig" aria-hidden="true">${esc(a.signature || fn)}</span><span class="sig-name"><strong>${esc(a.ownerName)}</strong>${esc(a.ownerTitle || 'Owner')}</span></div>` : '';
  const ownerPh = photo(c, ctx, 'owner', { alt: `${a.ownerName || 'Owner'}, ${a.ownerTitle || 'owner'} of ${c.businessName}` });
  const tag = 'h2';
  if (L === 'letter') {
    return `<section class="sec sec-owner own-letter" aria-labelledby="own-h"><div class="wrap own-grid">
  <div class="own-pic">${ownerPh}</div>
  <div class="own-txt">
    <p class="eyebrow">${esc(a.eyebrow || (fn ? `A note from ${fn}` : 'About us'))}</p>
    <${tag} id="own-h">${heading}</${tag}>
    <div class="letter">${paras}</div>
    ${sign}
  </div>
</div></section>`;
  }
  if (L === 'truck') {
    return `<section class="sec sec-owner own-truck" aria-labelledby="own-h"><div class="wrap own-grid">
  <div class="own-pics">${photo(c, ctx, 'truck', { alt: `${c.businessName} truck` })}${ownerPh}</div>
  <div class="own-txt">
    <p class="eyebrow">${esc(a.eyebrow || `Who shows up`)}</p>
    <${tag} id="own-h">${heading}</${tag}>
    ${paras}
    ${sign}
    ${c.highlights.length ? `<ul class="ticks">${c.highlights.slice(0, 3).map((h) => `<li>${icon('check')} ${esc(h)}</li>`).join('')}</ul>` : ''}
  </div>
</div></section>`;
  }
  // portrait
  return `<section class="sec sec-owner own-portrait" aria-labelledby="own-h"><div class="wrap own-grid">
  <div class="own-pic">${ownerPh}</div>
  <div class="own-txt">
    <p class="eyebrow">${esc(a.eyebrow || (fn ? `Meet ${fn}` : 'About us'))}</p>
    <${tag} id="own-h">${heading}</${tag}>
    ${a.quote ? `<p class="own-quote">“${esc(a.quote)}”</p>` : ''}
    ${paras}
    ${sign}
  </div>
</div></section>`;
}

function jobsSection(c, ctx) {
  const jobs = (c.photos && c.photos.jobs) || [];
  if (!jobs.length) return '';
  const more = c.hasWork ? `<p class="jobs-more"><a href="/work/">See all the work ${icon('arrow')}</a></p>` : '';
  return `<section class="sec sec-jobs" id="work" aria-labelledby="jobs-h"><div class="wrap">
  ${secHead('Recent work', `<span id="jobs-h">${esc(c.jobsTitle || `Jobs around ${c.regionName}`)}</span>`, '', 'split')}
  <div class="jobs n${Math.min(jobs.length, 4)}">${jobs.slice(0, 4).map((j, i) => photo(c, ctx, 'job', { src: j.src ? ctx.asset(j.src) : '', alt: j.caption || '', caption: j.caption, icon: j.icon || (c.services[i % c.services.length] || {}).icon })).join('')}</div>
  ${more}
</div></section>`;
}

function processSection(c) {
  // When the quote form sits on the home page, the steps sit next to it instead.
  if (c.layout.hero !== 'split') return '';
  return `<section class="sec sec-process" aria-labelledby="how-h"><div class="wrap">
  ${secHead('How it works', `<span id="how-h">${esc(c.processTitle || 'Three steps, no runaround')}</span>`, '', 'split')}
  ${stepsOl(c)}
</div></section>`;
}

function areaSection(c, opts = {}) {
  const towns = c.towns.filter((t) => t.slug !== opts.exclude);
  const notes = c.towns.filter((t) => t.note).slice(0, 2);
  return `<section class="sec sec-area" id="service-area" aria-labelledby="area-h">
  <div class="wrap area">
    <div class="area-txt">
      <p class="eyebrow">Service area</p>
      <h2 id="area-h">${esc(opts.title || `Where we work`)}</h2>
      <p class="lead">Our shop is in ${esc(c.primaryTown)}, ${esc(c.state)}. These are the towns we drive to every week. Just outside them? Call and ask.</p>
      ${notes.length ? `<ul class="town-notes">${notes.map((t) => `<li><strong>${esc(t.name)}:</strong> ${esc(t.note)}</li>`).join('')}</ul>` : ''}
    </div>
    <ul class="towns">
      ${towns.map((t) => `<li${t.name === c.primaryTown ? ' class="home"' : ''}><a href="/areas/${t.slug}/">${esc(t.name)}<span>, ${esc(c.state)}</span>${t.name === c.primaryTown ? '<em>Home base</em>' : ''}</a></li>`).join('')}
    </ul>
  </div>
</section>`;
}

function quoteSection(c) {
  const owner = c.about.ownerName && !c.isSample && !/sample/i.test(c.about.ownerName) ? firstName(c.about.ownerName) : '';
  const sub = owner
    ? `Goes to ${owner}. ${c.responseTime || 'We reply the same business day.'}`
    : (c.responseTime || 'Takes about a minute. We reply the same business day.');
  return `<section class="sec sec-quote" id="quote-sec" aria-labelledby="quote-h"><div class="wrap quote-grid quote-with-steps">
  ${quoteCard(c, { title: 'Request a free quote', sub })}
  <div class="quote-txt">
    <p class="eyebrow">How it works</p>
    <h2 id="quote-h">${esc(c.processTitle || 'Three steps, no runaround')}</h2>
    <p class="lead">${esc(c.responseTime || 'We call back the same business day.')} If it can't wait, <a href="tel:${c.tel}">call ${esc(c.phone)}</a>.</p>
    ${stepsOl(c)}
  </div>
</div></section>`;
}

function faqSection(faqs, title = 'Common questions', id = 'faq') {
  if (!faqs.length) return '';
  return `<section class="sec sec-faq" id="${id}" aria-labelledby="${id}-h">
  <div class="wrap faq-wrap">
    ${secHead('FAQ', `<span id="${id}-h">${esc(title)}</span>`, '')}
    <div class="faq">
      ${faqs.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary><h3>${esc(f.q)}</h3>${icon('chevron', 'ic faq-ic')}</summary><div class="faq-a"><p>${esc(f.a)}</p></div></details>`).join('')}
    </div>
  </div>
</section>`;
}

function ctaBand(c, title, text) {
  return `<section class="sec sec-cta" aria-label="Contact us">
  <div class="wrap">
    <div class="cta">
      <div class="cta-txt">
        <h2>${esc(title || `Need ${c.trade} help in ${c.primaryTown}?`)}</h2>
        <p>${esc(text || `Call ${c.shortName}. ${c.about.ownerName && !/sample/i.test(c.about.ownerName) ? `You'll usually get ${firstName(c.about.ownerName)}.` : 'A real person picks up.'}`)}</p>
      </div>
      <div class="cta-act">
        <a class="cta-tel" href="tel:${c.tel}">${icon('phone')} ${esc(c.phone)}</a>
        <a class="btn btn-accent btn-lg" href="/contact/#quote">Get a free quote ${icon('arrow')}</a>
      </div>
    </div>
  </div>
</section>`;
}

function crumbs(items) {
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map((it, i) => (i < items.length - 1 ? `<li><a href="${it.path}">${esc(it.name)}</a></li>` : `<li aria-current="page">${esc(it.name)}</li>`)).join('')}</ol></nav>`;
}

function pageHero(c, { crumbsList, eyebrow, title, lead, buttons = true, quoteHref = '/contact/#quote', aside = '', ctx = null, photo = false }) {
  const src = photo && ctx && ctx.photos.hero ? ctx.photos.hero : '';
  return `<section class="phero${src ? ' has-img' : ''}">
  ${src ? `<div class="phero-media"><img src="${esc(src)}" alt="" width="1600" height="900"></div>` : ''}
  <div class="wrap${aside ? ' phero-grid' : ''}"><div class="phero-txt">
    ${crumbsList ? crumbs(crumbsList) : ''}
    ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
    <h1>${esc(title)}</h1>
    ${lead ? `<p class="phero-lead">${esc(lead)}</p>` : ''}
    ${buttons ? callButtons(c, quoteHref) : ''}
    ${buttons ? `<div class="hero-proof">${ratingLine(c)}${licShort(c) ? `<span class="meta-item">${icon('shield')} ${esc(licShort(c))}</span>` : ''}</div>` : ''}
  </div>${aside}</div>
</section>`;
}

function sideCard(c, s) {
  const pts = [licShort(c), ...c.highlights].filter(Boolean).slice(0, 4);
  return `<aside class="side">
  <div class="side-card">
    <h2>${s ? `Need ${esc(lc(s.name))}?` : 'Talk to us'}</h2>
    <p>${c.responseTime ? esc(c.responseTime) : 'Call, text, or send the form.'}</p>
    <a class="btn btn-accent btn-block btn-lg" href="tel:${c.tel}">${icon('phone')} ${esc(c.phone)}</a>
    <a class="btn btn-outline btn-block" href="/contact/${s ? `?service=${s.slug}` : ''}#quote">Request a free quote</a>
    ${pts.length ? `<ul class="ticks">${pts.map((h) => `<li>${icon('check')} ${esc(h)}</li>`).join('')}</ul>` : ''}
    ${hoursDl(c, 'hours small')}
  </div>
</aside>`;
}

// ---------- schema ----------
function businessSchema(c, ctx) {
  const id = `${c.siteUrl}/#business`;
  const hours = (c.hours || []).map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: h.days.map((d) => DAY[d][1]), opens: h.opens, closes: h.closes }));
  const addr = { '@type': 'PostalAddress', addressLocality: c.address.city || c.primaryTown, addressRegion: c.address.state || c.state, addressCountry: c.address.country || 'US' };
  if (c.address.street) addr.streetAddress = c.address.street;
  if (c.address.zip) addr.postalCode = c.address.zip;
  const b = {
    '@type': c.schemaType,
    '@id': id,
    name: c.businessName,
    description: c.tagline || `${c.tradeLabel} in ${c.primaryTown}, ${c.state}.`,
    url: c.siteUrl + '/',
    telephone: c.tel,
    address: addr,
    areaServed: c.towns.map((t) => ({ '@type': 'City', name: `${t.name}, ${c.state}` })),
    knowsAbout: c.services.map((s) => s.name),
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: `${c.tradeLabel} services`,
      itemListElement: c.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.name, description: s.short, url: `${c.siteUrl}/services/${s.slug}/` } })),
    },
  };
  if (c.email) b.email = c.email;
  if (ctx.logo) b.logo = c.siteUrl + ctx.logo;
  const img = ctx.ogImage || ctx.photos.hero || ctx.logo;
  if (img) b.image = c.siteUrl + img;
  if (hours.length) b.openingHoursSpecification = hours;
  if (c.priceRange) b.priceRange = c.priceRange;
  if (c.founded) b.foundingDate = String(c.founded);
  if (c.about.ownerName && !c.isSample) b.founder = { '@type': 'Person', name: c.about.ownerName };
  if (c.geo && c.geo.lat) b.geo = { '@type': 'GeoCoordinates', latitude: c.geo.lat, longitude: c.geo.lng };
  const sameAs = [c.google.profileUrl, ...(c.socialLinks || [])].filter(Boolean);
  if (sameAs.length) b.sameAs = sameAs;
  if (c.google.rating && c.google.reviewCount && !c.isSample) {
    b.aggregateRating = { '@type': 'AggregateRating', ratingValue: c.google.rating, reviewCount: c.google.reviewCount, bestRating: 5 };
  }
  return b;
}

function pageSchema(c, ctx, page, extra = []) {
  const graph = [
    businessSchema(c, ctx),
    { '@type': 'WebSite', '@id': `${c.siteUrl}/#website`, url: c.siteUrl + '/', name: c.businessName, publisher: { '@id': `${c.siteUrl}/#business` } },
    { '@type': 'WebPage', '@id': `${c.siteUrl}${page.path}#webpage`, url: c.siteUrl + page.path, name: page.title, description: page.description, isPartOf: { '@id': `${c.siteUrl}/#website` }, about: { '@id': `${c.siteUrl}/#business` } },
  ];
  if (page.crumbs) {
    graph.push({ '@type': 'BreadcrumbList', itemListElement: page.crumbs.map((cr, i) => ({ '@type': 'ListItem', position: i + 1, name: cr.name, item: c.siteUrl + cr.path })) });
  }
  return [{ '@context': 'https://schema.org', '@graph': [...graph, ...extra] }];
}

const faqSchema = (faqs) => ({ '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });

// Title = "Main part | Business", shortened to stay near Google's ~60 character limit.
function titleFor(c, main) {
  for (const brand of [c.businessName, c.shortName].filter(Boolean)) {
    const t = `${main} | ${brand}`;
    if (t.length <= 65) return t;
  }
  return main.length <= 65 ? main : clip(main, 65);
}

// ---------- pages ----------
function homePage(c, ctx) {
  const page = { path: '/', bodyClass: `home hero-is-${c.layout.hero}` };
  const full = `${c.businessName} | ${c.tradeLabel} in ${c.primaryTown}, ${c.state}`;
  page.title = c.seoTitle || (full.length <= 65 ? full : `${c.tradeLabel} in ${c.primaryTown}, ${c.state} | ${c.shortName}`);
  page.description = clip(c.seoDescription || `${c.businessName} provides ${listJoin(c.services.slice(0, 3).map((s) => lc(s.name)))} and more in ${c.primaryTown}, ${c.state} and nearby towns. ${licShort(c) ? licShort(c) + '. ' : ''}Call ${c.phone} for a free quote.`);
  const S = {
    hero: () => heroSection(c, ctx),
    trust: () => trustSection(c),
    why: () => whyUsSection(c),
    services: () => servicesSection(c, ctx),
    owner: () => ownerSection(c, ctx),
    jobs: () => jobsSection(c, ctx),
    process: () => processSection(c),
    reviews: () => reviewsSection(c),
    area: () => areaSection(c),
    faq: () => (c.layout.hero === 'split' ? '' : quoteSection(c)) + faqSection(c.faqs),
    cta: () => ctaBand(c),
  };
  const order = c.preset.order.slice();
  if (c.whyUs.length && !order.includes('why')) {
    const i = order.indexOf('trust');
    order.splice(i >= 0 ? i + 1 : 1, 0, 'why');
  }
  page.body = order.map((k) => (S[k] ? S[k]() : '')).filter(Boolean).join('\n');
  page.schema = pageSchema(c, ctx, page, c.faqs.length ? [faqSchema(c.faqs)] : []);
  return page;
}

function servicesIndex(c, ctx) {
  const page = { path: '/services/', crumbs: [{ name: 'Home', path: '/' }, { name: 'Services', path: '/services/' }] };
  page.title = titleFor(c, `Services in ${c.primaryTown}, ${c.state}`);
  page.description = clip(`All ${lc(c.tradeLabel)} services from ${c.businessName}: ${listJoin(c.services.map((s) => s.name))}. Serving ${c.primaryTown}, ${c.state} and nearby. Call ${c.phone}.`);
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: 'Services', title: `${c.tradeLabel} services in ${c.primaryTown}, ${c.state}`, lead: c.tagline, ctx, photo: true }),
    `<section class="sec"><div class="wrap">${servicesBlock(c, ctx, c.services)}</div></section>`,
    reviewsSection(c, { limit: 3 }),
    ctaBand(c),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page, [{ '@type': 'ItemList', itemListElement: c.services.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, url: `${c.siteUrl}/services/${s.slug}/` })) }]);
  return page;
}

function servicePage(c, ctx, s) {
  const page = { path: `/services/${s.slug}/`, bodyClass: 'svc-page', crumbs: [{ name: 'Home', path: '/' }, { name: 'Services', path: '/services/' }, { name: s.name, path: `/services/${s.slug}/` }] };
  page.title = titleFor(c, `${s.name} in ${c.primaryTown}, ${c.state}`);
  page.description = clip(`${s.short} ${c.businessName} serves ${c.primaryTown}, ${listJoin(c.serviceTowns.slice(0, 2))} and nearby. Call ${c.phone}.`);
  const others = c.services.filter((x) => x.slug !== s.slug);
  const main = `<section class="sec"><div class="wrap two-col">
  <div class="prose">
    <h2>How our ${esc(lc(s.name))} works</h2>
    <p class="lead-dark">${esc(s.intro || s.short)}</p>
    ${s.details.length ? `<h3>What's included</h3><ul class="ticks big">${s.details.map((d) => `<li>${icon('check')} ${esc(d)}</li>`).join('')}</ul>` : ''}
    ${s.priceNote ? `<p class="price-note">${icon('tag')} ${esc(s.priceNote)}</p>` : ''}
    <h3>Where we offer ${esc(lc(s.name))}</h3>
    <p>We do ${esc(lc(s.name))} in ${esc(listJoin(c.towns.map((t) => t.name)))}, ${esc(c.state)}.</p>
    <ul class="town-chips">${c.towns.map((t) => `<li><a href="/areas/${t.slug}/">${esc(t.name)}</a></li>`).join('')}</ul>
  </div>
  ${sideCard(c, s)}
</div></section>`;
  const svcSchema = { '@type': 'Service', '@id': `${c.siteUrl}${page.path}#service`, name: s.name, serviceType: s.name, description: s.intro || s.short, provider: { '@id': `${c.siteUrl}/#business` }, areaServed: c.towns.map((t) => ({ '@type': 'City', name: `${t.name}, ${c.state}` })), url: c.siteUrl + page.path };
  const aside = `<div class="phero-photo">${photo(c, ctx, 'job', { src: s.photo ? ctx.asset(s.photo) : '', icon: s.icon, alt: `${s.name} by ${c.businessName}`, tag: `Add a ${lc(s.name)} photo`, caption: s.photoCaption || '' })}</div>`;
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: `${c.tradeLabel} · ${c.primaryTown}`, title: `${s.name} in ${c.primaryTown}, ${c.state}`, lead: s.short, quoteHref: `/contact/?service=${s.slug}#quote`, aside }),
    main,
    reviewsSection(c, { limit: 3, layout: 'row' }),
    faqSection(s.faqs, `${s.name} questions`),
    others.length ? `<section class="sec sec-more"><div class="wrap">${secHead('Other services', 'We can also help with', '', 'split')}${servicesBlock(c, ctx, others, { layout: 'list' })}</div></section>` : '',
    ctaBand(c, `Book ${lc(s.name)}`, `Call ${c.shortName} or send a quick quote request.`),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page, [svcSchema, ...(s.faqs.length ? [faqSchema(s.faqs)] : [])]);
  return page;
}

function areasIndex(c, ctx) {
  const page = { path: '/areas/', crumbs: [{ name: 'Home', path: '/' }, { name: 'Service Areas', path: '/areas/' }] };
  page.title = titleFor(c, `Service Areas Near ${c.primaryTown}, ${c.state}`);
  page.description = clip(`${c.businessName} serves ${listJoin(c.towns.map((t) => t.name))}, ${c.state}. Local ${lc(c.tradeLabel)}. Call ${c.phone}.`);
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: 'Service areas', title: `Towns we serve around ${c.primaryTown}, ${c.state}`, lead: `Local ${lc(c.tradeLabel)} for homes across ${c.regionName}.` }),
    areaSection(c, { title: `${c.towns.length} towns in ${c.regionName}` }),
    ctaBand(c),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page);
  return page;
}

function townPage(c, ctx, t, i) {
  const isHome = t.name === c.primaryTown;
  const page = { path: `/areas/${t.slug}/`, crumbs: [{ name: 'Home', path: '/' }, { name: 'Service Areas', path: '/areas/' }, { name: `${t.name}, ${c.state}`, path: `/areas/${t.slug}/` }] };
  page.title = titleFor(c, `${isHome ? 'Local ' : ''}${c.tradeLabel} in ${t.name}, ${c.state}`);
  const svcNames = c.services.map((s) => lc(s.name));
  page.description = clip(`${c.tradeLabel} in ${t.name}, ${c.state}: ${listJoin(svcNames.slice(0, 3))} and more from ${c.businessName}${isHome ? `, based right here in ${t.name}` : `, a local team from ${c.primaryTown}`}. Call ${c.phone}.`);
  const nearby = c.towns.filter((x) => x.slug !== t.slug);
  const intros = [
    `Looking for ${lc(c.tradeLabel)} in ${t.name}? ${c.businessName} ${isHome ? `is based right here in ${t.name}` : `is a local, owner-run team based in nearby ${c.primaryTown}`}. We help ${t.name} homeowners with ${listJoin(svcNames)}.`,
    `${c.businessName} works on homes all over ${t.name}, ${c.state}. ${isHome ? 'Our shop is right here in town' : `We're just down the road in ${c.primaryTown}`}, so getting to you is quick, and you deal with the same small crew every time.`,
    `Homeowners in ${t.name} call ${c.businessName} for ${listJoin(svcNames.slice(0, 3))} and more. ${isHome ? `We're based in ${t.name}` : `We come from ${c.primaryTown}`} and treat every house like it's on our own street.`,
  ];
  const body = `<section class="sec"><div class="wrap two-col">
  <div class="prose">
    <h2>Your local ${esc(c.trade)} team in ${esc(t.name)}</h2>
    <p class="lead-dark">${esc(intros[i % intros.length])}</p>
    ${t.note ? `<p class="town-note">${esc(t.note)}</p>` : ''}
    <h3>Why ${esc(t.name)} neighbors call us</h3>
    <ul class="ticks big">
      ${[licShort(c), ...c.highlights, c.responseTime].filter(Boolean).slice(0, 5).map((h) => `<li>${icon('check')} ${esc(h)}</li>`).join('')}
    </ul>
  </div>
  ${sideCard(c)}
</div></section>
<section class="sec sec-more"><div class="wrap">
  ${secHead(`Services in ${t.name}`, `What we do in ${esc(t.name)}, ${esc(c.state)}`, '', 'split')}
  ${servicesBlock(c, ctx, c.services, { town: t.name, layout: 'list' })}
</div></section>`;
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: `Serving ${t.name}, ${c.state}`, title: `${c.tradeLabel} in ${t.name}, ${c.state}`, lead: `${c.tagline || ''}`.trim() || `Local ${lc(c.tradeLabel)} from ${c.businessName}.`, quoteHref: `/contact/?town=${encodeURIComponent(t.name)}#quote` }),
    body,
    reviewsSection(c, { limit: 3, title: `What customers near ${t.name} say`, layout: 'row' }),
    nearby.length ? `<section class="sec sec-nearby"><div class="wrap">${secHead('Nearby', `We also serve towns near ${esc(t.name)}`, '', 'split')}<ul class="town-chips">${nearby.map((x) => `<li><a href="/areas/${x.slug}/">${esc(x.name)}, ${esc(c.state)}</a></li>`).join('')}</ul></div></section>` : '',
    ctaBand(c, `Need ${c.trade} help in ${t.name}?`, `Call ${c.shortName}. We're local and we pick up.`),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page);
  return page;
}

function aboutPage(c, ctx) {
  const a = c.about;
  const page = { path: '/about/', crumbs: [{ name: 'Home', path: '/' }, { name: 'About', path: '/about/' }] };
  page.title = titleFor(c, `About Us: Local ${c.trade} in ${c.primaryTown}`);
  page.description = clip(`Meet ${c.businessName}, a local, owner-run ${c.trade} company in ${c.primaryTown}, ${c.state}${c.founded ? ` since ${c.founded}` : ''}. ${licShort(c) ? licShort(c) + '.' : ''}`);
  const values = c.values || [
    { t: 'We show up when we said', s: 'If we are running late, you get a call before the window closes.' },
    { t: 'Price before work', s: 'You approve the number first. The bill matches it.' },
    { t: licShort(c) || 'Fully insured', s: 'Proof of insurance is yours for the asking.' },
    { t: 'Your house, our mess to clean', s: 'Drop cloths down, floors covered, everything picked up.' },
  ];
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: 'About us', title: `A local ${c.trade} company you can actually reach`, lead: c.tagline, ctx, photo: true }),
    ownerSection(c, ctx, { full: true, force: true }),
    `<section class="sec sec-values"><div class="wrap">${secHead('How we work', 'What you can count on', '', 'split')}<ol class="values">${values.map((v, i) => `<li><span class="v-n">${pad2(i + 1)}</span><h3>${esc(v.t)}</h3><p>${esc(v.s)}</p></li>`).join('')}</ol></div></section>`,
    reviewsSection(c, { limit: 3, layout: 'row' }),
    areaSection(c),
    ctaBand(c),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page, [{ '@type': 'AboutPage', '@id': `${c.siteUrl}/about/#about`, url: `${c.siteUrl}/about/`, mainEntity: { '@id': `${c.siteUrl}/#business` } }]);
  return page;
}

function contactPage(c, ctx) {
  const page = { path: '/contact/', crumbs: [{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact/' }] };
  page.title = titleFor(c, `Contact & Free Quote in ${c.primaryTown}, ${c.state}`);
  page.description = clip(`Get a free quote from ${c.businessName}. Call ${c.phone}${c.email ? `, email ${c.email}` : ''} or send the quick form. Serving ${c.primaryTown}, ${c.state} and nearby towns.`);
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: 'Contact', title: 'Get a free quote', lead: `Call, text or send the form. ${c.responseTime || ''}`.trim(), buttons: false }),
    `<section class="sec sec-pull"><div class="wrap contact-grid">
      ${quoteCard(c, { title: 'Request a free quote', sub: c.responseTime || 'Takes about a minute.' })}
      <div class="info-card">
        <h2>How it works</h2>
        ${stepsOl(c)}
        <h2>Talk to us directly</h2>
        <a class="info-line big" href="tel:${c.tel}">${icon('phone')}<span><small>Call or text</small>${esc(c.phone)}</span></a>
        ${c.email ? `<a class="info-line" href="mailto:${esc(c.email)}">${icon('mail')}<span><small>Email</small>${esc(c.email)}</span></a>` : ''}
        <div class="info-line">${icon('pin')}<span><small>Based in</small>${esc(c.primaryTown)}, ${esc(c.state)}. Serving ${esc(c.regionName)}</span></div>
        <div class="info-line">${icon('clock')}<span><small>Hours</small>${hoursDl(c, 'hours small')}</span></div>
        ${c.hoursNote ? `<p class="note">${esc(c.hoursNote)}</p>` : ''}
        ${c.licenseLine ? `<p class="note">${icon('shield')} ${esc(c.licenseLine)}</p>` : ''}
      </div>
    </div></section>`,
    areaSection(c),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page, [{ '@type': 'ContactPage', '@id': `${c.siteUrl}/contact/#contact`, url: `${c.siteUrl}/contact/`, mainEntity: { '@id': `${c.siteUrl}/#business` } }]);
  return page;
}

function compareFigure(c, ctx, job) {
  const before = job.before ? ctx.asset(job.before) : '';
  const after = job.after ? ctx.asset(job.after) : '';
  if (!before || !after) return '';
  const cap = esc(job.caption || 'Before and after');
  return `<figure class="compare">
  <div class="compare-view">
    <img class="compare-after" src="${esc(after)}" alt="After: ${cap}">
    <div class="compare-before"><img src="${esc(before)}" alt="Before: ${cap}"></div>
    <input class="compare-range" type="range" min="0" max="100" value="50" aria-label="Drag to compare before and after">
  </div>
  <figcaption>${cap}<span>Drag to compare</span></figcaption>
</figure>`;
}

function workPage(c, ctx) {
  const jobs = (c.photos.jobs || []).filter((j) => j && (j.src || (j.before && j.after)));
  const page = { path: '/work/', crumbs: [{ name: 'Home', path: '/' }, { name: 'Our work', path: '/work/' }] };
  page.title = titleFor(c, `Our work in ${c.primaryTown}, ${c.state}`);
  page.description = clip(`Recent ${lc(c.tradeLabel)} jobs from ${c.businessName} in ${c.primaryTown}, ${c.state} and nearby towns. Real work, not stock photos.`);
  const items = jobs.map((j, i) => {
    if (j.before && j.after) return `<li>${compareFigure(c, ctx, j)}</li>`;
    return `<li class="work-item">${photo(c, ctx, 'job', { src: j.src ? ctx.asset(j.src) : '', alt: j.caption || '', caption: j.caption, icon: j.icon || (c.services[i % c.services.length] || {}).icon })}</li>`;
  }).join('');
  page.body = [
    pageHero(c, { crumbsList: page.crumbs, eyebrow: 'Our work', title: c.jobsTitle || `Jobs around ${c.regionName}`, lead: `Work we have done in ${c.primaryTown} and nearby towns.`, quoteHref: '/contact/#quote', ctx, photo: true }),
    `<section class="sec sec-work"><div class="wrap"><ul class="work-grid">${items}</ul></div></section>`,
    ctaBand(c, `Want work like this at your place?`, `Call ${c.shortName} or send a short note. ${c.responseTime || ''}`.trim()),
  ].join('\n');
  page.schema = pageSchema(c, ctx, page, []);
  return page;
}

function notFoundPage(c) {
  return {
    path: '/404.html', noindex: true, title: `Page not found | ${c.businessName}`, description: `This page could not be found. Call ${c.businessName} at ${c.phone}.`,
    body: `<section class="phero"><div class="wrap"><p class="eyebrow">404</p><h1>Sorry, that page isn't here.</h1><p class="phero-lead">Try the home page, or just give us a call.</p>${callButtons(c, '/')}</div></section>`,
    schema: [],
  };
}

// ---------- extras ----------
function llmsTxt(c) {
  const rows = hoursRows(c.hours);
  return `# ${c.businessName}

> ${c.tagline || `${c.tradeLabel} in ${c.primaryTown}, ${c.state}`}

- Trade: ${c.tradeLabel}
- Based in: ${c.primaryTown}, ${c.state}
${c.founded ? `- In business since: ${c.founded}\n` : ''}- Phone: ${c.phone}
${c.email ? `- Email: ${c.email}\n` : ''}- Website: ${c.siteUrl}/
${c.licenseLine ? `- ${c.licenseLine}\n` : ''}- Hours: ${rows.map((r) => `${r.label} ${r.value}`).join('; ')}
${c.hoursNote ? `- ${c.hoursNote}\n` : ''}${c.google.profileUrl ? `- Google Business Profile: ${c.google.profileUrl}\n` : ''}
## Services
${c.services.map((s) => `- [${s.name}](${c.siteUrl}/services/${s.slug}/): ${s.short}`).join('\n')}

## Service area
${c.towns.map((t) => `- [${t.name}, ${c.state}](${c.siteUrl}/areas/${t.slug}/)`).join('\n')}

## FAQ
${c.faqs.map((f) => `- Q: ${f.q}\n  A: ${f.a}`).join('\n')}
`;
}

const minCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '\n');

// ---------- main ----------
function build(opts) {
  const c = loadConfig(opts.config);
  // A mockup is for looking at, so its form never sends anything, whatever formEndpoint says.
  if (opts.mockup) { c.formLive = false; c.formAction = '#'; }
  const outDir = path.resolve(ROOT, opts.out);
  if (outDir === ROOT || !outDir.startsWith(ROOT + path.sep)) throw new Error(`Refusing to write outside the project folder: ${outDir}`);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'assets', 'fonts'), { recursive: true });
  const fontDir = path.join(TEMPLATE, 'assets', 'fonts');
  for (const f of [...Object.values(c.preset.fonts).map((x) => `${x[0]}.woff2`), 'LICENSE.txt']) fs.copyFileSync(path.join(fontDir, f), path.join(outDir, 'assets', 'fonts', f));

  const photos = c.photos || {};
  let n = 0;
  const assetCache = new Map();
  const asset = (rel) => { if (!rel) return ''; if (!assetCache.has(rel)) assetCache.set(rel, copyAsset(c, rel, outDir, `photo-${++n}`)); return assetCache.get(rel); };
  const ctx = {
    mockup: opts.mockup,
    css: minCss(fs.readFileSync(path.join(TEMPLATE, 'styles.css'), 'utf8') + '\n' + fs.readFileSync(path.join(TEMPLATE, 'presets', `${c.style}.css`), 'utf8')),
    js: fs.readFileSync(path.join(TEMPLATE, 'main.js'), 'utf8'),
    logo: copyAsset(c, c.logo, outDir, 'logo'),
    ogImage: copyAsset(c, c.ogImage, outDir, 'og'),
    asset,
  };
  ctx.photos = {
    hero: copyAsset(c, photos.hero || c.heroImage, outDir, 'hero'),
    owner: copyAsset(c, photos.owner || c.about.ownerPhoto, outDir, 'owner'),
    truck: copyAsset(c, photos.truck, outDir, 'truck'),
  };

  const pages = [homePage(c, ctx), servicesIndex(c, ctx), ...c.services.map((s) => servicePage(c, ctx, s)), areasIndex(c, ctx), ...c.towns.map((t, i) => townPage(c, ctx, t, i)), aboutPage(c, ctx), contactPage(c, ctx), ...(c.hasWork ? [workPage(c, ctx)] : []), notFoundPage(c)];

  for (const p of pages) {
    const file = p.path.endsWith('.html') ? path.join(outDir, p.path) : path.join(outDir, p.path, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, shell(c, ctx, p));
  }

  const today = new Date().toISOString().slice(0, 10);
  const indexable = pages.filter((p) => !p.noindex);
  fs.writeFileSync(path.join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexable.map((p) => `  <url><loc>${c.siteUrl}${p.path}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(outDir, 'robots.txt'), opts.mockup ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${c.siteUrl}/sitemap.xml\n`);
  fs.writeFileSync(path.join(outDir, 'llms.txt'), llmsTxt(c));
  fs.writeFileSync(path.join(outDir, '_headers'), `/assets/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/assets/*\n  Cache-Control: public, max-age=86400\n\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n${opts.mockup ? '  X-Robots-Tag: noindex, nofollow\n' : ''}`);

  if (!opts.quiet) {
    console.log(`✓ Built ${pages.length} pages for "${c.businessName}"${opts.mockup ? ' (MOCKUP: noindex + preview banner)' : ''}`);
    console.log(`  → ${path.relative(ROOT, outDir)}/`);
    console.log(`  style: ${c.style} · hero: ${c.layout.hero} · services: ${c.layout.services} · reviews: ${c.layout.reviews} · owner: ${c.layout.owner}`);
    console.log(`  colors: primary ${c.theme.primary} (${c.colorSource}) · accent ${c.theme.accent} · dark ${c.theme.dark}`);
    if (!c.formLive) console.log('  ! formEndpoint is a placeholder (or this is a mockup). The quote form will NOT send anything yet.');
    else if (!c.consent.version) console.log('  ! formEndpoint is live but consent.version is empty. Register the consent wording in the Command Center first (docs/lead-form.md).');
    if (c.siteUrl.includes('example.')) console.log('  ! siteUrl is still example.com. Set the real domain before going live.');
    if (c.reviews.some((r) => r.sample)) console.log('  ! Using SAMPLE reviews. Replace with real Google reviews.');
    const missing = ['owner', 'truck'].filter((k) => !ctx.photos[k]);
    if (missing.length) console.log(`  ! No ${missing.join(' or ')} photo yet. Showing drawn placeholders.`);
  }
  return { c, outDir, pages };
}

if (require.main === module) {
  try { build(parseArgs(process.argv.slice(2))); } catch (e) { console.error('✗ ' + e.message); process.exit(1); }
}
module.exports = { build, slugify, loadConfig };
