/* THE CANCEL OF A FOUNDING MEMBER (QA, 28 Dec; #1630 box "A founding member's renewal, cancel, return and switch to yearly": the part "cancel").
 * The REAL cancel route (POST /api/subscription/cancel) and the REAL read (GET /api/subscription) run; the network is a stand-in: an in-memory database (subscription rows, the membership link rows of the events table,
 * the founding-places table) and a recording stand-in of Whop's API. Invented practice values only: a placeholder Whop key and membership ids, example addresses.
 *   K1  a founding MONTHLY member and a founding YEARLY member cancel: Whop is asked once to cancel that membership at the end of the paid period, the link row says cancelled, and NOTHING else changes:
 *       the subscription row (role Pro, the plan, the paid-until date) is not written, the account still reads Pro with its founding plan and the same end date
 *   K2  after the paid time is over (end date past the 48 h grace) the same account reads Free, still marked cancelled, and its founding place is still there: no write to the founding-places table, in either step
 *   K3  a member on a STANDARD plan and one on an old plan cancel by the very same route and rules (the cancel does not look at the plan): the same Whop call, the same untouched row
 * Each cell was shown red by a planted fault (see the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { appRel } from './_appPath.mts';
import { membershipHash } from '../lib/whopGrant.ts';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.WHOP_API_KEY = 'qa-placeholder-whop-key-not-real';
for (const k of ['WHOP_CHECKOUT_MONTHLY', 'WHOP_CHECKOUT_ANNUAL', 'WHOP_CHECKOUT_FORTNIGHTLY', 'WHOP_CHECKOUT_FOUNDING_MONTHLY', 'WHOP_CHECKOUT_FOUNDING_ANNUAL', 'WHOP_CHECKOUT_STANDARD_MONTHLY', 'WHOP_CHECKOUT_STANDARD_ANNUAL']) delete process.env[k];
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Row = Record<string, unknown>;
type Call = { method: string; url: string; body?: string };
const calls: Call[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const DAY = 86_400_000;
const world = { tokens: new Map<string, string>(), subs: new Map<string, Row>(), links: [] as Row[], places: 50 };
const uidOf = (i: number) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
const tokenOf = (i: number) => `qa-token-${i}-not-a-real-jwt`;
function seed(i: number, plan: string, endMs: number) {
  world.tokens.set(tokenOf(i), uidOf(i));
  world.subs.set(uidOf(i), { user_id: uidOf(i), role: 'pro', plan, billing_provider: 'whop', current_period_end: new Date(endMs).toISOString(), trial_ends_at: null });
  world.links.push({ payload_hash: membershipHash(`mem_QA${i}`), event: 'lhq.membership', resource_id: `mem_QA${i}`, received_at: new Date().toISOString(), body: { account_id: uidOf(i), plan, cancel_at_period_end: false, canceled_at: null } });
}
globalThis.fetch = (async (input: unknown, init: { method?: string; headers?: HeadersInit; body?: unknown } = {}) => {
  const url = new URL(String((input as { url?: string })?.url ?? input)); const method = (init.method ?? 'GET').toUpperCase(); const headers = new Headers(init.headers ?? {});
  const body = typeof init.body === 'string' ? init.body : undefined; calls.push({ method, url: url.toString(), body });
  if (url.host === 'api.whop.com') return json({ id: url.pathname.split('/').slice(-2)[0], cancel_at_period_end: true });
  if (url.pathname === '/auth/v1/user') {
    const uid = world.tokens.get((headers.get('authorization') ?? '').replace(/^Bearer /, ''));
    return uid ? json({ id: uid, aud: 'authenticated', role: 'authenticated', email: `${uid}@example.com`, app_metadata: {}, user_metadata: {}, created_at: '2020-01-01T00:00:00Z' }) : json({ code: 401, msg: 'invalid JWT' }, 401);
  }
  const eq = (p: string) => { const v = url.searchParams.get(p); return v === null ? null : v.replace(/^eq\./, ''); };
  if (url.pathname.endsWith('_user_subscriptions')) {
    if (method !== 'GET') { if (method === 'PATCH') { const r = world.subs.get(eq('user_id') ?? ''); if (r) Object.assign(r, JSON.parse(body ?? '{}')); } return new Response(null, { status: 201 }); }   /* BB1: the stand-in applies the one write the cancel makes, so the next read sees the mark */
    const row = world.subs.get(eq('user_id') ?? ''); if (!row) return json([]);
    const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim()); return json([cols[0] === '*' ? row : Object.fromEntries(cols.map((c) => [c, row[c]]))]);
  }
  if (url.pathname.endsWith('_whop_webhook_events')) {
    if (method === 'PATCH') { const r = world.links.find((x) => x.payload_hash === eq('payload_hash')); if (r) r.body = (JSON.parse(body ?? '{}') as { body: unknown }).body; return new Response(null, { status: 204 }); }
    if (method !== 'GET') return new Response(null, { status: 201 });
    const wantEvent = eq('event'), wantKey = eq('payload_hash'), wantAccount = eq('body->>account_id');
    const m = world.links.filter((r) => (wantEvent === null || r.event === wantEvent) && (wantKey === null || r.payload_hash === wantKey) && (wantAccount === null || (r.body as { account_id?: unknown }).account_id === wantAccount));
    const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim());
    return json(m.map((r) => (cols[0] === '*' ? r : Object.fromEntries(cols.map((c) => [c, r[c]])))));
  }
  if (url.pathname.endsWith('_founding_places')) {
    if (method === 'HEAD' || method === 'GET') return new Response(null, { status: 200, headers: { 'content-range': `*/${world.places}`, 'content-type': 'application/json' } });
    return new Response(null, { status: 201 });
  }
  throw new Error(`stand-in got an unexpected request: ${method} ${url}`);
}) as typeof fetch;

