/* QA (1 Jan): an expired link opened by someone already signed in goes where it was going, except the email-change link (#3778, row 311). The REAL effect of the callback page runs (cut out of the source, the way
 * alertsSettingsGroupJ J5 does it) with stand-ins for the session, the router and the address; the REAL change-email route runs in process with Auth stood in.
 *   A1  signed in + an expired link + next=/settings?email=1            -> /settings?link=expired
 *   A2  signed in + an expired link + next=/settings (a link sent before) -> /settings?link=expired
 *   A3  signed in + an expired link + next=/upgrade?plan=annual (a sign-up link opened again) -> /upgrade?plan=annual, no expired line
 *   A4  signed in + an expired link, no next, and a next that is not a path of ours -> /arena
 *   A5  signed in + an expired link + another Settings address (?tab=billing)  -> that address, not the expired line
 *   A6  signed in + an error that is NOT an expired link + next=/settings?email=1 -> /settings?email=1 (no expired line)
 *   A7  not signed in (no session, a read that throws, no client) -> nothing navigates, the page's own failure is called with the raw text
 *   A8  the error in the query string (not only in the hash) goes the same way
 *   B1  the email-change route asks Auth to redirect to <app address>/auth/callback?next=%2Fsettings%3Femail%3D1 (next encoded), and that next is /settings?email=1 once read
 *   B2  the Origin header still never reaches the redirect; a trailing slash on the app address is dropped; with no app address it is the request's own origin
 * MOVED by this row (not updated by the PR head): alertsSettingsGroupJ J5 (it asserts that ANY expired link goes to /settings?...), changeEmailRoute3219 E4 and E4b (they look for next=/settings in the decoded address). A1 to A3 and B1 to B2 stand in
 * for them with the new rule.
 * WHAT IT CANNOT PROVE: that the browser really lands on these addresses, what Settings says when it opens with ?link=expired (screen pins), Auth's real redirect allowlist, the real link in a real mail. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { register } from 'node:module';
import { isExpiredLink } from '../lib/authErrors.ts';
import { safeNextPath } from '../lib/safeNext.ts';
import { appPath } from './_appPath.mts';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
delete process.env.ADMIN_EMAILS;
process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* The effect of the callback page, cut out of the source by its matching braces. */
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let i = src.indexOf('{', m!.index + m![0].length - 1), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
function scopeOf(stubs: Record<string, unknown>) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

const PAGE = read(appPath('app/auth/callback/page.tsx'));
const EFFECT = cut(PAGE, /useEffect\(\(\) => \{/);
const BODY = strip(`function body() {${EFFECT.slice(EFFECT.indexOf('{') + 1, -1)}}`);

const EXPIRED_HASH = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
const OTHER_HASH = '#error=access_denied&error_description=Something+else+went+wrong';
type Visit = { search?: string; hash?: string; session?: 'in' | 'none' | 'throws' | 'no-client' };
async function visit(v: Visit) {
  const nav: string[] = []; const failed: string[] = [];
  const sb = v.session === 'no-client' ? null : { auth: { getSession: async () => { if (v.session === 'throws') throw new Error('stand-in session failure'); return { data: { session: v.session === 'none' ? null : { user: { id: 'acct_a' } } } }; } } };
  const router = { replace: (u: string) => { nav.push(u); }, push: (u: string) => { nav.push(u); } };
  const f = run<() => void>(`${BODY}\nreturn body;`, scopeOf({
    params: new URLSearchParams(v.search ?? ''), window: { location: { hash: v.hash ?? '' } }, getSupabase: () => sb, safeNextPath, isExpiredLink, router, setTimeout: () => 0, fail: (raw: string) => { failed.push(raw); },
  }));
  f();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  return { nav, failed };
}

test('authCallbackExpired3778 A0. CONTROL: the effect was found, and it names the expired address and the email-change address', () => {
  assert.ok(EFFECT.length > 500, `the effect is ${EFFECT.length} characters long: the cut went wrong`);
  assert.ok(EFFECT.includes('/settings?link=expired'), 'the expired address is not in the effect');
  assert.ok(EFFECT.includes('/settings?email=1'), 'the email-change address is not in the effect');
});

test('authCallbackExpired3778 A1. signed in, an expired link, next=/settings?email=1: Settings, with the expired line', async () => {
  const r = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/settings?email=1') });
  assert.deepEqual(r.nav, ['/settings?link=expired']); assert.deepEqual(r.failed, []);
});

test('authCallbackExpired3778 A2. signed in, an expired link, next=/settings (a link sent before the change): Settings, with the expired line', async () => {
  const r = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/settings') });
  assert.deepEqual(r.nav, ['/settings?link=expired']); assert.deepEqual(r.failed, []);
});

test('authCallbackExpired3778 A3. signed in, an expired sign-up link opened again, next=/upgrade?plan=annual: the plan page, no expired line', async () => {
  const r = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/upgrade?plan=annual') });
  assert.deepEqual(r.nav, ['/upgrade?plan=annual'], `went to ${JSON.stringify(r.nav)}`); assert.deepEqual(r.failed, [], 'the page said the link had expired');
  const coin = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/arena?coin=ETH') });
  assert.deepEqual(coin.nav, ['/arena?coin=ETH']);
});

test('authCallbackExpired3778 A4. signed in, an expired link, no next or a next that is not a path of ours: the Arena', async () => {
  assert.deepEqual((await visit({ hash: EXPIRED_HASH })).nav, ['/arena'], 'no next');
  for (const bad of ['//evil.example/x', '/\\evil.example', 'https://evil.example/', '']) {
    assert.deepEqual((await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent(bad) })).nav, ['/arena'], JSON.stringify(bad));
  }
});

