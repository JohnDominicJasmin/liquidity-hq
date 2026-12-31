/* #1567 Phase 3: the Whop webhook turns a verified, PAID payment for one of our plans into Pro, and never takes Pro away (#1599).
 *
 * THE REAL ROUTE RUNS HERE. `POST` is imported from app/api/whop/webhook/route.ts and called with real NextRequests signed the Standard
 * Webhooks way by a secret generated in this file. Only the network is a stand-in: `globalThis.fetch` is replaced by an in-memory PostgREST
 * and auth-admin that knows the events table, the subscriptions table, the lookup function and users. So the real verifier, the real rules,
 * the real supabase-js client and the real ordering of reads and writes all run, and every request the route makes is seen.
 *
 * WHAT THIS PROVES: the route's decisions and the order of its reads and writes, for the field paths the code assumes.
 * WHAT IT CANNOT PROVE (the verdict says so): that those field paths match what Whop really sends. The fixture body is built from Whop's
 * DOCUMENTATION, not from a recorded delivery (none existed when the code was written). The first real body is the check on that, and when
 * it is recorded this fixture must be replaced by it. Also not covered here: the table prefix (lhq_ vs lhq_dev_ is fixed when lib/tables.ts
 * first loads, so one process sees one prefix), a real database, and whether Whop sends the buyer's email at all (it needs a webhook
 * permission).
 *
 * THE PROPERTIES THAT MATTER MOST, each mutation-checked (the line was broken, the named case went red):
 *   - one payment is counted once, however many bodies it arrives in (G5, G5b);
 *   - a grant that fails to WRITE leaves the delivery retryable (N7, N7b): the record is the replay guard, so it must be removed;
 *   - nothing ever writes a role other than 'pro' (V1, V4);
 *   - the hidden $1 test plan and any unknown plan never grant (N2, N2b).
 *
 * NO REAL CREDENTIALS AND NO REAL DATABASE. The Supabase URL is a `.invalid` host and the key a placeholder; a request to any other host
 * fails the test instead of leaving the machine. The addresses are reserved test domains. */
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
const mailStub = "export const sendPaymentFailedEmail = async () => false; export const sendProWaitingEmail = async (a) => { (globalThis.__qaMail ??= []).push(a); const m = globalThis.__qaMailMode ?? 'false'; if (m === 'throw') throw new Error('mail boom'); return m === 'true'; };";
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     if (specifier === '@/lib/email') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(mailStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const mail = () => ((globalThis as unknown as { __qaMail?: Array<{ to: string; why: string }> }).__qaMail ??= []);
const mailMode = (m: 'false' | 'true' | 'throw') => { (globalThis as unknown as { __qaMailMode?: string }).__qaMailMode = m; };
const sentry = () => ((globalThis as unknown as { __qaSentry?: unknown[][] }).__qaSentry ??= []);

const SUPABASE = 'http://supabase.invalid';
const SECRET = 'ws_qa_fixture_secret_not_real';
const PLAN = { m: 'plan_QA_MONTHLY', a: 'plan_QA_ANNUAL', f: 'plan_QA_FORTNIGHTLY' };
const TEST_PLAN = 'plan_Lt14d8fRCCBIa';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const USER_EMAIL = 'buyer@example.test';

/* ── the stand-in database ─────────────────────────────────────────────── */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Fail = null | 'rpc' | 'auth' | 'subsRead' | 'earliest' | 'subsWrite';
const db = {
  events: new Map<string, Record<string, unknown>>(), subs: new Map<string, Record<string, unknown>>(),
  users: new Map<string, { id: string; email: string; email_confirmed_at: string | null }>(),
  writes: [] as string[], tables: new Set<string>(), fail: null as Fail, seq: 0, failDelete: false as false | 'delivery' | 'all',
  /* #2320: how the atomic extend answers. null = the function is not installed (404 PGRST202), so the old read-compute-write path runs; the rest are what the database function can say. */
  extend: null as null | 'granted' | 'admin' | 'error', extendArgs: [] as Record<string, unknown>[],
  reset() {
    this.events.clear(); this.subs.clear(); this.users.clear(); this.writes = []; this.tables.clear(); this.fail = null; this.failDelete = false; this.seq = 0; this.extend = null; this.extendArgs = [];
    this.users.set(USER_ID, { id: USER_ID, email: USER_EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z' });
  },
};
const T = (n: string) => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_') + n;

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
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
    WHOP_PLAN_ID_MONTHLY: PLAN.m, WHOP_PLAN_ID_ANNUAL: PLAN.a, WHOP_PLAN_ID_FORTNIGHTLY: PLAN.f, WHOP_COMPANY_ID: undefined, WHOP_TEST_PLAN_ID: undefined, ...over,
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
const fresh = () => { db.reset(); sentry().length = 0; mail().length = 0; mailMode('false'); };
const body = async (r: Response) => r.json();
const addDays = (d: number) => Date.now() + d * 86400_000;
const daysFromNow = (iso: unknown) => (new Date(String(iso)).getTime() - Date.now()) / 86400_000;

/* ── grants ────────────────────────────────────────────────────────────── */

test('G1-G3. each plan grants Pro with its own length; only role, period end, provider, plan and bookkeeping are written, to the buyer\'s row only', async () => {
  const POST = await load();
  for (const [plan, id, days] of [['fortnightly', PLAN.f, 14], ['monthly', PLAN.m, 30], ['annual', PLAN.a, 365]] as const) {
    fresh();
    const r = await POST(req(pay({}, { plan: { id } })));
    const b = await body(r);
    assert.equal(r.status, 200); assert.equal(b.granted, plan, JSON.stringify(b));
    const row = db.subs.get(USER_ID)!;
    assert.equal(row.role, 'pro'); assert.equal(row.billing_provider, 'whop'); assert.equal(row.plan, plan);
    assert.ok(Math.abs(daysFromNow(row.current_period_end) - days) < 3, `${plan}: ${daysFromNow(row.current_period_end)} days`);
    assert.deepEqual([...db.subs.keys()], [USER_ID]);
    const upserts = db.writes.filter((w) => w.startsWith('subs:upsert'));
    assert.deepEqual(upserts, ['subs:upsert:["billing_provider","current_period_end","plan","role","updated_at","user_id"]']);
  }
});

test('G4. a renewal counts from the later of the stored end and now; an end already later is never shortened', async () => {
  const POST = await load(); fresh();
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'pro', current_period_end: new Date(addDays(10)).toISOString(), billing_provider: 'whop' });
  await POST(req(pay({}, { id: 'pay_renew', plan: { id: PLAN.m } })));
  const d = daysFromNow(db.subs.get(USER_ID)!.current_period_end);
  assert.ok(d > 38 && d < 42, `a renewal 10 days before the end should reach ~40 days out, got ${d}`);
  // a lapsed account counts from now, not from its old end
  fresh();
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'free', current_period_end: new Date(addDays(-60)).toISOString(), billing_provider: 'whop' });
  await POST(req(pay({}, { id: 'pay_lapsed' })));
  const d2 = daysFromNow(db.subs.get(USER_ID)!.current_period_end);
  assert.ok(d2 > 28 && d2 < 32, `a lapsed account should get ~30 days from now, got ${d2}`);
});

test('G5. one purchase sends a payment event AND a membership event: Pro is granted ONCE', async () => {
  const POST = await load(); fresh();
  await POST(req(pay()));
  const end1 = db.subs.get(USER_ID)!.current_period_end;
  const mem = await POST(req(JSON.stringify({ id: 'msg_m', type: 'membership.activated', data: { id: 'mem_1', status: 'active', user: { email: USER_EMAIL }, plan: { id: PLAN.m } } })));
  assert.equal((await body(mem)).ignored, 'membership_event_never_grants_or_revokes');
  assert.equal(db.subs.get(USER_ID)!.current_period_end, end1, 'the membership event moved the end date');
});

test('G5b. the SAME payment arriving in a second body (different bytes, different message id) is counted once', async () => {
  const POST = await load(); fresh();
  await POST(req(pay()));
  const end1 = db.subs.get(USER_ID)!.current_period_end;
  const again = await POST(req(pay({ extra: 1 })));
  assert.equal((await body(again)).ignored, 'payment_already_counted');
  assert.equal(db.subs.get(USER_ID)!.current_period_end, end1, 'a repeat of one payment extended the period');
  assert.equal(db.writes.filter((w) => w.startsWith('subs:upsert')).length, 1);
});

