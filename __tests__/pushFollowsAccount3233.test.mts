/* QA: PR #3233 (alerts hunt, push): the browser's push subscription follows the signed-in account. P1-P4 run the REAL releasePushOnThisBrowser with a stand-in browser; P5 the REAL DELETE /api/push/subscribe with Auth and the database stood in;
 * P6-P8 pin the alert job's expired codes, the Settings turn-off order and the claim effect in the source. WHAT THIS CANNOT PROVE: real push services, a real service worker, or the pages in a browser (a browser cell with a push-capable profile).*/
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const g = globalThis as unknown as Record<string, unknown>;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* ---- the stand-in world: one fetch, one browser ---- */
const w = { calls: [] as { method: string; url: string; auth: string; body: string }[], user: { id: '00000000-0000-4000-8000-000000000333', email: 'u@example.test' } as { id: string; email: string } | null, deleteFails: false, order: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost').toString(), init);
  const url = new URL(req.url); const body = req.method === 'GET' ? '' : await req.text();
  w.calls.push({ method: req.method, url: req.url, auth: req.headers.get('authorization') ?? '', body }); w.order.push(`fetch ${req.method}`);
  if (url.host === 'localhost') return json(200, { ok: true });
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.endsWith('push_subscriptions') && req.method === 'DELETE') return w.deleteFails ? json(500, { message: 'db down' }) : new Response(null, { status: 204 });
  return new Response(null, { status: 204 });
}) as typeof fetch;
const keep = { navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), window: Object.getOwnPropertyDescriptor(globalThis, 'window') };
after(() => { globalThis.fetch = realFetch; for (const [k, d] of Object.entries(keep)) { if (d) Object.defineProperty(globalThis, k, d); else delete g[k]; } });
beforeEach(() => { w.calls = []; w.order = []; w.deleteFails = false; w.user = { id: '00000000-0000-4000-8000-000000000333', email: 'u@example.test' }; });

type Sub = { endpoint: string; unsubscribe: () => Promise<boolean> };
function browser(opts: { sw?: boolean; push?: boolean; sub?: Sub | null; getReg?: () => Promise<unknown> } = {}) {
  const { sw = true, push = true } = opts;
  const sub = 'sub' in opts ? opts.sub : { endpoint: 'https://push.example.test/e1', unsubscribe: async () => { w.order.push('unsubscribe'); return true; } };
  Object.defineProperty(globalThis, 'navigator', { value: sw ? { serviceWorker: { getRegistration: opts.getReg ?? (async () => ({ pushManager: { getSubscription: async () => sub } })) } } : {}, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: push ? { PushManager: function PushManager() {} } : {}, configurable: true, writable: true });
}
const { releasePushOnThisBrowser } = await import('../lib/pushRelease.ts');

test('P1. with a subscription: the account\'s row is deleted FIRST with the person\'s own token and this endpoint, then the browser unsubscribes', async () => {
  browser(); await releasePushOnThisBrowser(async () => 'the-token');
  assert.deepEqual(w.order, ['fetch DELETE', 'unsubscribe']);
  const d = w.calls[0]; assert.equal(d.method, 'DELETE'); assert.ok(d.url.endsWith('/api/push/subscribe')); assert.equal(d.auth, 'Bearer the-token'); assert.deepEqual(JSON.parse(d.body), { endpoint: 'https://push.example.test/e1' });
});
test('P2. nothing to release is nothing done: no subscription, no service worker or no push support make no request and no unsubscribe', async () => {
  browser({ sub: null }); await releasePushOnThisBrowser(async () => 'tok'); assert.equal(w.calls.length, 0);
  browser({ sw: false }); await releasePushOnThisBrowser(async () => 'tok'); assert.equal(w.calls.length, 0);
  browser({ push: false }); await releasePushOnThisBrowser(async () => 'tok'); assert.equal(w.calls.length, 0); assert.ok(!w.order.includes('unsubscribe'));
});
test('P3. it never blocks or fails the sign-out: a token read that hangs returns within the timeout; a failing request, a refusing unsubscribe, a throwing service worker and a missing token are all swallowed', async () => {
  browser(); const t0 = Date.now(); await releasePushOnThisBrowser(() => new Promise<string | null>(() => {}), 80); assert.ok(Date.now() - t0 < 1000, 'the sign-out waited on a hanging token read'); assert.ok(Date.now() - t0 >= 60, 'it returned before the timeout, skipping the work');
  w.order = []; browser({ sub: { endpoint: 'e', unsubscribe: async () => { w.order.push('unsubscribe'); throw new Error('refused'); } } });
  await assert.doesNotReject(releasePushOnThisBrowser(async () => 'tok')); assert.ok(w.order.includes('unsubscribe'), 'a refused delete or unsubscribe stopped the release');
  w.order = []; browser(); await assert.doesNotReject(releasePushOnThisBrowser(async () => null)); assert.deepEqual(w.order, ['unsubscribe'], 'no token: no request, but the browser is still unsubscribed');
  browser({ getReg: async () => { throw new Error('sw gone'); } }); await assert.doesNotReject(releasePushOnThisBrowser(async () => 'tok'));
});
test('P4. the default wait is three seconds', () => { assert.ok(read('lib/pushRelease.ts').includes('timeoutMs: number = 3000'), 'the bound changed'); });

