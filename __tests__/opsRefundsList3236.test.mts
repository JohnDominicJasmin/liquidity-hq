/* QA: PR #3236 (money and access hunt): GET /api/ops/whop/refunds lists the stored refund and dispute events whose payment was applied to an account that is STILL on Pro, newest first, and changes nothing. O1-O5 run the REAL route (admin sign-in, events and subscriptions stood in);
 * O6 the REAL paymentIdOfRefundEvent; O7 the card and the labels. WHAT THIS CANNOT PROVE: real Whop refund and dispute body shapes (the route reads three places defensively), the card in a browser, or the real database filters. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
delete process.env.ADMIN_EMAILS; delete process.env.OPS_SECOND_FACTOR_OFF;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type Ev = { event: string; resource_id: string | null; received_at: string; body: unknown };
const A = '00000000-0000-4000-8000-0000000000a1', B = '00000000-0000-4000-8000-0000000000b2';
const w = { admin: true as boolean, user: { id: 'ffffffff-0000-4000-8000-000000000001', email: 'ops@example.test' } as { id: string; email: string } | null, refundEvents: [] as Ev[], markers: [] as { resource_id: string; body: unknown }[], subs: {} as Record<string, Record<string, unknown>>, calls: [] as { method: string; path: string; query: string }[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  w.calls.push({ method: req.method, path: url.pathname, query: decodeURIComponent(url.search) });
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object'); const q = url.searchParams;
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.endsWith('admin_users')) { const row = w.admin ? { role: 'staff', active: true } : null; return single ? (row ? json(200, row) : json(406, {})) : json(200, row ? [row] : []); }
  if (url.pathname.endsWith('whop_webhook_events') && req.method === 'GET') {
    if (q.get('or')) return json(200, w.refundEvents);
    if (q.get('event') === 'eq.lhq.applied') { const ids = (/^in\.\((.*)\)$/.exec(q.get('resource_id') ?? '')?.[1] ?? '').split(',').map((x) => x.replace(/^"|"$/g, '')); return json(200, w.markers.filter((m) => ids.includes(m.resource_id))); }
  }
  if (url.pathname.endsWith('user_subscriptions') && req.method === 'GET') { const ids = (/^in\.\((.*)\)$/.exec(q.get('user_id') ?? '')?.[1] ?? '').split(',').map((x) => x.replace(/^"|"$/g, '')); return json(200, ids.filter((i) => w.subs[i]).map((i) => ({ user_id: i, ...w.subs[i] }))); }
  throw new Error(`stand-in does not know ${req.method} ${url.pathname}${url.search}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const { GET } = await import('../app/api/ops/whop/refunds/route.ts');
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (aal: string | null) => `${b64({ alg: 'none' })}.${b64(aal ? { aal } : {})}.sig`;
const get = async (t: string | null = token('aal2')) => { const res = await GET(new Request('http://localhost/api/ops/whop/refunds', { headers: t ? { Authorization: `Bearer ${t}` } : {} }) as never); return { status: res.status, body: (await res.json()) as { items: { kind: string; paymentId: string; accountId: string; periodEnd: string | null }[]; unmatched: number; scanned: number; error?: string; code?: string } }; };
const PRO = (end: string) => ({ role: 'pro', trial_ends_at: null, current_period_end: end, billing_provider: 'whop' });
const FUTURE = new Date(Date.now() + 20 * 86400_000).toISOString(), PAST = new Date(Date.now() - 20 * 86400_000).toISOString();
const ev = (event: string, body: unknown, at = new Date().toISOString()): Ev => ({ event, resource_id: null, received_at: at, body });
beforeEach(() => { w.admin = true; w.user = { id: 'ffffffff-0000-4000-8000-000000000001', email: 'ops@example.test' }; w.refundEvents = []; w.markers = []; w.subs = {}; w.calls = []; });

test('O1. a refund or dispute whose payment was applied to an account still on Pro is ONE item with that account id, the kind and the date Pro runs to', async () => {
  w.refundEvents = [ev('refund.created', { data: { payment: { id: 'pay_1' } } }), ev('dispute.created', { data: { payment_id: 'pay_2' } })];
  w.markers = [{ resource_id: 'pay_1', body: { account_id: A } }, { resource_id: 'pay_2', body: { account_id: B } }]; w.subs = { [A]: PRO(FUTURE), [B]: PRO(FUTURE) };
  const r = await get(); assert.equal(r.status, 200); assert.equal(r.body.items.length, 2); assert.equal(r.body.unmatched, 0);
  const one = r.body.items.find((i) => i.paymentId === 'pay_1')!; assert.deepEqual([one.kind, one.accountId, one.periodEnd], ['refund', A, FUTURE]); assert.equal(r.body.items.find((i) => i.paymentId === 'pay_2')!.kind, 'dispute');
});
test('O2. an account that is no longer on Pro yields no item and is not counted as unmatched (nothing to do); a lapsed period and a missing row count the same', async () => {
  w.refundEvents = [ev('refund.created', { data: { payment: { id: 'pay_1' } } }), ev('refund.created', { data: { payment: { id: 'pay_2' } } })];
  w.markers = [{ resource_id: 'pay_1', body: { account_id: A } }, { resource_id: 'pay_2', body: { account_id: B } }]; w.subs = { [A]: PRO(PAST) };
  const r = await get(); assert.deepEqual(r.body.items, []); assert.equal(r.body.unmatched, 0);
  w.subs = { [A]: { role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null } }; assert.deepEqual((await get()).body.items, []);
});
test('O3. an event with no payment id, a non-payment id, or no applied marker is counted as unmatched, never hidden and never listed', async () => {
  w.refundEvents = [ev('refund.created', { data: {} }), ev('refund.created', { data: { id: 'ord_9' } }), ev('dispute.created', 'not an object'), ev('refund.created', { data: { payment: { id: 'pay_orphan' } } })];
  const r = await get(); assert.deepEqual(r.body.items, []); assert.equal(r.body.unmatched, 4); assert.equal(r.body.scanned, 4);
});
test('O4. two events of one kind for one payment are one line; a refund and a dispute for the same payment are two', async () => {
  w.refundEvents = [ev('refund.created', { data: { payment: { id: 'pay_1' } } }), ev('refund.updated', { data: { payment: { id: 'pay_1' } } }), ev('dispute.created', { data: { payment: { id: 'pay_1' } } })];
  w.markers = [{ resource_id: 'pay_1', body: { account_id: A } }]; w.subs = { [A]: PRO(FUTURE) };
  const r = await get(); assert.deepEqual(r.body.items.map((i) => i.kind).sort(), ['dispute', 'refund']);
});
test('O5. the route reads only: no request that is not a GET, and no write call anywhere in its file or the helper', async () => {
  w.refundEvents = [ev('refund.created', { data: { payment: { id: 'pay_1' } } })]; w.markers = [{ resource_id: 'pay_1', body: { account_id: A } }]; w.subs = { [A]: PRO(FUTURE) }; await get();
  assert.deepEqual(w.calls.filter((c) => c.method !== 'GET'), [], 'the route sent a write');
  for (const f of ['app/api/ops/whop/refunds/route.ts', 'lib/whopRefunds.ts']) { const s = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); assert.ok(!/\.(insert|update|delete|upsert|rpc)\(/.test(s), `${f} has a write or rpc call`); }
  assert.ok(read('app/api/ops/whop/refunds/route.ts').includes('export const GET = withAdmin('), 'the route is not wrapped in withAdmin'); assert.ok(!/export (const|async function) (POST|PUT|PATCH|DELETE)/.test(read('app/api/ops/whop/refunds/route.ts')), 'the route exports a write method');
});
test('O6. the admin gate: no token 401, a non-admin 403, an admin without a second factor 403 MFA_REQUIRED; none of them reads an event', async () => {
  assert.equal((await get(null)).status, 401); w.admin = false; assert.equal((await get()).status, 403); w.admin = true; const mfa = await get(token(null)); assert.equal(mfa.status, 403); assert.equal(mfa.body.code, 'MFA_REQUIRED');
  assert.ok(!w.calls.some((c) => c.path.endsWith('whop_webhook_events')), 'an event was read before the gate');
});

import { paymentIdOfRefundEvent } from '../lib/whopRefunds.ts';
test('O7. paymentIdOfRefundEvent reads data.payment.id, data.payment_id and a data.id that starts pay_, in that order, and gives null for everything else', () => {
  assert.equal(paymentIdOfRefundEvent({ data: { payment: { id: 'pay_a' }, payment_id: 'pay_b', id: 'pay_c' } }), 'pay_a');
  assert.equal(paymentIdOfRefundEvent({ data: { payment_id: 'pay_b', id: 'pay_c' } }), 'pay_b'); assert.equal(paymentIdOfRefundEvent({ data: { id: 'pay_c' } }), 'pay_c'); assert.equal(paymentIdOfRefundEvent({ data: { payment: { id: '  pay_t  ' } } }), 'pay_t');
  for (const bad of [{ data: { id: 'ord_1' } }, { data: { id: 'refund_1' } }, { data: {} }, { data: null }, {}, null, undefined, 'x', 7, [], { data: [] }, { data: { payment: 'pay_x' } }, { data: { payment_id: '' } }, { data: { payment_id: 5 } }]) assert.equal(paymentIdOfRefundEvent(bad as never), null, JSON.stringify(bad));
});
test('O8. the card is on /ops, the eight labels are in the ops defaults and registered, and no held migration is expected for them', () => {
  assert.ok(read('app/(main)/ops/page.tsx').includes('<RefundsCard />'), 'the card is not on /ops'); assert.ok(read('app/(main)/ops/_cards.tsx').includes('export function RefundsCard'));
  const d = JSON.parse(read('lib/labelDefaults.ops.en.json')) as Record<string, string>; const keys = Object.keys(d).filter((k) => k.startsWith('OPS_REFUNDS_')); assert.equal(keys.length, 8, keys.join(','));
  const reg = read('lib/labelKeys.ts'); for (const k of keys) assert.ok(reg.includes(`'${k}'`), `${k} is not registered`);
  assert.ok(d.OPS_REFUNDS_ROW.includes('{kind}') && d.OPS_REFUNDS_ROW.includes('{when}') && d.OPS_REFUNDS_ROW.includes('{until}'), 'the row label lost a placeholder');
  /* 1 Jan 2027: the pattern was /^2026121[2-9]/, which read 12 to 19 December only (blind to the 20th on and to every 2027 file); it is a plain name comparison now, with a control that some file is read. */
  assert.ok(readdirSync(new URL('../supabase/migrations/', import.meta.url)).some((f) => f >= '20270101'), 'CONTROL: no 2027 migration file is read');
  for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url))) if (f >= '20261212' && f.endsWith('.sql')) assert.ok(!read('supabase/migrations/' + f).includes('OPS_REFUNDS_'), `${f} carries the ops labels: they are meant to ship as defaults only`);
});
