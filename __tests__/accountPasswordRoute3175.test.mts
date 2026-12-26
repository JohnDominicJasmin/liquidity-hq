/* QA: #3175, POST /api/account/password. The REAL route runs in-process against a stand-in Supabase Auth (fetch is replaced; a request to any other host throws). No real credentials: the Supabase URL is a `.invalid` host.
 *   P1  no token, or a token Auth does not know: 401 and nothing is written
 *   P2  a weak new password: 400 before anything is asked of Auth about the old one
 *   P3  a wrong current password: 403/400 `wrong_current_password`, the password is NOT changed and no session is ended
 *   P4  the right current password: the change goes to Auth with the person's own token, then every OTHER session is ended (scope=others)
 *   P5  no current password and no recent sign-in: 403 `recent_signin_required`, nothing changes; with a sign-in under 10 minutes ago it is saved
 *   P6  a failed change is not reported as saved, and no session is ended
 *   P7  more than five tries in ten minutes for one account: 429, the sixth never reaches the change */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = () => {}; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';

const nowS = () => Math.floor(Date.now() / 1000);
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** A token the stand-in recognises; the route reads only its `amr` (the sign-in time) from the payload. */
const token = (uid: string, minutesAgo: number | null) => `${b64u({ alg: 'HS256' })}.${b64u({ sub: uid, ...(minutesAgo === null ? {} : { amr: [{ method: 'password', timestamp: nowS() - minutesAgo * 60 }] }) })}.sig`;

type Call = { m: string; p: string; q: string; auth: string; body: unknown };
const calls: Call[] = [];
const KNOWN = new Map<string, { id: string; email: string }>();
let currentPassword = 'Old-pass-123!'; let changeStatus = 200;
const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const tok = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const text = req.method === 'GET' ? '' : await req.text();
  const body = text ? JSON.parse(text) : null;
  calls.push({ m: req.method, p: url.pathname, q: url.search, auth: tok, body });
  if (url.pathname === '/auth/v1/user' && req.method === 'GET') { const u = KNOWN.get(tok); return u ? json(200, { ...u, aud: 'authenticated', role: 'authenticated' }) : json(401, { code: 'bad_jwt', message: 'invalid JWT' }); }
  if (url.pathname === '/auth/v1/token') return (body as { password?: string }).password === currentPassword ? json(200, { access_token: 'x', refresh_token: 'y', expires_in: 3600, token_type: 'bearer', user: { id: 'u', email: 'a@example.test' } }) : json(400, { error: 'invalid_grant', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
  if (url.pathname === '/auth/v1/user' && req.method === 'PUT') return changeStatus === 200 ? json(200, { id: 'u' }) : json(changeStatus, { error_code: 'unexpected_failure', msg: 'boom' });
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { calls.length = 0; currentPassword = 'Old-pass-123!'; changeStatus = 200; assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); });

const { POST } = await import('../app/api/account/password/route.ts');
let n = 0;
function person(minutesAgo: number | null) { const uid = `user-${++n}`; const tok = token(uid, minutesAgo); KNOWN.set(tok, { id: uid, email: `p${n}@example.test` }); return tok; }
const post = (tok: string | null, body: unknown) => POST(new NextRequest('http://app.invalid/api/account/password', { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }));
const changes = () => calls.filter((c) => c.m === 'PUT');
const logouts = () => calls.filter((c) => c.p === '/auth/v1/logout');
const NEW = 'New-pass-456!';

test('P1. no token or an unknown token: 401, nothing is written', async () => {
  assert.equal((await post(null, { newPassword: NEW })).status, 401);
  assert.equal((await post(token('stranger', 1), { newPassword: NEW, currentPassword: currentPassword })).status, 401);
  assert.equal(changes().length, 0); assert.equal(logouts().length, 0);
});

