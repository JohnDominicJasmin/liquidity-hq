/* The account's plan, as the app reports it (was: cancel a plan, #1396). The cancel button, its route and its Lemon Squeezy call were removed in #2921; what is left is live:
 *   G, W   GET /api/subscription, the REAL handler: the account fields, the Whop renewal state, isolation, and canCancel (now always false)
 *   S      lib/subscriptionPanel.ts, what the settings page shows
 *   L15, V1  the Lemon Squeezy key flag the version report still carries */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { isLsApiConfigured } from '../lib/lemonsqueezyApi.ts';
import { configuredFlags } from '../lib/configured.ts';
import { subscriptionPanelView, futureDateOrNull, type SubPanelInput } from '../lib/subscriptionPanel.ts';
import { appRel } from './_appPath.mts';

const LS_BASE = 'https://api.lemonsqueezy.com/v1';
const LS_KEY = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.stand-in-payload-not-a-real-key.stand-in-signature';
const UID_A = '00000000-0000-4000-8000-0000000000a1';
const UID_B = '00000000-0000-4000-8000-0000000000b2';
const TOKEN_A = 'user-token-for-A-not-a-real-jwt';
const TOKEN_B = 'user-token-for-B-not-a-real-jwt';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';

/* `apiError` reports through `Sentry.captureException`, which Node's ESM loader does not expose from
   `@sentry/nextjs`. Stubbed for this file only; what is asserted is the line apiError logs first. */
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') {
      return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    }
    return next(specifier, context);
  }`));

/* ── the stand-in world ─────────────────────────────────────────────────────────────────── */

type Row = Record<string, unknown>;
type Call = { method: string; url: string; headers: Record<string, string>; body?: string };
const calls: Call[] = [];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const lsSuccess = (attrs: Record<string, unknown> = { status: 'cancelled', cancelled: true, ends_at: '2098-10-08T05:26:55.000000Z', product_name: 'Synthetic Pro - Annual', variant_name: 'Default' }) =>
  () => json({ data: { type: 'subscriptions', id: 'x', attributes: attrs } });

const world = {
  tokens: new Map<string, string>(),
  rows: new Map<string, Row>(),
  /* #1630 Step 1: the `lhq.membership` link rows, in the SAME table as every other Whop row. Held as a list rather than a map
     because the key is a hash of the membership id and the route looks them up by `body->>account_id`, not by key. */
  whopRows: [] as Row[],
  /* The cancel-state read THROWING, which is a different failure from it returning an error and is the one that reached the 503. */
  whopThrows: false,
  dbError: false,
  lsThrows: false,
  lsHangs: false,
  lsThrowMessage: undefined as string | undefined,
  lastSignal: undefined as AbortSignal | undefined,
  ls: lsSuccess() as (id: string) => Response,
};
function reset(over: { key?: string | undefined } = { key: LS_KEY }) {
  calls.length = 0;
  world.tokens = new Map([[TOKEN_A, UID_A], [TOKEN_B, UID_B]]);
  world.rows = new Map();
  world.whopRows = [];
  world.whopThrows = false;
  world.dbError = false;
  world.lsThrows = false;
  world.lsHangs = false;
  world.lsThrowMessage = undefined;
  world.lastSignal = undefined;
  world.ls = lsSuccess();
  if (over.key === undefined) delete process.env.LEMONSQUEEZY_API_KEY;
  else process.env.LEMONSQUEEZY_API_KEY = over.key;
}
const seed = (uid: string, over: Row = {}) => {
  world.rows.set(uid, {
    user_id: uid, role: 'pro', ls_status: 'active', ls_subscription_id: uid === UID_A ? 'SUB_A' : 'SUB_B',
    ls_customer_id: uid === UID_A ? 'CUST_A' : 'CUST_B', current_period_end: '2099-09-25T00:00:00.000Z', ...over,
  });
};

/* A Whop customer: the row says which processor it is on, and a `lhq.membership` link row carries the cancel state.
 * The event name is written as a LITERAL here on purpose - taking it from the import would make the fixture agree with the
 * code by construction, and a rename would then pass silently. The import is asserted against the literal once, in W0. */
const MEM_A = 'mem_TESTONLY_A';
const seedWhop = (uid: string, over: Row = {}) => seed(uid, { billing_provider: 'whop', ls_subscription_id: null, ls_status: '', ...over });
const seedMembership = (uid: string, state: { cancel_at_period_end?: boolean; canceled_at?: string | null; membershipId?: string; received_at?: string } = {}) => {
  world.whopRows.push({
    payload_hash: `hash-of-${state.membershipId ?? MEM_A}`,
    event: 'lhq.membership',
    resource_id: state.membershipId ?? MEM_A,
    received_at: state.received_at ?? '2026-10-28T17:00:00.000Z',
    body: { account_id: uid, plan: 'monthly', cancel_at_period_end: state.cancel_at_period_end ?? false, canceled_at: state.canceled_at ?? null },
  });
};

globalThis.fetch = (async (input: unknown, init: { method?: string; headers?: HeadersInit; body?: unknown; signal?: AbortSignal } = {}) => {
  const url = new URL(String((input as { url?: string })?.url ?? input));
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers ?? {});
  calls.push({ method, url: url.toString(), headers: Object.fromEntries(headers.entries()), body: typeof init.body === 'string' ? init.body : undefined });

  if (url.host === 'api.lemonsqueezy.com') {
    if (world.lsThrows) throw new TypeError(world.lsThrowMessage ?? 'fetch failed (stand-in)');
    world.lastSignal = (init as { signal?: AbortSignal }).signal;
    if (world.lsHangs) {
      return new Promise<Response>((_, reject) => {
        world.lastSignal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted', 'AbortError')));
      });
    }
    return world.ls(url.pathname.split('/').pop() ?? '');
  }
  if (url.pathname === '/auth/v1/user') {
    const uid = world.tokens.get((headers.get('authorization') ?? '').replace(/^Bearer /, ''));
    return uid
      ? json({ id: uid, aud: 'authenticated', role: 'authenticated', email: `${uid}@example.com`, app_metadata: {}, user_metadata: {}, created_at: '2020-01-01T00:00:00Z' })
      : json({ code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }, 401);
  }
  if (url.pathname.endsWith('_user_subscriptions')) {
    if (method !== 'GET') return new Response(null, { status: 201 });
    if (world.dbError) return json({ code: 'XX000', message: 'stand-in: read failed', details: '', hint: '' }, 500);
    const uid = (url.searchParams.get('user_id') ?? '').replace(/^eq\./, '');
    const row = world.rows.get(uid);
    if (!row) return json([]);
    const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim());
    return json([cols[0] === '*' ? row : Object.fromEntries(cols.map((c) => [c, row[c]]))]);
  }
  /* #1630 Step 1. Before this existed, any request here threw, the route's outer catch turned that into a 503, and a test that
     seeded a Whop row got `{error:'Failed to load'}` instead of a panel - which is how the degrade below came to be written. */
  if (url.pathname.endsWith('_whop_webhook_events')) {
    if (world.whopThrows) throw new TypeError('stand-in: the cancel-state read threw');
    if (method !== 'GET') return new Response(null, { status: 201 });
    const eq = (p: string) => {
      const v = url.searchParams.get(p);
      return v === null ? null : v.replace(/^eq\./, '');
    };
    const wantEvent = eq('event'), wantKey = eq('payload_hash'), wantAccount = eq('body->>account_id');
    const matches = world.whopRows.filter((r) => {
      if (wantEvent !== null && r.event !== wantEvent) return false;
      if (wantKey !== null && r.payload_hash !== wantKey) return false;
      if (wantAccount !== null && (r.body as { account_id?: unknown } | null)?.account_id !== wantAccount) return false;
      return true;
    });
    /* THE SORT IS NOT DECORATION. The route picks one row with `limit(1)`, so a stand-in that ignored `order` would hand back
       whatever was seeded first and W6 below would pass whether or not the query orders at all - a vacuous test on the exact
       defect it exists to catch. Parsed as PostgREST writes it: `order=received_at.desc,payload_hash.desc`. */
    for (const term of (url.searchParams.get('order') ?? '').split(',').filter(Boolean).reverse()) {
      const [col, dir] = term.split('.');
      const sign = dir === 'desc' ? -1 : 1;
      matches.sort((a, b) => {
        const x = String(a[col as string] ?? ''), y = String(b[col as string] ?? '');
        return x < y ? -sign : x > y ? sign : 0;
      });
    }
    const limit = Number(url.searchParams.get('limit') ?? NaN);
    const page = Number.isFinite(limit) ? matches.slice(0, limit) : matches;
    const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim());
    return json(page.map((r) => (cols[0] === '*' ? r : Object.fromEntries(cols.map((c) => [c, r[c]])))));
  }
  throw new Error(`stand-in got an unexpected request: ${method} ${url}`);
}) as typeof fetch;

const lsCalls = () => calls.filter((c) => c.url.startsWith(LS_BASE));
const dbWrites = () => calls.filter((c) => c.url.includes('/rest/v1/') && c.method !== 'GET');
const dbReads = () => calls.filter((c) => c.url.includes('/rest/v1/'));

async function cancelRoute(token: string | null, opts: { body?: string; query?: string; extraHeaders?: Record<string, string> } = {}) {
  const { POST } = await import(appRel('app/api/lemonsqueezy/cancel/route.ts'));
  const headers: Record<string, string> = { ...(opts.extraHeaders ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await POST(new Request(`http://x/api/lemonsqueezy/cancel${opts.query ?? ''}`, { method: 'POST', headers, body: opts.body }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
