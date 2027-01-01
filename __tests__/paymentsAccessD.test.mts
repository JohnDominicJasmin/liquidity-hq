import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* D (payments and access), in the PM's wording. NO REAL OR TEST PAYMENT, NO ACCOUNT, NO MESSAGE: the database, Auth and Whop are stood in for (an in-memory table set and a recording Whop), the REAL code of lib/whopGrant.ts and the REAL
 * routes run. Written against the stated rules, not against what the code does today; each cell says which rule it checks.
 *   D1a  an account whose renewal stayed unpaid reads Free and is still offered Cancel (GET /api/subscription says canCancel)   D1b  the cancel route stops it for such an account
 *   D1c  deleting the account stops the membership first (and a refusal from Whop deletes nothing)
 *   D2a  a new recurring purchase stops the older renewing membership at its period end   D2b  a purchase that does not renew (no membership of its own) stops nothing
 *   D3   a yearly plan taken through the email claim stops the monthly one                D4a/D4b  after the switch to yearly the panel's state is the yearly one and its end is the old end plus a year (delivery path, claim path)
 * NOT HERE (and why): D5 (the page after checkout) and D6 (sign in again after 10 minutes, back to the action) are browser behaviour; D7 (the AI failure give-back, migration 20261225c) is a database function and needs the database. */
