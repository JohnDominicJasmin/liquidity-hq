/* QA: PR #3219 (security, account hunt S1 + S4): POST /api/account/email, the REAL handler, with Auth stood in. Rules pinned: the signed-in account only; a stale session (sign-in older than 10 minutes) changes nothing and never reaches Auth's write;
 * the answer is the SAME for an address that already has an account as for a free one (nobody can ask who is registered); Auth's own errors never leak; bad and same addresses are refused before the sign-in check.
 * WHAT THIS CANNOT PROVE: Auth's real confirmation mails, or that the page shows the answer (screen pins + the picture run). */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
delete process.env.ADMIN_EMAILS;
/* RE-ANCHORED for #3268: the confirmation link returns to the app's own address (NEXT_PUBLIC_APP_URL), never to the request's Origin header. */
process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type U = { id: string; email: string; last_sign_in_at?: string };
const w = { user: null as U | null, putStatus: 200, putBody: {} as unknown, calls: [] as { method: string; url: string; auth: string; body: string }[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const body = req.method === 'GET' ? '' : await req.text();
  w.calls.push({ method: req.method, url: req.url, auth: req.headers.get('authorization') ?? '', body });
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user' && req.method === 'GET') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname === '/auth/v1/user' && req.method === 'PUT') return json(w.putStatus, w.putBody);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST } = await import('../app/api/account/email/route.ts');
let n = 0;
beforeEach(() => { n += 1; w.user = { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `me${n}@example.test`, last_sign_in_at: new Date().toISOString() }; w.putStatus = 200; w.putBody = {}; w.calls = []; });
const call = async (body: unknown, token: string | null = 'tok') => {
  const res = await POST(new Request('http://localhost/api/account/email', { method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), origin: 'https://app.example.test' }, body: typeof body === 'string' ? body : JSON.stringify(body) }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const puts = () => w.calls.filter((c) => c.method === 'PUT');

test('E1. no token and a token Auth does not accept are 401, and nothing is written', async () => {
  assert.equal((await call({ email: 'new@example.test' }, null)).status, 401);
  w.user = null; assert.equal((await call({ email: 'new@example.test' })).status, 401); assert.equal(puts().length, 0);
});
test('E2. a bad address, a missing address, a too-long address and the address already on the account are refused before the sign-in check and write nothing', async () => {
  w.user = { ...w.user!, last_sign_in_at: new Date(Date.now() - 60 * 60_000).toISOString() };
  for (const [b, code] of [[{ email: 'nope' }, 'bad_email'], [{}, 'bad_email'], [{ email: 'a'.repeat(250) + '@x.test' }, 'bad_email'], [{ email: w.user!.email.toUpperCase() }, 'same_email']] as const) {
    const r = await call(b); assert.equal(r.status, 400); assert.equal(r.body.error, code);
  }
  assert.equal(puts().length, 0);
});
test('E3. a stale session (last sign-in over ten minutes ago) is 403 recent_signin_required and Auth is never asked to change anything', async () => {
  w.user = { ...w.user!, last_sign_in_at: new Date(Date.now() - 11 * 60_000).toISOString() };
  const r = await call({ email: 'new@example.test' }); assert.equal(r.status, 403); assert.equal(r.body.error, 'recent_signin_required'); assert.equal(puts().length, 0);
  delete w.user!.last_sign_in_at; assert.equal((await call({ email: 'new@example.test' })).status, 403, 'no sign-in time at all must be a refusal'); assert.equal(puts().length, 0);
});
test('E4. a recent session asks Auth, AS THE PERSON (their token), to change to the address, with the redirect back to Settings, and answers sent:true', async () => {
  const r = await call({ email: '  New.Address@Example.test ' }, 'the-person-token');
  assert.equal(r.status, 200); assert.deepEqual(r.body, { sent: true });
  assert.equal(puts().length, 1); const p = puts()[0];
  assert.equal(p.auth, 'Bearer the-person-token', 'the change must run with the person own token, not the service key');
  assert.deepEqual(JSON.parse(p.body), { email: 'New.Address@Example.test' });
  assert.ok(decodeURIComponent(p.url).includes('redirect_to=https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1'), p.url);
});
test('E4b. (#3268) the redirect never follows the Origin header: a caller-chosen origin is ignored, a trailing slash on the app address is dropped, and with no app address set it is the request own origin, still not the header', async () => {
  const send = async (origin: string) => { w.calls = []; const res = await POST(new Request('http://localhost/api/account/email', { method: 'POST', headers: { Authorization: 'Bearer t', origin }, body: JSON.stringify({ email: 'x@example.test' }) }) as never); assert.equal(res.status, 200); return decodeURIComponent(puts()[0].url); };
  assert.ok((await send('https://evil.example')).includes('redirect_to=https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1'), 'the caller Origin reached the redirect');
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test///'; assert.ok((await send('https://evil.example')).includes('redirect_to=https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1'), 'a trailing slash was kept');
  delete process.env.NEXT_PUBLIC_APP_URL; const u = await send('https://evil.example'); assert.ok(!u.includes('evil.example'), 'with no app address the Origin header was used: ' + u); assert.ok(u.includes('redirect_to=http://localhost/auth/callback?next=%2Fsettings%3Femail%3D1'), u);
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
});
test('E5. an address that already has an account answers EXACTLY like a free one (same status, same body); other Auth refusals do not look the same', async () => {
  const ok = await call({ email: 'free@example.test' });
  for (const refusal of [{ error_code: 'email_exists', msg: 'A user with this email address has already been registered' }, { msg: 'Email address already registered by another user' }]) {
    w.putStatus = 422; w.putBody = refusal; const r = await call({ email: 'taken@example.test' });
    assert.equal(r.status, ok.status); assert.deepEqual(r.body, ok.body);
  }
  w.putStatus = 429; w.putBody = { error_code: 'over_email_send_rate_limit' }; const rl = await call({ email: 'x@example.test' }); assert.equal(rl.status, 429); assert.equal(rl.body.error, 'rate_limited');
  w.putStatus = 401; w.putBody = {}; assert.equal((await call({ email: 'x2@example.test' })).status, 401);
});
test('E6. an Auth failure is a 502 with a plain message and none of Auth words, and the account id never appears in what the caller sees', async () => {
  w.putStatus = 500; w.putBody = { error_code: 'unexpected_failure', msg: 'database exploded at host db-internal-7' };
  const r = await call({ email: 'x@example.test' }); assert.equal(r.status, 502);
  const text = JSON.stringify(r.body); assert.ok(!/db-internal|exploded|unexpected_failure/.test(text), text); assert.ok(!text.includes(w.user!.id), text);
});
test('E7. at most five tries in ten minutes for one account, then 429', async () => {
  let last = 0; for (let i = 0; i < 6; i++) last = (await call({ email: `x${i}@example.test` })).status;
  assert.equal(last, 429);
});

import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('C1. the Change email form goes through the route, never asks Auth directly, sends a stale session to sign in again and keeps the typed address for the trip', () => {
  const s = read('components/ChangeEmail.tsx');
  assert.ok(s.includes("fetch('/api/account/email'"), 'the form does not use the route');
  assert.ok(!/updateUser\(/.test(s) && !/auth\.update/.test(s), 'the form asks Auth directly again (no sign-in check, and the answer differs per address)');
  assert.ok(!s.includes('friendlyAuthError'), 'the form reads Auth error text again');
  assert.ok(s.includes("if (code === 'recent_signin_required') { try { sessionStorage.setItem(REOPEN_KEY, `email:${next}`); }"), 'the typed address is not kept');
  assert.ok(s.includes("kept?.startsWith('email:') && isRecentSignIn(user?.last_sign_in_at)"), 'the address comes back without a fresh sign-in check');
  assert.ok(s.includes("/login?reauth=1&next=${encodeURIComponent('/settings')}") && s.includes('data-testid="email-sign-in-again"'));
  /* RE-ANCHORED for #3583 (K3): the pending line is ACCOUNT_EMAIL_CHANGE_PENDING2, worded to hold whether "secure email change" is on or off. */
  assert.ok(s.includes("t('ACCOUNT_EMAIL_CHANGE_PENDING2', { email: pendingEmail })"), 'a change waiting for its link is not shown after a reload');
  const d2 = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.ok(d2.ACCOUNT_EMAIL_CHANGE_PENDING2?.includes('{email}'), 'the pending line does not name the address');
});
test('C2. the labels the form needs exist in English and the held rows exist for ko, zh and ru', () => {
  const d = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE', 'ACCOUNT_EMAIL_CHANGE_SENT2', 'ACCOUNT_EMAIL_CHANGE_PENDING', 'ACCOUNT_EMAIL_CHANGE_ERROR']) assert.ok(d[k], `${k} has no English default`);
  assert.ok(d.ACCOUNT_EMAIL_CHANGE_PENDING.includes('{email}'));
  for (const f of ['20261213e_labels_email_change_neutral.sql', '20261213j_labels_email_change_pending.sql']) {
    const sql = read('supabase/migrations/' + f);
    for (const l of ['ko', 'zh', 'ru']) assert.ok(new RegExp(`'${l}'`).test(sql), `${f} has no ${l} row`);
  }
});
