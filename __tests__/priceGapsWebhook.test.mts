/* THE PAYMENT WEBHOOK FOR THE SEVEN PLANS AND THE FOUNDING PLACES (QA, 28 Dec; #1630 boxes "Webhook: the four new plans are read as monthly or yearly, and the old three still are", "At 50 paying members ...",
 * "Member 50 gets $19, member 51 gets $29; two people buying place 50 at the same moment", "A founding member's renewal ...").
 *
 * THE REAL ROUTE RUNS: `POST` of app/api/whop/webhook/route.ts is called with real NextRequests signed the Standard Webhooks way by a secret made in this file. Only the network is a stand-in, as in
 * whopWebhookGrant.test.mts (whose stand-in this file starts from): an in-memory PostgREST that knows the events table, the subscriptions table, the lookup function, users, and (new here) the
 * founding-places table with its one unique key, and a recording stand-in of Whop's plan API. Invented practice values only: placeholder plan ids, example addresses, a placeholder key.
 *
 *   W1  each of the seven plans grants Pro with its OWN name and length (the old three: two weeks, a month, a year; the four new: a month or a year)
 *   W2  a founding payment takes its person's place ONCE: a renewal, a switch to yearly and the same payment again leave the count; standard and legacy payments take none
 *   W3  the 50th person: the count reaches 50, the "places full" mail is sent once, the two founding plans are asked to hide on Whop, the payer is Pro on the founding plan
 *   W4  an old founding link used after 50 (place 51): the payment still grants, keeps the founding plan and price, the place is written, the mail is sent again (decided by PM, 28 Dec)
 *   W5  two payers at place 50 at the same moment: both are granted the founding plan (decided by PM, 28 Dec); the count and the mails are PRINTED
 *   W6  a test or owner account's place is written excluded: the count does not move, no mail, the account is still Pro on its plan
 *   W7  a renewal before the end counts from the stored end; after the end from now (founding yearly)
 *   W8  a founding payment whose plan id is not in the configured table, or which is shared with another plan, is NOT granted and takes no place
 * Each cell was shown red by a planted fault (see the PR). */
