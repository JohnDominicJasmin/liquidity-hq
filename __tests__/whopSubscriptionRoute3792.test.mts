/* QA, #3792 row 362, the route: GET /api/subscription for a LAPSED account with an open renewal failure asks Whop ONCE whether the membership can still be charged.
 * The REAL route runs; the network is in memory (the subscription row, the membership link rows) and a stand-in of Whop's API (placeholder key, placeholder membership ids, example addresses). No Whop call is made, nothing is bought.
 *   R1 Whop answers "canceled": no unpaid-renewal line (paymentFailed false), canCancel false, cancelAtPeriodEnd true, exactly one Whop read, the stop is recorded on the link
 *   R2 Whop answers "past_due": the line stays (paymentFailed true), one Whop read, NOTHING is written
 *   R3 Whop does not answer (timeout 2.5 s): the same as past_due
 *   R4 an active paid account (not lapsed): no Whop read at all, role pro
 *   R5 a lapsed account with no open renewal failure: no Whop read
 *   R6 a lapsed account whose newest link is already set to stop: no Whop read
 * Each cell is proven by a planted fault (qa plant batch). */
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
const whop = { mode: 'canceled' as string };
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
  if (url.host === 'api.whop.com') {
    if (method === 'GET') {
      const id = url.pathname.split('/').pop() as string;
      if (whop.mode === 'timeout') return await new Promise<Response>((_res, rej) => { (init as { signal?: AbortSignal }).signal?.addEventListener('abort', () => rej(new DOMException('timed out', 'TimeoutError'))); });
      return json({ id, status: whop.mode, cancel_at_period_end: false });
    }
    return json({ id: url.pathname.split('/').slice(-2)[0], cancel_at_period_end: true });
  }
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

