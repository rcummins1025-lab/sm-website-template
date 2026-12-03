#!/usr/bin/env node
// Checks a built site: JSON-LD is valid JSON, titles/descriptions are unique, one <h1> per page, internal links work.
//   node scripts/check.js [folder ...]     (default: dist)
const fs = require('fs');
const path = require('path');

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)])); }
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = (s) => decode(s.replace(/<[^>]+>/g, '')).trim();

let failed = 0;
function checkSite(root) {
  const problems = [];
  const warn = [];
  const files = walk(root).filter((f) => f.endsWith('.html'));
  const titles = new Map(), descs = new Map();
  let ldCount = 0;
  for (const f of files) {
    const rel = '/' + path.relative(root, f).replace(/index\.html$/, '');
    const html = fs.readFileSync(f, 'utf8');
    const title = strip((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const desc = decode((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
    if (!title) problems.push(`${rel}: missing <title>`);
    if (!desc) problems.push(`${rel}: missing meta description`);
    if (title.length > 70) warn.push(`${rel}: title is ${title.length} chars (Google shows ~60)`);
    if (desc.length > 160) warn.push(`${rel}: description is ${desc.length} chars`);
    if (!rel.endsWith('404.html')) {
      if (titles.has(title)) problems.push(`${rel}: same title as ${titles.get(title)}`); else titles.set(title, rel);
      if (descs.has(desc)) problems.push(`${rel}: same description as ${descs.get(desc)}`); else descs.set(desc, rel);
    }
    const h1s = (html.match(/<h1[\s>]/g) || []).length;
    if (h1s !== 1) problems.push(`${rel}: has ${h1s} <h1> tags (should be 1)`);
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      ldCount++;
      try {
        const data = JSON.parse(m[1]);
        if (data['@context'] !== 'https://schema.org') problems.push(`${rel}: JSON-LD missing @context`);
        const graph = data['@graph'] || [data];
        for (const node of graph) if (!node['@type']) problems.push(`${rel}: JSON-LD node without @type`);
        const faq = graph.find((n) => n['@type'] === 'FAQPage');
        if (faq && !faq.mainEntity.every((q) => q.name && q.acceptedAnswer && q.acceptedAnswer.text)) problems.push(`${rel}: FAQPage has an empty question/answer`);
      } catch (e) { problems.push(`${rel}: JSON-LD is NOT valid JSON (${e.message})`); }
    }
    for (const m of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
      const target = path.join(root, decodeURIComponent(m[1]));
      const ok = fs.existsSync(target) && (fs.statSync(target).isFile() || fs.existsSync(path.join(target, 'index.html')));
      if (!ok) problems.push(`${rel}: broken link ${m[1]}`);
    }
    if (/<img(?![^>]*\balt=)/.test(html)) problems.push(`${rel}: <img> without alt`);
  }
  for (const need of ['sitemap.xml', 'robots.txt']) if (!fs.existsSync(path.join(root, need))) problems.push(`missing ${need}`);
  console.log(`\n${problems.length ? '✗' : '✓'} ${path.relative(process.cwd(), root)} — ${files.length} pages, ${ldCount} JSON-LD blocks parsed`);
  [...new Set(problems)].forEach((p) => console.log('   ✗ ' + p));
  [...new Set(warn)].forEach((p) => console.log('   ! ' + p));
  if (problems.length) failed++;
}

const dirs = process.argv.slice(2);
(dirs.length ? dirs : ['dist']).forEach((d) => {
  if (!fs.existsSync(d)) { console.log(`skip ${d} (not built)`); return; }
  checkSite(path.resolve(d));
});
process.exit(failed ? 1 : 0);
