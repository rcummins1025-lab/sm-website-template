#!/usr/bin/env node
/*
 * Brand colors + style presets.
 *
 *   node scripts/brand.js path/to/logo.png      → prints the colors found in a logo (PNG or SVG)
 *
 * - extractLogoColors(file): finds the main colors in a logo. No packages needed
 *   (reads SVG text and decodes PNG with Node's built-in zlib). JPG is not supported: save the logo as PNG.
 * - makePalette(primary, accent, preset): builds a full, contrast-safe color set from 1–2 brand colors.
 * - PRESETS / pickPreset(config): the 4 looks and how one is picked from the trade.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ---------- color math ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hexToRgb = (h) => { h = String(h).replace('#', '').trim(); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (r) => '#' + r.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const isHex = (h) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(h || '').trim());
const normHex = (h) => rgbToHex(hexToRgb(h));
const mix = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * t)); };
const lum = (h) => { const c = hexToRgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const rgba = (h, a) => `rgba(${hexToRgb(h).join(',')},${a})`;

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s); l = clamp(l);
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
const hsl = (hex) => rgbToHsl(hexToRgb(hex));
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

// Darken (or lighten) a color until it reaches a contrast ratio against a background.
function shiftUntil(color, bg, ratio, toward = '#000000') { let c = color; for (let i = 0; i < 60 && contrast(c, bg) < ratio; i++) c = mix(c, toward, 0.05); return c; }
const onColor = (bg, dark = '#111111') => (contrast('#ffffff', bg) >= 4.5 || contrast('#ffffff', bg) >= contrast(dark, bg) ? '#ffffff' : dark);

// ---------- logo color extraction ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w, h, depth, type, interlace, palette = null, trns = null; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
    else if (kind === 'PLTE') palette = d;
    else if (kind === 'tRNS') trns = d;
    else if (kind === 'IDAT') idat.push(d);
    else if (kind === 'IEND') break;
    p += 12 + len;
  }
  if (interlace) throw new Error('interlaced PNGs are not supported (re-save the logo without interlacing)');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const bpp = Math.max(1, (ch * depth) >> 3), stride = (w * ch * depth + 7) >> 3;
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[row + x - bpp] : 0, b = y ? out[row - stride + x] : 0, c = x >= bpp && y ? out[row - stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[row + x] = v & 255;
    }
  }
  const sample = (x, y, i) => { // channel i of pixel (x,y), scaled to 0-255
    if (depth === 8) return out[y * stride + x * ch + i];
    if (depth === 16) return out[y * stride + (x * ch + i) * 2];
    const bit = (x * ch + i) * depth, byte = out[y * stride + (bit >> 3)], v = (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    return type === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
  };
  const px = (x, y) => {
    if (type === 3) { const i = sample(x, y, 0); return [palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2], trns && i < trns.length ? trns[i] : 255]; }
    if (type === 0) { const g = sample(x, y, 0); return [g, g, g, 255]; }
    if (type === 4) { const g = sample(x, y, 0); return [g, g, g, sample(x, y, 1)]; }
    return [sample(x, y, 0), sample(x, y, 1), sample(x, y, 2), type === 6 ? sample(x, y, 3) : 255];
  };
  return { w, h, px };
}

// Group colors into buckets, ignore whites/greys/near-blacks, return the strongest 1–2 brand colors (+ a dark if present).
function rankColors(weighted) {
  const buckets = new Map(); let darkW = 0, darkSum = [0, 0, 0];
  for (const [rgb, wt] of weighted) {
    const [, s, l] = rgbToHsl(rgb);
    if (l < 0.2 && s < 0.35 || l < 0.1) { darkW += wt; darkSum = darkSum.map((v, i) => v + rgb[i] * wt); continue; }
    if (s < 0.2 || l > 0.88) continue; // white / cream / grey
    const key = rgb.map((v) => v >> 4).join(',');
    const b = buckets.get(key) || { w: 0, sum: [0, 0, 0] };
    b.w += wt; b.sum = b.sum.map((v, i) => v + rgb[i] * wt); buckets.set(key, b);
  }
  // merge buckets with similar hue + lightness
  const list = [...buckets.values()].map((b) => ({ w: b.w, hex: rgbToHex(b.sum.map((v) => v / b.w)) })).sort((a, b) => b.w - a.w);
  const groups = [];
  for (const c of list) {
    const [h, , l] = hsl(c.hex);
    const g = groups.find((x) => hueDist(x.h, h) < 18 && Math.abs(x.l - l) < 0.18);
    if (g) g.w += c.w; else groups.push({ ...c, h, l });
  }
  groups.sort((a, b) => b.w - a.w);
  const total = groups.reduce((n, g) => n + g.w, 0) || 1;
  const primary = groups[0] ? groups[0].hex : null;
  const second = groups.slice(1).find((g) => g.w / total > 0.02 && (hueDist(g.h, groups[0].h) > 28 || Math.abs(g.l - groups[0].l) > 0.25));
  const dark = darkW > total * 0.08 ? rgbToHex(darkSum.map((v) => v / darkW)) : null;
  return { primary, accent: second ? second.hex : null, dark };
}

function extractLogoColors(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.svg') {
    const svg = fs.readFileSync(file, 'utf8');
    const vb = (svg.match(/viewBox\s*=\s*["']([^"']+)["']/) || [])[1];
    const [, , vw = 100, vh = 100] = vb ? vb.trim().split(/[\s,]+/).map(Number) : [];
    const total = vw * vh || 1;
    const toHex = (v) => { if (!v) return null; v = v.trim(); if (v.startsWith('rgb')) v = rgbToHex(v.match(/\d+/g).slice(0, 3).map(Number)); return isHex(v) ? normHex(v) : null; };
    const num = (attrs, k) => { const m = attrs.match(new RegExp(`\\b${k}\\s*=\\s*["']?(-?[\\d.]+)`)); return m ? parseFloat(m[1]) : null; };
    // Rough area of each shape (as a share of the logo), so a big background counts more than a small dot.
    const area = (tag, attrs) => {
      if (tag === 'rect') return ((num(attrs, 'width') ?? vw) * (num(attrs, 'height') ?? vh)) / total;
      if (tag === 'circle') { const r = num(attrs, 'r') || 0; return (Math.PI * r * r) / total; }
      if (tag === 'ellipse') return (Math.PI * (num(attrs, 'rx') || 0) * (num(attrs, 'ry') || 0)) / total;
      const d = (attrs.match(/\b(?:d|points)\s*=\s*["']([^"']+)/) || [])[1] || '';
      const n = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
      const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
      if (!xs.length) return 0.05;
      return Math.max(0.01, ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * 0.45) / total);
    };
    // Lines: length x stroke width (rough), for logos drawn with strokes.
    const lineArea = (attrs) => {
      const d = (attrs.match(/\b(?:d|points)\s*=\s*["']([^"']+)/) || [])[1] || '';
      const n = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
      const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
      const len = xs.length ? (Math.max(...xs) - Math.min(...xs)) + (Math.max(...ys, 0) - Math.min(...ys, 0)) : Math.sqrt(total) / 3;
      return (len * (num(attrs, 'stroke-width') || 1)) / total;
    };
    const counts = new Map();
    const add = (hex, w) => { if (hex) counts.set(hex, (counts.get(hex) || 0) + w); };
    for (const m of svg.matchAll(/<(rect|circle|ellipse|path|polygon|polyline|line|text)\b([^>]*)>/gi)) {
      const tag = m[1].toLowerCase(), attrs = m[2], A = Math.min(1, area(tag, attrs));
      const style = (attrs.match(/style\s*=\s*["']([^"']+)/) || [])[1] || '';
      const fill = toHex((attrs.match(/\bfill\s*=\s*["']([^"']+)/) || style.match(/fill\s*:\s*([^;]+)/) || [])[1]);
      const stroke = toHex((attrs.match(/\bstroke\s*=\s*["']([^"']+)/) || style.match(/stroke\s*:\s*([^;]+)/) || [])[1]);
      if (!/fill\s*=\s*["']none/.test(attrs)) add(fill, A); add(stroke, Math.min(1, lineArea(attrs)));
    }
    for (const m of svg.matchAll(/stop-color\s*[:=]\s*["']?\s*(#[0-9a-f]{3,6}\b|rgb\([^)]+\))/gi)) add(toHex(m[1]), 0.3); // gradients
    return rankColors([...counts].map(([hex, n]) => [hexToRgb(hex), n]));
  }
  if (ext === '.png') {
    const img = decodePng(fs.readFileSync(file));
    const step = Math.max(1, Math.floor(Math.sqrt((img.w * img.h) / 40000)));
    const weighted = [];
    for (let y = 0; y < img.h; y += step) for (let x = 0; x < img.w; x += step) { const [r, g, b, a] = img.px(x, y); if (a >= 128) weighted.push([[r, g, b], 1]); }
    return rankColors(weighted);
  }
  throw new Error(`can't read colors from ${ext} files. Use a PNG or SVG logo, or set brand.primary by hand.`);
}

// ---------- style presets ----------
// Fonts live in template/assets/fonts. Each preset = its own type pairing, shapes, section order and layouts.
const PRESETS = {
  rugged: {
    label: 'Rugged (plumbing, drains, septic, excavation)',
    fonts: { display: ['oswald', 'Oswald', '400 700'], body: ['archivo', 'Archivo', '400 800'], sign: ['marker', 'Marker', '400'] },
    fallback: { display: '"Arial Narrow",Impact,sans-serif', body: 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif' },
    order: ['hero', 'trust', 'services', 'owner', 'jobs', 'reviews', 'area', 'faq', 'cta'],
    layouts: { hero: ['photo', 'split'], services: ['list', 'feature'], reviews: ['dark', 'feature'], owner: ['truck', 'letter'] },
    accents: ['#F2A900', '#F26B1D', '#E03C31', '#FFC20E'],
    topbar: true,
  },
  'clean-fresh': {
    label: 'Clean & fresh (mini-split cleaning, duct cleaning, washing)',
    fonts: { display: ['fredoka', 'Fredoka', '400 700'], body: ['nunito-sans', 'Nunito Sans', '400 800'], sign: ['caveat', 'Caveat', '600'] },
    fallback: { display: '"Trebuchet MS",system-ui,sans-serif', body: 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif' },
    order: ['hero', 'services', 'jobs', 'process', 'reviews', 'owner', 'area', 'faq', 'cta'],
    layouts: { hero: ['soft', 'split'], services: ['tiles', 'columns'], reviews: ['wall', 'feature'], owner: ['portrait', 'letter'] },
    accents: ['#FF8A5B', '#FFB547', '#F6C344', '#7BC67E'],
    topbar: false,
  },
  'classic-trust': {
    label: 'Classic trust (HVAC, electrical, roofing, oil & propane)',
    fonts: { display: ['fraunces', 'Fraunces', '400 800'], body: ['franklin', 'Libre Franklin', '400 800'], sign: ['homemade', 'Homemade', '400'], italic: ['fraunces-italic', 'Fraunces', '400 600'] },
    fallback: { display: 'Georgia,"Times New Roman",serif', body: 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif' },
    order: ['hero', 'trust', 'owner', 'services', 'reviews', 'jobs', 'area', 'faq', 'cta'],
    layouts: { hero: ['offset', 'split'], services: ['columns', 'list'], reviews: ['feature', 'wall'], owner: ['letter', 'portrait'] },
    accents: ['#B5452B', '#C8772E', '#D9A441', '#8C2F39'],
    topbar: true,
  },
  'modern-local': {
    label: 'Modern local (default: pressure washing, painting, handyman, anything else)',
    fonts: { display: ['bricolage', 'Bricolage', '400 800'], body: ['jakarta', 'Jakarta', '300 800'], sign: ['caveat', 'Caveat', '600'] },
    fallback: { display: 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif', body: 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif' },
    order: ['hero', 'trust', 'services', 'reviews', 'owner', 'jobs', 'process', 'area', 'faq', 'cta'],
    layouts: { hero: ['split', 'offset'], services: ['feature', 'tiles'], reviews: ['feature', 'dark'], owner: ['portrait', 'truck'] },
    accents: ['#FF5A36', '#FFC233', '#2BB673', '#7A5CFA'],
    topbar: false,
  },
};

const TRADE_RULES = [
  [/plumb|drain|septic|sewer|excavat|well|paving|concrete|demoli|junk|hauling|tree|masonry|foundation|water ?heater/i, 'rugged'],
  [/clean|mini.?split|duct|wash|window|carpet|pool|maid|gutter|dryer vent|air quality|pest/i, 'clean-fresh'],
  [/hvac|heat|cool|air ?cond|furnace|boiler|electric|roof|chimney|oil|propane|insulat|solar|generator|garage door/i, 'classic-trust'],
];

function pickPreset(c) {
  if (c.style && PRESETS[c.style]) return c.style;
  if (c.style) console.warn(`  ! style "${c.style}" not found. Choose: ${Object.keys(PRESETS).join(', ')}`);
  const hay = `${c.trade || ''} ${c.tradeLabel || ''}`;
  for (const [re, name] of TRADE_RULES) if (re.test(hay)) return name;
  return 'modern-local';
}

// Small stable number from a string, so the same business always gets the same layout picks.
function seedOf(s) {
  let h = 2166136261; // FNV-1a, then a final mix so every bit changes with the name
  for (const ch of String(s).toLowerCase()) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}

// ---------- palette ----------
function makePalette(primaryIn, accentIn, presetName, darkIn) {
  const preset = PRESETS[presetName] || PRESETS['modern-local'];
  const primary = normHex(primaryIn || '#1F5FAD');
  const [ph, ps, pl] = hsl(primary);

  // accent: given, or the preset's candidate that sits farthest from the primary hue
  let accent = accentIn ? normHex(accentIn) : preset.accents.slice().sort((a, b) => hueDist(hsl(b)[0], ph) - hueDist(hsl(a)[0], ph))[0];
  // keep the accent button readable: either white or near-black text must reach 4.5:1
  const inkDark = hslToHex(ph, Math.min(ps, 0.25), 0.1);
  if (Math.max(contrast('#ffffff', accent), contrast(inkDark, accent)) < 4.5) accent = shiftUntil(accent, '#ffffff', 4.5);

  // surfaces + text per preset
  const S = {
    rugged: { bg: mix('#F3F1EC', primary, 0.02), alt: '#E8E5DE', dark: darkIn || hslToHex(ph, Math.min(ps, 0.12), 0.09), ink: '#17191C' },
    'clean-fresh': { bg: '#FFFFFF', alt: mix('#F4FAFB', primary, 0.06), dark: darkIn || hslToHex(ph, Math.min(ps, 0.55), 0.17), ink: hslToHex(ph, 0.35, 0.14) },
    'classic-trust': { bg: mix('#FBF8F2', primary, 0.015), alt: mix('#F3ECE0', primary, 0.03), dark: darkIn || hslToHex(ph, Math.min(ps * 0.7, 0.45), 0.13), ink: hslToHex(ph, 0.18, 0.13) },
    'modern-local': { bg: '#FFFFFF', alt: '#F4F4F1', dark: darkIn || hslToHex(ph, Math.min(ps * 0.8, 0.6), 0.11), ink: hslToHex(ph, 0.2, 0.1) },
  }[presetName] || {};
  const bg = S.bg, dark = S.dark;
  const ink = shiftUntil(S.ink, bg, 12);
  const muted = shiftUntil(mix(ink, bg, 0.38), bg, 5);
  const primaryInk = shiftUntil(primary, bg, 4.6);          // primary used as text on light backgrounds
  const primaryOnDark = shiftUntil(primary, dark, 4.6, '#ffffff'); // primary used as text on the dark color
  const accentInk = shiftUntil(accent, bg, 4.5);
  const accentOnDark = shiftUntil(accent, dark, 4.5, '#ffffff');
  return {
    primary, primaryInk, primaryOnDark, onPrimary: onColor(primary, inkDark),
    p50: mix(primary, bg, 0.93), p100: mix(primary, bg, 0.84), p200: mix(primary, bg, 0.66), p700: mix(primary, '#000000', 0.3),
    accent, accentHover: mix(accent, '#000000', 0.12), onAccent: onColor(accent, inkDark), accentInk, accentOnDark, a100: mix(accent, bg, 0.82),
    dark, dark2: mix(dark, primary, 0.18), onDark: '#ffffff', onDarkMuted: shiftUntil(mix('#ffffff', dark, 0.3), dark, 7, '#ffffff'),
    bg, alt: S.alt, ink, muted, line: mix(ink, bg, 0.86), lineStrong: mix(ink, bg, 0.7),
    tone: pl,
  };
}

const cssVars = (t) => `--p:${t.primary};--p-ink:${t.primaryInk};--p-on-dark:${t.primaryOnDark};--on-p:${t.onPrimary};--p-50:${t.p50};--p-100:${t.p100};--p-200:${t.p200};--p-700:${t.p700};--a:${t.accent};--a-hover:${t.accentHover};--on-a:${t.onAccent};--a-ink:${t.accentInk};--a-on-dark:${t.accentOnDark};--a-100:${t.a100};--dark:${t.dark};--dark-2:${t.dark2};--on-dark:${t.onDark};--on-dark-muted:${t.onDarkMuted};--bg:${t.bg};--alt:${t.alt};--ink:${t.ink};--muted:${t.muted};--line:${t.line};--line-strong:${t.lineStrong}`;

module.exports = { PRESETS, pickPreset, seedOf, makePalette, cssVars, extractLogoColors, mix, contrast, rgba, isHex, normHex, hsl, hslToHex };

if (require.main === module) {
  const f = process.argv[2];
  if (!f) { console.log('Usage: node scripts/brand.js path/to/logo.png'); process.exit(1); }
  try {
    const r = extractLogoColors(path.resolve(f));
    console.log(`Colors found in ${f}:\n  primary: ${r.primary || '(none — logo is black/white/grey)'}\n  accent:  ${r.accent || '(none — the style preset will pick one)'}${r.dark ? `\n  dark:    ${r.dark}` : ''}`);
  } catch (e) { console.error('✗ ' + e.message); process.exit(1); }
}