const readAs = async (i: number) => {
  const { GET } = await import(appRel('app/api/subscription/route.ts'));
  const res = await GET(new Request('http://x/api/subscription', { method: 'GET', headers: { Authorization: `Bearer ${tokenOf(i)}` } }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const writes = (pat: RegExp) => calls.filter((c) => pat.test(c.url) && c.method !== 'GET' && c.method !== 'HEAD');
const whopReads = () => calls.filter((c) => new URL(c.url).host === 'api.whop.com' && c.method === 'GET');
const linkOf = (i: number) => world.links.find((r) => (r.body as { account_id?: unknown }).account_id === uidOf(i))!.body as { cancel_at_period_end: boolean; canceled_at: string | null };
/** a Whop Pro whose paid period ended `agoDays` days ago, its newest membership open, with a renewal failure `failedDaysBeforeEnd` days before the end (null: none) */
function seedLapsed(i: number, agoDays: number, failedDaysBeforeEnd: number | null, stopped = false) {
  const end = Date.now() - agoDays * DAY; world.tokens.set(tokenOf(i), uidOf(i));
  world.subs.set(uidOf(i), { user_id: uidOf(i), role: 'pro', plan: 'monthly', billing_provider: 'whop', current_period_end: new Date(end).toISOString(), trial_ends_at: null });
  world.links.push({ payload_hash: membershipHash(`mem_QA${i}`), event: 'lhq.membership', resource_id: `mem_QA${i}`, received_at: new Date().toISOString(), body: { account_id: uidOf(i), plan: 'monthly', cancel_at_period_end: stopped, canceled_at: stopped ? new Date(end).toISOString() : null, ...(failedDaysBeforeEnd === null ? {} : { payment_failed_at: new Date(end - failedDaysBeforeEnd * DAY).toISOString() }) } });
}

test('R1. Whop says the membership is canceled: no unpaid line, one Whop read, the stop is recorded', async () => {
  calls.length = 0; whop.mode = 'canceled'; seedLapsed(11, 3, 1);
  const r = await readAs(11); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.paymentFailed, false, 'the unpaid-renewal line must go when Whop says the membership is over'); assert.equal(r.body.canCancel, false, 'nothing left to cancel'); assert.equal(r.body.cancelAtPeriodEnd, true); assert.equal(r.body.role, 'free', 'access is Free');
  assert.equal(whopReads().length, 1, 'exactly one Whop read'); assert.match(whopReads()[0].url, /\/memberships\/mem_QA11$/);
  assert.equal(linkOf(11).cancel_at_period_end, true, 'the stop is recorded on the link'); assert.ok(linkOf(11).canceled_at, 'with its time');
});
test('R2. Whop says past_due: the unpaid line stays and nothing is written', async () => {
  calls.length = 0; whop.mode = 'past_due'; seedLapsed(12, 3, 1);
  const r = await readAs(12); assert.equal(r.status, 200); assert.equal(r.body.paymentFailed, true, 'the line stays while Whop can still charge'); assert.equal(r.body.canCancel, true); assert.equal(r.body.cancelAtPeriodEnd, false);
  assert.equal(whopReads().length, 1, 'one Whop read'); assert.equal(writes(/_whop_webhook_events|_user_subscriptions/).length, 0, 'nothing is written'); assert.equal(linkOf(12).cancel_at_period_end, false);
});
test('R3. Whop does not answer in time: as past_due (the line stays, nothing written)', async () => {
  calls.length = 0; whop.mode = 'timeout'; seedLapsed(13, 3, 1);
  const t0 = Date.now(); const r = await readAs(13); const took = Date.now() - t0;
  assert.equal(r.status, 200); assert.equal(r.body.paymentFailed, true, 'no answer is not "over"'); assert.equal(whopReads().length, 1); assert.equal(writes(/_whop_webhook_events|_user_subscriptions/).length, 0, 'nothing is written');
  assert.ok(took >= 2_000 && took < 30_000, `the read waits for its 2.5 s timeout and then answers (${took} ms)`);
});
test('R4. an active paid account makes no Whop read', async () => {
  calls.length = 0; whop.mode = 'canceled'; const i = 14; world.tokens.set(tokenOf(i), uidOf(i));
  world.subs.set(uidOf(i), { user_id: uidOf(i), role: 'pro', plan: 'monthly', billing_provider: 'whop', current_period_end: new Date(Date.now() + 1 * DAY).toISOString(), trial_ends_at: null });   /* inside its paid period, the renewal already failed and is still open (failure one day ago, end in one day): the failure is OPEN by the 3-day rule, so only the lapsed-account condition keeps Whop unasked */
  world.links.push({ payload_hash: membershipHash(`mem_QA${i}`), event: 'lhq.membership', resource_id: `mem_QA${i}`, received_at: new Date().toISOString(), body: { account_id: uidOf(i), plan: 'monthly', cancel_at_period_end: false, canceled_at: null, payment_failed_at: new Date(Date.now() - DAY).toISOString() } });
  const r = await readAs(i); assert.equal(r.status, 200); assert.equal(r.body.role, 'pro'); assert.equal(whopReads().length, 0, 'an account inside its paid period must not ask Whop');
});
test('R5. a lapsed account with no open renewal failure makes no Whop read', async () => {
  calls.length = 0; whop.mode = 'canceled'; seedLapsed(15, 3, null);
  const r = await readAs(15); assert.equal(r.status, 200); assert.equal(r.body.paymentFailed, false); assert.equal(whopReads().length, 0, 'no failure, no question');
  calls.length = 0; seedLapsed(16, 3, 10);   /* a failure 10 days before the end is not open (window 3 days) */
  const r2 = await readAs(16); assert.equal(r2.body.paymentFailed, false); assert.equal(whopReads().length, 0, 'a failure older than the window is not open');
});
test('R6. a lapsed account whose membership is already set to stop makes no Whop read', async () => {
  calls.length = 0; whop.mode = 'canceled'; seedLapsed(17, 3, 1, true);
  const r = await readAs(17); assert.equal(r.status, 200); assert.equal(r.body.paymentFailed, false); assert.equal(r.body.cancelAtPeriodEnd, true); assert.equal(whopReads().length, 0, 'nothing open: nothing to ask');
});
