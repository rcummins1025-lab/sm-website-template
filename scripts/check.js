#!/usr/bin/env node
// Checks a built site: JSON-LD is valid JSON, titles/descriptions are unique, one <h1> per page, internal links work,
// and (Dec 5) a REAL build has no sample/demo content left.
//   node scripts/check.js [folder ...] [--config <site.config.json | client folder>]     (default: dist)
//
// Sample content (the demo business name and its consent wording, sample reviews, isSample, example.com,
// REPLACE:/PLACEHOLDER text, a fake 555-01xx phone): a REAL build (no "Preview" banner) FAILS; a mockup
// build (npm run mockup, publish --preview) passes with warnings. The rules live in scripts/sample-content.js
// and are the same ones scripts/publish.js uses before going live.
const fs = require('fs');
const path = require('path');
const { sampleContentProblems, sampleContentInHtml, isMockupBuild } = require('./sample-content');

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)])); }
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = (s) => decode(s.replace(/<[^>]+>/g, '')).trim();

let failed = 0;
function checkSite(root, { config } = {}) {
  const problems = [];
  const warn = [];
  const mockup = isMockupBuild(root);
  const sample = [];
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
    for (const x of sampleContentInHtml(html)) sample.push(x);
  }
  if (config) {
    try {
      const { loadConfig } = require('./build');
      for (const x of sampleContentProblems(loadConfig(config))) sample.push(x);
    } catch (e) { problems.push(`could not read --config: ${e.message}`); }
  }
  const sampleList = [...new Set(sample)];
  if (sampleList.length) {
    if (mockup) sampleList.forEach((x) => warn.push(`sample content (OK for a mockup, not for the real site): ${x}`));
    else {
      problems.push('This is a REAL build (no "Preview" banner, Google allowed) but it still has sample content:');
      sampleList.forEach((x) => problems.push(`  - ${x}`));
      problems.push('  Fix the config, or build a mockup instead (npm run mockup).');
    }
  }
  for (const need of ['sitemap.xml', 'robots.txt']) if (!fs.existsSync(path.join(root, need))) problems.push(`missing ${need}`);
  console.log(`\n${problems.length ? '✗' : '✓'} ${path.relative(process.cwd(), root)} — ${files.length} pages, ${ldCount} JSON-LD blocks parsed${mockup ? ' (mockup)' : ' (real build)'}`);
  [...new Set(problems)].forEach((p) => console.log('   ✗ ' + p));
  [...new Set(warn)].forEach((p) => console.log('   ! ' + p));
  if (problems.length) failed++;
}

const argv = process.argv.slice(2);
const dirs = [];
let config = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--config') {
    config = argv[++i];
    if (!config) { console.error('✗ --config needs a file or client folder'); process.exit(2); }
  } else dirs.push(argv[i]);
}
(dirs.length ? dirs : ['dist']).forEach((d) => {
  if (!fs.existsSync(d)) { console.log(`skip ${d} (not built)`); return; }
  checkSite(path.resolve(d), { config });
});
process.exit(failed ? 1 : 0);