process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.WHOP_API_KEY = 'whop_stand_in_key';
process.env.NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY = 'https://sandbox.whop.com/checkout/plan_standin';
process.env.WHOP_PLAN_ID_MONTHLY = 'plan_QA_MONTHLY'; process.env.WHOP_PLAN_ID_ANNUAL = 'plan_QA_ANNUAL'; process.env.WHOP_PLAN_ID_FORTNIGHTLY = 'plan_QA_FORTNIGHTLY';
delete process.env.WHOP_COMPANY_ID; delete process.env.WHOP_TEST_PLAN_ID; delete process.env.ADMIN_EMAILS;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Row = Record<string, unknown>;
/* ── the stand-in database: only what the code under test reads and writes ─────────────────────────────────────────────── */
const world = { events: new Map<string, Row>(), subs: new Map<string, Row>(), users: new Map<string, Row>(), seq: 0, whop: [] as Array<{ method: string; path: string; body: string }>, calls: [] as Array<{ method: string; host: string; path: string; query: string }> };
const resetWorld = () => { world.events.clear(); world.subs.clear(); world.users.clear(); world.seq = 0; world.whop = []; world.calls = []; };
const nowIso = () => new Date(Date.now() + world.seq++).toISOString();
const pick = (row: Row, path: string): unknown => { const m = /^(\w+)->>(\w+)$/.exec(path); if (!m) return row[path]; const v = (row[m[1]] as Row | null | undefined)?.[m[2]]; return v == null ? v : String(v); };
class Q {
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'; private filters: Array<(r: Row) => boolean> = []; private patch: Row = {}; private row: Row = {};
  private orders: Array<[string, boolean]> = []; private lim = Infinity; private one = false; private returning = false;
  private table: Map<string, Row>; private key: string;
  constructor(table: Map<string, Row>, key: string) { this.table = table; this.key = key; }
  select() { if (this.op === 'delete') this.returning = true; return this; }
  insert(r: Row) { this.op = 'insert'; this.row = r; return this; }
  upsert(r: Row) { this.op = 'upsert'; this.row = r; return this; }
  update(p: Row) { this.op = 'update'; this.patch = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => pick(r, c) === v); return this; }
  gte(c: string, v: string) { this.filters.push((r) => String(pick(r, c) ?? '') >= v); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.one = true; return this; }
  private run(): { data: unknown; error: { code?: string; message: string } | null } {
    const hit = () => [...this.table.values()].filter((r) => this.filters.every((f) => f(r)));
    if (this.op === 'insert') {
      const k = String(this.row[this.key]); if (this.table.has(k)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      this.table.set(k, { received_at: nowIso(), ...this.row }); return { data: null, error: null };
    }
    if (this.op === 'upsert') { const k = String(this.row[this.key]); this.table.set(k, { ...(this.table.get(k) ?? {}), ...this.row }); return { data: null, error: null }; }
    if (this.op === 'update') { for (const r of hit()) this.table.set(String(r[this.key]), { ...r, ...this.patch }); return { data: null, error: null }; }
    if (this.op === 'delete') { const gone = hit(); for (const r of gone) this.table.delete(String(r[this.key])); return { data: this.returning ? gone : null, error: null }; }
    let rows = hit();
    for (const [c, asc] of [...this.orders].reverse()) rows = rows.sort((a, b) => (String(pick(a, c)) < String(pick(b, c)) ? -1 : String(pick(a, c)) > String(pick(b, c)) ? 1 : 0) * (asc ? 1 : -1));
    rows = rows.slice(0, this.lim);
    return { data: this.one ? (rows[0] ?? null) : rows, error: null };
  }
  then<T>(res: (v: ReturnType<Q['run']>) => T) { return Promise.resolve(this.run()).then(res); }
}
const periodEnd = (id: string) => new Date(String(world.subs.get(id)?.current_period_end)).getTime();
const fakeAdmin = {
  from(t: string) { return /whop_webhook_events$/.test(t) ? new Q(world.events, 'payload_hash') : new Q(world.subs, 'user_id'); },
  async rpc(fn: string, a: Row) {
    if (/extend_subscription(_keep_trial)?$/.test(fn)) {   // #3778: the grant asks the keep-trial function first; this stand-in answers both names alike
      const cur = world.subs.get(String(a.p_user_id)); const base = Math.max(Date.now(), cur?.current_period_end ? Date.parse(String(cur.current_period_end)) : 0);
      const end = addPeriod(new Date(base), { months: Number(a.p_months), days: Number(a.p_days) }).toISOString();     // calendar months, like the database function
      world.subs.set(String(a.p_user_id), { ...(cur ?? {}), user_id: a.p_user_id, role: 'pro', current_period_end: end, billing_provider: a.p_provider, plan: a.p_plan });
      return { data: [{ outcome: 'granted', period_end: end }], error: null };
    }
    const email = String(a.p_email); const hit = [...world.users.values()].find((u) => u.email === email); return { data: hit ? hit.id : null, error: null };
  },
  auth: { admin: { async getUserById(id: string) { const u = world.users.get(id); return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'User not found' } }; } } },
};
/* ── the stand-in network: Whop's membership calls are recorded and answered like Whop; the database's REST is only for the routes ── */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const route = { user: null as Row | null, sub: null as Row | null, whopRefuses: false, deleteCalled: false, admin: false, members: { data: [] as Row[] } };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const body = req.method === 'GET' ? '' : await req.text();
  world.calls.push({ method: req.method, host: url.host, path: url.pathname, query: decodeURIComponent(url.search) });
  if (url.host.endsWith('whop.com')) {
    if (req.method === 'GET' && url.pathname.endsWith('/members')) return json(200, route.members);
    if (req.method === 'GET') return json(200, { data: [] });
    world.whop.push({ method: req.method, path: url.pathname, body });
    return route.whopRefuses ? json(500, { message: 'no' }) : json(200, { cancel_at_period_end: (JSON.parse(body) as { cancel_at_period_end: boolean }).cancel_at_period_end });
  }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, row == null ? [] : [row]));
  if (url.pathname === '/auth/v1/user') return route.user ? json(200, route.user) : json(401, { message: 'bad token' });
  if (url.pathname.startsWith('/auth/v1/admin/users/')) { if (req.method === 'DELETE') route.deleteCalled = true; return json(200, {}); }
  if (url.pathname.endsWith('admin_users')) return one(route.admin ? { user_id: route.user?.id } : null);
  if (url.pathname.endsWith('user_subscriptions') && req.method === 'GET') return one(route.sub);
  if (url.pathname.endsWith('whop_webhook_events')) {
    if (req.method !== 'GET') return new Response(null, { status: 204 });
    const acct = /body->>account_id=eq\.([^&]+)/.exec(decodeURIComponent(url.search))?.[1];
    const rows = [...world.events.values()].filter((r) => r.event === 'lhq.membership' && (!acct || (r.body as Row).account_id === acct));
    if (url.searchParams.has('payload_hash')) return one({ body: rows[0]?.body ?? { cancel_at_period_end: false } });
    return json(200, rows.sort((a, b) => String(b.received_at).localeCompare(String(a.received_at))).map((r) => ({ resource_id: r.resource_id, body: r.body })));
  }
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const grant = await import('../lib/whopGrant.ts');
const { addPeriod } = await import('../lib/subscriptionPeriod.ts');
const { POST: DELETE_ACCOUNT } = await import('../app/api/account/delete/route.ts');
const { POST: CANCEL } = await import('../app/api/subscription/cancel/route.ts');
const { GET: SUBSCRIPTION } = await import('../app/api/subscription/route.ts');

