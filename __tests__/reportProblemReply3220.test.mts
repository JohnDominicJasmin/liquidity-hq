/* QA: PR #3220 (security): POST /api/report-problem, the REAL handler, with Auth, the database and the mail service stood in. A signed-out visitor's typed address is only a reply address and is marked UNVERIFIED in the subject and in the details;
 * a signed-in sender's address is the account's own and is not marked; a typed address can never replace the account's, and nothing typed lands in the subject or in a header.
 * WHAT THIS CANNOT PROVE: how the mail looks in support's inbox, or Brevo's own handling of the fields. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.BREVO_API_KEY = 'brevo_stand_in_key';
process.env.BREVO_SENDER_EMAIL = 'sender@stand-in.invalid';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const w = { user: null as { id: string; email: string } | null, brevoOk: true, mails: [] as { subject: string; html: string; replyTo?: { email: string }; to: unknown }[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host.endsWith('brevo.com')) { const b = JSON.parse(await req.text()) as { subject: string; htmlContent: string; replyTo?: { email: string }; to: unknown }; w.mails.push({ subject: b.subject, html: b.htmlContent, replyTo: b.replyTo, to: b.to }); return json(w.brevoOk ? 201 : 500, {}); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.endsWith('user_subscriptions')) { const row = { role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null }; return (req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, [row]); }
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST } = await import('../app/api/report-problem/route.ts');
let n = 0;
beforeEach(() => { n += 1; w.user = null; w.brevoOk = true; w.mails = []; });
const send = async (body: unknown, token: string | null = null) => {
  /* each test comes from its own address: the route limits five reports an hour per address */
  const res = await POST(new Request('http://localhost/api/report-problem', { method: 'POST', headers: { 'x-forwarded-for': `10.9.${Math.floor(n / 250)}.${n % 250}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const MARK = '(reply address unverified)';

test('P1. signed out with an address: the subject and the details say it is unverified, and it is still the reply address', async () => {
  const r = await send({ message: 'The chart is blank after I switch coin', email: 'someone@example.test' });
  assert.equal(r.status, 200); assert.equal(w.mails.length, 1); const m = w.mails[0];
  assert.ok(m.subject.startsWith('Problem report ' + MARK + ': '), m.subject);
  assert.ok(m.html.includes('Reply address') && m.html.includes('unverified (not signed in)'), 'the details do not carry the mark');
  assert.equal(m.replyTo?.email, 'someone@example.test');
});
test('P2. signed out with no address, or one that is not an address: no mark, and no reply address at all', async () => {
  for (const email of [undefined, '', 'not an address', 'a@b']) {
    w.mails = []; const r = await send({ message: 'The chart is blank after I switch coin', ...(email === undefined ? {} : { email }) }); assert.equal(r.status, 200);
    const m = w.mails[0]; assert.ok(!m.subject.includes('unverified'), m.subject); assert.ok(!m.html.includes('Reply address'), 'a mark without an address'); assert.equal(m.replyTo, undefined, `a reply address for ${JSON.stringify(email)}`);
  }
});
test('P3. signed in: the reply address is the account\'s own, a typed address is ignored, and nothing is marked', async () => {
  w.user = { id: '00000000-0000-4000-8000-000000000321', email: 'owner@example.test' };
  const r = await send({ message: 'The chart is blank after I switch coin', email: 'attacker@example.test' }, 'tok'); assert.equal(r.status, 200);
  const m = w.mails[0]; assert.equal(m.replyTo?.email, 'owner@example.test'); assert.ok(!m.subject.includes('unverified'), m.subject); assert.ok(!m.html.includes('Reply address') && !m.html.includes('attacker@'), 'the typed address leaked into the mail');
});
test('P4. what a visitor types cannot reach the subject line or a header: the address must be a plain address, and the words go into the body only', async () => {
  const evil = 'x@example.test\r\nBcc: y@example.test';
  w.mails = []; await send({ message: 'Subject: fake\nReply address: verified', email: evil });
  const m = w.mails[0]; assert.equal(m.replyTo, undefined, 'an address with a line break became the reply address'); assert.ok(!m.subject.includes('\n') && !m.subject.includes('\r'), 'a line break in the subject');
  assert.ok(!m.html.includes('Bcc:'), 'the typed header reached the mail');
});
test('P5. the mark survives the 60-character subject cut: a long message still gets the mark first', async () => {
  const r = await send({ message: 'x'.repeat(500), email: 'someone@example.test' }); assert.equal(r.status, 200);
  assert.ok(w.mails[0].subject.startsWith('Problem report ' + MARK + ': x'), w.mails[0].subject);
});
test('P6. when the mail service refuses, the answer is 502 not_sent (the mark changes nothing about delivery)', async () => {
  w.brevoOk = false; const r = await send({ message: 'The chart is blank after I switch coin', email: 'someone@example.test' }); assert.equal(r.status, 502); assert.equal(r.body.error, 'not_sent');
});