async function subRoute(token: string | null) {
  const { GET } = await import(appRel('app/api/subscription/route.ts'));
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await GET(new Request('http://x/api/subscription', { method: 'GET', headers }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

test('L15. isLsApiConfigured reads the environment AT CALL TIME', () => {
  reset({ key: undefined });
  assert.equal(isLsApiConfigured(), false);
  process.env.LEMONSQUEEZY_API_KEY = LS_KEY;
  assert.equal(isLsApiConfigured(), true);
  process.env.LEMONSQUEEZY_API_KEY = '';
  assert.equal(isLsApiConfigured(), false, 'an empty key must count as unset');
});

/* ══ G — GET /api/subscription ═══════════════════════════════════════════════════════════════ */

test('G1. no token, or a token that resolves to no user: 401', async () => {
  reset();
  seed(UID_A);
  assert.equal((await subRoute(null)).status, 401);
  assert.equal((await subRoute('nope')).status, 401);
});

/* canCancel = role pro AND a stored subscription id AND status not cancelled AND the server can call LS.
   Written from the PR's stated rule. */
const CAN_CANCEL: { name: string; row: Row | null; key: boolean; want: { role: string; hasSubscription: boolean; canCancel: boolean } }[] = [
  { name: 'no row at all', row: null, key: true, want: { role: 'free', hasSubscription: false, canCancel: false } },
  { name: 'free, never paid', row: { role: 'free', ls_subscription_id: null, ls_status: '' }, key: true, want: { role: 'free', hasSubscription: false, canCancel: false } },
  { name: 'free trial (no subscription)', row: { role: 'free', ls_subscription_id: null, ls_status: '', trial_ends_at: '2099-01-01T00:00:00Z' }, key: true, want: { role: 'free', hasSubscription: false, canCancel: false } },
  { name: 'free, access ended by a failed payment (id kept)', row: { role: 'free', ls_status: 'past_due' }, key: true, want: { role: 'free', hasSubscription: true, canCancel: false } },
  { name: 'free, subscription expired (id kept)', row: { role: 'free', ls_status: 'expired' }, key: true, want: { role: 'free', hasSubscription: true, canCancel: false } },
  { name: 'pro, live subscription', row: {}, key: true, want: { role: 'pro', hasSubscription: true, canCancel: false } },
  { name: 'pro, live subscription, status not recorded', row: { ls_status: null }, key: true, want: { role: 'pro', hasSubscription: true, canCancel: false } },
  { name: 'pro, cancelled but still in its paid period', row: { ls_status: 'cancelled' }, key: true, want: { role: 'pro', hasSubscription: true, canCancel: false } },
  { name: 'pro with no subscription id (admin grant)', row: { ls_subscription_id: null, ls_status: '' }, key: true, want: { role: 'pro', hasSubscription: false, canCancel: false } },
  { name: 'pro, live subscription, server has NO Lemon Squeezy key (production today)', row: {}, key: false, want: { role: 'pro', hasSubscription: true, canCancel: false } },
];
/* #2921: there is no cancel route any more, so no account may be told it can cancel. */
for (const c of CAN_CANCEL) {
  test(`G2. canCancel: ${c.name}`, async () => {
    reset({ key: c.key ? LS_KEY : undefined });
    if (c.row) seed(UID_A, c.row);
    const r = await subRoute(TOKEN_A);
    assert.equal(r.status, 200);
    assert.deepEqual({ role: r.body.role, hasSubscription: r.body.hasSubscription, canCancel: r.body.canCancel }, c.want);
  });
}

/* G3 IS NOW THE EXACT SET AGAIN - the eight fields #1630 Step 1 documents. It was briefly a required-set-plus-allow-list,
 * which is what let dev push the implementation at all (CONTRIBUTING.md step 0: a pin that blocks dev's push is loosened to a
 * both-trees-green form first, then tightened on dev's pushed branch BEFORE the merge). This is that tightening: the three new
 * fields are required here, so dev omitting one now fails rather than passing quietly. */
const SUB_FIELDS = ['role', 'lsStatus', 'currentPeriodEnd', 'hasSubscription', 'canCancel', 'canResume', 'provider', 'cancelAtPeriodEnd', 'canceledAt', 'plan', 'testMode', 'paymentFailed'];

test('G3. the response carries exactly the twelve documented fields, and never the subscription, customer or membership id', async () => {
  reset();
  /* Seeded so the leak checks below have something to find. The membership id is deliberately server-side only:
   * the route neither selects nor returns it, and the stand-in REST layer returns only the selected columns, so
   * this can fail only if the route starts selecting `*` or spreading the row - exactly the regression it is for. */
  seedWhop(UID_A, { whop_membership_id: 'mem_TESTONLY' });
  seedMembership(UID_A);
  const r = await subRoute(TOKEN_A);
  // Sorted by the same call on both sides: hand-sorting this list is how a reviewer's own ordering mistake becomes a failing test.
  assert.deepEqual(Object.keys(r.body).sort(), [...SUB_FIELDS].sort());
  const text = JSON.stringify(r.body);
  for (const secret of ['SUB_A', 'CUST_A', UID_A, 'mem_TESTONLY']) assert.equal(text.includes(secret), false, `${secret} is in the response`);
  assert.doesNotMatch(text, /\bmem_[A-Za-z0-9]/, 'a Whop membership id is in the response');
  assert.equal('whop_membership_id' in r.body, false, 'whop_membership_id is in the response');
});

/* ══ W — #1630 Step 1: the cancel STATE on GET /api/subscription ═══════════════════════════════════════════════════
 *
 * The second read this adds is the first thing in this file to touch a table other than `_user_subscriptions`, and the
 * stand-in used to throw for it. That throw became a 503 through the route's outer catch, which is the fault W3 pins. */

/* IMPORTED DYNAMICALLY, AND NOT BY PREFERENCE. A static `import … from '../lib/whopGrant.ts'` at the top of this file breaks
 * SIX unrelated tests, because static imports are evaluated BEFORE the module body - so `@sentry/nextjs` would be resolved and
 * loaded by the real resolver before the `register()` hook above installs the stub, and `apiError` then dies with
 * "Sentry.captureException is not a function" in every P-layer test that logs. Anything in this file that reaches app code must
 * be imported inside a test, the way `cancelRoute` and `subRoute` already do it. */
test('W0. the link row\'s event name is the string this file\'s fixtures use', async () => {
  const { WHOP_MEMBERSHIP_EVENT } = await import('../lib/whopGrant.ts');
  assert.equal(WHOP_MEMBERSHIP_EVENT, 'lhq.membership');
});

test('W1. a Whop Pro that is renewing: provider whop, not cancelled, no cancel date', async () => {
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A);
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 200);
  assert.deepEqual({ role: r.body.role, provider: r.body.provider, cancelAtPeriodEnd: r.body.cancelAtPeriodEnd, canceledAt: r.body.canceledAt },
    { role: 'pro', provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null });
});

test('W2. a Whop Pro that has cancelled: the recorded state comes back, with the cancel date', async () => {
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { cancel_at_period_end: true, canceled_at: '2026-10-28T17:00:00.000Z' });
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 200);
  assert.equal(r.body.cancelAtPeriodEnd, true);
  assert.equal(r.body.canceledAt, '2026-10-28T17:00:00.000Z');
  assert.equal(r.body.role, 'pro', 'a cancelled membership inside its paid period is still Pro');
});