test('P2. a weak new password is refused before the current one is checked', async () => {
  const r = await post(person(1), { newPassword: 'abc', currentPassword });
  assert.equal(r.status, 400); assert.equal(((await r.json()) as { error: string }).error, 'weak_password');
  assert.equal(calls.filter((c) => c.p === '/auth/v1/token').length, 0, 'the current password was checked for a refused new one'); assert.equal(changes().length, 0);
});

test('P3. a wrong current password changes nothing and ends no session', async () => {
  const r = await post(person(1), { newPassword: NEW, currentPassword: 'not-it-123A!' });
  assert.equal(((await r.json()) as { error: string }).error, 'wrong_current_password'); assert.ok(r.status >= 400 && r.status < 500, `status ${r.status}`);
  assert.equal(changes().length, 0, 'the password was changed on a wrong current password'); assert.equal(logouts().length, 0);
});

test('P4. the right current password: Auth changes it with the person\'s own token, then every OTHER session ends', async () => {
  const tok = person(60);   // not a recent sign-in: the current password is what proves the person
  const r = await post(tok, { newPassword: NEW, currentPassword });
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { saved: true });
  /* RE-ANCHORED for #3583: the change is sent first with the session the current-password check opened (the stand-in's token is 'x'), which counts as a fresh sign-in for Auth's own rules; the visitor's own token is the second try (K2, pay3583K2Password.test.mts). The logout that follows is unchanged: scope=others, as the visitor. */
  assert.equal(changes().length, 1); assert.equal(changes()[0].auth, 'x', 'the change was not made with the session the password check opened'); assert.notEqual(changes()[0].auth, tok); assert.deepEqual(changes()[0].body, { password: NEW });
  assert.equal(logouts().length, 1); assert.ok(logouts()[0].q.includes('scope=others'), `the logout scope is ${logouts()[0].q}`); assert.equal(logouts()[0].auth, tok);
});

test('P5. no current password needs a sign-in within 10 minutes', async () => {
  for (const [label, minutes] of [['11 minutes ago', 11], ['an hour ago', 60]] as const) {
    calls.length = 0;
    const r = await post(person(minutes), { newPassword: NEW });
    assert.equal(r.status, 403, label); assert.equal(((await r.json()) as { error: string }).error, 'recent_signin_required', label);
    assert.equal(changes().length, 0, `${label}: the password was changed without a recent sign-in`); assert.equal(logouts().length, 0, label);
  }
  calls.length = 0;
  const ok = await post(person(2), { newPassword: NEW });
  assert.equal(ok.status, 200); assert.equal(changes().length, 1);
});

test('P6. a change Auth refuses is not reported as saved and ends no session', async () => {
  changeStatus = 500;
  const r = await post(person(1), { newPassword: NEW, currentPassword });
  assert.ok(r.status >= 500, `status ${r.status}`); assert.equal(((await r.json()) as { saved?: boolean }).saved, undefined);
  /* RE-ANCHORED for #3583: only the session the password check opened is ended (scope=local, with ITS token), never the visitor's and never the others: the password did not change, and the visitor stays signed in. */
  assert.equal(logouts().length, 1, 'the checking session was not ended after a refused change'); assert.ok(logouts()[0].q.includes('scope=local'), `the logout scope is ${logouts()[0].q}`); assert.equal(logouts()[0].auth, 'x', 'the logout was not made with the checking session'); assert.ok(!calls.some((c) => c.p === '/auth/v1/logout' && c.q.includes('scope=others')), 'the other sessions were ended although the password did not change');
});

test('P7. the sixth try in ten minutes is refused before anything is changed', async () => {
  const tok = person(1);
  for (let i = 0; i < 5; i++) assert.equal((await post(tok, { newPassword: NEW, currentPassword: 'wrong-123A!' })).status < 429, true, `try ${i + 1}`);
  calls.length = 0;
  const r = await post(tok, { newPassword: NEW, currentPassword });
  assert.equal(r.status, 429); assert.equal(changes().length, 0); assert.equal(calls.filter((c) => c.p === '/auth/v1/token').length, 0, 'the sixth try still checked a password');
});
