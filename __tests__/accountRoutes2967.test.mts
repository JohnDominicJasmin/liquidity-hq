/* #2959 and #2967: POST /api/subscription/cancel and POST /api/account/delete, the REAL handlers, with the database, Auth and Whop stood in. What matters: only the signed-in
 * account is touched (nothing in the request can name another), a cancel that Whop refuses deletes nothing and records nothing, and a refused or odd request does nothing. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.WHOP_API_KEY = 'whop_stand_in_key';
process.env.NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY = 'https://sandbox.whop.com/checkout/plan_standin';
delete process.env.ADMIN_EMAILS;

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Row = Record<string, unknown>;
const w = {
  user: null as { id: string; email: string; email_confirmed_at: string | null; last_sign_in_at?: string } | null,
  members: { data: [] as Row[] } as unknown, bySubscriber: {} as Record<string, unknown>,
  admin: false,
  sub: null as Row | null,
  links: [] as { resource_id: string; body: Row }[],
  whop: 'ok' as 'ok' | 'refuses' | 'says-opposite' | 'gone',
  deleteUserFails: false,
  calls: [] as { method: string; host: string; path: string; query: string; body: string }[],
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const body = req.method === 'GET' ? '' : await req.text();
  w.calls.push({ method: req.method, host: url.host, path: url.pathname, query: decodeURIComponent(url.search), body });
  if (url.host.endsWith('whop.com')) {
    if (req.method === 'GET' && url.pathname.endsWith('/members')) return w.members === 'down' ? json(500, {}) : json(200, w.members);
    if (req.method === 'GET' && url.pathname.endsWith('/memberships')) return json(200, w.bySubscriber[url.searchParams.get('user_id') ?? ''] ?? { data: [] });
    if (w.whop === 'refuses') return json(500, { message: 'no' });
    if (w.whop === 'gone') return json(404, { message: 'no such membership' });
    const asked = (JSON.parse(body) as { cancel_at_period_end: boolean }).cancel_at_period_end;
    return json(200, { cancel_at_period_end: w.whop === 'says-opposite' ? !asked : asked });
  }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? json(200, row) : json(200, row == null ? [] : [row]));
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.startsWith('/auth/v1/admin/users/')) return w.deleteUserFails ? json(500, { message: 'cannot' }) : json(200, {});
  if (url.pathname.endsWith('admin_users')) return one(w.admin ? { user_id: w.user?.id } : null);
  if (url.pathname.endsWith('whop_webhook_events')) {
    if (req.method === 'GET' && url.searchParams.has('payload_hash')) return one({ body: { cancel_at_period_end: false } });
    if (req.method === 'GET') return json(200, w.links);
    return new Response(null, { status: 204 });
  }
  if (url.pathname.endsWith('user_subscriptions') && req.method === 'GET') return one(w.sub);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST: CANCEL } = await import('../app/api/subscription/cancel/route.ts');
const { POST: DELETE_ACCOUNT } = await import('../app/api/account/delete/route.ts');

let n = 0;
const PRO = { role: 'pro', trial_ends_at: null, current_period_end: '2099-01-01T00:00:00.000Z', billing_provider: 'whop' };
const link = (id: string, over: Row = {}) => ({ resource_id: id, body: { account_id: w.user!.id, cancel_at_period_end: false, ...over } });
beforeEach(() => {
  n += 1; /* a new account per test: the routes rate-limit per account */
  Object.assign(w, { user: { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `u${n}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z', last_sign_in_at: new Date().toISOString() }, members: { data: [] }, bySubscriber: {}, admin: false, sub: { ...PRO }, links: [], whop: 'ok', deleteUserFails: false, calls: [] });
  w.links = [link('mem_NEW')];
});
const call = async (fn: typeof CANCEL, body: unknown, token: string | null = 'tok') => {
  const res = await fn(new Request('http://localhost/x', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const whopCalls = () => w.calls.filter((c) => c.host.endsWith('whop.com'));
const writes = () => w.calls.filter((c) => c.host === 'stand-in.invalid' && c.method !== 'GET');
const deletes = () => writes().filter((c) => c.method === 'DELETE');

test('C1. no token, or a token Auth does not accept: 401 and nothing is touched, on both routes', async () => {
  for (const fn of [CANCEL, DELETE_ACCOUNT]) {
    assert.equal((await call(fn, { confirm: true }, null)).status, 401);
    w.user = null; assert.equal((await call(fn, { confirm: true })).status, 401);
    assert.deepEqual([whopCalls().length, writes().length], [0, 0]);
  }
});

test('C2. cancel: the membership comes from the account\'s own link, at the end of the paid period; nothing in the request can name another', async () => {
  const r = await call(CANCEL, { membershipId: 'mem_SOMEONEELSE', userId: 'someone-else' });
  assert.equal(r.status, 200); assert.equal(r.body.cancelAtPeriodEnd, true);
  assert.deepEqual(whopCalls().map((c) => [c.method, c.host, c.path, c.body]), [['POST', 'sandbox-api.whop.com', '/api/v1/memberships/mem_NEW/cancel', '{"cancel_at_period_end":true}']]);
  const read = w.calls.find((c) => c.path.endsWith('whop_webhook_events') && c.method === 'GET')!;
  assert.ok(read.query.includes(`body->>account_id=eq.${w.user!.id}`), 'the link was not looked up by the signed-in account');
  assert.equal(writes().some((c) => c.path.endsWith('user_subscriptions')), false, 'cancel changed the role or the period');
});

test('C3. resume brings back the newest only; cancel covers every membership still open', async () => {
  w.links = [link('mem_NEW', { cancel_at_period_end: true }), link('mem_OLD')];
  await call(CANCEL, { resume: true });
  assert.deepEqual(whopCalls().map((c) => [c.method, c.path]), [['PATCH', '/api/v1/memberships/mem_NEW']]);
  w.calls = []; w.links = [link('mem_NEW'), link('mem_OLD')];
  await call(CANCEL, {});
  assert.deepEqual(whopCalls().map((c) => c.path), ['/api/v1/memberships/mem_NEW/cancel', '/api/v1/memberships/mem_OLD/cancel']);
});

test('C4. Whop refuses, or answers the opposite: 502 and no state is recorded', async () => {
  for (const mode of ['refuses', 'says-opposite'] as const) {
    w.calls = []; w.whop = mode;
    const r = await call(CANCEL, {});
    assert.equal(r.status, 502, mode); assert.equal(writes().length, 0, `${mode}: recorded as cancelled although it was not`);
  }
});

test('C5. nothing to cancel here: a free, lapsed or non-Whop row, or no link, answers 409 without calling Whop; an unreadable body does nothing', async () => {
  for (const sub of [{ ...PRO, billing_provider: 'lemonsqueezy' }, { ...PRO, billing_provider: null }]) {
    w.sub = sub; assert.equal((await call(CANCEL, {})).status, 409);
  }
  w.sub = { ...PRO }; w.links = []; assert.equal((await call(CANCEL, {})).status, 409);
  assert.equal((await call(CANCEL, 'not json')).status, 400);
  assert.equal(whopCalls().length, 0);
  /* RE-ANCHORED for #3583 (D1): a LAPSED Whop row (Free now, the renewal still being tried) with an OPEN membership is offered the cancel and it works: 200 and Whop is called; with every membership already cancelled there is nothing to cancel (409, no call). */
  w.sub = { ...PRO, current_period_end: '2020-01-01T00:00:00.000Z' }; w.links = [link('mem_NEW')];
  assert.equal((await call(CANCEL, {})).status, 200, 'a lapsed Whop row with an open membership could not cancel it'); assert.ok(whopCalls().length >= 1, 'Whop was not called for the open membership');
  /* a Free-role Whop row with an open link is treated like the lapsed one ("the question is whether a membership is still open", the route's own rule): not asserted separately, see the report on #3583. */
  const afterOpen = whopCalls().length; w.links = [link('mem_NEW', { cancel_at_period_end: true })];
  assert.equal((await call(CANCEL, {})).status, 409, 'a lapsed row whose memberships are all cancelled has nothing to cancel'); assert.equal(whopCalls().length, afterOpen, 'Whop was called with nothing to cancel');
});

test('D1. delete: needs confirm:true; an admin account is refused; both delete nothing', async () => {
  assert.equal((await call(DELETE_ACCOUNT, {})).status, 400);
  assert.equal((await call(DELETE_ACCOUNT, { confirm: 'yes' })).status, 400);
  w.admin = true; assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 409);
  assert.deepEqual([writes().length, whopCalls().length], [0, 0]);
});

test('D2. delete: the subscription is stopped FIRST, then the account, then every table by the signed-in id only', async () => {
  const r = await call(DELETE_ACCOUNT, { confirm: true, userId: 'someone-else', id: 'someone-else' });
  assert.equal(r.status, 200); assert.equal(r.body.deleted, true);
  const order = w.calls.map((c) => (c.host.endsWith('whop.com') ? (c.method === 'GET' ? 'search' : 'cancel') : c.method === 'DELETE' && c.path.startsWith('/auth/v1/admin/users/') ? 'account' : '')).filter(Boolean);
  assert.deepEqual(order, ['search', 'cancel', 'account'], 'Whop is searched, then stopped, before anything is deleted');
  assert.ok(w.calls.some((c) => c.path === `/auth/v1/admin/users/${w.user!.id}`));
  const swept = deletes().filter((c) => c.path.startsWith('/rest/v1/'));
  assert.ok(swept.length >= 10, `only ${swept.length} tables were swept`);
  for (const c of swept) assert.equal(c.query, `?user_id=eq.${w.user!.id}`, c.path);
  assert.equal(w.calls.some((c) => (c.query + c.body + c.path).includes('someone-else')), false, 'an id from the request reached the database');
});

test('D3. delete: Whop refuses the cancel -> 502 cancel_failed and NOTHING is deleted', async () => {
  w.whop = 'refuses';
  const r = await call(DELETE_ACCOUNT, { confirm: true });
  assert.deepEqual([r.status, r.body.error], [502, 'cancel_failed']);
  assert.deepEqual([deletes().length, w.calls.some((c) => c.method !== 'GET' && c.path.startsWith('/auth/v1/admin/'))], [0, false]);
});

test('D4. delete: the account delete fails -> 502, and no table is swept', async () => {
  w.deleteUserFails = true;
  const r = await call(DELETE_ACCOUNT, { confirm: true });
  assert.equal(r.status, 502);
  assert.equal(deletes().filter((c) => c.path.startsWith('/rest/v1/')).length, 0);
});

test('D5. a fourth try within ten minutes is refused', async () => {
  w.admin = true;
  for (let i = 0; i < 3; i++) assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 409);
  assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 429);
});

/* A paying account with NO stored membership link: its memberships are looked up at Whop by its confirmed email. */
const mine = (over: Row = {}) => ({ id: 'user_MINE', email: w.user!.email.toUpperCase(), user: { id: 'user_MINE' }, ...over });
const membership = (id: string, over: Row = {}) => ({ id, status: 'active', user: { id: 'user_MINE' }, cancel_at_period_end: false, ...over });
const nothingDeleted = () => { assert.equal(deletes().length, 0, 'something was deleted'); assert.equal(w.calls.some((c) => c.method !== 'GET' && c.path.startsWith('/auth/v1/admin/')), false); };
const cancelled = () => whopCalls().filter((c) => c.method === 'POST').map((c) => c.path.split('/').at(-2));
const lookUp = (members: unknown, rows: unknown = { data: [] }) => { w.links = []; w.members = members; w.bySubscriber = { user_MINE: rows }; };

test('D6. no link, paying: every membership Whop can still charge is cancelled, then the account is deleted', async () => {
  lookUp({ data: [mine()] }, { data: [membership('mem_A'), membership('mem_B', { status: 'past_due' }), membership('mem_ALREADY', { cancel_at_period_end: true }), membership('mem_OVER', { status: 'canceled' })] });
  const r = await call(DELETE_ACCOUNT, { confirm: true });
  assert.equal(r.status, 200);
  assert.deepEqual(cancelled(), ['mem_A', 'mem_B']);
});

test('D7. no link: a member with another email, or a membership naming another user, is never cancelled', async () => {
  lookUp({ data: [{ id: 'x', email: 'somebody.else@example.test', user: { id: 'user_OTHER' } }, mine()] }, { data: [membership('mem_A'), membership('mem_THEIRS', { user: { id: 'user_OTHER' } })] });
  w.bySubscriber.user_OTHER = { data: [membership('mem_OTHER', { user: { id: 'user_OTHER' } })] };
  assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 200);
  assert.deepEqual(cancelled(), ['mem_A']);
});

test('D8. no link: nothing found, an ignored email filter, another page, an odd shape or a failed search -> 409 cancel_first, nothing cancelled or deleted', async () => {
  const cases: [string, unknown, unknown][] = [
    ['no member', { data: [] }, { data: [] }],
    ['only other people', { data: [{ id: 'x', email: 'somebody.else@example.test', user: { id: 'user_OTHER' } }] }, { data: [] }],
    ['no membership that can be charged', { data: [mine()] }, { data: [membership('mem_OVER', { status: 'expired' })] }],
    ['more members on another page', { data: [mine()], page_info: { has_next_page: true } }, { data: [membership('mem_A')] }],
    ['more memberships on another page', { data: [mine()] }, { data: [membership('mem_A')], page_info: { has_next_page: true } }],
    ['odd shape', { members: [] }, { data: [] }],
    ['search fails', 'down', { data: [] }],
  ];
  for (const [label, members, rows] of cases) {
    w.user = { ...w.user!, id: w.user!.id.slice(0, -4) + String((n += 1)).padStart(4, '0') };
    w.calls = []; lookUp(members, rows);
    const r = await call(DELETE_ACCOUNT, { confirm: true });
    assert.deepEqual([r.status, r.body.error], [409, 'cancel_first'], label);
    assert.deepEqual(cancelled(), [], label); nothingDeleted();
  }
});

test('D9. no link: an unconfirmed email is never used to search; a found membership that refuses keeps the account', async () => {
  w.user!.email_confirmed_at = null; lookUp({ data: [mine()] }, { data: [membership('mem_A')] });
  assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 409);
  assert.equal(whopCalls().length, 0, 'Whop was searched with an unconfirmed address'); nothingDeleted();
  w.user!.email_confirmed_at = '2026-01-01T00:00:00Z'; w.calls = []; w.whop = 'refuses';
  const r = await call(DELETE_ACCOUNT, { confirm: true });
  assert.deepEqual([r.status, r.body.error], [409, 'cancel_first']); nothingDeleted();
});

test('D10. free and trial accounts with no link are deleted as before, without asking Whop', async () => {
  for (const sub of [{ role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null }, { role: 'free', trial_ends_at: '2099-01-01T00:00:00Z', current_period_end: null, billing_provider: null }]) {
    w.user = { ...w.user!, id: w.user!.id.slice(0, -4) + String((n += 1)).padStart(4, '0') };
    w.calls = []; w.links = []; w.sub = sub;
    assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 200);
    assert.equal(whopCalls().length, 0);
  }
});

test('D11. a test site with no Whop key refuses the no-link case rather than pretend', async () => {
  const key = process.env.WHOP_API_KEY; delete process.env.WHOP_API_KEY;
  try {
    lookUp({ data: [mine()] }, { data: [membership('mem_A')] });
    assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 409);
    assert.equal(whopCalls().length, 0); nothingDeleted();
  } finally { process.env.WHOP_API_KEY = key; }
});

test('D12. a linked account with a second purchase that was never linked: both are cancelled', async () => {
  w.members = { data: [mine()] }; w.bySubscriber = { user_MINE: { data: [membership('mem_NEW'), membership('mem_EXTRA')] } };
  assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 200);
  assert.deepEqual(cancelled().sort(), ['mem_EXTRA', 'mem_NEW']);
});

test('D13. a linked account and the Whop search is down: 409 cancel_first, no cancel call, nothing deleted', async () => {
  w.members = 'down';
  const r = await call(DELETE_ACCOUNT, { confirm: true });
  assert.deepEqual([r.status, r.body.error], [409, 'cancel_first']);
  assert.deepEqual(cancelled(), []); nothingDeleted();
});

test('D14. a membership Whop lists as billing but then answers 404 for is a refusal, linked or not', async () => {
  w.members = { data: [mine()] }; w.bySubscriber = { user_MINE: { data: [membership('mem_NEW')] } }; w.whop = 'gone';
  const linked = await call(DELETE_ACCOUNT, { confirm: true });
  assert.deepEqual([linked.status, linked.body.error], [502, 'cancel_failed']); nothingDeleted();
  w.calls = []; w.links = []; w.bySubscriber = { user_MINE: { data: [membership('mem_UNLINKED')] } };
  const unlinked = await call(DELETE_ACCOUNT, { confirm: true });
  assert.deepEqual([unlinked.status, unlinked.body.error], [409, 'cancel_first']); nothingDeleted();
});

test('D15. a test site with no Whop key: a linked account goes through on its links alone, without calling Whop', async () => {
  const key = process.env.WHOP_API_KEY; delete process.env.WHOP_API_KEY;
  try {
    assert.equal((await call(DELETE_ACCOUNT, { confirm: true })).status, 200);
    assert.equal(whopCalls().length, 0);
  } finally { process.env.WHOP_API_KEY = key; }
});

/* ═══ #3218: the person must be present to delete (signed in within 10 minutes) ═══ */
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/[+]/g, '-').replace(/[/]/g, '_');
const tokenAuthed = (minutesAgo: number) => `${b64({ alg: 'none' })}.${b64({ amr: [{ method: 'password', timestamp: Math.floor((Date.now() - minutesAgo * 60_000) / 1000) }] })}.sig`;
const freeNoLink = () => { w.calls = []; w.links = []; w.sub = { role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null }; };
const untouched = () => { assert.equal(writes().length, 0, 'a stale session changed something'); assert.equal(whopCalls().length, 0, 'a stale session reached Whop'); };
test('R1. a session whose last sign-in (Auth) is older than ten minutes is asked to sign in again: 403 recent_signin_required, nothing touched', async () => {
  freeNoLink(); w.user = { ...w.user!, last_sign_in_at: new Date(Date.now() - 11 * 60_000).toISOString() };
  const r = await call(DELETE_ACCOUNT, { confirm: true }); assert.equal(r.status, 403); assert.equal(r.body.error, 'recent_signin_required'); untouched();
});
test('R2. a token whose own sign-in time (amr) is old is refused even when Auth says the user signed in a minute ago (a refresh does not move it)', async () => {
  freeNoLink(); w.user = { ...w.user!, last_sign_in_at: new Date().toISOString() };
  const r = await call(DELETE_ACCOUNT, { confirm: true }, tokenAuthed(11)); assert.equal(r.status, 403); assert.equal(r.body.error, 'recent_signin_required'); untouched();
});
test('R3. a token signed in within ten minutes goes through even when Auth last_sign_in_at is old (the token wins)', async () => {
  freeNoLink(); w.user = { ...w.user!, last_sign_in_at: new Date(Date.now() - 60 * 60_000).toISOString() };
  const r = await call(DELETE_ACCOUNT, { confirm: true }, tokenAuthed(2)); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(deletes().length >= 1, 'the account was not deleted');
});
test('R4. no sign-in time anywhere (no amr, no last_sign_in_at) is a refusal, never a pass', async () => {
  freeNoLink(); const u = { ...w.user! } as Record<string, unknown>; delete u.last_sign_in_at; w.user = u as typeof w.user;
  const r = await call(DELETE_ACCOUNT, { confirm: true }); assert.equal(r.status, 403); assert.equal(r.body.error, 'recent_signin_required'); untouched();
});
test('R5. the gate sits after the token check and before the delete: no token is still 401, and the stale answer never needs confirm:true', async () => {
  freeNoLink(); assert.equal((await call(DELETE_ACCOUNT, { confirm: true }, null)).status, 401);
  w.user = { ...w.user!, last_sign_in_at: new Date(Date.now() - 11 * 60_000).toISOString() }; assert.equal((await call(DELETE_ACCOUNT, {})).status, 403);
});

/* #3269 (path 140, PM 2026-12-12): the delete sweep also clears the saved journal notes and the refund queue, and the cost log is detached a SECOND time after the account is gone (a call still in flight could have logged the id after the first). */
test('D16. delete: the sweep covers journal_notes and pending_refunds, by the signed-in id only', async () => {
  const r = await call(DELETE_ACCOUNT, { confirm: true }); assert.equal(r.status, 200);
  const swept = deletes().filter((c) => c.path.startsWith('/rest/v1/')).map((c) => ({ table: c.path.replace(/^\/rest\/v1\/(lhq_(dev_)?)?/, ''), query: c.query }));
  for (const t of ['journal_notes', 'pending_refunds']) { const hit = swept.filter((s) => s.table === t); assert.equal(hit.length, 1, `${t} is swept ${hit.length} times`); assert.equal(hit[0].query, `?user_id=eq.${w.user!.id}`, t); }
  for (const t of ['trades', 'price_alerts', 'user_settings', 'user_subscriptions']) assert.ok(swept.some((s) => s.table === t), `${t} is no longer swept`);
});

test('D17. delete: the cost log is detached before the account goes and again after the sweep, never deleted', async () => {
  const r = await call(DELETE_ACCOUNT, { confirm: true }); assert.equal(r.status, 200);
  const at = (pred: (c: (typeof w.calls)[number]) => boolean) => w.calls.map((c, i) => (pred(c) ? i : -1)).filter((i) => i >= 0);
  const detach = at((c) => c.method === 'PATCH' && c.path.endsWith('ai_call_log')); assert.equal(detach.length, 2, `the cost log is detached ${detach.length} times`);
  for (const i of detach) { assert.equal(w.calls[i].query, `?user_id=eq.${w.user!.id}`); assert.deepEqual(JSON.parse(w.calls[i].body), { user_id: null }); }
  const account = at((c) => c.method === 'DELETE' && c.path.startsWith('/auth/v1/admin/users/'))[0]; const sweeps = at((c) => c.method === 'DELETE' && c.path.startsWith('/rest/v1/'));
  assert.ok(detach[0] < account, 'the first detach must come before the account is deleted'); assert.ok(detach[1] > account && detach[1] > Math.max(...sweeps), 'the second detach must come after the account AND the whole sweep');
  assert.equal(at((c) => c.method === 'DELETE' && c.path.endsWith('ai_call_log')).length, 0, 'the spend record was deleted');
});