test('W3. A FAILED CANCEL-STATE READ MUST NOT BLANK THE PANEL: 200 with the whole row, degraded to not cancelled', async (t) => {
  /* A second table is a second thing that can be down: degrading costs a cancelling customer one sentence, a 503 costs every
   * Pro their whole panel.
   *
   * WHAT THIS COVERS, STATED EXACTLY, BECAUSE IT IS NOT WHAT IT LOOKS LIKE. The stand-in below rejects, but `fetch` here is an
   * async function, so a rejection is what supabase-js receives - and it converts that into a RETURNED error rather than
   * propagating it. So this exercises `membershipStateForAccount`'s `if (error || !data) return null`, NOT the route's
   * try/catch. MEASURED, not assumed: with the catch's body replaced by `throw e`, this test still passes, which is how the
   * difference came to light. The catch is a second guard for a genuine synchronous throw, and nothing in this harness can
   * induce one - see the mutation controls, where making the reader itself throw shows the catch absorbing it. */
  t.mock.method(console, 'error', () => {});
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { cancel_at_period_end: true });
  world.whopThrows = true;
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 200, 'the cancel-state read threw and the panel was lost');
  assert.deepEqual({ role: r.body.role, provider: r.body.provider, hasSubscription: r.body.hasSubscription },
    { role: 'pro', provider: 'whop', hasSubscription: false }, 'the rest of the panel must survive the throw');
  assert.equal(r.body.cancelAtPeriodEnd, false, 'it must degrade TOWARD access: unreadable is not cancelled');
  assert.equal(r.body.canceledAt, null);
  assert.equal('error' in r.body, false, 'the throw reached the outer catch and became a 503');
});