test('G5c. two deliveries of the same payment racing each other grant exactly once', async () => {
  const POST = await load(); fresh();
  const [a, b] = await Promise.all([POST(req(pay({ extra: 'a' }), {})), POST(req(pay({ extra: 'b' })))]);
  const answers = [await body(a), await body(b)];
  assert.equal(answers.filter((x) => x.granted).length, 1, JSON.stringify(answers));
  assert.equal(db.writes.filter((w) => w.startsWith('subs:upsert')).length, 1);
  const d = daysFromNow(db.subs.get(USER_ID)!.current_period_end);
  assert.ok(d > 28 && d < 32, `one month expected, got ${d} days`);
});

test('G6. month-end arithmetic OVERFLOWS rather than clamping: one month from the 31st runs past the short month, and a year from a leap day lands in March', () => {
  /* OVERFLOW IS THE FIX, NOT A QUIRK. PM chose it on 2026-11-06 over adding an anchor column.
     The clamp was PERMANENT, because `extendedPeriodEnd` chains the next period off the STORED
     end: February pulled the anchor back to the 28th and it never recovered, so a buyer on the
     29th-31st lost 1-2 days of paid access every cycle from the first March onward - access
     ending BEFORE the renewal charge, on roughly 10% of start dates.
     Each date below is the overflow computed from the month's real length, which is why the three
     differ: Feb 2026 has 28 days so Jan 31 + 1mo is Mar 3; Feb 2028 has 29 so it is Mar 2; and
     Feb 29 2028 + 12mo is Feb 29 2029, which in a 28-day February is Mar 1. */
  const add1 = { months: 1 }; const add12 = { months: 12 };
  assert.equal(extendedPeriodEnd(null, new Date('2026-01-31T10:00:00Z'), add1).toISOString().slice(0, 10), '2026-03-03');
  assert.equal(extendedPeriodEnd(null, new Date('2028-01-31T10:00:00Z'), add1).toISOString().slice(0, 10), '2028-03-02');
  assert.equal(extendedPeriodEnd(null, new Date('2028-02-29T10:00:00Z'), add12).toISOString().slice(0, 10), '2029-03-01');
  assert.equal(extendedPeriodEnd(null, new Date('2026-12-15T10:00:00Z'), { days: 14 }).toISOString().slice(0, 10), '2026-12-29');
  // a stored end in the future is the base; a stored end in the past or garbage is ignored
  const now = new Date('2026-06-01T00:00:00Z');
  assert.equal(extendedPeriodEnd('2026-06-11T00:00:00Z', now, { days: 14 }).toISOString().slice(0, 10), '2026-06-25');
  assert.equal(extendedPeriodEnd('2026-01-01T00:00:00Z', now, { days: 14 }).toISOString().slice(0, 10), '2026-06-15');
  assert.equal(extendedPeriodEnd('not a date', now, { days: 14 }).toISOString().slice(0, 10), '2026-06-15');
});

/* ── grants nothing ────────────────────────────────────────────────────── */

test('N1. bad signature, missing headers, stale timestamp, a one-byte change, secret unset: 401 and nothing is written or reported', async () => {
  let POST = await load(); fresh();
  const b = pay();
  const cases = [req(b, { sig: 'v1,AAAA' }), req(b, { sig: null }), req(b, { ts: Math.floor(Date.now() / 1000) - 3600 }), (() => { const r = req(b); return new NextRequest(r.url, { method: 'POST', body: b + ' ', headers: r.headers }); })()];
  for (const c of cases) assert.equal((await POST(c)).status, 401);
  POST = await load({ WHOP_WEBHOOK_SECRET: undefined });
  assert.equal((await POST(req(b))).status, 401, 'with no secret set even a correctly signed request must be refused');
  assert.equal(db.writes.length, 0); assert.equal(reviews().length, 0); assert.equal(db.tables.size, 0, 'a refused request reached the database');
});

test('N2. the hidden $1 test plan is recorded and grants nothing and is not reported; unknown, near-miss and wrong-case plan ids go to review', async () => {
  const POST = await load(); fresh();
  let r = await POST(req(pay({}, { plan: { id: TEST_PLAN } })));
  assert.equal((await body(r)).ignored, 'test_plan_record_only'); assert.equal(db.subs.size, 0); assert.equal(reviews().length, 0); assert.equal(db.events.size, 1);
  for (const id of ['plan_UNKNOWN', PLAN.m.slice(0, -1) + 'x', PLAN.m.toLowerCase(), PLAN.m + ' x']) {
    fresh(); r = await POST(req(pay({}, { plan: { id } })));
    assert.match(String((await body(r)).review), /^unknown_plan:/, id); assert.equal(db.subs.size, 0); assert.equal(reviews().length, 1);
  }
  const POST2 = await load({ WHOP_TEST_PLAN_ID: 'plan_QA_SANDBOX_TEST' }); fresh();
  r = await POST2(req(pay({}, { plan: { id: 'plan_QA_SANDBOX_TEST' } })));
  assert.equal((await body(r)).ignored, 'test_plan_record_only', 'the sandbox copy of the test plan must be record-only too');
});

test('N2b. a plan id given to two plans, set as the test plan, or not set at all is not a Pro plan: nothing grants', async () => {
  fresh();
  let POST = await load({ WHOP_PLAN_ID_ANNUAL: PLAN.m });
  let r = await POST(req(pay())); assert.match(String((await body(r)).review), /^unknown_plan/);
  fresh(); POST = await load({ WHOP_PLAN_ID_MONTHLY: TEST_PLAN });
  r = await POST(req(pay({}, { plan: { id: TEST_PLAN } }))); assert.equal((await body(r)).ignored, 'test_plan_record_only'); assert.equal(db.subs.size, 0);
  // production today: the plan ids are not set there, so a valid, paid, correctly signed payment grants nothing
  fresh(); POST = await load({ WHOP_PLAN_ID_MONTHLY: undefined, WHOP_PLAN_ID_ANNUAL: undefined, WHOP_PLAN_ID_FORTNIGHTLY: undefined });
  r = await POST(req(pay())); assert.match(String((await body(r)).review), /^unknown_plan/); assert.equal(db.subs.size, 0);
  assert.equal(deliveries(), 1, 'it must still be recorded');
});

test('N2c. the plan table itself never holds the hidden test plan, the sandbox test plan, a duplicated id or a blank (a second line of defence behind the rule in N2)', () => {
  const t = whopPlanTable({ WHOP_PLAN_ID_MONTHLY: TEST_PLAN, WHOP_PLAN_ID_ANNUAL: 'plan_QA_SANDBOX_TEST', WHOP_PLAN_ID_FORTNIGHTLY: '  ', WHOP_TEST_PLAN_ID: 'plan_QA_SANDBOX_TEST' });
  assert.deepEqual(Object.keys(t), []);
  assert.deepEqual(Object.keys(whopPlanTable({ WHOP_PLAN_ID_MONTHLY: 'plan_a', WHOP_PLAN_ID_ANNUAL: 'plan_b', WHOP_PLAN_ID_FORTNIGHTLY: 'plan_c' })).sort(), ['plan_a', 'plan_b', 'plan_c']);
  assert.equal(whopPlanTable({ WHOP_PLAN_ID_MONTHLY: 'plan_a' }).plan_a.plan, 'monthly');
  assert.deepEqual(Object.keys(whopPlanTable({})), [], 'with nothing set (production today) there is no Pro plan');
});

test('N3. no account, a look-alike address, a +tag address, an unconfirmed account: review and no grant; a padded, differently-cased address of the real account grants', async () => {
  const POST = await load();
  for (const email of ['nobody@example.test', 'buyer+tag@example.test', 'buyer@example.test.evil.test', 'buyer@exarnple.test']) {
    fresh(); const r = await POST(req(pay({}, { user: { email } })));
    assert.equal((await body(r)).review, 'no_account_for_payer_email', email); assert.equal(db.subs.size, 0);
  }
  fresh(); const r1 = await POST(req(pay({}, { user: { email: '  BUYER@Example.TEST ' } }))); assert.equal((await body(r1)).granted, 'monthly');
  fresh(); db.users.get(USER_ID)!.email_confirmed_at = null;
  const r2 = await POST(req(pay())); assert.equal((await body(r2)).review, 'account_email_not_confirmed'); assert.equal(db.subs.size, 0);
});

