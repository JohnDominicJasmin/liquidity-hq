/* WHAT EACH PLAN BRINGS IN, IN THE /OPS FIGURES (QA, 28 Dec; #1630 box "/ops revenue figures (lib/aiCost.ts): the price each member really pays").
 *   R1  lib/aiCost.ts revenuePerMonthUsd for every plan a row can record: the old three (monthly 49, yearly 490/12, two-week 20 x 26 / 12) and the four new (founding 19 and 190/12, standard 29 and 290/12);
 *       a free account 0; a Pro row with no recorded plan (or a name nobody expected) is counted at the monthly 49 "as before" (the code's own words)
 *   R2  the real route GET /api/ops/ai-cost with one paying member on each of the seven plans: its revenueMonthly is that plan's figure; a lapsed founding member and a hand-given founding Pro bring 0
 * The database is a stand-in (an in-memory answer to the few tables the route reads), as in statusHelpGroupN.test.mts, which this file's stand-in follows. Invented practice values only. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { PLAN_IDS, planUsdPerMonth } from '../lib/pricing.ts';
import { revenuePerMonthUsd, PRO_PRICE_USD_PER_MONTH_BY_PLAN, PRO_PRICE_USD_PER_MONTH } from '../lib/aiCost.ts';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
delete process.env.ADMIN_EMAILS; delete process.env.OPS_SECOND_FACTOR_OFF;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const WANT: Record<string, number> = {
  monthly: 49, annual: 490 / 12, fortnightly: (20 * 26) / 12,
  founding_monthly: 19, founding_annual: 190 / 12, standard_monthly: 29, standard_annual: 290 / 12,
};
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('R1. revenuePerMonthUsd per plan: the old three, the four new, free, and a row with no recorded plan', () => {
  assert.deepEqual([...PLAN_IDS].sort(), Object.keys(WANT).sort(), 'the seven plans a row can record');
  for (const [plan, want] of Object.entries(WANT)) {
    assert.ok(close(revenuePerMonthUsd('pro', plan), want), `${plan}: ${revenuePerMonthUsd('pro', plan)} (want ${want})`);
    assert.ok(close(PRO_PRICE_USD_PER_MONTH_BY_PLAN[plan as keyof typeof PRO_PRICE_USD_PER_MONTH_BY_PLAN], want), `${plan}: the table`);
    assert.ok(close(planUsdPerMonth(plan as never), want), `${plan}: lib/pricing`);
    assert.equal(revenuePerMonthUsd('free', plan), 0, `${plan}: a free account brings nothing`);
  }
  for (const odd of [null, undefined, '', 'Monthly', 'founding', 'founding_weekly', 42, {}]) assert.equal(revenuePerMonthUsd('pro', odd), 49, `a Pro row with plan ${JSON.stringify(odd)} is counted at the monthly 49`);
  assert.equal(PRO_PRICE_USD_PER_MONTH, 49); assert.equal(revenuePerMonthUsd(null, 'monthly'), 0); assert.equal(revenuePerMonthUsd(undefined, 'founding_monthly'), 0);
});

/* ───────────── the stand-in network for R2 ───────────── */
const DAY = 86_400_000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = { subs: [] as Record<string, unknown>[], calls: [] as Record<string, unknown>[] };
const realFetch = globalThis.fetch;
const ADMIN = '77777777-7777-4777-8777-777777777777';
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.url}`);
  if (url.pathname === '/auth/v1/user') return json(200, { id: ADMIN, email: 'qa-admin@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', aud: 'authenticated', role: 'authenticated' });
  if (url.pathname.startsWith('/auth/v1/admin/users/')) { const id = url.pathname.split('/').pop()!; return json(200, { id, email: `${id.slice(0, 4)}@example.test`, aud: 'authenticated' }); }
  const table = url.pathname.replace('/rest/v1/', '');
  if (table === 'rpc/lhq_ai_spend_all_since' || table === 'rpc/lhq_dev_ai_spend_all_since') return json(200, [{ cost: '1', null_search: 0, null_other: 0 }]);
  if (table.endsWith('admin_users')) { const rows = [{ role: 'owner', active: true }]; return json(200, (req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? rows[0] : rows); }
  const offset = Number(url.searchParams.get('offset') ?? 0), limit = Number(url.searchParams.get('limit') ?? 1000);
  if (table.endsWith('user_subscriptions')) return json(200, world.subs.slice(offset, offset + Math.min(limit, 1000)));
  if (table.endsWith('ai_call_log')) return json(200, world.calls.slice(offset, offset + Math.min(limit, 1000)));
  return json(200, []);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${part({ alg: 'ES256' })}.${part({ sub: ADMIN, aal: 'aal2' })}.sig`;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString(), ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
const uid = (i: number) => `${String(i).padStart(8, '0')}-3333-4333-8333-333333333333`;

test('R2. the route: a paying member on each of the seven plans brings that plan\'s figure; a lapsed founding member and a hand-given one bring 0', async () => {
  const ops = await import('../app/api/ops/ai-cost/route.ts') as { GET: (r: Request) => Promise<Response> };
  const plans = Object.keys(WANT);
  world.subs = plans.map((plan, i) => ({ user_id: uid(i + 1), role: 'pro', plan, current_period_end: ahead(20 * DAY), billing_provider: 'whop', whop_membership_id: `mem_${i}` }));
  world.subs.push({ user_id: uid(20), role: 'pro', plan: 'founding_monthly', current_period_end: ago(10 * DAY), billing_provider: 'whop', whop_membership_id: 'mem_lapsed' });
  world.subs.push({ user_id: uid(21), role: 'pro', plan: 'founding_annual', current_period_end: null, granted_by: 'admin', whop_membership_id: null, boomfi_subscription_id: null, payment_processor: null });
  world.calls = [...plans.map((_, i) => uid(i + 1)), uid(20), uid(21)].map((u, i) => ({ id: i + 1, user_id: u, call_type: 'quick', cost_usd: 0.5, created_at: ago(DAY / 2) }));
  const r = await ops.GET(new Request('http://localhost/api/ops/ai-cost', { headers: { Authorization: `Bearer ${token}` } }));
  assert.equal(r.status, 200);
  const rev = Object.fromEntries(((await r.json()) as { topSpenders: { userId: string; revenueMonthly: number }[] }).topSpenders.map((s) => [s.userId, s.revenueMonthly]));
  plans.forEach((plan, i) => assert.ok(close(rev[uid(i + 1)], WANT[plan]), `${plan}: the card says ${rev[uid(i + 1)]}, the plan brings ${WANT[plan]}`));
  assert.equal(rev[uid(20)], 0, 'a lapsed founding member brings nothing'); assert.equal(rev[uid(21)], 0, 'a hand-given founding Pro brings nothing');
});