test('W4. a Whop Pro with NO link row (paid before Step 1, or a body with no membership id) reads as not cancelled', async () => {
  reset();
  seedWhop(UID_A);
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 200);
  assert.equal(r.body.provider, 'whop');
  assert.equal(r.body.cancelAtPeriodEnd, false, 'no link row must not invent a cancel state');
});

/* W6/W7 — ONE ACCOUNT, TWO LINK ROWS. The rule dev named after QA found the defect: order by `received_at` descending with
 * `payload_hash` as the tie-break, so the newest membership - the one that last paid - decides the panel.
 *
 * How two rows happen: the link row's key is a hash of the MEMBERSHIP id, so a customer who cancels and later buys again gets a
 * SECOND row rather than an update, and `uncancelled` only ever clears the row its own event names. The first membership's row
 * therefore keeps `cancel_at_period_end: true` for good.
 *
 * WHY THIS IS ASSERTED AT ALL, since the code is now correct: without it, nothing stops the ordering being dropped by somebody
 * tidying the query, and the symptom would be a renewing, paying customer told their access is ending - the same lie this PR
 * exists to remove. The rows below are seeded OLDEST FIRST on purpose, so an unordered query returns the cancelled one. */
test('W6. two link rows: the NEWEST membership decides, not whichever row the table hands back first', async () => {
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { membershipId: 'mem_OLD', received_at: '2026-10-28T10:00:00.000Z', cancel_at_period_end: true, canceled_at: '2026-10-28T10:00:00.000Z' });
  seedMembership(UID_A, { membershipId: 'mem_NEW', received_at: '2026-10-28T18:00:00.000Z', cancel_at_period_end: false });
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 200);
  assert.equal(r.body.cancelAtPeriodEnd, false, 'a resubscribed customer is being told their access is ending');
  assert.equal(r.body.canceledAt, null, 'the old membership\'s cancel date leaked into the panel');
});