test('authCallbackExpired3778 A5. signed in, an expired link, another Settings address: that address, not the expired line', async () => {
  const r = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/settings?tab=billing') });
  assert.deepEqual(r.nav, ['/settings?tab=billing']);
});

test('authCallbackExpired3778 A6. signed in, an error that is not an expired link, next=/settings?email=1: its own next, no expired line', async () => {
  assert.equal(isExpiredLink('Something else went wrong'), false, 'CONTROL: the stand-in error is not an expired link');
  const r = await visit({ hash: OTHER_HASH, search: 'next=' + encodeURIComponent('/settings?email=1') });
  assert.deepEqual(r.nav, ['/settings?email=1']); assert.deepEqual(r.failed, []);
});

test('authCallbackExpired3778 A7. not signed in: nothing navigates and the page\'s own failure gets the raw text', async () => {
  for (const session of ['none', 'throws', 'no-client'] as const) {
    const r = await visit({ hash: EXPIRED_HASH, search: 'next=' + encodeURIComponent('/settings?email=1'), session });
    assert.deepEqual(r.nav, [], `${session}: went to ${JSON.stringify(r.nav)}`);
    assert.deepEqual(r.failed, ['Email link is invalid or has expired'], `${session}: the failure text`);
  }
});

test('authCallbackExpired3778 A8. the error in the query string goes the same way as one in the hash', async () => {
  const q = 'error_description=' + encodeURIComponent('Email link is invalid or has expired');
  assert.deepEqual((await visit({ search: `${q}&next=${encodeURIComponent('/settings?email=1')}` })).nav, ['/settings?link=expired']);
  assert.deepEqual((await visit({ search: `${q}&next=${encodeURIComponent('/upgrade?plan=annual')}` })).nav, ['/upgrade?plan=annual']);
});

/* ───────────── B: the email-change route ───────────── */
type U = { id: string; email: string; last_sign_in_at?: string };
const w = { user: null as U | null, calls: [] as { method: string; url: string }[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  w.calls.push({ method: req.method, url: req.url });
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user' && req.method === 'GET') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname === '/auth/v1/user' && req.method === 'PUT') return json(200, {});
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST } = await import('../app/api/account/email/route.ts');
let n = 0;
beforeEach(() => { n += 1; w.user = { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `me${n}@example.test`, last_sign_in_at: new Date().toISOString() }; w.calls = []; });
const send = async (origin: string) => {
  w.calls = []; n += 1; w.user = { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `me${n}@example.test`, last_sign_in_at: new Date().toISOString() };
  const res = await POST(new Request('http://localhost/api/account/email', { method: 'POST', headers: { Authorization: 'Bearer t', origin }, body: JSON.stringify({ email: 'new.address@example.test' }) }) as never);
  assert.equal(res.status, 200, 'CONTROL: the change was accepted');
  const puts = w.calls.filter((c) => c.method === 'PUT');
  assert.equal(puts.length, 1, 'CONTROL: one request to Auth');
  return new URL(puts[0].url).searchParams.get('redirect_to') ?? '';
};

test('authCallbackExpired3778 B1. the redirect Auth is asked for is <app address>/auth/callback with next encoded, and that next is /settings?email=1', async () => {
  const redirect = await send('https://app.example.test');
  assert.equal(redirect, 'https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1');
  assert.equal(new URL(redirect).searchParams.get('next'), '/settings?email=1');
});

test('authCallbackExpired3778 B2. the Origin header never reaches the redirect; a trailing slash on the app address is dropped; with no app address it is the request origin', async () => {
  assert.equal(await send('https://evil.example'), 'https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1', 'the caller Origin reached the redirect');
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test///';
  assert.equal(await send('https://evil.example'), 'https://app.example.test/auth/callback?next=%2Fsettings%3Femail%3D1', 'a trailing slash was kept');
  delete process.env.NEXT_PUBLIC_APP_URL;
  const own = await send('https://evil.example');
  assert.ok(!own.includes('evil.example'), `with no app address the Origin header was used: ${own}`);
  assert.equal(own, 'http://localhost/auth/callback?next=%2Fsettings%3Femail%3D1');
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
});
