/* QA: PR #3299, the welcome email goes to a CONFIRMED address only. POST /api/auth/welcome-email, the REAL handler, with Auth, the database and the mail provider stood in.
 *   W1  an account whose address is not confirmed gets no email, and its one-time claim is NOT taken, so the email can still go out after it confirms
 *   W2  CONTROL: a confirmed account gets exactly one email and takes the claim (without this, W1 would pass with a route that never mails anyone)
 * WHAT THIS CANNOT PROVE: that a real mail arrives. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.stand-in.invalid';
process.env.BREVO_API_KEY = 'brevo_stand_in_key';
process.env.BREVO_SENDER_EMAIL = 'hello@stand-in.invalid';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type U = { id: string; email: string; email_confirmed_at?: string };
const w = { user: null as U | null, mails: 0, claims: 0 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { w.mails += 1; return json(201, { messageId: 'x' }); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.startsWith('/auth/v1/')) return json(404, {});
  if (url.pathname === '/rest/v1/lhq_dev_user_subscriptions' && req.method === 'PATCH') { w.claims += 1; return json(200, [{ user_id: w.user!.id }]); }
  if (url.pathname === '/rest/v1/lhq_dev_email_optout_key') return json(200, [{ key: '\\x' + 'ab'.repeat(32) }]);   // the sender will not mail without the opt-out list being readable
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST } = await import('../app/api/auth/welcome-email/route.ts');
let n = 0;
beforeEach(() => { n += 1; w.user = { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `new${n}@stand-in.invalid` }; w.mails = 0; w.claims = 0; });
const call = async () => {
  const res = await POST(new Request('http://localhost/api/auth/welcome-email', { method: 'POST', headers: { Authorization: 'Bearer tok' } }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

test('W1. an unconfirmed address: nothing is mailed and the one-time claim is not taken', async () => {
  const r = await call();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, sent: false, outcome: 'unconfirmed' });
  assert.equal(w.mails, 0, 'an email went to an address nobody confirmed');
  assert.equal(w.claims, 0, 'the claim was taken, so the email would never go out after the address is confirmed');
});

test('W2. CONTROL: a confirmed address gets exactly one email and takes the claim', async () => {
  w.user = { ...w.user!, email_confirmed_at: new Date().toISOString() };
  const r = await call();
  assert.equal(r.status, 200);
  assert.equal(r.body.sent, true, JSON.stringify(r.body));
  assert.equal(w.claims, 1);
  assert.equal(w.mails, 1);
});