test('W7. the same two rows the other way round, and a tie is deterministic', async () => {
  // Seeded newest-first this time: a query that happens to work by seed order must not be what W6 measured.
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { membershipId: 'mem_NEW', received_at: '2026-10-28T18:00:00.000Z', cancel_at_period_end: false });
  seedMembership(UID_A, { membershipId: 'mem_OLD', received_at: '2026-10-28T10:00:00.000Z', cancel_at_period_end: true });
  assert.equal((await subRoute(TOKEN_A)).body.cancelAtPeriodEnd, false);

  /* The newest row CANCELLED must still read as cancelled - the rule is "newest wins", not "renewing wins". Without this, a fix
   * that just preferred an uncancelled row would pass W6 and hide a real cancellation. */
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { membershipId: 'mem_OLD', received_at: '2026-10-28T10:00:00.000Z', cancel_at_period_end: false });
  seedMembership(UID_A, { membershipId: 'mem_NEW', received_at: '2026-10-28T18:00:00.000Z', cancel_at_period_end: true });
  assert.equal((await subRoute(TOKEN_A)).body.cancelAtPeriodEnd, true, 'the newest membership is cancelled and the panel says otherwise');

  /* Same timestamp, different keys: the tie-break makes the answer STABLE. Which of the two wins is dev's choice and not
   * asserted here - determinism is the property that was missing, and two identical calls proving equal is what pins it.
   *
   * AND THE LIMIT OF THAT, MEASURED RATHER THAN GUESSED: removing the `payload_hash` tie-break from the query leaves this
   * assertion GREEN, because the stand-in's sort is stable and hands back the same row either way. So this pins "the route
   * answers the same thing twice", NOT "the query has a tie-break". Only a real Postgres with two rows at the same timestamp
   * can show the difference. Stated here so nobody reads it as coverage it does not have. */
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { membershipId: 'mem_TIE_A', received_at: '2026-10-28T12:00:00.000Z', cancel_at_period_end: true });
  seedMembership(UID_A, { membershipId: 'mem_TIE_B', received_at: '2026-10-28T12:00:00.000Z', cancel_at_period_end: false });
  const first = (await subRoute(TOKEN_A)).body.cancelAtPeriodEnd;
  const second = (await subRoute(TOKEN_A)).body.cancelAtPeriodEnd;
  assert.equal(first, second, 'two identical reads disagreed: the tie-break is not deterministic');
});

test('W5. the second read happens ONLY for a live Whop Pro - never for a free row, a Lemon Squeezy row, or a lapsed Pro', async () => {
  const whopReads = () => calls.filter((c) => c.url.includes('_whop_webhook_events'));
  for (const c of [
    { name: 'a Lemon Squeezy Pro', row: {} as Row },
    { name: 'a free row', row: { role: 'free' } as Row },
    { name: 'a lapsed Whop Pro', row: { billing_provider: 'whop', current_period_end: '2020-01-01T00:00:00.000Z' } as Row },
  ]) {
    reset();
    seed(UID_A, c.row);
    seedMembership(UID_A, { cancel_at_period_end: true });
    const r = await subRoute(TOKEN_A);
    assert.equal(r.status, 200, c.name);
    assert.equal(whopReads().length, 0, `${c.name}: the cancel-state read ran when it should not have`);
    assert.equal(r.body.cancelAtPeriodEnd, false, `${c.name}: a cancel state was reported without being read`);
  }
  // And the positive control: with a live Whop Pro it DOES run, so the three zeros above are not just a broken counter.
  reset();
  seedWhop(UID_A);
  seedMembership(UID_A, { cancel_at_period_end: true });
  const r = await subRoute(TOKEN_A);
  assert.equal(whopReads().length, 1, 'a live Whop Pro must read the cancel state exactly once');
  assert.equal(r.body.cancelAtPeriodEnd, true);
});