/* ── scenario helpers ─────────────────────────────────────────────────────────────────────────────────────────────────── */
const PLAN = { m: 'plan_QA_MONTHLY', a: 'plan_QA_ANNUAL' };
let acct = 0; let ID = ''; let EMAIL = '';
beforeEach(() => {
  resetWorld(); acct += 1; ID = `00000000-0000-4000-8000-${String(acct).padStart(12, '0')}`; EMAIL = `buyer${acct}@example.test`;
  world.users.set(ID, { id: ID, email: EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z', last_sign_in_at: new Date().toISOString() });
  Object.assign(route, { user: { id: ID, email: EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z', last_sign_in_at: new Date().toISOString() }, sub: null, whopRefuses: false, deleteCalled: false, admin: false, members: { data: [] } });
});
const delivery = (payId: string, planId: string, membershipId: string | null) => ({ type: 'payment.succeeded', api_version: 'v1', timestamp: new Date().toISOString(), data: { id: payId, status: 'paid', substatus: 'succeeded', total: 49, usd_total: 49, currency: 'usd', paid_at: new Date().toISOString(), user: { id: 'user_w', email: EMAIL }, plan: { id: planId }, ...(membershipId ? { membership: { id: membershipId } } : {}) } });
const deliver = (payId: string, planId: string, membershipId: string | null) => grant.applyWhopDelivery(fakeAdmin as never, { event: delivery(payId, planId, membershipId), payloadHash: `h_${payId}`, eventName: 'payment.succeeded' }, process.env as Record<string, string | undefined>);
const stopped = () => world.whop.filter((c) => c.method === 'POST' && c.path.endsWith('/cancel')).map((c) => /memberships\/([^/]+)\/cancel/.exec(c.path)![1]);
const link = (id: string) => (world.events.get(grant.membershipHash(id))?.body ?? null) as Row | null;
/** the account already has a running monthly: paid, linked, renewing */
async function withMonthly(membershipId: string) { const r = await deliver(`pay_${membershipId}`, PLAN.m, membershipId); assert.equal(r.kind, 'granted', 'CONTROL: the first purchase must grant'); }
const call = async (fn: (r: never) => Promise<Response>, body: unknown = {}) => { const res = await fn(new Request('http://localhost/x', { method: 'POST', headers: { Authorization: 'Bearer tok' }, body: JSON.stringify(body) }) as never); return { status: res.status, body: (await res.json()) as Record<string, unknown> }; };
const LAPSED = { role: 'pro', trial_ends_at: null, current_period_end: '2020-01-01T00:00:00.000Z', billing_provider: 'whop', ls_status: null, ls_subscription_id: null };

test('D1a. an account whose renewal stayed unpaid reads Free and is still offered Cancel', async () => {
  route.sub = { ...LAPSED }; world.events.set(grant.membershipHash('mem_OPEN'), { payload_hash: grant.membershipHash('mem_OPEN'), event: 'lhq.membership', resource_id: 'mem_OPEN', body: { account_id: ID, plan: 'monthly', cancel_at_period_end: false }, received_at: nowIso() });
  const res = await SUBSCRIPTION(new Request('http://localhost/api/subscription', { headers: { Authorization: 'Bearer tok' } }) as never);
  const b = (await res.json()) as Record<string, unknown>;
  assert.equal(b.role, 'free', 'CONTROL: the unpaid renewal reads Free'); assert.equal(b.canCancel, true, 'the membership is still open at Whop, so Cancel must still be offered');
});
test('D1b. the cancel route stops the open membership of such an account', async () => {
  route.sub = { ...LAPSED }; world.events.set(grant.membershipHash('mem_OPEN'), { payload_hash: grant.membershipHash('mem_OPEN'), event: 'lhq.membership', resource_id: 'mem_OPEN', body: { account_id: ID, plan: 'monthly', cancel_at_period_end: false }, received_at: nowIso() });
  const r = await call(CANCEL as never, {});
  assert.equal(r.status, 200, `cancel answered ${r.status} ${JSON.stringify(r.body)}`); assert.deepEqual(stopped(), ['mem_OPEN']);
});
test('D1c. deleting the account stops its membership first; a refusal from Whop deletes nothing', async () => {
  route.sub = { ...LAPSED }; world.events.set(grant.membershipHash('mem_OPEN'), { payload_hash: grant.membershipHash('mem_OPEN'), event: 'lhq.membership', resource_id: 'mem_OPEN', body: { account_id: ID, plan: 'monthly', cancel_at_period_end: false }, received_at: nowIso() });
  route.whopRefuses = true; const refused = await call(DELETE_ACCOUNT as never, { confirm: true });
  assert.notEqual(refused.status, 200, 'the account was deleted although Whop refused to stop the membership'); assert.equal(route.deleteCalled, false, 'the account was removed before the membership was stopped');
  route.whopRefuses = false; world.whop = [];
  const ok = await call(DELETE_ACCOUNT as never, { confirm: true });
  assert.equal(ok.status, 200); assert.deepEqual(stopped(), ['mem_OPEN']); assert.equal(route.deleteCalled, true);
});

test('D2a. a new recurring purchase stops the older renewing membership at its period end, and not its own', async () => {
  await withMonthly('mem_OLD'); world.whop = [];
  const r = await deliver('pay_new', PLAN.m, 'mem_NEW'); assert.equal(r.kind, 'granted');
  assert.deepEqual(stopped(), ['mem_OLD'], 'the older membership must be stopped at its period end, the new one left running');
  assert.equal(link('mem_OLD')?.cancel_at_period_end, true, 'the old membership\'s state must be recorded as stopping'); assert.equal(link('mem_NEW')?.cancel_at_period_end, false);
});
test('D2b. a purchase that does not renew (no membership of its own) stops nothing', async () => {
  await withMonthly('mem_ONE'); await withMonthly('mem_TWO'); world.whop = [];
  const r = await deliver('pay_once', PLAN.a, null); assert.equal(r.kind, 'granted');
  assert.deepEqual(stopped(), [], 'a purchase with no membership of its own stopped a running one');
});

/* the email claim: the yearly payment was made before the account existed, and is claimed on sign-in */
async function claimYearly() {
  await withMonthly('mem_MONTH'); world.whop = [];
  const d = delivery('pay_year', PLAN.a, 'mem_YEAR'); world.events.set('h_pay_year', { payload_hash: 'h_pay_year', event: 'payment.succeeded', resource_id: 'pay_year', body: d, received_at: nowIso() });
  await grant.recordPendingClaim(fakeAdmin as never, { paymentId: 'pay_year', deliveryHash: 'h_pay_year', payerEmail: EMAIL, reason: 'no_account_for_payer_email' });
  const before = periodEnd(ID);
  const r = await grant.claimPendingForAccount(fakeAdmin as never, { userId: ID, email: EMAIL }, process.env as Record<string, string | undefined>);
  return { r, before };
}
test('D3. a yearly plan claimed by email stops the monthly one', async () => {
  const { r } = await claimYearly();
  assert.equal(r.granted, 1, 'CONTROL: the yearly claim granted');
  assert.deepEqual(stopped(), ['mem_MONTH'], 'the monthly membership kept renewing after the yearly plan was claimed');
});
test('D4a. after the switch to yearly (paid in the app) the state is the yearly one and the end is the old end plus a year', async () => {
  await withMonthly('mem_MONTH'); const before = periodEnd(ID); world.whop = [];
  const r = await deliver('pay_year', PLAN.a, 'mem_YEAR'); assert.equal(r.kind, 'granted');
  const state = await grant.membershipStateForAccount(fakeAdmin as never, ID);
  assert.deepEqual([state?.plan, state?.cancelAtPeriodEnd], ['annual', false], 'the panel must read the yearly membership, renewing');
  assert.ok(Math.abs(periodEnd(ID) - (before + 365 * 86_400_000)) <= 86_400_000, `the end is ${Math.round((periodEnd(ID) - before) / 86_400_000)} days after the old end, expected 365`);
});
test('D4b. the same state after the yearly plan was claimed by email', async () => {
  const { r, before } = await claimYearly(); assert.equal(r.granted, 1, 'CONTROL: the claim granted');
  const state = await grant.membershipStateForAccount(fakeAdmin as never, ID);
  assert.deepEqual([state?.plan, state?.cancelAtPeriodEnd], ['annual', false], 'the panel must read the yearly membership, renewing');
  assert.ok(Math.abs(periodEnd(ID) - (before + 365 * 86_400_000)) <= 86_400_000, `the end is ${Math.round((periodEnd(ID) - before) / 86_400_000)} days after the old end, expected 365`);
});
