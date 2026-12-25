/* #3583 K2 (PM's review): AN ACCOUNT WITH A VERIFIED AUTHENTICATOR CAN STILL CHANGE ITS PASSWORD. The REAL route (POST /api/account/password) runs against a stand-in Supabase Auth; no credentials, no account. The change is first sent with the session the current-password check opened (aal1); Auth refuses that with insufficient_aal when a verified factor exists.
 *   K2a  the first try is refused with insufficient_aal: the route tries once more with the visitor's own token and the password is saved (the visitor's token made the change)
 *   K2b  both are refused with insufficient_aal: the answer is the sign-in-again one (403 recent_signin_required), not Unauthorized
 *   K2c  CONTROL: an account with no authenticator is changed with the checking session in one try, unchanged */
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
let currentPassword = 'Old-pass-123!'; let changeStatus = 200; let aal: 'none' | 'fresh-refused' | 'all-refused' = 'none'; let visitorTok = '';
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
  if (url.pathname === '/auth/v1/user' && req.method === 'PUT') { if (aal === 'all-refused' || (aal === 'fresh-refused' && tok !== visitorTok)) return json(403, { error_code: 'insufficient_aal', msg: 'AAL2 session is required to update password with MFA enabled' }); return changeStatus === 200 ? json(200, { id: 'u' }) : json(changeStatus, { error_code: 'unexpected_failure', msg: 'boom' }); }
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { calls.length = 0; currentPassword = 'Old-pass-123!'; changeStatus = 200; aal = 'none'; visitorTok = ''; assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); });

const { POST } = await import('../app/api/account/password/route.ts');
let n = 0;
function person(minutesAgo: number | null) { const uid = `user-${++n}`; const tok = token(uid, minutesAgo); KNOWN.set(tok, { id: uid, email: `p${n}@example.test` }); return tok; }
const post = (tok: string | null, body: unknown) => POST(new NextRequest('http://app.invalid/api/account/password', { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }));
const changes = () => calls.filter((c) => c.m === 'PUT');
const logouts = () => calls.filter((c) => c.p === '/auth/v1/logout');
const NEW = 'New-pass-456!';


test('K2a. the checking session is refused with insufficient_aal: the visitor\'s own token is tried and the password is saved', async () => {
  const tok = person(60); visitorTok = tok; aal = 'fresh-refused';
  const r = await post(tok, { newPassword: NEW, currentPassword });
  console.log(`[K2] status ${r.status}; changes sent with: ${changes().map((c) => (c.auth === tok ? 'the visitor token' : 'the checking session')).join(', ')}`);
  assert.equal(r.status, 200, 'the password change was not saved for an account with an authenticator'); assert.deepEqual(await r.json(), { saved: true });
  assert.ok(changes().length >= 2 && changes()[changes().length - 1].auth === tok, 'the second try must be made with the visitor\'s own token');
});
test('K2b. both are refused with insufficient_aal: the answer is the sign-in-again one, not Unauthorized', async () => {
  const tok = person(60); visitorTok = tok; aal = 'all-refused';
  const r = await post(tok, { newPassword: NEW, currentPassword }); const b = (await r.json()) as { error: string };
  console.log(`[K2] both refused: ${r.status} ${b.error}`);
  assert.equal(r.status, 403, 'a refusal for assurance level must ask the person to sign in again (403)'); assert.equal(b.error, 'recent_signin_required');
});
test('K2c. CONTROL: an account with no authenticator is changed with the checking session in one try', async () => {
  const tok = person(60); aal = 'none';
  const r = await post(tok, { newPassword: NEW, currentPassword }); assert.equal(r.status, 200); assert.equal(changes().length, 1, 'more than one try was needed');
});