test('G4. user isolation: each token sees only its own row', async () => {
  reset();
  seed(UID_A, { current_period_end: '2099-01-01T00:00:00Z' });
  seed(UID_B, { role: 'free', ls_subscription_id: null, ls_status: '', current_period_end: null });
  assert.equal((await subRoute(TOKEN_A)).body.role, 'pro');
  assert.equal((await subRoute(TOKEN_B)).body.role, 'free');
  assert.equal((await subRoute(TOKEN_B)).body.hasSubscription, false);
});

test('G5. a failed read: 503 with a neutral error, never a guessed state', async (t) => {
  t.mock.method(console, 'error', () => {});
  reset();
  seed(UID_A);
  world.dbError = true;
  const r = await subRoute(TOKEN_A);
  assert.equal(r.status, 503);
  assert.equal('canCancel' in r.body, false, 'a failed read must not carry a canCancel');
});

/* ══ S — the settings panel's state-to-text choice (lib/subscriptionPanel.ts) ═════════════════════
 * Written from the rules in the review of e9216cd1, not from the function: a free user must never be told
 * "Active", and a date is only ever shown when it is in the future. The clock is injected. */

const NOW = Date.UTC(2030, 5, 1);
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const panel = (over: Partial<SubPanelInput> = {}): SubPanelInput => ({
  role: 'pro', lsStatus: 'active', currentPeriodEnd: iso(NOW + 30 * DAY), hasSubscription: true, canCancel: true, ...over,
});
const FUTURE = iso(NOW + 30 * DAY);
const PAST = iso(NOW - DAY);

const PANEL_CASES: { name: string; input: SubPanelInput; want: unknown }[] = [
  { name: 'free, never paid', input: panel({ role: 'free', lsStatus: '', currentPeriodEnd: null, hasSubscription: false, canCancel: false }), want: { kind: 'hidden' } },
  { name: 'free, failed payment, id kept', input: panel({ role: 'free', lsStatus: 'past_due', hasSubscription: true, canCancel: false }), want: { kind: 'hidden' } },
  { name: 'free, subscription expired, id kept', input: panel({ role: 'free', lsStatus: 'expired', hasSubscription: true, canCancel: false }), want: { kind: 'hidden' } },
  { name: 'free, id kept, status unknown', input: panel({ role: 'free', lsStatus: null, hasSubscription: true, canCancel: false }), want: { kind: 'hidden' } },
  { name: 'free, id kept, status unpaid', input: panel({ role: 'free', lsStatus: 'unpaid', hasSubscription: true, canCancel: false }), want: { kind: 'hidden' } },
  { name: 'pro, live subscription: Cancel is offered, and the confirm can name the renewal date', input: panel(), want: { kind: 'cancellable', untilDate: FUTURE } },
  { name: 'pro, live subscription, renewal date already PAST: Cancel is offered with no date to name', input: panel({ currentPeriodEnd: PAST }), want: { kind: 'cancellable', untilDate: null } },
  { name: 'pro, live subscription, no renewal date recorded', input: panel({ currentPeriodEnd: null }), want: { kind: 'cancellable', untilDate: null } },
  { name: 'pro, live subscription, renewal date unreadable', input: panel({ currentPeriodEnd: 'not a date' }), want: { kind: 'cancellable', untilDate: null } },
  { name: 'pro, live subscription, renewal date is exactly NOW: not in the future, so no date', input: panel({ currentPeriodEnd: iso(NOW) }), want: { kind: 'cancellable', untilDate: null } },
  { name: 'pro, live subscription, renewal date one millisecond ahead', input: panel({ currentPeriodEnd: iso(NOW + 1) }), want: { kind: 'cancellable', untilDate: iso(NOW + 1) } },
  { name: 'pro, live subscription, server cannot call Lemon Squeezy: status only, no date', input: panel({ canCancel: false }), want: { kind: 'active' } },
  { name: 'pro with no subscription id (admin grant)', input: panel({ hasSubscription: false, lsStatus: '', canCancel: false }), want: { kind: 'managed' } },
  { name: 'pro with no subscription id, status null', input: panel({ hasSubscription: false, lsStatus: null, canCancel: false }), want: { kind: 'managed' } },
  { name: 'pro, cancelled, paid through a FUTURE date', input: panel({ lsStatus: 'cancelled', canCancel: false }), want: { kind: 'cancelled', untilDate: FUTURE } },
  { name: 'pro, cancelled, end date already PAST (inside the backstop): no past date is shown', input: panel({ lsStatus: 'cancelled', currentPeriodEnd: PAST, canCancel: false }), want: { kind: 'cancelled', untilDate: null } },
  { name: 'pro, cancelled, no end date recorded', input: panel({ lsStatus: 'cancelled', currentPeriodEnd: null, canCancel: false }), want: { kind: 'cancelled', untilDate: null } },
  { name: 'pro, cancelled, end date unreadable', input: panel({ lsStatus: 'cancelled', currentPeriodEnd: 'not a date', canCancel: false }), want: { kind: 'cancelled', untilDate: null } },
  { name: 'pro, cancelled, end date is exactly NOW: not in the future, so no date', input: panel({ lsStatus: 'cancelled', currentPeriodEnd: iso(NOW), canCancel: false }), want: { kind: 'cancelled', untilDate: null } },
  { name: 'pro, cancelled, end date one millisecond ahead', input: panel({ lsStatus: 'cancelled', currentPeriodEnd: iso(NOW + 1), canCancel: false }), want: { kind: 'cancelled', untilDate: iso(NOW + 1) } },
];
for (const c of PANEL_CASES) {
  test(`S1. panel: ${c.name}`, () => {
    assert.deepEqual(subscriptionPanelView(c.input, NOW), c.want);
  });
}

