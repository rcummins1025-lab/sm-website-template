// Cloudflare Pages Function for a client website built from this template.
// It is the SAME for every client. Only the Cloudflare settings change per client.
//
// This is the same pattern as zentradesk-middleware docs/client-site-kit (PR #103) and
// gavins-minisplit-site functions/api/request.js: the browser posts the quote form to
// THIS site (/api/request); this Function adds the client's own form key on the server
// and sends one lead to the Service Momentum Command Center.
//
//   POST {SM_INGEST_URL}                       e.g. https://<app host>/api/v1/booking-requests
//   Authorization: Bearer {WEBSITE_FORM_KEY}   this client's OWN key (never in browser code)
//   x-ratelimit-key: HMAC-SHA256(RATE_LIMIT_HASH_SECRET, visitor IP), hex (the IP itself is never sent)
//
// The Command Center decides which client owns the lead from the key alone. Nothing in
// the form can change that.
//
// Cloudflare settings (names only; values are set in the Cloudflare dashboard as
// encrypted variables, never in this repo):
//   SM_INGEST_URL           the app's booking-requests URL (https only)
//   WEBSITE_FORM_KEY        this client's own key, shown once by scripts/issue-website-credential.mjs.
//                           WEBSITE_INGEST_SECRET is accepted as another name for the same thing.
//   RATE_LIMIT_HASH_SECRET  any long random string; keeps visitor IPs private
//   SM_CONSENT_VERSION      the consent wording version registered for this client
//   BOOKING_FORM_ENABLED    "true" to send; anything else answers 503 and sends nothing
//
// Never logs form contents or keys. No third-party scripts. Plain JavaScript, no build.

const MAX_FIELD = { units: 3, name: 200, phone: 40, town: 120, service: 120, message: 1500, email: 254, company_website: 200 };
const TIMEOUT_MS = 10000;
const MAX_BODY = 32 * 1024;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function field(form, name) {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim().slice(0, MAX_FIELD[name] ?? 200) : '';
}

/** The key to send. A pasted key often has a stray space or line break, so trim it. */
export function pickKey(env) {
  const own = typeof env.WEBSITE_FORM_KEY === 'string' ? env.WEBSITE_FORM_KEY.trim() : '';
  if (own) return own;
  return typeof env.WEBSITE_INGEST_SECRET === 'string' ? env.WEBSITE_INGEST_SECRET.trim() : '';
}

export async function rateKey(ip, secret) {
  if (!ip || !secret) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** Build the Command Center's lead body from the template's form. Never invents data. */
export function leadFromForm(form, env) {
  if (field(form, 'company_website')) return { skip: true }; // honeypot filled: a bot
  const customerName = field(form, 'name');
  const phone = field(form, 'phone');
  const town = field(form, 'town');
  if (!customerName || !phone || !town) return { error: 'missing_fields' };
  // Consent to be contacted must be a real tick on the form, never assumed or pre-ticked.
  if (form.get('consent') !== 'yes') return { error: 'consent_required' };
  if (!env.SM_CONSENT_VERSION) return { error: 'not_configured' };
  const service = field(form, 'service');
  const message = field(form, 'message');
  const email = field(form, 'email');
  const notes = [service && `Service: ${service}`, message].filter(Boolean).join('\n').slice(0, 2000);
  // Units: only for trades priced per unit (mini-splits). Send what the visitor picked, never a made-up count.
  const units = Number.parseInt(field(form, 'units'), 10);
  const hasUnits = Number.isInteger(units) && units >= 1 && units <= 50;
  return {
    body: {
      idempotencyKey: crypto.randomUUID(),
      customerName,
      phone,
      town,
      ...(email ? { email } : {}),
      ...(notes ? { notes } : {}),
      ...(hasUnits ? { wallUnits: units } : {}),
      contactPreference: 'call',
      consent: true,
      consentCopyVersion: env.SM_CONSENT_VERSION,
    },
  };
}

export async function onRequestPost({ request, env }) {
  if (String(env.BOOKING_FORM_ENABLED) !== 'true') return json({ ok: false, error: 'unavailable' }, 503);
  const key = pickKey(env);
  if (!env.SM_INGEST_URL || !/^https:\/\//.test(env.SM_INGEST_URL) || !key) {
    return json({ ok: false, error: 'unavailable' }, 503);
  }
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: 'bad_form' }, 400);
  }
  const lead = leadFromForm(form, env);
  if (lead.skip) return json({ ok: true }); // look normal to a bot; send nothing
  if (lead.error) return json({ ok: false, error: lead.error }, lead.error === 'not_configured' ? 503 : 400);

  const headers = { 'content-type': 'application/json', authorization: `Bearer ${key}` };
  const rk = await rateKey(request.headers.get('cf-connecting-ip'), env.RATE_LIMIT_HASH_SECRET);
  if (rk) headers['x-ratelimit-key'] = rk;
  let res;
  try {
    res = await fetch(env.SM_INGEST_URL, { method: 'POST', headers, body: JSON.stringify(lead.body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return json({ ok: false, error: 'try_again' }, 502);
  }
  // A 401 means the Command Center did not recognise the key. Say so in the log (no key, no form data)
  // so a wrong paste is easy to find. The visitor is only told to try again or call.
  if (res.status === 401) console.warn('form key refused by the Command Center (401): check WEBSITE_FORM_KEY');
  if (res.status === 429) return json({ ok: false, error: 'too_many_requests' }, 429);
  if (!res.ok) return json({ ok: false, error: 'try_again' }, 502);
  return json({ ok: true });
}
