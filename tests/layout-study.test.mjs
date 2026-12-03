// Layout additions: work page, photo service cards, why-us, quote + steps. Fake example only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(ROOT, 'out-examples', 'ridgeline-plumbing');

function ensureBuilt() {
  if (fs.existsSync(path.join(out, 'work', 'index.html'))) return;
  execFileSync('npm', ['run', 'examples'], { cwd: ROOT, stdio: 'ignore' });
}
ensureBuilt();
const home = () => fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const work = () => fs.readFileSync(path.join(out, 'work', 'index.html'), 'utf8');

test('photo hero offers a quote and a see-our-work button, and still shows the phone number', () => {
  const html = home();
  assert.match(html, /class="hero hero-photo has-img"/);
  assert.match(html, />See our work</);
  assert.match(html, />Get a free quote/);
  assert.match(html, /Or call <a href="tel:/);
  assert.match(html, /hdr-phone/);
  assert.match(html, /class="sticky-cta"/);
});

test('services can render as equal photo cards', () => {
  assert.match(home(), /class="svc-photos"/);
  assert.match(home(), /class="svc-photo"/);
});

test('why-us band uses the config, not invented or copied wording from another shop', () => {
  const html = home();
  assert.match(html, /A two-truck shop, not a call center/);
  assert.doesNotMatch(html, /Seacoast Local|Built on Referrals|not a franchise/i);
  assert.doesNotMatch(html, /Elite Landscapes/i);
});

test('the quote form sits beside the how-it-works steps and stays short', () => {
  const html = home();
  assert.match(html, /quote-with-steps/);
  assert.match(html, /From the first call to a dry floor/);
  assert.match(html, /name="name"/);
  assert.match(html, /name="phone"/);
  assert.doesNotMatch(html, /name="first_name"|name="last_name"|Search address/);
});

test('a work page is built, linked in the nav, and includes a before/after compare', () => {
  const html = home();
  assert.match(html, /href="\/work\/"/);
  const w = work();
  assert.match(w, /<h1>Last month&#39;s jobs<\/h1>/);
  assert.match(w, /class="compare"/);
  assert.match(w, /Drag to compare/);
  assert.match(w, /Kitchen drain, Guilderland/);
});