test('S2. THE REVIEW\'S BUG, stated as a rule: no FREE user is ever shown "active", "cancellable" or "managed", whatever else the row carries', () => {
  for (const lsStatus of [null, '', 'active', 'past_due', 'expired', 'unpaid', 'paused', 'on_trial']) {
    for (const hasSubscription of [true, false]) {
      for (const canCancel of [true, false]) {
        const v = subscriptionPanelView(panel({ role: 'free', lsStatus, hasSubscription, canCancel }), NOW);
        assert.equal(v.kind, 'hidden', `role free / ${lsStatus} / hasSubscription ${hasSubscription} / canCancel ${canCancel} -> ${JSON.stringify(v)}`);
      }
    }
  }
});

test('S3. futureDateOrNull: only a parseable date strictly in the future comes back', () => {
  assert.equal(futureDateOrNull(null, NOW), null);
  assert.equal(futureDateOrNull(undefined, NOW), null);
  assert.equal(futureDateOrNull('', NOW), null);
  assert.equal(futureDateOrNull('garbage', NOW), null);
  assert.equal(futureDateOrNull(PAST, NOW), null);
  assert.equal(futureDateOrNull(iso(NOW), NOW), null);
  assert.equal(futureDateOrNull(FUTURE, NOW), FUTURE);
});

test('S4. the panel function does not touch its input', () => {
  const frozen = Object.freeze(panel());
  assert.doesNotThrow(() => subscriptionPanelView(frozen, NOW));
});

test('S5. WIRING: the settings page asks the pure function and no longer decides by hand', () => {
  const page = readFileSync(new URL(appRel('app/settings/page.tsx'), import.meta.url), 'utf8');
  assert.match(page, /subscriptionPanelView\(sub\)/, 'the page does not call subscriptionPanelView');
  assert.equal(/sub\.role === 'pro' \|\| sub\.hasSubscription/.test(page), false,
    'the old visibility rule (the one that showed a free user "Active") is back in the page');
});

test('S6. a FREE user whose cancelled subscription has already ended is shown nothing, not "access continues" (fixed in the follow-up)', () => {
  const v = subscriptionPanelView(panel({ role: 'free', lsStatus: 'cancelled', currentPeriodEnd: PAST, hasSubscription: true, canCancel: false }), NOW);
  assert.equal(v.kind, 'hidden', JSON.stringify(v));
});

test('S7. a PRO user who cancelled and is still in grace keeps the cancelled view (the role check moved first, not the cancelled branch away)', () => {
  const v = subscriptionPanelView(panel({ role: 'pro', lsStatus: 'cancelled', currentPeriodEnd: FUTURE, canCancel: false }), NOW);
  assert.deepEqual(v, { kind: 'cancelled', untilDate: FUTURE });
});

/* ── #1630 Step 1: the PROVIDER path, which is the better guard than the response field list ──────────────────
 *
 * THE BUG, live on production the day payments opened: a Whop subscriber has no `ls_subscription_id` - Lemon Squeezy is
 * a rejected gateway - so `hasSubscription` was false and this function fell through to `managed`, "Managed by support".
 * That is what somebody who had just paid $490 saw in their own Settings.
 *
 * S8 asserts the PATH rather than the fields, which is why it is the stronger pin: if `provider` is ever dropped from the
 * response or stops reaching this function, S8 fails as "a paying Whop customer renders as managed" - the original symptom,
 * named - instead of as "a key is missing". */
test('S8. a renewing Whop Pro gets providerManaged, NOT managed - the $490 bug, pinned by its symptom', () => {
  const v = subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop' }), NOW);
  assert.deepEqual(v, { kind: 'providerManaged', untilDate: FUTURE });
  assert.notEqual(v.kind, 'managed', 'a paying Whop customer is being shown "Managed by support"');
});

test('S9. a cancelled Whop Pro gets the access-until view, and the date is its period end', () => {
  const v = subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop', cancelAtPeriodEnd: true }), NOW);
  assert.deepEqual(v, { kind: 'cancelled', untilDate: FUTURE });
});

