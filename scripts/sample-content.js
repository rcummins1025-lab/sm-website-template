// ONE place for "is this still the sample / demo content?". Used by:
//   scripts/publish.js  goLiveProblems(config)   refuses --production
//   scripts/check.js    on the BUILT pages        fails a real (non-mockup) build
// so the two can never disagree. Mockup builds (noindex + "Preview" banner) are
// allowed to show sample content: check.js only warns for those.
//
// Every message is plain English and says what to change.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

/** The fake example businesses' names (examples/<name>/site.config.json). A fresh `npm run new` copies one. */
function exampleBusinessNames(root = ROOT) {
  const dir = path.join(root, 'examples');
  const names = new Set(['Summit Air HVAC']);
  try {
    for (const d of fs.readdirSync(dir)) {
      try {
        const c = JSON.parse(fs.readFileSync(path.join(dir, d, 'site.config.json'), 'utf8'));
        if (c.businessName) names.add(String(c.businessName));
      } catch { /* not an example folder */ }
    }
  } catch { /* no examples folder */ }
  return [...names];
}

const EXAMPLE_DOMAIN_RE = /\bexample\.(com|org|net)\b/i;
const FAKE_PHONE_RE = /(\(\d{3}\)\s*|\b)555[-. ]01\d\d/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameRe = (n) => new RegExp(`(^|[^A-Za-z0-9])${escapeRe(n)}($|[^A-Za-z0-9])`);

/**
 * Sample content still in a site config. Returns plain-English problems ([] = none).
 * Same rules as sampleContentInHtml below.
 * @param {object} c  a config (raw JSON or loadConfig() output)
 */
function sampleContentProblems(c, { names = exampleBusinessNames() } = {}) {
  const p = [];
  if (!c || typeof c !== 'object') return ['The config could not be read.'];
  if (c.isSample) p.push('The config still says "isSample": true (it is the demo business). Remove it once the real details are in.');
  if ((c.reviews || []).some((r) => r && r.sample)) p.push('Some reviews are still SAMPLE reviews ("sample": true). Use real Google reviews, word for word, and remove "sample".');
  if (EXAMPLE_DOMAIN_RE.test(String(c.siteUrl || '')) || !c.siteUrl) p.push('siteUrl is still example.com (or empty). Put the real web address in.');
  if (EXAMPLE_DOMAIN_RE.test(String(c.email || ''))) p.push('The email address is still an example.com address. Put the real one in.');
  if (FAKE_PHONE_RE.test(String(c.phone || ''))) p.push('The phone number is a fake 555-01xx number. Put the real one in.');
  const text = JSON.stringify(c, (k, v) => (k.startsWith('_') ? undefined : v));
  if (/REPLACE:/.test(text)) p.push('Some fields still say "REPLACE:". Fill them in.');
  if (/PLACEHOLDER/.test(text.replace(/"formEndpoint":"[^"]*"/, ''))) p.push('Some fields still say PLACEHOLDER. Fill them in.');
  const hits = names.filter((n) => nameRe(n).test(text));
  const consent = String(c.consent?.text || '');
  if (hits.length) {
    const inConsent = hits.some((n) => nameRe(n).test(consent));
    p.push(`The example business name "${hits[0]}" is still in the config${inConsent ? ' (including the consent wording next to the form checkbox)' : ''}. Replace it with the real business name everywhere.`);
  } else if (!c.consent?.text && names.some((n) => nameRe(n).test(String(c.businessName || '')))) {
    p.push('The consent wording still uses the example business name. Put the real business name in.');
  }
  return p;
}

/**
 * The same rules, applied to one built page's HTML (what would actually go
 * live). Returns plain-English problems ([] = none).
 */
function sampleContentInHtml(html, { names = exampleBusinessNames() } = {}) {
  const p = [];
  const s = String(html || '');
  if (/Sample business for demo purposes/.test(s)) p.push('The page says "Sample business for demo purposes" (the config still has "isSample": true).');
  if (/Sample review|Replace with a real Google review/.test(s)) p.push('The page shows SAMPLE reviews. Use real Google reviews, word for word.');
  if (EXAMPLE_DOMAIN_RE.test(s)) p.push('The page still links to example.com (siteUrl or email). Put the real web address and email in.');
  if (/REPLACE:/.test(s)) p.push('The page still shows "REPLACE:" text from the new-client template.');
  if (/PLACEHOLDER/.test(s)) p.push('The page still shows PLACEHOLDER text.');
  if (FAKE_PHONE_RE.test(s.replace(/<[^>]+>/g, ' '))) p.push('The page shows a fake 555-01xx phone number. Put the real one in.');
  const hits = names.filter((n) => nameRe(n).test(s.replace(/&amp;/g, '&')));
  if (hits.length) p.push(`The page still shows the example business name "${hits[0]}" (and its consent wording). Replace it with the real business name.`);
  return p;
}

/** Is this built folder a mockup (noindex + preview banner)? */
function isMockupBuild(root) {
  try {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    return /<meta name="robots" content="noindex/.test(html) && /class="mockbar"/.test(html);
  } catch {
    return false;
  }
}

module.exports = { sampleContentProblems, sampleContentInHtml, isMockupBuild, exampleBusinessNames, FAKE_PHONE_RE, EXAMPLE_DOMAIN_RE };
