// Publish script tests. Cloudflare is NEVER contacted: spawn is replaced with a recorder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { main, goLiveProblems, envProblems, parseArgs } = require('../scripts/publish.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EX = 'examples/ridgeline-plumbing';
const FAKE_ENV = { CLOUDFLARE_API_TOKEN: 'fake', CLOUDFLARE_ACCOUNT_ID: 'fake' };

function harness() {
  const calls = [];
  const logs = [];
  return { calls, logs, deps: { log: (m) => logs.push(m), spawn: (cmd, args) => { calls.push([cmd, ...args]); return { status: 0 }; } } };
}
const wrangler = (calls) => calls.filter((c) => c.join(' ').includes('wrangler'));
const cleanup = () => fs.rmSync(path.join(ROOT, 'out-publish'), { recursive: true, force: true });

test('default is a dry run: builds + checks, never calls wrangler', () => {
  const h = harness();
  try {
    const r = main([EX], {}, h.deps);
    assert.equal(r.deployed, false);
    assert.equal(r.project, 'sm-ridgeline-plumbing');
    assert.equal(r.branch, 'preview');
    assert.equal(wrangler(h.calls).length, 0);
    assert.ok(h.logs.join('\n').includes('DRY RUN'));
    assert.ok(fs.existsSync(path.join(ROOT, 'out-publish', 'sm-ridgeline-plumbing', 'index.html')));
  } finally { cleanup(); }
});

test('preview build is a mockup (noindex) and its form never sends', () => {
  const h = harness();
  try {
    main([EX], {}, h.deps);
    const dir = path.join(ROOT, 'out-publish', 'sm-ridgeline-plumbing');
    assert.match(fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8'), /Disallow: \//);
    assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /data-live="false"/);
  } finally { cleanup(); }
});

test('--deploy without --yes is refused', () => {
  const h = harness();
  try { assert.throws(() => main([EX, '--deploy'], FAKE_ENV, h.deps), /--yes/); }
  finally { cleanup(); }
  assert.equal(wrangler(h.calls).length, 0);
});

test('--deploy --yes without the two env vars is refused, and names them', () => {
  const h = harness();
  try { assert.throws(() => main([EX, '--deploy', '--yes'], {}, h.deps), /CLOUDFLARE_API_TOKEN.*CLOUDFLARE_ACCOUNT_ID/); }
  finally { cleanup(); }
  assert.equal(wrangler(h.calls).length, 0);
});

test('preview deploy with fake env: one wrangler deploy to the preview branch, no project create', () => {
  const h = harness();
  try {
    const r = main([EX, '--deploy', '--yes'], FAKE_ENV, h.deps);
    assert.equal(r.deployed, true);
    const w = wrangler(h.calls);
    assert.equal(w.length, 1);
    assert.ok(w[0].includes('deploy') && w[0].includes('--branch') && w[0].includes('preview'));
    assert.ok(w[0].includes('sm-ridgeline-plumbing'));
    assert.ok(!w[0].includes('create'));
  } finally { cleanup(); }
});

test('--create-project only with the flag, and before the deploy', () => {
  const h = harness();
  try {
    main([EX, '--deploy', '--yes', '--create-project', '--project', 'sm-fake-shop'], FAKE_ENV, h.deps);
    const w = wrangler(h.calls);
    assert.equal(w.length, 2);
    assert.ok(w[0].includes('create') && w[0].includes('sm-fake-shop'));
    assert.ok(w[1].includes('deploy'));
  } finally { cleanup(); }
});

test('production refuses an unfinished config (sample reviews, example.com, no consent version) and builds nothing', () => {
  const h = harness();
  try {
    assert.throws(() => main([EX, '--production', '--deploy', '--yes'], FAKE_ENV, h.deps), /Not ready for production/);
    assert.equal(wrangler(h.calls).length, 0);
    assert.ok(!fs.existsSync(path.join(ROOT, 'out-publish')));
  } finally { cleanup(); }
});

test('goLiveProblems passes a finished config and flags the fake bits', () => {
  const good = { formLive: true, consent: { version: 'consent-x-1', text: 't' }, siteUrl: 'https://shop.test', reviews: [{ text: 'a' }], logo: 'logo.png', phone: '(603) 555-0200', services: [], businessName: 'Shop' };
  assert.deepEqual(goLiveProblems(good), []);
  assert.ok(goLiveProblems({ ...good, phone: '(802) 555-0142' }).some((x) => /fake 555/.test(x)));
  assert.ok(goLiveProblems({ ...good, consent: { version: '', text: 't' } }).length >= 1);
});

test('--print-settings lists names only (no values) and the consent wording', () => {
  const h = harness();
  main([EX, '--print-settings'], {}, h.deps);
  const out = h.logs.join('\n');
  for (const n of ['SM_INGEST_URL', 'WEBSITE_FORM_KEY', 'RATE_LIMIT_HASH_SECRET', 'SM_CONSENT_VERSION', 'BOOKING_FORM_ENABLED']) assert.ok(out.includes(n));
  assert.match(out, /I agree to be contacted by Ridgeline/);
  assert.equal(h.calls.length, 0);
});

test('bad options and env checks', () => {
  assert.throws(() => parseArgs(['x', '--nope']), /Unknown option/);
  assert.equal(envProblems({ CLOUDFLARE_API_TOKEN: ' ', CLOUDFLARE_ACCOUNT_ID: 'a' }).length, 1);
});