const { DELETE } = await import('../app/api/push/subscribe/route.ts');
const del = async (body: unknown, token: string | null = 'tok') => { const res = await DELETE(new Request('http://localhost/api/push/subscribe', { method: 'DELETE', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }) as never); return { status: res.status, body: (await res.json()) as Record<string, unknown> }; };
test('P5. DELETE /api/push/subscribe: ok only when the delete worked; a failing delete is an error, never ok; no token is 401 and no endpoint is 400', async () => {
  assert.deepEqual(await del({ endpoint: 'https://push.example.test/e1' }), { status: 200, body: { ok: true } });
  const dels = w.calls.filter((c) => c.method === 'DELETE' && c.url.includes('push_subscriptions')); assert.equal(dels.length, 1); assert.ok(decodeURIComponent(dels[0].url).includes(`user_id=eq.${w.user!.id}`), 'the delete is not limited to the caller\'s own rows');
  w.deleteFails = true; const bad = await del({ endpoint: 'https://push.example.test/e1' }); assert.ok(bad.status >= 500, `status ${bad.status}`); assert.notEqual(bad.body.ok, true);
  assert.equal((await del({ endpoint: 'x' }, null)).status, 401); w.deleteFails = false; assert.equal((await del({})).status, 400);
});

test('P6. the alert job removes a stored subscription on 404 and 410 and on no other code', () => {
  const s = read('app/api/telegram/alert/route.ts'); const at = s.indexOf('const code = (err as { statusCode?: number }).statusCode;');
  assert.ok(at > 0, 'CONTROL: the expired-code line was not found');
  const line = s.slice(at, s.indexOf('\n', s.indexOf('expired.push', at)));
  assert.ok(line.includes('if (code === 404 || code === 410) expired.push(sub.endpoint);'), 'the expired rule changed');
  const expired = (code: unknown) => code === 404 || code === 410; for (const c of [404, 410]) assert.equal(expired(c), true); for (const c of [400, 401, 403, 429, 500, 502, 503, undefined, '410']) assert.equal(expired(c), false, String(c));
});
test('P7. Settings turn-off: the server\'s answer and the browser\'s unsubscribe() are both read, and a refusal throws BEFORE the toggle is set off', () => {
  const s = read('app/(main)/settings/page.tsx'); const a = s.indexOf("const del = await fetch('/api/push/subscribe'"); assert.ok(a > 0, 'CONTROL: the turn-off fetch was not found');
  const i1 = s.indexOf('if (!del.ok) throw new Error(', a); const i2 = s.indexOf("if (!(await sub.unsubscribe())) throw new Error(", a); const off = s.indexOf('setPushEnabled(false)', a);
  assert.ok(i1 > a && i2 > i1 && off > i2, 'the toggle is set off before both answers are read');
});
test('P8. the claim effect posts the browser\'s existing subscription once per account, only when entitled and the permission is granted', () => {
  const s = read('app/(main)/settings/page.tsx'); const a = s.indexOf('const pushClaimedFor = useRef<string | null>(null);'); assert.ok(a > 0, 'CONTROL: the claim effect was not found');
  const e = s.slice(a, s.indexOf('// eslint-disable-line react-hooks/exhaustive-deps', a));
  assert.ok(e.includes("if (!user || authEntitlement !== 'entitled' || pushClaimedFor.current === user.id) return;"), 'the entitled / once-per-account guard changed');
  assert.ok(e.includes("Notification.permission !== 'granted') return;"), 'the permission guard is gone');
  assert.ok(e.indexOf('pushClaimedFor.current = user.id;') < e.indexOf("fetch('/api/push/subscribe'") && e.includes("method: 'POST'") && e.includes('sub.toJSON()'), 'the account is not marked before the single POST of the subscription');
  assert.equal(e.split("fetch('/api/push/subscribe'").length - 1, 1, 'more than one request per claim');
  assert.ok(e.includes('if (res.ok) setPushEnabled(true);'), 'the toggle turns on without the server accepting it');
  assert.ok(e.includes('[user?.id, authEntitlement]') || s.slice(a, a + 2500).includes('[user?.id, authEntitlement]'), 'the effect depends on more than the account and the entitlement');
});
