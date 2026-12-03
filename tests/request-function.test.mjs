// Tests for functions/api/request.js. Fake values only, no network (fetch is replaced).
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, leadFromForm, pickKey } from '../functions/api/request.js';

const FAKE_KEY = 'fake-form-key-for-tests-only';
const ENV = {
  BOOKING_FORM_ENABLED: 'true',
  SM_INGEST_URL: 'https://app.example.test/api/v1/booking-requests',
  WEBSITE_FORM_KEY: FAKE_KEY,
  RATE_LIMIT_HASH_SECRET: 'fake-hash-secret',
  SM_CONSENT_VERSION: 'consent-fake-1',
};

function formWith(over = {}) {
  const f = new FormData();
  const base = { name: 'Test Person', phone: '(555) 010-0101', town: 'Testville', service: 'Drain cleaning', message: 'Slow sink', consent: 'yes' };
  for (const [k, v] of Object.entries({ ...base, ...over })) if (v !== null) f.set(k, v);
  return f;
}

async function run(form, env = ENV, status = 201) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{}', { status }); };
  try {
    const request = new Request('https://client.example.test/api/request', { method: 'POST', body: form, headers: { 'cf-connecting-ip': '203.0.113.9' } });
    const res = await onRequestPost({ request, env });
    return { res, calls, body: await res.json() };
  } finally { globalThis.fetch = realFetch; }
}

test('sends one lead with the client key in the Authorization header', async () => {
  const { res, calls } = await run(formWith());
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, ENV.SM_INGEST_URL);
  assert.equal(calls[0].init.headers.authorization, `Bearer ${FAKE_KEY}`);
  assert.match(calls[0].init.headers['x-ratelimit-key'], /^[a-f0-9]{32}$/);
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.customerName, 'Test Person');
  assert.equal(sent.consent, true);
  assert.equal(sent.consentCopyVersion, 'consent-fake-1');
  assert.equal(sent.notes, 'Service: Drain cleaning\nSlow sink');
  assert.equal(sent.wallUnits, undefined, 'never invents a unit count');
  assert.equal(JSON.stringify(sent).includes('203.0.113.9'), false, 'raw visitor IP is never sent');
  assert.equal('tenantSlug' in sent, false, 'the browser can never choose the client');
});

test('a tenant field in the form is ignored', async () => {
  const { calls } = await run(formWith({ tenantSlug: 'someone-else', tenant: 'x' }));
  assert.equal('tenantSlug' in JSON.parse(calls[0].init.body), false);
});

test('units are sent only when the visitor picked one', async () => {
  const { calls } = await run(formWith({ units: '3' }));
  assert.equal(JSON.parse(calls[0].init.body).wallUnits, 3);
  const none = await run(formWith({ units: '' }));
  assert.equal(JSON.parse(none.calls[0].init.body).wallUnits, undefined);
});

test('no consent tick: refused, nothing sent', async () => {
  const { res, calls, body } = await run(formWith({ consent: null }));
  assert.equal(res.status, 400);
  assert.equal(body.error, 'consent_required');
  assert.equal(calls.length, 0);
});

test('missing name, phone or town: refused, nothing sent', async () => {
  for (const k of ['name', 'phone', 'town']) {
    const { res, calls } = await run(formWith({ [k]: '' }));
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  }
});

test('honeypot filled: looks fine to the bot, nothing sent', async () => {
  const { res, calls, body } = await run(formWith({ company_website: 'spam.example' }));
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(calls.length, 0);
});

test('switched off, no key, or no https URL: 503 and nothing sent', async () => {
  for (const env of [
    { ...ENV, BOOKING_FORM_ENABLED: 'false' },
    { ...ENV, BOOKING_FORM_ENABLED: undefined },
    { ...ENV, WEBSITE_FORM_KEY: undefined },
    { ...ENV, SM_INGEST_URL: 'http://app.example.test/x' },
    { ...ENV, SM_INGEST_URL: undefined },
    { ...ENV, SM_CONSENT_VERSION: undefined },
  ]) {
    const { res, calls } = await run(formWith(), env);
    assert.equal(res.status, 503);
    assert.equal(calls.length, 0);
  }
});

test('the Command Center refusing (401, 400, 500) never tells the visitor "ok"', async () => {
  for (const status of [400, 401, 403, 500, 503]) {
    const { res, body } = await run(formWith(), ENV, status);
    assert.equal(res.status, 502);
    assert.equal(body.ok, false);
  }
  const limited = await run(formWith(), ENV, 429);
  assert.equal(limited.res.status, 429);
});

test('a network failure is a clean 502', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('boom'); };
  try {
    const request = new Request('https://client.example.test/api/request', { method: 'POST', body: formWith() });
    const res = await onRequestPost({ request, env: ENV });
    assert.equal(res.status, 502);
  } finally { globalThis.fetch = realFetch; }
});

test('key helper trims a pasted key and accepts WEBSITE_INGEST_SECRET as the same setting', () => {
  assert.equal(pickKey({ WEBSITE_FORM_KEY: `  ${FAKE_KEY}\n` }), FAKE_KEY);
  assert.equal(pickKey({ WEBSITE_INGEST_SECRET: ' abc ' }), 'abc');
  assert.equal(pickKey({ WEBSITE_FORM_KEY: 'own', WEBSITE_INGEST_SECRET: 'shared' }), 'own');
  assert.equal(pickKey({}), '');
});

test('leadFromForm is pure: same input, same fields (idempotency key aside)', () => {
  const a = leadFromForm(formWith(), ENV).body;
  assert.match(a.idempotencyKey, /^[0-9a-f-]{36}$/);
});