test('S10. the provider branch is checked BEFORE the Lemon Squeezy ones, so null LS columns cannot decide the view by default', () => {
  /* A Whop row carries no LS id and no LS status. If the LS branches ran first, this would be `managed`; if the row ALSO
   * somehow carried an LS status, intent must still win over the leftover column. */
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: null, currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop' }), NOW).kind, 'providerManaged');
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: 'active', currentPeriodEnd: FUTURE, canCancel: true, provider: 'whop' }), NOW).kind, 'cancellable', 'a Whop member who can cancel here is offered it (#2959)');
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: 'cancelled', currentPeriodEnd: FUTURE, canCancel: true, provider: 'whop' }), NOW).kind, 'cancellable', 'a stale LS status must not outrank the provider');
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: 'cancelled', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop' }), NOW).kind, 'providerManaged');
});

test('S11. the provider path never shows a paid view to a FREE row, and an unknown provider falls back to the old behaviour', () => {
  assert.equal(subscriptionPanelView(panel({ role: 'free', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop' }), NOW).kind, 'hidden', 'the role check must stay first');
  assert.equal(subscriptionPanelView(panel({ role: 'free', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'whop', cancelAtPeriodEnd: true }), NOW).kind, 'hidden');
  /* An absent or unrecognised provider is every row that existed before payments opened, and must behave EXACTLY as before -
   * `provider` is optional precisely so those callers are untouched. Note `hasSubscription: false` is what produces `managed`;
   * with an LS subscription present the same row is `active`, and asserting both is what distinguishes "the whop branch was
   * skipped" from "the whop branch was skipped and something else changed". */
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false }), NOW).kind, 'managed', 'no provider, no LS id: the old managed view');
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false }), NOW).kind, 'active', 'no provider, LS-backed, no key: the old active view');
  assert.equal(subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: FUTURE, canCancel: false, hasSubscription: false, provider: 'lemonsqueezy' }), NOW).kind, 'managed', 'an unknown provider must not take the whop branch');
});

test('S12. a cancelled Whop Pro whose period end has already passed is shown no date rather than a past one', () => {
  const v = subscriptionPanelView(panel({ role: 'pro', lsStatus: '', currentPeriodEnd: '2020-01-01T00:00:00.000Z', canCancel: false, hasSubscription: false, provider: 'whop', cancelAtPeriodEnd: true }), NOW);
  assert.deepEqual(v, { kind: 'cancelled', untilDate: null });
});


/* ══ PRIVACY — what a cancel may put in a log or hand back (found on the first real cancel, 2026-09-26) ═════
 *
 * The first real Cancel on `qa` logged Lemon Squeezy's WHOLE subscription object: the customer's name and
 * email, the card brand and last four digits, and the customer, order and store ids. `redact()` only strips
 * secrets (bearer tokens, JWTs, api_key), so none of that was caught. On production that would be a real
 * customer's identity in Render's logs on every cancel, and the failure path sends the same body to GlitchTip.
 *
 * The fixture below uses the REAL field names of that object (observed, 2026-09-26) with SYNTHETIC values, so a
 * value that leaks is recognisable and nothing here is anyone's data. What is asserted: nothing in
 * NEVER_LOGGED appears in what `cancelSubscription` returns, in the success log line, or in the failure log
 * line on ANY path (a 2xx with the wrong status carries the same object). What may appear is an allow-list:
 * http status, status, cancelled, ends_at, and the product and variant NAME. */

test('L15b. a whitespace-only key counts as unset, and an explicit env bag is read instead of process.env', () => {
  process.env.LEMONSQUEEZY_API_KEY = '   ';
  assert.equal(isLsApiConfigured(), false);
  process.env.LEMONSQUEEZY_API_KEY = LS_KEY;
  assert.equal(isLsApiConfigured({}), false, 'the bag was ignored and the process environment was read');
  assert.equal(isLsApiConfigured({ LEMONSQUEEZY_API_KEY: 'x' }), true);
  assert.equal(isLsApiConfigured({ LEMONSQUEEZY_API_KEY: '  ' }), false);
});

test('V1. /api/version still reports whether the Lemon Squeezy key is set, as a yes or no, and never the key', () => {
  const on = configuredFlags({ LEMONSQUEEZY_API_KEY: LS_KEY }) as Record<string, unknown>;
  assert.equal(on.lsApi, true);
  assert.equal((configuredFlags({}) as Record<string, unknown>).lsApi, false);
  assert.equal((configuredFlags({ LEMONSQUEEZY_API_KEY: '   ' }) as Record<string, unknown>).lsApi, false);
  assert.equal(JSON.stringify(on).includes('stand-in-payload'), false, 'the key is in the version block');
  for (const [k, v] of Object.entries(on)) assert.equal(typeof v, 'boolean', `${k} is not a boolean`);
});