import test, { after } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs, { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { configuredFlags } from '../lib/configured.ts';
import { extendedPeriodEnd, whopPlanTable } from '../lib/whopEntitlement.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripTsComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/* Sentry, stood in for: under plain Node its package entry has no captureException (it is built for Next's bundler), so lib/apiError.ts
 * would throw where it reports in the app. The stand-in records the calls, which is also how the tests see a "needs manual review" report. */
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
/* The mail module, stood in for (142y): the route only needs the two senders. The stand-in records every call to sendProWaitingEmail and answers as the test says (globalThis.__qaMailMode: 'false' is what the real one returns when no Brevo key is set, 'true' is a sent mail, 'throw' is a mail service that blows up). */
const mailStub = "export const sendFoundingPlacesAlertEmail = async (a) => { (globalThis.__qaAlert ??= []).push(a); return true; }; export const sendPaymentFailedEmail = async () => false; export const sendProWaitingEmail = async (a) => { (globalThis.__qaMail ??= []).push(a); const m = globalThis.__qaMailMode ?? 'false'; if (m === 'throw') throw new Error('mail boom'); return m === 'true'; };";
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     if (specifier === '@/lib/email') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(mailStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const mail = () => ((globalThis as unknown as { __qaMail?: Array<{ to: string; why: string }> }).__qaMail ??= []);
const mailMode = (m: 'false' | 'true' | 'throw') => { (globalThis as unknown as { __qaMailMode?: string }).__qaMailMode = m; };
const alerts = () => ((globalThis as unknown as { __qaAlert?: Array<{ taken: number; seats: number; hidden: boolean }> }).__qaAlert ??= []);
const sentry = () => ((globalThis as unknown as { __qaSentry?: unknown[][] }).__qaSentry ??= []);

const SUPABASE = 'http://supabase.invalid';
const SECRET = 'ws_qa_fixture_secret_not_real';
const PLAN = { m: 'plan_QA_MONTHLY', a: 'plan_QA_ANNUAL', f: 'plan_QA_FORTNIGHTLY', fm: 'plan_QAFOUNDM01', fa: 'plan_QAFOUNDA01', sm: 'plan_QASTANDM01', sa: 'plan_QASTANDA01' };
const TEST_PLAN = 'plan_Lt14d8fRCCBIa';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const USER_EMAIL = 'buyer@example.test';

/* ── the stand-in database ─────────────────────────────────────────────── */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Fail = null | 'rpc' | 'auth' | 'subsRead' | 'earliest' | 'subsWrite';
const db = {
  events: new Map<string, Record<string, unknown>>(), subs: new Map<string, Record<string, unknown>>(),
  users: new Map<string, { id: string; email: string; email_confirmed_at: string | null }>(),
  places: new Map<string, { excluded: boolean }>(), whopCalls: [] as string[], writes: [] as string[], tables: new Set<string>(), fail: null as Fail, seq: 0, failDelete: false as false | 'delivery' | 'all',
  /* #2320: how the atomic extend answers. null = the function is not installed (404 PGRST202), so the old read-compute-write path runs; the rest are what the database function can say. */
  extend: null as null | 'granted' | 'admin' | 'error', extendArgs: [] as Record<string, unknown>[],
  reset() {
    this.places.clear(); this.whopCalls = []; this.events.clear(); this.subs.clear(); this.users.clear(); this.writes = []; this.tables.clear(); this.fail = null; this.failDelete = false; this.seq = 0; this.extend = null; this.extendArgs = [];
    this.users.set(USER_ID, { id: USER_ID, email: USER_EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z' });
  },
};
const T = (n: string) => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_') + n;

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.hostname === 'api.whop.com') { db.whopCalls.push(`${req.method} ${url.pathname} ${await req.text()}`); return json(200, { id: 'ok' }); }   /* Whop's plan API, recorded: only the hide of the founding plans may call it */
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const p = url.pathname;
  const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  const q = url.searchParams;
  const eq = (k: string) => (q.get(k) ?? '').replace(/^eq\./, '');
  const out = (rows: Record<string, unknown>[], status = 200) => single ? (rows.length === 1 ? json(status, rows[0]) : json(406, { code: 'PGRST116', message: 'no/many rows' })) : json(status, rows);

  const adm = p.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
  if (adm) {
    if (db.fail === 'auth') return json(500, { message: 'auth boom' });
    const u = db.users.get(adm[1]); return u ? json(200, u) : json(404, { message: 'User not found' });
  }

  const rpc = p.match(/^\/rest\/v1\/rpc\/(.+)$/);
  if (rpc) {
    if (/extend_subscription(_keep_trial)?$/.test(rpc[1])) {
      const args = JSON.parse(await req.text()) as Record<string, unknown>;
      /* #3778: the grant asks lhq_extend_subscription_keep_trial first. Where nothing is installed it is missing like the old one (the code then falls back to the old name, which is what these cells count); where the stand-in answers, the new name is the one call. */
      if (/_keep_trial$/.test(rpc[1]) && db.extend === null) return json(404, { code: 'PGRST202', message: 'Could not find the function' });
      db.extendArgs.push({ fn: rpc[1], ...args });
      if (db.extend === null) return json(404, { code: 'PGRST202', message: 'Could not find the function' });   // not installed here: the fallback path is what most cells exercise
      if (db.extend === 'error') return json(500, { code: 'XX000', message: 'extend boom' });
      if (db.extend === 'admin') return json(200, [{ outcome: 'admin_grant', period_end: null }]);
      const end = new Date(Date.now() + (Number(args.p_months) * 30 + Number(args.p_days)) * 86400_000).toISOString();
      db.subs.set(String(args.p_user_id), { user_id: args.p_user_id, role: 'pro', current_period_end: end, billing_provider: args.p_provider, plan: args.p_plan });   // what the one statement would have done
      return json(200, [{ outcome: 'granted', period_end: end }]);
    }
    assert.equal(rpc[1], process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_user_id_by_email' : 'lhq_user_id_by_email');
    if (db.fail === 'rpc') return json(500, { code: 'XX000', message: 'rpc boom' });
    const { p_email } = JSON.parse(await req.text());
    const hit = [...db.users.values()].find((u) => u.email === p_email);
    return json(200, hit ? hit.id : null);
  }

  const table = p.replace('/rest/v1/', '');
  db.tables.add(table);
  if (table === T('whop_webhook_events')) {
    if (req.method === 'POST') {
      const row = JSON.parse(await req.text());
      if (db.events.has(row.payload_hash)) return json(409, { code: '23505', message: 'duplicate key' });
      db.events.set(row.payload_hash, { ...row, received_at: new Date(Date.now() + db.seq++).toISOString() });
      db.writes.push('events:insert');
      return out([{ payload_hash: row.payload_hash }], 201);
    }
    if (req.method === 'GET') {
      if (db.fail === 'earliest') return json(500, { code: 'XX000', message: 'earliest boom' });
      let rows = [...db.events.values()];
      if (q.get('event')) rows = rows.filter((r) => r.event === eq('event'));
      if (q.get('resource_id')) rows = rows.filter((r) => r.resource_id === eq('resource_id'));
      /* THE FAKE MUST HONOUR THE FILTER THE ROUTE SENDS, or a read for ONE delivery answers with every row and any cell about "was this delivery seen" measures the fake, not the code (#2423: G5b and
         R2 were red for exactly that reason). payload_hash=eq.<h> and payload_hash=in.(<h1>,<h2>,...) (PostgREST: values may be double-quoted). An unknown operator throws, so a new filter cannot pass silently. */
      const ph = q.get('payload_hash');
      if (ph) {
        const m = /^(eq|in)\.(.*)$/.exec(ph);
        if (!m) throw new Error(`stand-in does not know the payload_hash filter ${ph}`);
        const want = m[1] === 'eq' ? [m[2]] : m[2].replace(/^\(/, '').replace(/\)$/, '').split(',').map((x) => x.replace(/^"|"$/g, ''));
        rows = rows.filter((r) => want.includes(String(r.payload_hash)));
      }
      rows.sort((a, b) => String(a.received_at).localeCompare(String(b.received_at)) || String(a.payload_hash).localeCompare(String(b.payload_hash)));
      if (q.get('limit')) rows = rows.slice(0, Number(q.get('limit')));
      return out(rows.map((r) => ({ payload_hash: r.payload_hash, received_at: r.received_at, event: r.event, body: r.body })));
    }
    /* failDelete: 'delivery' fails ONLY the delete of the stored DELIVERY record (the route's cleanup after a failed grant); 'all' fails every delete, the applied marker's own undo included. Independent of db.fail so both can be on at once. */
    if (req.method === 'DELETE' && db.failDelete) {
      const isBookkeeping = String(db.events.get(eq('payload_hash'))?.event ?? '').startsWith('lhq.');
      if (db.failDelete === 'all' || !isBookkeeping) { db.writes.push('events:delete-failed'); return json(500, { code: 'XX000', message: 'delete boom' }); }
    }
    /* #2477: the marker is stamped by an UPDATE of its body, and the take-over deletes with `body->>state=eq.failed` in the filter - the stand-in must honour BOTH, or a take-over would delete a healthy marker here and this file would say nothing. */
    if (req.method === 'PATCH') {
      const row = db.events.get(eq('payload_hash'));
      if (!row) return out([], 200);
      const patch = JSON.parse(await req.text()); db.events.set(eq('payload_hash'), { ...row, ...patch }); db.writes.push('events:patch');
      return new Response(null, { status: 204 });
    }
    if (req.method === 'DELETE' && q.get('body->>state')) {
      const want = /^eq\.(.*)$/.exec(q.get('body->>state') ?? '')?.[1]; const row = db.events.get(eq('payload_hash'));
      if (row && (row.body as { state?: unknown } | null)?.state === want) { db.events.delete(eq('payload_hash')); db.writes.push('events:delete-failed-marker'); }
      return new Response(null, { status: 204 });
    }
    if (req.method === 'DELETE') { db.events.delete(eq('payload_hash')); db.writes.push('events:delete'); return new Response(null, { status: 204 }); } // a 204 has no body; json(204, null) threw, so every delete read as failed
  }
  if (table === T('founding_places')) {
    if (req.method === 'HEAD' || req.method === 'GET') {
      const n = [...db.places.values()].filter((r) => r.excluded === (eq('excluded') === 'true')).length;
      return new Response(null, { status: 200, headers: { 'content-range': `*/${n}`, 'content-type': 'application/json' } });
    }
    if (req.method === 'POST') {
      const row = JSON.parse(await req.text()) as { place_key: string; excluded?: boolean };
      if (db.places.has(row.place_key)) return json(409, { code: '23505', message: 'duplicate key' });
      db.places.set(row.place_key, { excluded: row.excluded === true }); db.writes.push('places:insert');
      return json(201, null);
    }
  }
  if (table === T('user_subscriptions')) {
    if (req.method === 'GET') {
      if (db.fail === 'subsRead') return json(500, { code: 'XX000', message: 'subs read boom' });
      const r = db.subs.get(eq('user_id')); return out(r ? [r] : []);
    }
    if (req.method === 'POST') {
      if (db.fail === 'subsWrite') return json(500, { code: 'XX000', message: 'boom' });
      const row = JSON.parse(await req.text()); db.subs.set(row.user_id, { ...(db.subs.get(row.user_id) ?? {}), ...row });
      db.writes.push(`subs:upsert:${JSON.stringify(Object.keys(row).sort())}`);
      return json(201, null);
    }
  }
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

/* ── helpers ───────────────────────────────────────────────────────────── */

function env(over: Record<string, string | undefined> = {}) {
  const e: Record<string, string | undefined> = {
    WHOP_WEBHOOK_SECRET: SECRET, NEXT_PUBLIC_SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
    WHOP_PLAN_ID_MONTHLY: PLAN.m, WHOP_PLAN_ID_ANNUAL: PLAN.a, WHOP_PLAN_ID_FORTNIGHTLY: PLAN.f, WHOP_PLAN_ID_FOUNDING_MONTHLY: PLAN.fm, WHOP_PLAN_ID_FOUNDING_ANNUAL: PLAN.fa, WHOP_PLAN_ID_STANDARD_MONTHLY: PLAN.sm, WHOP_PLAN_ID_STANDARD_ANNUAL: PLAN.sa, WHOP_API_KEY: 'qa-placeholder-key-not-real', PRICING_EXCLUDED_ACCOUNT_IDS: undefined, WHOP_COMPANY_ID: undefined, WHOP_TEST_PLAN_ID: undefined, ...over,
  };
  for (const [k, v] of Object.entries(e)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
let n = 0;
/* The route reads WHOP_WEBHOOK_SECRET once, when it first loads, so each environment gets its own import of the route. */
async function load(over: Record<string, string | undefined> = {}) {
  env(over);
  const mod = await import(`../app/api/whop/webhook/route.ts?x=${Date.now()}-${n++}`);
  return mod.POST as (r: NextRequest) => Promise<Response>;
}
function req(body: string, o: { id?: string; ts?: number; sig?: string | null } = {}) {
  const id = o.id ?? `msg_${n++}`; const ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  const sig = o.sig === undefined ? 'v1,' + crypto.createHmac('sha256', SECRET).update(`${id}.${ts}.${body}`).digest('base64') : o.sig;
  const headers: Record<string, string> = { 'webhook-id': id, 'webhook-timestamp': ts };
  if (sig !== null) headers['webhook-signature'] = sig;
  return new NextRequest('http://localhost/api/whop/webhook', { method: 'POST', body, headers });
}
/* A payment.succeeded body as Whop's DOCUMENTATION describes it (not a recorded delivery). `dataOver` replaces fields of `data`. */
const pay = (over: Record<string, unknown> = {}, dataOver: Record<string, unknown> = {}) => JSON.stringify({
  id: 'msg_x', type: 'payment.succeeded', api_version: 'v1', timestamp: '2026-10-20T00:00:00Z', account_id: 'biz_ours',
  data: { id: 'pay_1', status: 'paid', substatus: 'succeeded', total: 49, usd_total: 49, currency: 'usd', user: { id: 'user_w', email: USER_EMAIL }, plan: { id: PLAN.m }, company: { id: 'biz_ours' }, ...dataOver },
  ...over,
});
const reviews = () => sentry().filter((a) => /NEEDS MANUAL REVIEW/.test(String((a[0] as Error)?.message)));
/* Changed with #1630 GO-LIVE 3 (Dev, intentionally): the events table now also holds two kinds of small bookkeeping rows, 'lhq.applied' (written
   before every grant) and 'lhq.retry' (left for a settings refusal), next to the existing 'lhq.pending_claim'. "One record" in N2b and N6 means
   one DELIVERY record, so they count deliveries only. */
const deliveries = () => [...db.events.values()].filter((r) => !String(r.event ?? '').startsWith('lhq.')).length;
const fresh = () => { db.reset(); sentry().length = 0; alerts().length = 0; mail().length = 0; mailMode('false'); };
const body = async (r: Response) => r.json();
const addDays = (d: number) => Date.now() + d * 86400_000;
const daysFromNow = (iso: unknown) => (new Date(String(iso)).getTime() - Date.now()) / 86400_000;


/* ── the cells ─────────────────────────────────────────────────────────── */
const uid = (i: number) => `${String(i).padStart(8, '0')}-2222-4222-8222-222222222222`;
const addUser = (i: number) => { db.users.set(uid(i), { id: uid(i), email: `buyer${i}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' }); return uid(i); };
const TOTAL: Record<string, number> = { [PLAN.f]: 20, [PLAN.m]: 49, [PLAN.a]: 490, [PLAN.fm]: 19, [PLAN.fa]: 190, [PLAN.sm]: 29, [PLAN.sa]: 290 };
let payN = 0;
/** one signed practice payment of buyer i on a Whop plan id; payment id fresh unless given */
const buy = (POST: (r: NextRequest) => Promise<Response>, i: number, planId: string, over: { payId?: string } = {}) =>
  POST(req(pay({}, { id: over.payId ?? `pay_pg_${payN++}`, total: TOTAL[planId] ?? 19, usd_total: TOTAL[planId] ?? 19, plan: { id: planId }, user: { id: `user_w${i}`, email: `buyer${i}@example.test` } })));
const seedPlaces = (n: number) => { for (let k = 0; k < n; k++) db.places.set(`seed-${k}`, { excluded: false }); };
const counted = () => [...db.places.values()].filter((r) => !r.excluded).length;
const subOf = (i: number) => db.subs.get(uid(i)) as { role: string; plan: string; current_period_end: string } | undefined;

test('W1. each of the seven plans grants Pro with its own name and length', async () => {
  const POST = await load();
  const cases: Array<[string, string, number]> = [['fortnightly', PLAN.f, 14], ['monthly', PLAN.m, 30], ['annual', PLAN.a, 365], ['founding_monthly', PLAN.fm, 30], ['founding_annual', PLAN.fa, 365], ['standard_monthly', PLAN.sm, 30], ['standard_annual', PLAN.sa, 365]];
  let i = 1;
  for (const [plan, id, days] of cases) {
    fresh(); const u = addUser(i); const r = await buy(POST, i, id); const b = await body(r) as { granted?: string };
    assert.equal(r.status, 200, `${plan}: ${JSON.stringify(b)}`); assert.equal(b.granted, plan, `${plan}: the answer names the plan`);
    const row = db.subs.get(u) as { role: string; plan: string; billing_provider: string; current_period_end: string };
    assert.equal(row.role, 'pro'); assert.equal(row.plan, plan); assert.equal(row.billing_provider, 'whop');
    assert.ok(Math.abs(daysFromNow(row.current_period_end) - days) < 3, `${plan}: ${daysFromNow(row.current_period_end).toFixed(1)} days`);
    i++;
  }
});

test('W2. a founding payment takes its person\'s place once; a renewal, a switch and the same payment again leave the count; standard and legacy payments take none', async () => {
  const POST = await load(); fresh(); seedPlaces(10); addUser(1); addUser(2); addUser(3);
  assert.equal((await buy(POST, 1, PLAN.fm, { payId: 'pay_first' })).status, 200); assert.equal(counted(), 11, 'a new founding person takes a place');
  assert.equal((await buy(POST, 1, PLAN.fm)).status, 200); assert.equal(counted(), 11, 'a renewal (a new payment of the same person) takes none');
  assert.equal((await buy(POST, 1, PLAN.fa)).status, 200); assert.equal(counted(), 11, 'a switch to yearly takes none'); assert.equal(subOf(1)?.plan, 'founding_annual');
  assert.equal((await buy(POST, 1, PLAN.fa, { payId: 'pay_first' })).status, 200); assert.equal(counted(), 11, 'the same payment delivered again changes nothing');
  assert.equal((await buy(POST, 2, PLAN.sm)).status, 200); assert.equal((await buy(POST, 3, PLAN.m)).status, 200); assert.equal(counted(), 11, 'a standard and a legacy payment take no founding place');
});

test('W3. the 50th person: count 50, the places-full mail once, the founding plans asked to hide on Whop, the payer is Pro on the founding plan', async () => {
  const POST = await load(); fresh(); seedPlaces(49); addUser(50);
  assert.equal((await buy(POST, 50, PLAN.fm)).status, 200);
  assert.equal(counted(), 50); assert.equal(subOf(50)?.plan, 'founding_monthly'); assert.equal(subOf(50)?.role, 'pro');
  assert.deepEqual(alerts(), [{ taken: 50, seats: 50, hidden: true }], 'one mail: 50 of 50, the plans were hidden');
  assert.equal(db.whopCalls.length, 2, 'both founding plans were asked to hide'); for (const c of db.whopCalls) { assert.match(c, /^PATCH \S*\/plans\/plan_QAFOUND[MA]01 /); assert.match(c, /"visibility":"hidden"/); }
  assert.equal(db.whopCalls.some((c) => /STAND/.test(c)), false, 'the standard plans are never touched');
  assert.ok(sentry().some((a) => /FOUNDING PLACES FULL/.test(String((a[0] as Error)?.message))), 'the full count is reported');
});

test('W4. an old founding link used at place 51: the payment still grants, keeps the founding plan, takes the place and mails again', async () => {
  const POST = await load(); fresh(); seedPlaces(50); addUser(51);
  const r = await buy(POST, 51, PLAN.fa); assert.equal(r.status, 200); assert.equal((await body(r) as { granted?: string }).granted, 'founding_annual');
  assert.equal(subOf(51)?.plan, 'founding_annual'); assert.equal(subOf(51)?.role, 'pro'); assert.equal(counted(), 51, 'the place of the 51st person is written');
  assert.deepEqual(alerts(), [{ taken: 51, seats: 50, hidden: true }], 'and the operations mail goes again');
});

test('W5. two payers at place 50 at the same moment: both are granted the founding plan; count and mails printed', async () => {
  const POST = await load(); fresh(); seedPlaces(49); addUser(60); addUser(61);
  const [a, b] = await Promise.all([buy(POST, 60, PLAN.fm), buy(POST, 61, PLAN.fm)]);
  assert.deepEqual([a.status, b.status], [200, 200]); assert.equal(subOf(60)?.plan, 'founding_monthly'); assert.equal(subOf(61)?.plan, 'founding_monthly', 'both keep the founding price');
  assert.ok(counted() === 50 || counted() === 51, `the count is ${counted()}`); assert.ok(alerts().length >= 1, 'the full count was mailed');
  console.log(`[PRICEGAPS] two payers at place 50 together: count ${counted()}, mails ${JSON.stringify(alerts())}`);
});

test('W6. a test or owner account\'s place is written excluded: the count does not move, no mail, still Pro on its plan', async () => {
  const POST = await load({ PRICING_EXCLUDED_ACCOUNT_IDS: uid(70) }); fresh(); seedPlaces(49); addUser(70);
  assert.equal((await buy(POST, 70, PLAN.fm)).status, 200);
  assert.equal(subOf(70)?.plan, 'founding_monthly'); assert.equal(subOf(70)?.role, 'pro'); assert.equal(counted(), 49, 'not counted'); assert.equal(db.places.size, 50, 'but its row is there, marked excluded');
  assert.equal([...db.places.values()].filter((r) => r.excluded).length, 1); assert.deepEqual(alerts(), [], 'no mail: the places are not full'); assert.equal(db.whopCalls.length, 0, 'the plans are not hidden');
  addUser(71); assert.equal((await buy(POST, 71, PLAN.fm)).status, 200); assert.equal(counted(), 50, 'a stranger after it is the 50th'); assert.equal(alerts().length, 1);
});

test('W7. a renewal before the end counts from the stored end; after the end, from now (founding yearly)', async () => {
  const POST = await load(); fresh(); addUser(80);
  await buy(POST, 80, PLAN.fa); const first = new Date(subOf(80)!.current_period_end).getTime();
  await buy(POST, 80, PLAN.fa); const second = new Date(subOf(80)!.current_period_end).getTime();
  assert.ok(Math.abs((second - first) / 86400_000 - 365) < 3, `an early renewal adds a year to the stored end (${((second - first) / 86400_000).toFixed(1)} days)`);
  db.subs.set(uid(80), { ...db.subs.get(uid(80)), current_period_end: new Date(addDays(-40)).toISOString() });   // the paid time ended 40 days ago
  await buy(POST, 80, PLAN.fa); assert.ok(Math.abs(daysFromNow(subOf(80)!.current_period_end) - 365) < 3, 'a return after the end counts a year from now, not from the old end');
  assert.equal(counted(), 1, 'one place for all of it');
});

test('W8. a founding payment whose plan id is unknown, shared with another plan, or the hidden test plan is not granted and takes no place', async () => {
  fresh(); seedPlaces(5); addUser(90);
  let POST = await load(); let r = await buy(POST, 90, 'plan_QAUNKNOWN01');
  assert.equal(r.status, 200); assert.equal(db.subs.size, 0, 'unknown plan: no Pro'); assert.equal(counted(), 5, 'and no place'); assert.ok(reviews().length >= 1, 'it goes to manual review');
  fresh(); seedPlaces(5); addUser(90); POST = await load({ WHOP_PLAN_ID_FOUNDING_ANNUAL: PLAN.fm });   // two plans share one id: neither is a plan
  r = await buy(POST, 90, PLAN.fm); assert.equal(db.subs.size, 0, 'a shared id grants nothing'); assert.equal(counted(), 5);
  fresh(); seedPlaces(5); addUser(90); POST = await load({ WHOP_PLAN_ID_FOUNDING_MONTHLY: TEST_PLAN });
  r = await buy(POST, 90, TEST_PLAN); assert.equal(db.subs.size, 0, 'the hidden test plan never grants'); assert.equal(counted(), 5);
});

test('W9. a founding member\'s renewal and switch at a FULL count send no mail and hide nothing (their place is held, not new)', async () => {
  const POST = await load(); fresh(); seedPlaces(49); addUser(95);
  assert.equal((await buy(POST, 95, PLAN.fm)).status, 200); assert.equal(counted(), 50); assert.equal(alerts().length, 1, 'the 50th person: one mail'); const hides = db.whopCalls.length;
  for (const planId of [PLAN.fm, PLAN.fa, PLAN.fa]) { assert.equal((await buy(POST, 95, planId)).status, 200); }
  assert.equal(counted(), 50, 'still 50'); assert.equal(alerts().length, 1, 'a renewal and a switch say nothing more'); assert.equal(db.whopCalls.length, hides, 'and hide nothing again'); assert.equal(subOf(95)?.plan, 'founding_annual');
});
