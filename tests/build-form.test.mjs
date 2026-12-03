// Builds a fake client with a live form endpoint and checks the form markup and that no secret names leak into the site.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(ROOT, 'clients', '_test-form');
const cfgPath = path.join(dir, 'site.config.json');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'ridgeline-plumbing', 'site.config.json'), 'utf8'));

function build(over, extra = [], out = 'out-test-form') {
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'examples', 'ridgeline-plumbing', 'logo.png'), path.join(dir, 'logo.png'));
  fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, brand: { ...cfg.brand, logo: 'logo.png' }, ogImage: '', ...over }));
  execFileSync('node', ['scripts/build.js', cfgPath, '--out', out, '--quiet', ...extra], { cwd: ROOT });
  return path.join(ROOT, out);
}
const home = (out) => fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const cleanup = () => { fs.rmSync(dir, { recursive: true, force: true }); for (const o of ['out-test-form', 'out-test-form-m']) fs.rmSync(path.join(ROOT, o), { recursive: true, force: true }); };

test('live form: posts to /api/request, has an UNTICKED required consent box with the business name', () => {
  try {
    const out = build({ formEndpoint: '/api/request' });
    const html = home(out);
    assert.match(html, /<form class="qform" action="\/api\/request" method="POST" data-live="true">/);
    const box = html.match(/<input id="q-consent"[^>]*>/)[0];
    assert.match(box, /type="checkbox"/);
    assert.match(box, /required/);
    assert.doesNotMatch(box, /checked/);
    assert.match(html, /I agree to be contacted by Ridgeline Plumbing/);
    assert.match(html, /name="company_website"/); // honeypot the Function checks
    assert.doesNotMatch(html, /name="units"/); // plumbing: no unit select
  } finally { cleanup(); }
});

test('units select only when form.units is true', () => {
  try {
    assert.match(home(build({ formEndpoint: '/api/request', form: { units: true } })), /name="units"/);
  } finally { cleanup(); }
});

test('mockup never sends, even with a live endpoint', () => {
  try {
    const html = home(build({ formEndpoint: '/api/request' }, ['--mockup'], 'out-test-form-m'));
    assert.match(html, /data-live="false"/);
    assert.match(html, /action="#"/);
  } finally { cleanup(); }
});

test('placeholder endpoint stays in preview mode', () => {
  try {
    assert.match(home(build({ formEndpoint: 'PLACEHOLDER_FORM_ENDPOINT' })), /data-live="false"/);
  } finally { cleanup(); }
});

test('no secret setting name appears anywhere in the built site', () => {
  try {
    const out = build({ formEndpoint: '/api/request' });
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(out).filter((x) => /\.(html|js|css|txt|xml)$/.test(x) || x.endsWith('_headers'))) {
      assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /WEBSITE_FORM_KEY|WEBSITE_INGEST_SECRET|RATE_LIMIT_HASH_SECRET|SM_INGEST_URL|Bearer /, f);
    }
  } finally { cleanup(); }
});
