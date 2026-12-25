import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* #3583 K1 (PM's review): A REFUSAL FROM WHOP MUST NOT BE RECORDED AS "CANCELLED". The REAL cancel route (POST /api/subscription/cancel) and the REAL stopSupersededMemberships run against a stand-in database and a stand-in Whop (nothing real is called, nothing is stored).
 * THE RULE (PM): when Whop answers a cancel with a refusal that only says the change was not taken (`ended`: 400, 404, 409, 422), the route asks Whop for that membership. It records the membership as stopped ONLY when Whop says it cannot be charged any more
 * (the membership is gone: 404; its status is outside trialing / active / past_due / scheduled / unresolved; or its cancel_at_period_end is already true). Anything else, an unreadable answer included: nothing recorded, the failure reported, and the request does not answer success.
 *   K1a  422 with the membership still active: an error, no stored cancel      K1b  the same with 404 (gone): recorded as stopped      K1c  422 and Whop says the status is canceled: recorded      K1d  422 and Whop says cancel_at_period_end is already true: recorded
 *   K1e  two memberships, one accepted and one 422-but-active: the request does not answer success; only the accepted one is recorded      K1f  422 and Whop's own answer unreadable (500): nothing recorded, not success
 *   K1g  stopSupersededMemberships: an older membership Whop refuses with 422 while it is still active is REPORTED and not recorded; one that is gone (404) is not reported
 * WHAT THIS CANNOT PROVE: Whop's real answers (the stand-in plays the shapes the PM's comment names). */
process.env.NEXT_PUBLIC_APP_ENV = 'dev'; process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.WHOP_API_KEY = 'whop_stand_in_key'; process.env.NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY = 'https://sandbox.whop.com/checkout/plan_standin'; delete process.env.ADMIN_EMAILS;
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) { if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true }; return next(specifier, context); }`));
const sentry = () => ((globalThis as unknown as { __qaSentry?: unknown[][] }).__qaSentry ??= []);

type Row = Record<string, unknown>;
const w = { user: null as Row | null, sub: null as Row | null, links: [] as Array<{ resource_id: string; body: Row }>,
  cancelStatus: {} as Record<string, number>, membership: {} as Record<string, { status: number; body?: unknown }>, calls: [] as Array<{ method: string; host: string; path: string; body: string }> };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url); const body = req.method === 'GET' ? '' : await req.text();
  w.calls.push({ method: req.method, host: url.host, path: url.pathname, body });
  if (url.host.endsWith('whop.com')) {
    const id = /\/memberships\/([^/]+)/.exec(url.pathname)?.[1] ?? '';
    if (req.method === 'GET' && /\/memberships\/[^/]+$/.test(url.pathname)) { const m = w.membership[id]; return m ? json(m.status, m.body ?? {}) : json(404, { message: 'not found' }); }
    if (req.method === 'GET' && url.pathname.endsWith('/members')) return json(200, { data: [] });
    if (req.method === 'GET') return json(200, { data: [] });
    const status = w.cancelStatus[id] ?? 200; const asked = (JSON.parse(body) as { cancel_at_period_end: boolean }).cancel_at_period_end;
    return status === 200 ? json(200, { cancel_at_period_end: asked }) : json(status, { message: 'not taken' });
  }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, row == null ? [] : [row]));
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.endsWith('admin_users')) return one(null);
  if (url.pathname.endsWith('whop_webhook_events')) {
    if (req.method === 'GET' && url.searchParams.has('payload_hash')) return one({ body: { cancel_at_period_end: false } });
    if (req.method === 'GET') return json(200, w.links);
    return new Response(null, { status: 204 });
  }
  if (url.pathname.endsWith('user_subscriptions') && req.method === 'GET') return one(w.sub);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;

const { POST: CANCEL } = await import('../app/api/subscription/cancel/route.ts');
const { stopSupersededMemberships } = await import('../lib/whopGrant.ts');
const { getSupabaseAdmin } = await import('../lib/supabase-admin.ts');
let n = 0;
const PRO = { role: 'pro', trial_ends_at: null, current_period_end: '2099-01-01T00:00:00.000Z', billing_provider: 'whop' };
const link = (id: string) => ({ resource_id: id, body: { account_id: w.user!.id, cancel_at_period_end: false } });
beforeEach(() => {
  assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); n += 1; sentry().length = 0;
  w.user = { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `u${n}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z', last_sign_in_at: new Date().toISOString() };
  Object.assign(w, { sub: { ...PRO }, links: [link('mem_NEW')], cancelStatus: {}, membership: {}, calls: [] });
});
const cancel = async () => { const r = await CANCEL(new Request('http://localhost/x', { method: 'POST', headers: { Authorization: 'Bearer tok' }, body: '{}' }) as never); return { status: r.status, body: (await r.json()) as Record<string, unknown> }; };
/** writes that record a membership as stopped */
const recorded = () => w.calls.filter((c) => c.host === 'stand-in.invalid' && c.method !== 'GET' && c.path.endsWith('whop_webhook_events') && /"cancel_at_period_end":true/.test(c.body));
const reports = () => sentry().map((a) => String((a[0] as Error)?.message ?? a[0]));
const ACTIVE = { status: 200, body: { status: 'active', cancel_at_period_end: false } };