const cancelAs = async (i: number) => {
  const { POST } = await import(appRel('app/api/subscription/cancel/route.ts'));
  const res = await POST(new Request('http://x/api/subscription/cancel', { method: 'POST', headers: { Authorization: `Bearer ${tokenOf(i)}`, 'content-type': 'application/json' }, body: '{}' }) as never);
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
};
const readAs = async (i: number) => {
  const { GET } = await import(appRel('app/api/subscription/route.ts'));
  const res = await GET(new Request('http://x/api/subscription', { method: 'GET', headers: { Authorization: `Bearer ${tokenOf(i)}` } }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const writes = (pat: RegExp) => calls.filter((c) => pat.test(c.url) && c.method !== 'GET' && c.method !== 'HEAD');
const whopCalls = () => calls.filter((c) => new URL(c.url).host === 'api.whop.com');
const linkOf = (i: number) => world.links.find((r) => (r.body as { account_id?: unknown }).account_id === uidOf(i))!.body as { cancel_at_period_end: boolean; canceled_at: string | null };

for (const [name, plan, i] of [['K1 monthly', 'founding_monthly', 1], ['K1b yearly', 'founding_annual', 2]] as const) {
  test(`${name}: a founding ${plan.slice(9)} member cancels: Whop is asked once, the link says cancelled, the paid time and the plan are untouched, and after the end the account reads Free with its place kept`, async () => {
    calls.length = 0; const end = Date.now() + 20 * DAY; seed(i, plan, end); const endIso = new Date(end).toISOString();
    const r = await cancelAs(i); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(whopCalls().length, 1, 'Whop is asked once'); assert.match(whopCalls()[0].url, new RegExp(`/memberships/mem_QA${i}/cancel$`)); assert.equal(whopCalls()[0].method, 'POST'); assert.match(whopCalls()[0].body ?? '', /"cancel_at_period_end":true/);
    assert.equal(linkOf(i).cancel_at_period_end, true, 'the link row says cancelled'); assert.ok(linkOf(i).canceled_at, 'and when');
    { const w = writes(/_user_subscriptions/); assert.equal(w.length, 1, 'the subscription row is written once'); assert.deepEqual(JSON.parse(w[0].body ?? '{}'), { cancel_at_period_end: true }, 'only the cancel mark is written: paid time and plan are untouched'); } assert.equal(writes(/_founding_places/).length, 0, 'the founding places are not written');
    const now = await readAs(i); assert.equal(now.status, 200);
    assert.equal(now.body.role, 'pro', 'still Pro: the paid time is kept to the end'); assert.equal(now.body.plan, plan); assert.equal(now.body.currentPeriodEnd, endIso); assert.equal(now.body.cancelAtPeriodEnd, true);
    /* BB1: one hour after the end a cancelled plan is Free at once: no 48 h grace once cancelled (the mark came from the writer above) */
    world.subs.set(uidOf(i), { ...world.subs.get(uidOf(i)), current_period_end: new Date(Date.now() - 3_600_000).toISOString() });
    const justAfter = await readAs(i); assert.equal(justAfter.status, 200); assert.equal(justAfter.body.role, 'free', 'one hour after the end: Free at once');
    /* K2: the paid time is over, the 48 h grace as well */
    world.subs.set(uidOf(i), { ...world.subs.get(uidOf(i)), current_period_end: new Date(Date.now() - 3 * DAY).toISOString() });
    const later = await readAs(i); assert.equal(later.status, 200); assert.equal(later.body.role, 'free', 'after the end: Free'); assert.equal(later.body.cancelAtPeriodEnd, true, 'still marked cancelled');
    assert.equal(writes(/_founding_places/).length, 0, 'the founding place is not given back: nothing was written to the founding places, in either step'); assert.equal(writes(/_user_subscriptions/).length, 1, 'still only the one cancel-mark write');
  });
}

test('K3: a standard member and an old-plan member cancel by the same route and the same rules', async () => {
  for (const [plan, i] of [['standard_monthly', 3], ['standard_annual', 4], ['monthly', 5]] as const) {
    calls.length = 0; seed(i, plan, Date.now() + 20 * DAY);
    const r = await cancelAs(i); assert.equal(r.status, 200, `${plan}: ${JSON.stringify(r.body)}`); assert.equal(whopCalls().length, 1, `${plan}: Whop is asked once`); assert.equal(linkOf(i).cancel_at_period_end, true, `${plan}: cancelled`);
    { const w = writes(/_user_subscriptions/); assert.equal(w.length, 1, `${plan}: one write`); assert.deepEqual(JSON.parse(w[0].body ?? '{}'), { cancel_at_period_end: true }, `${plan}: only the cancel mark`); }
  }
});