test('N5. $0, no amount, a non-USD charge, not paid, a refunded substatus, no email, no payment id: review and no grant', async () => {
  const POST = await load();
  const cases: Array<[string, Record<string, unknown>]> = [
    ['zero', { total: 0, usd_total: 0 }], ['no amount', { total: undefined, usd_total: undefined }], ['eur and no usd_total', { usd_total: undefined, currency: 'eur' }],
    ['not paid', { status: 'open' }], ['refunded', { substatus: 'refunded' }], ['no status', { status: undefined }], ['no email', { user: { id: 'u' } }], ['null user', { user: null }], ['no payment id', { id: undefined }],
    ['amount as text', { usd_total: '49', total: '49' }], ['negative', { usd_total: -49, total: -49 }],
  ];
  for (const [name, over] of cases) { fresh(); const r = await POST(req(pay({}, over))); const b = await body(r); assert.ok(b.review, `${name}: ${JSON.stringify(b)}`); assert.equal(db.subs.size, 0, name); }
});

test('N5b. PINNED, KNOWN: any charge above zero on a known plan grants the full period (the amount is not compared with the price, because the unit is undocumented). If this goes red, the price rule changed: tell the owner.', async () => {
  const POST = await load(); fresh();
  const r = await POST(req(pay({}, { total: 0.01, usd_total: 0.01 })));
  assert.equal((await body(r)).granted, 'monthly');
});

test('N6. the exact same delivery again, re-signed with a new timestamp: answered "replay", one record, one grant', async () => {
  const POST = await load(); fresh(); const b = pay();
  await POST(req(b, { id: 'msg_same', ts: Math.floor(Date.now() / 1000) - 5 }));
  const end = db.subs.get(USER_ID)!.current_period_end;
  const r = await POST(req(b, { id: 'msg_same', ts: Math.floor(Date.now() / 1000) }));
  assert.equal((await body(r)).ignored, 'replay'); assert.equal(deliveries(), 1); assert.equal(db.subs.get(USER_ID)!.current_period_end, end);
});

test('N7. the grant write fails: the answer is 500, the record is removed, and the RETRY grants (a stranded paying customer is the failure this guards)', async () => {
  const POST = await load(); fresh(); const b = pay();
  db.fail = 'subsWrite';
  const r = await POST(req(b, { id: 'msg_retry' }));
  assert.equal(r.status, 500); assert.equal(db.events.size, 0, 'the record must be removed so the retry is not answered "replay"'); assert.equal(db.subs.size, 0);
  db.fail = null;
  const r2 = await POST(req(b, { id: 'msg_retry' }));
  assert.equal(r2.status, 200); assert.equal((await body(r2)).granted, 'monthly'); assert.equal(db.subs.get(USER_ID)!.role, 'pro');
});

test('N7b. every read the grant depends on can fail (payment-id check, account lookup, account read, subscription read): 500, record removed, nothing granted, and the retry grants', async () => {
  const POST = await load();
  for (const fail of ['earliest', 'rpc', 'auth', 'subsRead'] as const) {
    fresh(); const b = pay(); db.fail = fail;
    const r = await POST(req(b, { id: `msg_${fail}` }));
    assert.equal(r.status, 500, `${fail}: ${r.status}`); assert.equal(db.events.size, 0, `${fail}: the record must be removed`); assert.equal(db.subs.size, 0, `${fail}: granted despite the failure`);
    db.fail = null;
    const r2 = await POST(req(b, { id: `msg_${fail}` }));
    assert.equal((await body(r2)).granted, 'monthly', `${fail}: the retry must grant`);
  }
});

/* ── never revokes ─────────────────────────────────────────────────────── */

test('V1. membership, cancel, failed payment, unknown events: recorded and never touch the subscription row; refund and dispute events are reported for a person and never act', async () => {
  const POST = await load(); fresh();
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'pro', current_period_end: new Date(addDays(5)).toISOString(), billing_provider: 'whop' });
  const before = JSON.stringify(db.subs.get(USER_ID));
  for (const type of ['membership.deactivated', 'membership.updated', 'payment.failed', 'payment.pending', 'something.new']) {
    const r = await POST(req(JSON.stringify({ id: 'msg_' + type, type, data: { id: 'x_' + type, status: 'canceled', user: { email: USER_EMAIL }, plan: { id: PLAN.m } } })));
    assert.equal(r.status, 200); assert.ok((await body(r)).ignored, type);
  }
  for (const type of ['refund.created', 'dispute.created']) {
    const r = await POST(req(JSON.stringify({ id: 'msg_' + type, type, data: { id: 'x_' + type } })));
    assert.match(String((await body(r)).review), /flagged_not_revoked/);
  }
  assert.equal(JSON.stringify(db.subs.get(USER_ID)), before, 'a non-payment event changed the subscription');
  assert.equal(reviews().length, 2);
  assert.ok(db.writes.every((w) => !w.startsWith('subs:')), db.writes.join());
});

test('V2. a refunded or failed copy of a payment that already granted does not undo it', async () => {
  const POST = await load(); fresh();
  await POST(req(pay()));
  const before = JSON.stringify(db.subs.get(USER_ID));
  await POST(req(pay({ type: 'payment.failed' }, { status: 'failed' })));
  await POST(req(pay({ type: 'payment.succeeded' }, { id: 'pay_1', substatus: 'refunded' })));
  assert.equal(JSON.stringify(db.subs.get(USER_ID)), before);
});

test('V3. an admin grant (Pro, no end date, no processor) is review and is not touched; an account on another processor\'s paid time is extended, not replaced', async () => {
  const POST = await load(); fresh();
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'pro', current_period_end: null, billing_provider: null });
  const r = await POST(req(pay())); assert.equal((await body(r)).review, 'account_has_admin_grant'); assert.equal(db.subs.get(USER_ID)!.current_period_end, null);
  fresh();
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'pro', current_period_end: new Date(addDays(20)).toISOString(), billing_provider: 'lemonsqueezy' });
  const r2 = await POST(req(pay()));
  assert.equal((await body(r2)).granted, 'monthly');
  assert.ok(daysFromNow(db.subs.get(USER_ID)!.current_period_end) > 48, 'paid time already owed was lost');
});

test('V4. across every case the route touched only the events table, the subscriptions table and the two account lookups, and only ever inserted, deleted its own record, or upserted a Pro row', async () => {
  const POST = await load(); fresh();
  for (const b of [pay(), pay({ extra: 1 }), pay({}, { id: 'pay_2', plan: { id: PLAN.a } }), pay({}, { id: 'pay_3', plan: { id: 'plan_x' } }), pay({ type: 'refund.created' })]) await POST(req(b));
  assert.deepEqual([...db.tables].sort(), [T('user_subscriptions'), T('whop_webhook_events')].sort());
  assert.ok(db.writes.every((w) => w === 'events:insert' || w === 'events:delete' || w.startsWith('subs:upsert')), db.writes.join());
  assert.equal(db.subs.get(USER_ID)!.role, 'pro');
});

/* ── gate, secrecy, shape ──────────────────────────────────────────────── */

test('X1. no report and no response contains the buyer\'s address, name or the secret', async () => {
  const POST = await load(); fresh();
  const seen: string[] = [];
  for (const b of [pay({}, { plan: { id: 'plan_x' } }), pay({}, { user: { email: 'nobody@example.test', name: 'Zed Buyer' } }), pay({ type: 'refund.created' }), pay()]) {
    const r = await POST(req(b)); seen.push(await r.text());
  }
  const reports = sentry().map((a) => String((a[0] as Error)?.message)).join('\n');
  for (const text of [reports, ...seen]) { assert.ok(!/@/.test(text), 'an address leaked: ' + text.slice(0, 120)); assert.ok(!text.includes(SECRET), 'the secret leaked'); assert.ok(!/Zed Buyer/.test(text)); }
  assert.ok(reviews().length >= 2);
});

test('X2. hostile bodies never crash the route and never grant; a company id that does not match review-fails, one that matches grants, unset is not checked', async () => {
  fresh(); let POST = await load({ WHOP_COMPANY_ID: 'biz_other' });
  let r = await POST(req(pay())); assert.equal((await body(r)).review, 'company_does_not_match');
  fresh(); POST = await load({ WHOP_COMPANY_ID: 'biz_ours' }); r = await POST(req(pay())); assert.equal((await body(r)).granted, 'monthly');
  fresh(); POST = await load();
  for (const hostile of ['{}', '{"type":"payment.succeeded"}', '{"type":"payment.succeeded","data":[]}', '{"type":"payment.succeeded","data":{"plan":"x","user":7,"usd_total":"49"}}', '{"type":5}', '[]', 'not json']) {
    const rr = await POST(req(hostile)); assert.ok([200, 400].includes(rr.status), hostile + ' -> ' + rr.status);
  }
  assert.equal(db.subs.size, 0);
});