test('K1a. Whop refuses the cancel with 422 while the membership is still active: an error, nothing recorded, Cancel is still possible', async () => {
  w.cancelStatus.mem_NEW = 422; w.membership.mem_NEW = ACTIVE;
  const r = await cancel();
  console.log(`[K1] 422 + still active: answered ${r.status} ${JSON.stringify(r.body)}; stopped-state writes ${recorded().length}`);
  assert.notEqual(r.status, 200, 'the route answered success although Whop did not take the cancel and the membership still bills');
  assert.equal(recorded().length, 0, 'the membership was recorded as stopped although Whop still bills it');
});
test('K1b. Whop answers the cancel with 404 and the membership is gone: recorded as stopped', async () => {
  w.cancelStatus.mem_NEW = 404;                       // and GET /memberships/mem_NEW is 404 too (nothing set)
  await cancel();
  assert.equal(recorded().length, 1, 'a membership Whop no longer has was not recorded as stopped');
});
test('K1c. 422 and Whop says the membership status is canceled (it cannot be charged any more): recorded as stopped', async () => {
  w.cancelStatus.mem_NEW = 422; w.membership.mem_NEW = { status: 200, body: { status: 'canceled', cancel_at_period_end: false } };
  await cancel();
  assert.equal(recorded().length, 1, 'a membership outside the billing statuses was not recorded as stopped');
});
test('K1d. 422 and Whop says cancel_at_period_end is already true: recorded as stopped', async () => {
  w.cancelStatus.mem_NEW = 422; w.membership.mem_NEW = { status: 200, body: { status: 'active', cancel_at_period_end: true } };
  await cancel();
  assert.equal(recorded().length, 1, 'a membership already set to stop at period end was not recorded as stopped');
});
test('K1e. two memberships, one accepted and one refused with 422 while still active: the request does not answer success; only the accepted one is recorded', async () => {
  w.links = [link('mem_NEW'), link('mem_OLD')]; w.cancelStatus.mem_OLD = 422; w.membership.mem_OLD = ACTIVE;
  const r = await cancel();
  console.log(`[K1] one accepted, one 422-but-active: answered ${r.status}; stopped-state writes ${recorded().map((c) => c.body.slice(0, 60)).length}`);
  assert.notEqual(r.status, 200, 'success was answered while one membership still bills');
  assert.ok(recorded().every((c) => !/mem_OLD/.test(c.body)), 'the refused membership was recorded as stopped');
});
test('K1f. 422 and Whop\'s own answer for the membership cannot be read: nothing recorded and not success', async () => {
  w.cancelStatus.mem_NEW = 422; w.membership.mem_NEW = { status: 500 };
  const r = await cancel();
  assert.notEqual(r.status, 200, 'success was answered on an unreadable answer'); assert.equal(recorded().length, 0, 'a membership was recorded as stopped on an unreadable answer');
});
test('K1g. stopSupersededMemberships: an older membership Whop refuses with 422 while still active is reported and not recorded; one that is gone is not reported', async () => {
  const acct = String(w.user!.id);
  w.links = [link('mem_PAY'), link('mem_OLD')]; w.cancelStatus.mem_OLD = 422; w.membership.mem_OLD = ACTIVE;
  await stopSupersededMemberships(getSupabaseAdmin() as never, acct, 'mem_PAY', process.env as Record<string, string | undefined>);
  console.log(`[K1] older membership 422 + active: reports ${JSON.stringify(reports().map((x) => x.slice(0, 80)))}; stopped-state writes ${recorded().length}`);
  assert.ok(reports().some((x) => /mem_OLD/.test(x)), 'an older membership that still bills was passed over without a report');
  assert.equal(recorded().length, 0, 'an older membership that still bills was recorded as stopped');
  sentry().length = 0; w.calls = []; delete w.membership.mem_OLD; w.cancelStatus.mem_OLD = 404;        // gone
  await stopSupersededMemberships(getSupabaseAdmin() as never, acct, 'mem_PAY', process.env as Record<string, string | undefined>);
  assert.ok(!reports().some((x) => /mem_OLD/.test(x)), 'a membership Whop no longer has was reported as a failure');
});
