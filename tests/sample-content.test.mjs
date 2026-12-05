// check.js must FAIL a real (non-mockup) build that still has sample content, and pass a mockup with
// warnings. The rule is shared with publish.js's go-live checks (scripts/sample-content.js).
// FAKE businesses only. Nothing is published; nothing leaves this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { sampleContentProblems, sampleContentInHtml, exampleBusinessNames } = require('../scripts/sample-content.js');
const { goLiveProblems } = require('../scripts/publish.js');
const { loadConfig } = require('../scripts/build.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const OUTS = [];
function build(config, { mockup = false } = {}) {
  const out = `out-test-sample-${OUTS.length}`;
  OUTS.push(out);
  execFileSync('node', ['scripts/build.js', config, '--out', out, '--quiet', ...(mockup ? ['--mockup'] : [])], { cwd: ROOT });
  return out;
}
const check = (...args) => {
  const r = spawnSync('node', ['scripts/check.js', ...args], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};
const CLIENTS = [];
test.after(() => {
  for (const o of OUTS) fs.rmSync(path.join(ROOT, o), { recursive: true, force: true });
  for (const c of CLIENTS) fs.rmSync(path.join(ROOT, 'clients', c), { recursive: true, force: true });
});

/** A finished, fully FAKE client config (no sample content left). */
function finishedClient(name) {
  const dir = path.join(ROOT, 'clients', name);
  CLIENTS.push(name);
  fs.mkdirSync(dir, { recursive: true });
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'ridgeline-plumbing', 'site.config.json'), 'utf8'));
  fs.copyFileSync(path.join(ROOT, 'examples', 'ridgeline-plumbing', 'logo.png'), path.join(dir, 'logo.png'));
  const text = JSON.stringify(src).replaceAll('Ridgeline Plumbing & Drain', 'Testbrook Fake Plumbing').replaceAll('Ridgeline', 'Testbrook');
  const c = JSON.parse(text);
  delete c.isSample;
  Object.assign(c, {
    siteUrl: 'https://www.testbrook-fake-plumbing.test', email: 'office@testbrook-fake-plumbing.test', phone: '(518) 555-0299',
    brand: { ...c.brand, logo: 'logo.png' }, ogImage: '', formEndpoint: '/api/request',
    consent: { version: 'consent-testbrook-1', text: 'I agree to be contacted by Testbrook Fake Plumbing about this request.' },
    reviews: (c.reviews || []).map((r, i) => ({ name: `Fake Reviewer ${i}`, town: '', stars: 5, text: `Fake review text ${i}.` })),
  });
  fs.writeFileSync(path.join(dir, 'site.config.json'), JSON.stringify(c, null, 2));
  return `clients/${name}`;
}

test('a REAL build of the default sample config fails check, in plain English', () => {
  const out = build('site.config.json');
  const r = check(out);
  assert.equal(r.code, 1);
  assert.match(r.out, /REAL build .* still has sample content/);
  assert.match(r.out, /Summit Air HVAC/);
  assert.match(r.out, /SAMPLE reviews/);
  assert.match(r.out, /example\.com/);
  assert.match(r.out, /Sample business for demo purposes/);
  assert.doesNotMatch(r.out, /^✓/m);
});

test('a MOCKUP of the same config passes, with warnings', () => {
  const out = build('site.config.json', { mockup: true });
  const r = check(out);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /✓ .*\(mockup\)/);
  assert.match(r.out, /! sample content \(OK for a mockup, not for the real site\)/);
});

test('a fresh `npm run new` scaffold: real build fails (example name, consent wording, REPLACE:, sample reviews), mockup passes', () => {
  const name = 'zz-test-fresh-scaffold';
  CLIENTS.push(name);
  fs.rmSync(path.join(ROOT, 'clients', name), { recursive: true, force: true });
  execFileSync('node', ['scripts/new-client.js', name], { cwd: ROOT, stdio: 'ignore' });
  const cfg = `clients/${name}`;
  const real = check(build(cfg), '--config', cfg);
  assert.equal(real.code, 1);
  assert.match(real.out, /example business name "Summit Air HVAC"/);
  assert.match(real.out, /consent wording/);
  assert.match(real.out, /REPLACE:/);
  assert.match(real.out, /SAMPLE reviews/);
  assert.match(real.out, /fake 555-01xx/);
  const mock = check(build(cfg, { mockup: true }), '--config', cfg);
  assert.equal(mock.code, 0, mock.out);
});

test('a finished (fake) client passes check as a real build, and publish has no go-live problems', () => {
  const cfg = finishedClient('_test-finished');
  const r = check(build(cfg), '--config', cfg);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /✓ .*\(real build\)/);
  assert.deepEqual(goLiveProblems(loadConfig(path.join(ROOT, cfg))), []);
});

test('one rule: every sample problem in a config is also a publish go-live problem', () => {
  for (const cfg of ['site.config.json', 'examples/summit-air-hvac', 'examples/clearwater-mini-split', 'examples/ridgeline-plumbing']) {
    const c = loadConfig(path.join(ROOT, cfg));
    const sample = sampleContentProblems(c);
    assert.ok(sample.length > 0, `${cfg} is sample content`);
    const live = goLiveProblems(c);
    for (const s of sample) assert.ok(live.includes(s), `publish misses: ${s}`);
  }
});

test('the rules, one at a time', () => {
  const names = exampleBusinessNames();
  assert.ok(names.includes('Summit Air HVAC'));
  const good = { businessName: 'Fake Real Shop', siteUrl: 'https://fake-real-shop.test', email: 'a@fake-real-shop.test', phone: '(603) 555-0200', reviews: [{ text: 'ok' }], consent: { text: 'I agree to be contacted by Fake Real Shop.' } };
  assert.deepEqual(sampleContentProblems(good), []);
  assert.match(sampleContentProblems({ ...good, isSample: true }).join(), /isSample/);
  assert.match(sampleContentProblems({ ...good, reviews: [{ text: 'x', sample: true }] }).join(), /SAMPLE reviews/);
  assert.match(sampleContentProblems({ ...good, siteUrl: 'https://www.example.com' }).join(), /siteUrl/);
  assert.match(sampleContentProblems({ ...good, tagline: 'PLACEHOLDER' }).join(), /PLACEHOLDER/);
  assert.match(sampleContentProblems({ ...good, consent: { text: 'I agree to be contacted by Summit Air HVAC about this.' } }).join(), /consent wording/);
  assert.match(sampleContentProblems({ ...good, phone: '(802) 555-0142' }).join(), /555-01xx/);
  // A real name that merely CONTAINS a word from an example is fine.
  assert.deepEqual(sampleContentProblems({ ...good, businessName: 'Summit Air Conditioning Co', consent: { text: 'I agree to be contacted by Summit Air Conditioning Co.' } }), []);
  assert.deepEqual(sampleContentInHtml('<p>Fake Real Shop</p><input placeholder="Your name">'), []);
});