test('X3. source: only POST is exported, the only role the route can write is \'pro\', and the only table it deletes from is its own events table', () => {
  const src = stripTsComments(read('app/api/whop/webhook/route.ts'));
  const exported = [...src.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(exported, ['POST']);
  for (const m of src.matchAll(/role\s*:\s*(['"`])(\w+)\1/g)) assert.equal(m[2], 'pro', `the route writes role ${m[2]}`);
  assert.ok(!/\.delete\(\)[\s\S]{0,120}user_subscriptions/.test(src) && !/user_subscriptions[\s\S]{0,120}\.delete\(\)/.test(src), 'the route deletes subscription rows');
  const deletes = [...src.matchAll(/\.from\(([^)]+)\)\s*\.delete\(\)/g)].map((m) => m[1].trim());
  assert.ok(deletes.every((d) => d === 'T.whop_webhook_events'), deletes.join());
});

test('X4. /api/version reports which plan ids are set as booleans and never the ids themselves', () => {
  const env = { WHOP_PLAN_ID_MONTHLY: PLAN.m, WHOP_PLAN_ID_ANNUAL: undefined, WHOP_PLAN_ID_FORTNIGHTLY: '  ', WHOP_WEBHOOK_SECRET: SECRET } as Record<string, string | undefined>;
  const flags = configuredFlags(env) as unknown as Record<string, unknown>;
  assert.equal(flags.whopPlanMonthly, true); assert.equal(flags.whopPlanAnnual, false); assert.equal(flags.whopPlanFortnightly, false);
  const dump = JSON.stringify(flags);
  assert.ok(!dump.includes(PLAN.m) && !dump.includes(SECRET), 'a plan id or the secret appears in the flags');
  // the same id on two plans is not "set" for either
  const both = configuredFlags({ WHOP_PLAN_ID_MONTHLY: 'plan_same', WHOP_PLAN_ID_ANNUAL: 'plan_same' } as Record<string, string | undefined>) as unknown as Record<string, unknown>;
  assert.equal(both.whopPlanMonthly, false); assert.equal(both.whopPlanAnnual, false);
});


/* ── #2320: the atomic extension (lhq_extend_subscription) ─────────────── */

test('X1. when the atomic extend is installed it does the grant: the right arguments, no read-compute-write upsert by the route, the answer says granted', async () => {
  const POST = await load(); fresh(); db.extend = 'granted';
  const r = await POST(req(pay()));
  const b = await body(r);
  assert.equal(r.status, 200); assert.equal(b.granted, 'monthly', JSON.stringify(b));
  assert.equal(db.extendArgs.length, 1, 'one extend call');
  const a = db.extendArgs[0];
  assert.equal(a.p_user_id, USER_ID); assert.equal(a.p_plan, 'monthly'); assert.equal(a.p_provider, 'whop');
  assert.ok(Number(a.p_months) + Number(a.p_days) > 0, `a length is sent: ${JSON.stringify(a)}`); assert.match(String(a.p_now), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(db.writes.filter((w) => w.startsWith('subs:upsert')).length, 0, 'the route also upserted the subscription: the old path ran next to the atomic one');
  assert.equal(db.subs.get(USER_ID)!.role, 'pro');
});

test('X1b. each plan sends its own length to the atomic extend (fortnightly / monthly / annual differ)', async () => {
  const POST = await load(); const seen: string[] = [];
  for (const [plan, id] of [['fortnightly', PLAN.f], ['monthly', PLAN.m], ['annual', PLAN.a]] as const) {
    fresh(); db.extend = 'granted'; await POST(req(pay({}, { plan: { id } })));
    const a = db.extendArgs[0]; seen.push(`${plan}:${a.p_months}m${a.p_days}d`); assert.equal(a.p_plan, plan);
  }
  assert.equal(new Set(seen).size, 3, `plans sent the same length: ${seen.join(' ')}`);
});

test('X2. the atomic extend refusing an account with an ADMIN grant goes to manual review and writes nothing (no overwrite of the grant)', async () => {
  const POST = await load(); fresh(); db.extend = 'admin';
  const r = await POST(req(pay())); const b = await body(r);
  assert.equal(b.review, 'account_has_admin_grant', JSON.stringify(b)); assert.equal(db.writes.filter((w) => w.startsWith('subs:upsert')).length, 0);
});

test('X3. the atomic extend FAILING (not "missing") answers 500 and removes the record, so the retry is not answered "replay"; once it works the retry grants (a paying customer is not stranded)', async () => {
  const POST = await load(); fresh(); const b = pay(); db.extend = 'error';
  const r = await POST(req(b, { id: 'msg_x3' }));
  assert.equal(r.status, 500); assert.equal(db.events.size, 0, 'the record must be removed so the retry is not answered "replay"'); assert.equal(db.subs.size, 0, 'granted despite the failure');
  db.extend = 'granted';
  const r2 = await POST(req(b, { id: 'msg_x3' })); assert.equal(r2.status, 200); assert.equal((await body(r2)).granted, 'monthly');
});

test('X4. a MISSING function (404 PGRST202) falls back to the old path and still grants: a grant that fails is paid-and-not-Pro, which is worse than the race', async () => {
  const POST = await load(); fresh(); db.extend = null;
  const r = await POST(req(pay())); assert.equal(r.status, 200); assert.equal((await body(r)).granted, 'monthly');
  assert.equal(db.extendArgs.length, 1, 'the atomic path was tried first'); assert.equal(db.subs.get(USER_ID)!.role, 'pro');
  assert.equal(db.writes.filter((w) => w.startsWith('subs:upsert')).length >= 1, true, 'the fallback upsert did not run');
});

test('X5. one payment through the atomic path is counted once however many bodies it arrives in (the replay guard still sits in front of it)', async () => {
  const POST = await load(); fresh(); db.extend = 'granted';
  await POST(req(pay())); await POST(req(pay({ extra: 1 }))); await POST(req(pay({ extra: 2 })));
  assert.equal(db.extendArgs.length, 1, `extended ${db.extendArgs.length} times for one payment`);
});

/* ── #2423: a payment whose first delivery died is processed on its retry; a corrected re-send of a REFUSED payment grants ───────────────────────────────────────── */

const retryRows = () => [...db.events.values()].filter((r) => r.event === 'lhq.retry').length;
const subsWrites = () => db.writes.filter((w) => w.startsWith('subs:upsert')).length;

test('A1. the grant write fails AND the cleanup delete fails: the IDENTICAL delivery again now grants (it used to be answered "replay" for ever)', async () => {
  const POST = await load(); fresh();
  const bodyText = pay();
  db.fail = 'subsWrite'; db.failDelete = 'delivery';
  const first = await POST(req(bodyText, { id: 'msg_a1' }));
  assert.ok(first.status >= 500, `the first delivery should answer a retryable error, got ${first.status}`);
  assert.equal(db.subs.size, 0, 'nothing granted yet');
  assert.ok(db.writes.includes('events:delete-failed'), 'the cleanup delete was supposed to fail here');
  db.fail = null; db.failDelete = false;
  const again = await POST(req(bodyText, { id: 'msg_a1' }));
  const b = await body(again);
  assert.notEqual(b.ignored, 'replay', `the identical retry was answered "replay" and the paid account stays Free: ${JSON.stringify(b)}`);
  assert.equal(b.granted, 'monthly', JSON.stringify(b));
  assert.equal(db.subs.get(USER_ID)?.role, 'pro'); assert.equal(subsWrites(), 1);
});

test('A1d. the re-processed delivery counts from ITS OWN receipt: a monthly payment whose record is 20 days old ends about 10 days from now when the retry finally grants it', async () => {
  const POST = await load(); fresh();
  const bodyText = pay();
  db.fail = 'subsWrite'; db.failDelete = 'delivery';
  await POST(req(bodyText, { id: 'msg_a1d' }));
  for (const r of db.events.values()) if (!String(r.event ?? '').startsWith('lhq.')) r.received_at = new Date(Date.now() - 20 * 86400_000).toISOString();
  db.fail = null; db.failDelete = false;
  const b = await body(await POST(req(bodyText, { id: 'msg_a1d' })));
  assert.equal(b.granted, 'monthly', JSON.stringify(b));
  const d = daysFromNow(db.subs.get(USER_ID)!.current_period_end);
  assert.ok(d > 8 && d < 12, `expected about 10 days (from receipt), got ${d.toFixed(2)}`);
});

test('A1c. BOTH cleanups fail (the delivery record AND the applied marker): the failed marker is stamped and the retry TAKES IT OVER and grants (#2477)', async () => {
  const POST = await load(); fresh();
  const bodyText = pay();
  db.fail = 'subsWrite'; db.failDelete = 'all';
  await POST(req(bodyText, { id: 'msg_a1c' }));
  db.fail = null; db.failDelete = false;
  const b = await body(await POST(req(bodyText, { id: 'msg_a1c' })));
  assert.equal(b.granted, 'monthly', `a stuck applied marker blocked the grant: ${JSON.stringify(b)}`);
});

test('A1e. (#2477) after the take-over grants, the SAME payment again is a replay and grants nothing more; a stamped marker is gone, a healthy one is never touched', async () => {
  const POST = await load(); fresh();
  const bodyText = pay();
  db.fail = 'subsWrite'; db.failDelete = 'all';
  await POST(req(bodyText, { id: 'msg_a1e' }));
  assert.ok(db.writes.includes('events:patch'), 'the marker should have been stamped failed when both deletes failed');
  db.fail = null; db.failDelete = false;
  const first = await body(await POST(req(bodyText, { id: 'msg_a1e' })));
  assert.equal(first.granted, 'monthly', JSON.stringify(first));
  assert.ok(db.writes.includes('events:delete-failed-marker'), 'the take-over should have deleted the failed marker');
  const again = await body(await POST(req(bodyText, { id: 'msg_a1e' })));
  assert.equal(again.ignored, 'replay', `a second delivery of a now-granted payment must be a replay: ${JSON.stringify(again)}`);
  assert.equal(subsWrites(), 1, 'the payment was granted twice');
  assert.equal(db.writes.filter((w) => w === 'events:delete-failed-marker').length, 1, 'the healthy marker the take-over wrote must never be deleted by a later retry');
});

test('A1b. a replay with an applied marker, a pending claim, or a retry row is STILL a replay (the retry above must not turn every repeat into a re-process)', async () => {
  const POST = await load();
  // applied marker: a normal grant, then the same bytes again
  fresh(); const granted = pay();
  await POST(req(granted, { id: 'msg_b1' }));
  assert.equal(subsWrites(), 1);
  let r = await POST(req(granted, { id: 'msg_b1' })); assert.equal((await body(r)).ignored, 'replay', 'applied marker'); assert.equal(subsWrites(), 1, 'a replay granted again');
  // pending claim: the buyer has no account yet
  fresh(); const claimBody = pay({}, { user: { id: 'user_w', email: 'nobody@example.test' } });
  r = await POST(req(claimBody, { id: 'msg_b2' })); assert.equal((await body(r)).review, 'no_account_for_payer_email');
  const claimsBefore = [...db.events.values()].filter((e) => e.event === 'lhq.pending_claim').length;
  r = await POST(req(claimBody, { id: 'msg_b2' })); assert.equal((await body(r)).ignored, 'replay', 'pending claim');
  assert.equal([...db.events.values()].filter((e) => e.event === 'lhq.pending_claim').length, claimsBefore, 'a replay wrote another claim');
  // retry row: a plan the table does not know yet
  fresh(); const refused = pay({}, { plan: { id: 'plan_NOT_YET_KNOWN' } });
  r = await POST(req(refused, { id: 'msg_b3' })); assert.match(String((await body(r)).review), /^unknown_plan:/);
  assert.equal(retryRows(), 1, 'a settings refusal leaves exactly one retry row');
  r = await POST(req(refused, { id: 'msg_b3' })); assert.equal((await body(r)).ignored, 'replay', 'retry row'); assert.equal(retryRows(), 1);
  assert.equal(db.subs.size, 0);
});

test('A9. delivery 1 REFUSED (not paid / no plan): a corrected body with different bytes now grants; a granted payment plus different bytes is payment_already_counted and one grant', async () => {
  const POST = await load();
  for (const [label, bad] of [['not paid', { status: 'open' }], ['no plan', { plan: undefined }]] as const) {
    fresh();
    let r = await POST(req(pay({}, bad), { id: `msg_a9_${label}_1` }));
    assert.equal(db.subs.size, 0, `${label}: delivery 1 must not grant`); assert.ok((await body(r)).review ?? (await r.clone().json()).ignored, `${label}: refused`);
    r = await POST(req(pay({ corrected: true }), { id: `msg_a9_${label}_2` }));
    const b = await body(r);
    assert.equal(b.granted, 'monthly', `${label}: the corrected re-send was refused as already counted: ${JSON.stringify(b)}`);
    assert.equal(subsWrites(), 1);
    const third = await POST(req(pay({ corrected: 'again' }), { id: `msg_a9_${label}_3` }));
    assert.equal((await body(third)).ignored, 'payment_already_counted', `${label}: a granted payment with new bytes is a repeat`);
    assert.equal(subsWrites(), 1, `${label}: one payment granted twice`);
  }
});

test('A-no_payer_email. a refusal for a missing payer email is NOT a settings refusal: no retry row is left, and the review report is still sent', async () => {
  const POST = await load(); fresh();
  const r = await POST(req(pay({}, { user: { id: 'user_w' } }), { id: 'msg_noemail' }));
  const b = await body(r);
  assert.equal(b.review, 'no_payer_email', JSON.stringify(b));
  assert.equal(retryRows(), 0, 'a retry row was left for a refusal a retry can never fix');
  assert.equal(reviews().length, 1, 'the manual-review report must still be sent');
  assert.equal(db.subs.size, 0);
  const { isSettingsRefusal } = await import('../lib/whopGrant.ts');
  assert.equal(isSettingsRefusal('no_payer_email'), false);
  assert.equal(isSettingsRefusal('unknown_plan:plan_x'), true, 'a plan the table does not know IS fixed by a setting');
  assert.equal(isSettingsRefusal('company_does_not_match'), true);
});

test('A4. paidAt(receivedAt, now, add): from receipt while the period is still running; from NOW once it has fully elapsed (boundary included), for invalid, future and non-string values; no plan length means from receipt', async () => {
  const { paidAt } = await import('../lib/whopGrant.ts');
  const now = new Date('2026-11-16T00:00:00.000Z'); const day = 86400_000;
  const ago = (d: number) => new Date(now.getTime() - d * day).toISOString();
  const month = { months: 1 }; const fortnight = { days: 14 };
  assert.equal(paidAt(ago(20), now, month).toISOString(), ago(20), 'monthly, 20 days ago: still running, from receipt');
  assert.equal(paidAt(ago(40), now, month).toISOString(), now.toISOString(), 'monthly, 40 days ago: fully elapsed, from now');
  assert.equal(paidAt('2026-10-16T00:00:00.000Z', now, month).toISOString(), now.toISOString(), 'the period ends exactly now: elapsed, from now');
  assert.equal(paidAt(ago(10), now, fortnight).toISOString(), ago(10), 'fortnightly, 10 days ago: from receipt');
  assert.equal(paidAt(ago(15), now, fortnight).toISOString(), now.toISOString(), 'fortnightly, 15 days ago: from now');
  for (const bad of ['not a date', '', undefined, null, 12345, new Date(now.getTime() + day).toISOString()]) assert.equal(paidAt(bad, now, month).toISOString(), now.toISOString(), `${String(bad)} must count from now`);
  assert.equal(paidAt(ago(400), now).toISOString(), ago(400), 'with no plan length there is nothing to say the period elapsed: from receipt');
});

/* ═══ #3235: a renewal follows the membership, and the period counts from the payment ═══ */
/* a dynamic import: the Sentry stand-in above is registered at run time, so a hoisted import would load the real package first */
const { membershipHash } = await import('../lib/whopGrant.ts');
const A_ID = '22222222-2222-4222-8222-222222222222'; const A_EMAIL = 'owner@example.test';
const linkTo = (membershipId: string, accountId: string) => db.events.set(membershipHash(membershipId), { payload_hash: membershipHash(membershipId), event: 'lhq.membership', resource_id: membershipId, body: { account_id: accountId }, received_at: new Date(Date.now() - 1000).toISOString() });
const claims = () => [...db.events.values()].filter((e) => e.event === 'lhq.pending_claim').length;

test('M1. a payment whose membership has a link row grants THAT account, even when the payer\'s address is not the account\'s, and writes no pending claim', async () => {
  const POST = await load(); fresh();
  db.users.set(A_ID, { id: A_ID, email: A_EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z' }); linkTo('mem_1', A_ID);
  const res = await POST(req(pay({}, { id: 'pay_m1', membership_id: 'mem_1', user: { id: 'user_w', email: 'someone.else@example.test' } })));
  assert.equal(res.status, 200); assert.equal(db.subs.get(A_ID)?.role, 'pro', 'the linked account was not granted');
  assert.equal(db.subs.has(USER_ID), false, 'another account was granted'); assert.equal(claims(), 0, 'a pending claim was written'); assert.equal(reviews().length, 0, 'the payer-address mismatch was applied on the linked path');
});
test('M2. no link row and an unknown payer address is still a pending claim, not a grant', async () => {
  const POST = await load(); fresh();
  await POST(req(pay({}, { id: 'pay_m2', membership_id: 'mem_unlinked', user: { id: 'user_w', email: 'nobody@example.test' } })));
  assert.equal(claims(), 1); assert.equal(db.subs.size, 0, 'someone was granted'); assert.ok(db.events.size >= 1);
});
test('M3. a link to an account that is gone, or one whose address is not confirmed, falls back to the address lookup, which grants the payer\'s own account and never the linked one', async () => {
  const POST = await load(); fresh();
  linkTo('mem_gone', '33333333-3333-4333-8333-333333333333');
  await POST(req(pay({}, { id: 'pay_gone', membership_id: 'mem_gone' }))); assert.equal(db.subs.get(USER_ID)?.role, 'pro', 'the fallback did not grant the payer'); assert.equal(db.subs.has('33333333-3333-4333-8333-333333333333'), false);
  fresh(); const U_ID = '44444444-4444-4444-8444-444444444444'; db.users.set(U_ID, { id: U_ID, email: A_EMAIL, email_confirmed_at: null }); linkTo('mem_unc', U_ID);
  await POST(req(pay({}, { id: 'pay_unc', membership_id: 'mem_unc' }))); assert.equal(db.subs.has(U_ID), false, 'an unconfirmed linked account was granted'); assert.equal(db.subs.get(USER_ID)?.role, 'pro', 'the fallback did not grant the payer');
});
test('M4. the confirmed-address rule still holds on the address path: an unconfirmed payer account is review and is never granted', async () => {
  const POST = await load(); fresh(); db.users.set(USER_ID, { id: USER_ID, email: USER_EMAIL, email_confirmed_at: null });
  await POST(req(pay({}, { id: 'pay_m4', membership_id: 'mem_none' }))); assert.equal(db.subs.size, 0, 'an unconfirmed account was granted'); assert.ok(reviews().length >= 1, 'no manual review was raised');
});
const endOf = (id: string) => new Date(String(db.subs.get(id)!.current_period_end)).getTime();
test('M5. the period counts from the payment: paid 20 hours ago with a lapsed stored end, the new end is paid_at plus the plan length, not now plus it', async () => {
  const POST = await load(); fresh(); const paid = new Date(Date.now() - 20 * 3600_000);
  db.subs.set(USER_ID, { user_id: USER_ID, role: 'free', current_period_end: new Date(addDays(-60)).toISOString(), billing_provider: 'whop' });
  await POST(req(pay({}, { id: 'pay_m5', paid_at: paid.toISOString() })));
  const want = extendedPeriodEnd(null, paid, { months: 1 }).getTime(); assert.ok(Math.abs(endOf(USER_ID) - want) < 5000, `end ${new Date(endOf(USER_ID)).toISOString()}, wanted ${new Date(want).toISOString()}`);
  assert.ok(endOf(USER_ID) < extendedPeriodEnd(null, new Date(), { months: 1 }).getTime() - 15 * 3600_000, 'it still counted from now');
});
test('M6. a paid_at in the future counts from now (a clock that runs ahead never gives extra days)', async () => {
  const POST = await load(); fresh(); await POST(req(pay({}, { id: 'pay_m6', paid_at: new Date(Date.now() + 5 * 86400_000).toISOString() })));
  const d = daysFromNow(db.subs.get(USER_ID)!.current_period_end); assert.ok(d > 28 && d < 32, `a future paid_at should count from now (~30 days), got ${d}`);
});
test('M7. a fully elapsed period never forfeits the buyer\'s time: paid 40 days ago on a monthly plan counts a full period from now', async () => {
  const POST = await load(); fresh(); await POST(req(pay({}, { id: 'pay_m7', paid_at: new Date(Date.now() - 40 * 86400_000).toISOString() })));
  const d = daysFromNow(db.subs.get(USER_ID)!.current_period_end); assert.ok(d > 28 && d < 32, `a fully elapsed period should count from now (~30 days), got ${d}`);
});
test('M8. a payment with no paid_at, or an unreadable one, counts as before (from the delivery), and a replay still counts once', async () => {
  const POST = await load(); fresh(); await POST(req(pay({}, { id: 'pay_m8a' }))); const d1 = daysFromNow(db.subs.get(USER_ID)!.current_period_end); assert.ok(d1 > 28 && d1 < 32, `no paid_at: ${d1}`);
  fresh(); await POST(req(pay({}, { id: 'pay_m8b', paid_at: 'not a date' }))); const d2 = daysFromNow(db.subs.get(USER_ID)!.current_period_end); assert.ok(d2 > 28 && d2 < 32, `unreadable paid_at: ${d2}`);
  fresh(); const paid = new Date(Date.now() - 3600_000).toISOString(); await POST(req(pay({}, { id: 'pay_m8c', paid_at: paid }))); const first = endOf(USER_ID);
  await POST(req(pay({}, { id: 'pay_m8c', paid_at: paid }), { id: 'msg_replay_1' })); assert.equal(endOf(USER_ID), first, 'a replay of the same payment counted again');
});

/* ═══ 142y (#2962): the payer is told ONCE that Pro is waiting, by the delivery that made the claim ═══
   The three halves: (1) recordPendingClaim answers created only for the call that inserted; (2) applyWhopDelivery carries tellPayer only then, and never for a
   confirmed account; (3) the route sends the mail once per payment, never on a replay, and a mail that fails or throws leaves the answer to Whop as it was. */
const { recordPendingClaim, applyWhopDelivery } = await import('../lib/whopGrant.ts');
const adminClient = async () => { await load(); const { getSupabaseAdmin } = await import('../lib/supabase-admin.ts'); return getSupabaseAdmin(); };
const bodyOf = (payId: string, dataOver: Record<string, unknown> = {}) => JSON.parse(pay({}, { id: payId, ...dataOver })) as Record<string, unknown>;
const WAIT_EMAIL = 'waiting@example.test';

test('W1. recordPendingClaim: created is true only for the call that inserted; a repeat for the same payment is ok and not created; a real failure is not ok', async () => {
  const sb = await adminClient(); fresh();
  const a = await recordPendingClaim(sb, { paymentId: 'pay_w1', deliveryHash: 'h1', payerEmail: WAIT_EMAIL, reason: 'no_account_for_payer_email' });
  assert.deepEqual([a.ok, a.created], [true, true], 'the inserting call must say created');
  const b = await recordPendingClaim(sb, { paymentId: 'pay_w1', deliveryHash: 'h2', payerEmail: WAIT_EMAIL, reason: 'no_account_for_payer_email' });
  assert.deepEqual([b.ok, b.created], [true, false], 'a repeat for the same payment must be ok and NOT created');
  assert.equal(claims(), 1, 'one claim per payment');
  const c = await recordPendingClaim(sb, { paymentId: 'pay_w1_other', deliveryHash: 'h3', payerEmail: WAIT_EMAIL, reason: 'account_email_not_confirmed' });
  assert.deepEqual([c.ok, c.created], [true, true], 'another payment is its own claim'); assert.equal(claims(), 2);
  /* an insert the database refuses for any reason other than a duplicate is reported, not claimed */
  const realInsertFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => { const r = input instanceof Request ? input : new Request(String(input), init); return r.method === 'POST' && /whop_webhook_events/.test(r.url) ? json(500, { code: 'XX000', message: 'insert boom' }) : realInsertFetch(input, init); }) as typeof fetch;
  try { const d = await recordPendingClaim(sb, { paymentId: 'pay_w1_fail', deliveryHash: 'h4', payerEmail: WAIT_EMAIL, reason: 'x' }); assert.equal(d.ok, false); assert.ok(d.error); assert.notEqual(d.created, true, 'a failed insert must never read as created'); } finally { globalThis.fetch = realInsertFetch; }
});

test('W2. applyWhopDelivery: tellPayer only on the delivery that created the claim, with the right reason; none for a confirmed account or another refusal', async () => {
  const sb = await adminClient(); fresh();
  const run = (payId: string, hash: string, dataOver: Record<string, unknown> = {}) => applyWhopDelivery(sb, { event: bodyOf(payId, dataOver), payloadHash: hash, eventName: 'payment.succeeded' }, process.env, new Date(), undefined);
  /* no account for the payer address */
  const n1 = await run('pay_w2a', 'ha1', { user: { id: 'u', email: WAIT_EMAIL } }); assert.equal(n1.kind, 'review');
  assert.deepEqual((n1 as { tellPayer?: unknown }).tellPayer, { email: WAIT_EMAIL, why: 'no_account' }, 'the first delivery must tell the payer, no_account');
  const n2 = await run('pay_w2a', 'ha2', { user: { id: 'u', email: WAIT_EMAIL } }); assert.equal(n2.kind, 'review');
  assert.equal((n2 as { tellPayer?: unknown }).tellPayer, undefined, 'a second delivery of the same payment must NOT tell again');
  /* an account that exists but is not confirmed */
  const U = '55555555-5555-4555-8555-555555555555'; db.users.set(U, { id: U, email: WAIT_EMAIL.replace('waiting', 'unconf'), email_confirmed_at: null });
  const u1 = await run('pay_w2b', 'hb1', { user: { id: 'u', email: 'unconf@example.test' } });
  assert.deepEqual((u1 as { tellPayer?: unknown }).tellPayer, { email: 'unconf@example.test', why: 'unconfirmed' });
  const u2 = await run('pay_w2b', 'hb2', { user: { id: 'u', email: 'unconf@example.test' } }); assert.equal((u2 as { tellPayer?: unknown }).tellPayer, undefined);
  /* a confirmed account is granted and nobody is told Pro is waiting */
  const g = await run('pay_w2c', 'hc1'); assert.equal(g.kind, 'granted'); assert.equal((g as { tellPayer?: unknown }).tellPayer, undefined, 'a granted payment must not carry a waiting notice');
  /* a payment for a plan that is not ours is never claimed, so nobody is told Pro is waiting */
  const o = await run('pay_w2d', 'hd1', { user: { id: 'u', email: WAIT_EMAIL }, plan: { id: 'plan_not_ours' } });
  assert.notEqual(o.kind, 'granted'); assert.equal((o as { tellPayer?: unknown }).tellPayer, undefined, 'a plan that is not ours must not say Pro is waiting');
  assert.equal(claims(), 2, 'only the two real claims exist (no account, unconfirmed)');
});

test('W3. the route mails the payer once per payment, never on a replay, and a mail that fails or throws leaves the answer to Whop unchanged', async () => {
  const POST = await load(); fresh(); mailMode('true');
  const body = pay({}, { id: 'pay_w3', user: { id: 'u', email: WAIT_EMAIL } });
  const first = await POST(req(body, { id: 'msg_w3_a' })); const firstJson = await first.json();
  assert.equal(first.status, 200); assert.equal(firstJson.review, 'no_account_for_payer_email'); assert.deepEqual(mail(), [{ to: WAIT_EMAIL, why: 'no_account' }], 'the first delivery sends exactly one mail');
  /* Whop sends the SAME delivery again (same webhook id, same body): a replay */
  const replay = await POST(req(body, { id: 'msg_w3_a' })); assert.equal(replay.status, 200); assert.equal(mail().length, 1, 'a replay of the delivery must not send another mail');
  /* the same payment under a new delivery id: the claim already exists, so it is not created again and nothing is sent */
  const again = await POST(req(body, { id: 'msg_w3_b' })); assert.equal(again.status, 200); assert.equal(mail().length, 1, 'a second delivery of the same payment must not send another mail');
  assert.equal(claims(), 1);
  /* an unconfirmed account is told the other thing */
  const U = '66666666-6666-4666-8666-666666666666'; db.users.set(U, { id: U, email: 'unconf2@example.test', email_confirmed_at: null });
  await POST(req(pay({}, { id: 'pay_w3b', user: { id: 'u', email: 'unconf2@example.test' } }), { id: 'msg_w3_c' }));
  assert.deepEqual(mail()[1], { to: 'unconf2@example.test', why: 'unconfirmed' }); assert.equal(mail().length, 2);
  /* a granted payment mails nobody */
  const before = mail().length; await POST(req(pay({}, { id: 'pay_w3c' }), { id: 'msg_w3_d' })); assert.equal(mail().length, before, 'a granted payment must not send the waiting mail');
  /* the answer to Whop is the same whether the mail worked, returned false, or threw */
  const answers: unknown[] = [];
  for (const mode of ['true', 'false', 'throw'] as const) {
    fresh(); mailMode(mode); const sentryBefore = sentry().length;
    const r = await POST(req(pay({}, { id: 'pay_w3_' + mode, user: { id: 'u', email: 'mode-' + mode + '@example.test' } }), { id: 'msg_w3_' + mode }));
    answers.push([r.status, await r.json()]); assert.equal(mail().length, 1, mode + ': the mail was attempted once');
    if (mode === 'throw') assert.ok(sentry().length > sentryBefore, 'a throwing mail service is reported, not swallowed silently');
    assert.equal(claims(), 1, mode + ': the claim stays');
  }
  assert.deepEqual(answers[1], answers[0], 'a mail that returned false changed the answer to Whop'); assert.deepEqual(answers[2], answers[0], 'a mail that threw changed the answer to Whop');
});

test('W4. the waiting mail is sent by the webhook route (first delivery) and by the hourly owed-mail job (RE-ANCHORED 2026-12-25, #3594 F2: a refusing sender leaves it owed and the job resends it, at most 24 tries); the sign-up claim and everything else never do', () => {
  const owners: string[] = [];
  const walk = (dir: string) => { for (const e of fs.readdirSync(new URL('../' + dir + '/', import.meta.url), { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const rel = dir + '/' + e.name; if (e.isDirectory()) walk(rel); else if (/\.(ts|tsx)$/.test(e.name)) { const t = read(rel); if (/sendProWaitingEmail|tellPayer/.test(stripTsComments(t))) owners.push(rel); } } };
  for (const d of ['app', 'lib', 'components']) walk(d);
  assert.deepEqual(owners.sort(), ['app/api/ai-refunds/retry/route.ts', 'app/api/whop/webhook/route.ts', 'lib/email.ts', 'lib/whopGrant.ts'], 'something else sends or reads the waiting notice: ' + owners.join(', '));
  /* the hourly job sends only through the owed-mail helper (lib/whopMailRetry.ts), which owns the state check and the try limit */
  const retryRoute = stripTsComments(read('app/api/ai-refunds/retry/route.ts'));
  assert.match(retryRoute, /sendProWaiting: \(email, why\) => sendProWaitingEmail\(\{ to: email, why \}\)/, 'the hourly job no longer sends the waiting mail through the owed-mail helper');
  assert.equal((retryRoute.match(/sendProWaitingEmail\(/g) ?? []).length, 1, 'the hourly job sends the waiting mail from more than one place');
  assert.ok(fs.existsSync(new URL('../lib/whopMailRetry.ts', import.meta.url)), 'CONTROL: the owed-mail helper is gone');
  const route = stripTsComments(read('app/api/whop/webhook/route.ts'));
  assert.match(route, /if \(outcome\.tellPayer && firstSeen\) \{/, 'the route must send only for the first delivery that carries a notice');
});

/* ── #3446: a payment made on /upgrade names its account (metadata lhq_uid / lhq_exp / lhq_sig, lib/whopAccountBinding.ts) ──
 * THE ORDER: membership link (a renewal), then a VERIFIED binding, then the payer's address. A bound account must exist and have a confirmed address; a bad binding is no binding and the address rule decides exactly as before. */
const { bindingFor } = await import('../lib/whopAccountBinding.ts');
const BENV = { WHOP_WEBHOOK_SECRET: SECRET };
process.env.WHOP_ACCOUNT_BINDING = '1';   // #3458: the binding ships DORMANT; these cases are about it switched ON (BG8 is the switched-off case)
const bound = (uid: string, madeMs = Date.now()) => bindingFor(uid, BENV, madeMs)!;
const STRANGER = { id: 'user_w', email: 'stranger@example.test' };   // a payer whose address belongs to no account
const confirmedA = () => db.users.set(A_ID, { id: A_ID, email: A_EMAIL, email_confirmed_at: '2026-01-01T00:00:00Z' });

test('BG1. a payment with a valid binding for confirmed account A grants A, whatever address the payer typed: no pending claim, no review, nobody else touched', async () => {
  const POST = await load(); fresh(); confirmedA();
  const res = await POST(req(pay({}, { id: 'pay_b1', user: STRANGER, metadata: bound(A_ID) })));
  assert.equal(res.status, 200); assert.equal(db.subs.get(A_ID)?.role, 'pro', 'the bound account was not granted');
  assert.equal(claims(), 0, 'a pending claim was written'); assert.equal(reviews().length, 0); assert.equal(db.subs.size, 1, 'someone else was granted');
});

test('BG1b. the binding wins over a typed address that belongs to ANOTHER account: A is granted, the owner of the typed address is not', async () => {
  const POST = await load(); fresh(); confirmedA();
  await POST(req(pay({}, { id: 'pay_b1b', metadata: bound(A_ID) })));   // payer address = USER_EMAIL, which is USER_ID's
  assert.equal(db.subs.get(A_ID)?.role, 'pro'); assert.equal(db.subs.has(USER_ID), false, 'the typed address\'s own account was granted instead');
});

test('BG2. every forged or broken binding is NO binding: nothing is granted to the named account, and the address rule decides as before (pending claim for an unknown address)', async () => {
  const POST = await load(); const good = bound(A_ID); const flip = (h: string) => (h[0] === 'a' ? 'b' : 'a') + h.slice(1);
  const cases: Array<[string, unknown]> = [
    ['wrong signature', { ...good, lhq_sig: flip(good.lhq_sig) }], ['uid swapped for another account', { ...good, lhq_uid: USER_ID }], ['expiry changed', { ...good, lhq_exp: String(Number(good.lhq_exp) + 600) }],
    ['expiry missing', { lhq_uid: good.lhq_uid, lhq_sig: good.lhq_sig }], ['signature missing', { lhq_uid: good.lhq_uid, lhq_exp: good.lhq_exp }], ['uid not a UUID', { ...good, lhq_uid: 'x' }],
    ['metadata an array', [good]], ['metadata a string', JSON.stringify(good)], ['no metadata', undefined], ['signed with another secret', bindingFor(A_ID, { WHOP_WEBHOOK_SECRET: 'not-our-secret' })],
  ];
  for (const [what, md] of cases) {
    fresh(); confirmedA();
    await POST(req(pay({}, { id: `pay_${what.replace(/\W/g, '')}`, user: STRANGER, ...(md === undefined ? {} : { metadata: md }) })));
    assert.equal(db.subs.size, 0, `${what}: someone was granted`); assert.equal(claims(), 1, `${what}: the address rule must leave one pending claim`);
  }
});

test('BG3. a payment paid AFTER the binding expired is no binding; a late delivery of a payment paid in time still matches (the expiry is the PAYMENT\'s time, not the delivery\'s)', async () => {
  const POST = await load(); const made = Date.now() - 14 * 3600_000;                // made 14 h ago, so a 12 h binding expired 2 h ago
  fresh(); confirmedA();
  await POST(req(pay({}, { id: 'pay_late_ok', user: STRANGER, paid_at: new Date(made + 30 * 60_000).toISOString(), metadata: bound(A_ID, made) })));
  assert.equal(db.subs.get(A_ID)?.role, 'pro', 'a payment made 30 minutes into its binding, delivered 13.5 h later, did not match');
  fresh(); confirmedA();
  await POST(req(pay({}, { id: 'pay_after_exp', user: STRANGER, paid_at: new Date(made + 12 * 3600_000 + 60_000).toISOString(), metadata: bound(A_ID, made) })));
  assert.equal(db.subs.size, 0, 'a payment made after the expiry was bound'); assert.equal(claims(), 1);
});

test('BG4. a valid binding for an UNCONFIRMED account, or for an account that does not exist, is no binding: the address rule decides', async () => {
  const POST = await load(); fresh(); db.users.set(A_ID, { id: A_ID, email: A_EMAIL, email_confirmed_at: null });
  await POST(req(pay({}, { id: 'pay_b4a', user: STRANGER, metadata: bound(A_ID) })));
  assert.equal(db.subs.has(A_ID), false, 'an unconfirmed account was granted'); assert.equal(claims(), 1);
  fresh(); await POST(req(pay({}, { id: 'pay_b4b', user: STRANGER, metadata: bound('55555555-5555-4555-8555-555555555555') })));
  assert.equal(db.subs.size, 0); assert.equal(claims(), 1);
});

test('BG5. a membership link still wins: a renewal of a linked membership goes to the linked account even when the payment carries a valid binding for another one', async () => {
  const POST = await load(); fresh(); confirmedA(); linkTo('mem_b5', A_ID);
  await POST(req(pay({}, { id: 'pay_b5', membership_id: 'mem_b5', user: STRANGER, metadata: bound(USER_ID) })));
  assert.equal(db.subs.get(A_ID)?.role, 'pro', 'the linked account was not granted'); assert.equal(db.subs.has(USER_ID), false, 'the binding overrode the membership link');
});

test('BG6. the first bound payment writes the membership link, so the NEXT payment of that membership (no binding, another address) follows the account', async () => {
  const POST = await load(); fresh(); confirmedA();
  await POST(req(pay({}, { id: 'pay_b6a', membership_id: 'mem_b6', user: STRANGER, metadata: bound(A_ID) })));
  assert.equal(db.subs.get(A_ID)?.role, 'pro'); assert.equal((db.events.get(membershipHash('mem_b6'))?.body as { account_id?: string } | undefined)?.account_id, A_ID, 'no membership link was written for the bound account');
  const first = db.subs.get(A_ID)!.current_period_end;
  await POST(req(pay({}, { id: 'pay_b6b', membership_id: 'mem_b6', user: { id: 'user_w', email: 'yet.another@example.test' } })));
  assert.ok(new Date(String(db.subs.get(A_ID)!.current_period_end)).getTime() > new Date(String(first)).getTime(), 'the renewal did not extend the bound account'); assert.equal(claims(), 0);
});

test('BG8. #3458 DORMANT: with WHOP_ACCOUNT_BINDING off (unset, 0, false, empty, yes, 2) a VALID binding is ignored and the payer address decides exactly as before; on (1, true, TRUE, padded) it grants the bound account', async () => {
  const POST = await load(); const was = process.env.WHOP_ACCOUNT_BINDING;
  try {
    for (const off of [undefined, '', '0', 'false', 'no', 'yes', '2', 'on']) {
      if (off === undefined) delete process.env.WHOP_ACCOUNT_BINDING; else process.env.WHOP_ACCOUNT_BINDING = off;
      fresh(); confirmedA();
      const res = await POST(req(pay({}, { id: `pay_b8_${String(off)}`, user: STRANGER, metadata: bound(A_ID) })));
      assert.equal(res.status, 200, `flag ${JSON.stringify(off)}: the delivery was not accepted`);
      assert.equal(db.subs.has(A_ID), false, `flag ${JSON.stringify(off)}: the bound account was granted while the binding is off`);
      assert.equal(db.subs.size, 0, `flag ${JSON.stringify(off)}: someone was granted`); assert.equal(claims(), 1, `flag ${JSON.stringify(off)}: the address rule must leave one pending claim, as it did before the binding existed`);
    }
    for (const on of ['1', 'true', 'TRUE', ' 1 ', ' True ']) {
      process.env.WHOP_ACCOUNT_BINDING = on; fresh(); confirmedA();
      await POST(req(pay({}, { id: `pay_b8on_${on.trim()}`, user: STRANGER, metadata: bound(A_ID) })));
      assert.equal(db.subs.get(A_ID)?.role, 'pro', `flag ${JSON.stringify(on)}: the binding was not used while on`);
    }
  } finally { if (was === undefined) delete process.env.WHOP_ACCOUNT_BINDING; else process.env.WHOP_ACCOUNT_BINDING = was; }
});

test('BG7. a bound ADMIN-granted account is refused like any other and left untouched (the binding is no way around that rule)', async () => {
  const POST = await load(); fresh(); confirmedA(); db.subs.set(A_ID, { user_id: A_ID, role: 'pro', current_period_end: null, billing_provider: null });
  await POST(req(pay({}, { id: 'pay_b7', user: STRANGER, metadata: bound(A_ID) })));
  assert.equal(db.subs.get(A_ID)?.billing_provider ?? null, null, 'the admin grant was overwritten'); assert.equal(db.subs.get(A_ID)?.current_period_end ?? null, null);
});
