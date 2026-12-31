/* #1567 (#1607): a buyer who paid on Whop BEFORE they had a confirmed LiquidityHQ account gets Pro automatically when that email signs up or signs in.
 *
 * THE REAL ROUTES RUN HERE: `POST` from app/api/whop/webhook/route.ts (which leaves a PENDING CLAIM row when a paid payment has no account to go to) and `POST` from
 * app/api/whop/claim/route.ts (which grants the pending payments for the CALLER'S confirmed email), with Standard-Webhooks-signed requests and a bearer token. Only the
 * network is a stand-in: an in-memory PostgREST and auth-admin that knows the events table (including `delete().select()` and the `body->>payer_email` filter), the subscriptions
 * table, the lookup function and users. Same method as whopWebhookGrant.test.mts.
 *
 * THE PROPERTIES THAT MATTER MOST, each mutation-checked (the line was broken, the named case went red):
 *   - one payment is granted once however many callers race for it (R3);
 *   - a claim that could not be applied is PUT BACK, under its OWN address, never the caller's (R4, C1);
 *   - only the account whose CONFIRMED email equals the payer's can claim (R5, R6, C1);
 *   - the rules are re-applied at claim time, so a payment that no longer qualifies grants nothing (R7);
 *   - the route tells the caller only how many it applied (C2).
 *
 * WHAT THIS CANNOT PROVE (the verdict says so): that real PostgREST treats `delete().select()` and the `body->>payer_email` filter the way this stand-in does, that the browser calls the
 * claim route on a real sign-in and Pro shows without a reload, a real Whop delivery shape (the fixture body is from Whop's documentation), and a crash between the delete that takes a claim
 * and the grant that uses it (a known, written-down limit: the claim is lost).
 *
 * NO REAL CREDENTIALS AND NO REAL DATABASE. The Supabase URL is a `.invalid` host; a request to any other host fails the test instead of leaving the machine. */
import test, { after } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripTsComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const sentry = () => ((globalThis as unknown as { __qaSentry?: unknown[][] }).__qaSentry ??= []);

const SUPABASE = 'http://supabase.invalid';
const SECRET = 'ws_qa_fixture_secret_not_real';
const PLAN = { m: 'plan_QA_MONTHLY', a: 'plan_QA_ANNUAL', f: 'plan_QA_FORTNIGHTLY' };
const EMAIL = 'late@example.test'; const UID = '22222222-2222-4222-8222-222222222222';
const OTHER = 'other@example.test'; const OTHER_ID = '33333333-3333-4333-8333-333333333333';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type User = { id: string; email: string; email_confirmed_at: string | null; aud: string };
const db = {
  events: new Map<string, Record<string, unknown>>(), subs: new Map<string, Record<string, unknown>>(), users: new Map<string, User>(), tokens: new Map<string, string>(),
  failSubsWrite: false, relaxEmailFilter: false, seq: 0, authCalls: 0,
  reset() { this.events.clear(); this.subs.clear(); this.users.clear(); this.tokens.clear(); this.failSubsWrite = false; this.relaxEmailFilter = false; this.seq = 0; this.authCalls = 0; },
  addUser(email = EMAIL, confirmed: string | null = '2026-01-01T00:00:00Z', id = UID, token = 'tok_late') { this.users.set(id, { id, email, email_confirmed_at: confirmed, aud: 'authenticated' }); this.tokens.set(token, id); },
};
const T = (n: string) => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_') + n;

/* ---- a token signed here (ES256, verified locally by lib/authUser.ts), so its email claim can differ from what Auth says now (#3445) ---- */
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const KEY = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const JWK = { ...(await crypto.subtle.exportKey('jwk', KEY.publicKey)), kid: 'kid-whop-1', alg: 'ES256', use: 'sig' };
async function jwt(email: string, sub: string) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: 'kid-whop-1', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub, email, aud: 'authenticated', role: 'authenticated', iss: `${SUPABASE}/auth/v1`, iat: now, exp: now + 600 }));
  return `${h}.${p}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEY.privateKey, new TextEncoder().encode(`${h}.${p}`)))}`;
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const p = url.pathname; const q = url.searchParams;
  const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object'); const wantsRep = (req.headers.get('prefer') ?? '').includes('return=representation');
  const eq = (k: string) => (q.get(k) ?? '').replace(/^eq\./, '');
  const noRow = () => json(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' });
  const out = (rows: Record<string, unknown>[], status = 200) => single ? (rows.length === 1 ? json(status, rows[0]) : noRow()) : json(status, rows);

  if (p === '/auth/v1/.well-known/jwks.json') return json(200, { keys: [JWK] });   // #3445: tokens signed in this file are verified locally, as in production
  if (p === '/auth/v1/user') { db.authCalls++; const id = db.tokens.get((req.headers.get('authorization') ?? '').replace('Bearer ', '')); const u = id ? db.users.get(id) : null; return u ? json(200, u) : json(401, { message: 'bad jwt' }); }
  const adm = p.match(/^\/auth\/v1\/admin\/users\/(.+)$/); if (adm) { const u = db.users.get(adm[1]); return u ? json(200, u) : json(404, { message: 'User not found' }); }
  const rpc = p.match(/^\/rest\/v1\/rpc\/(.+)$/);
  if (rpc) { if (/extend_subscription(_keep_trial)?$/.test(rpc[1])) return json(404, { code: 'PGRST202', message: 'Could not find the function' });   // #2320: the atomic extend is not installed here, so these cells keep exercising the fallback path
    const { p_email } = JSON.parse(await req.text()); const hit = [...db.users.values()].find((u) => u.email === p_email); return json(200, hit ? hit.id : null); }
  const table = p.replace('/rest/v1/', '');
  if (table === T('whop_webhook_events')) {
    if (req.method === 'POST') {
      const row = JSON.parse(await req.text());
      if (db.events.has(row.payload_hash)) return json(409, { code: '23505', message: 'duplicate key' });
      db.events.set(row.payload_hash, { ...row, received_at: new Date(Date.now() + db.seq++).toISOString() });
      return wantsRep ? out([{ payload_hash: row.payload_hash }], 201) : json(201, null);
    }
    if (req.method === 'GET') {
      let rows = [...db.events.values()];
      for (const k of ['event', 'resource_id']) if (q.get(k)) rows = rows.filter((r) => r[k] === eq(k));
      /* payload_hash may arrive as eq.<h> OR in.(<h1>,<h2>,...) (#2423): the fake honours both, and refuses an operator it does not know, so a changed filter cannot pass by being ignored. */
      const ph = q.get('payload_hash');
      if (ph) {
        const m = /^(eq|in)\.(.*)$/.exec(ph);
        if (!m) throw new Error(`stand-in does not know the payload_hash filter ${ph}`);
        const want = m[1] === 'eq' ? [m[2]] : m[2].replace(/^\(/, '').replace(/\)$/, '').split(',').map((x) => x.replace(/^"|"$/g, ''));
        rows = rows.filter((r) => want.includes(String(r.payload_hash)));
      }
      if (q.get('body->>payer_email') && !db.relaxEmailFilter) rows = rows.filter((r) => (r.body as Record<string, unknown>)?.payer_email === eq('body->>payer_email'));
      rows.sort((a, b) => String(a.received_at).localeCompare(String(b.received_at)) || String(a.payload_hash).localeCompare(String(b.payload_hash)));
      if (q.get('limit')) rows = rows.slice(0, Number(q.get('limit')));
      return out(rows.map((r) => ({ payload_hash: r.payload_hash, resource_id: r.resource_id, body: r.body, received_at: r.received_at, event: r.event })));
    }
    if (req.method === 'DELETE') {
      const key = eq('payload_hash'); const had = db.events.get(key); db.events.delete(key);
      return wantsRep ? json(200, had ? [{ payload_hash: key }] : []) : new Response(null, { status: 204 }); // a 204 has no body; json(204, null) threw, so every plain delete read as failed
    }
  }
  if (table === T('user_subscriptions')) {
    if (req.method === 'GET') { const r = db.subs.get(eq('user_id')); return out(r ? [r] : []); }
    if (req.method === 'POST') {
      if (db.failSubsWrite) return json(500, { code: 'XX000', message: 'boom' });
      const row = JSON.parse(await req.text()); db.subs.set(row.user_id, { ...(db.subs.get(row.user_id) ?? {}), ...row }); return json(201, null);
    }
  }
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

function env(over: Record<string, string | undefined> = {}) {
  const e: Record<string, string | undefined> = {
    WHOP_WEBHOOK_SECRET: SECRET, NEXT_PUBLIC_SUPABASE_URL: SUPABASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder-anon', SUPABASE_SERVICE_ROLE_KEY: 'placeholder-service',
    WHOP_PLAN_ID_MONTHLY: PLAN.m, WHOP_PLAN_ID_ANNUAL: PLAN.a, WHOP_PLAN_ID_FORTNIGHTLY: PLAN.f, WHOP_COMPANY_ID: undefined, WHOP_TEST_PLAN_ID: undefined, ...over,
  };
  for (const [k, v] of Object.entries(e)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
let n = 0;
/* The routes read some settings once at load, so each environment gets its own import of both. */
async function load(over: Record<string, string | undefined> = {}) {
  env(over);
  const wh = await import(`../app/api/whop/webhook/route.ts?x=${Date.now()}-${n++}`);
  const cl = await import(`../app/api/whop/claim/route.ts?x=${Date.now()}-${n++}`);
  return { hook: wh.POST as (r: NextRequest) => Promise<Response>, claim: cl.POST as (r: NextRequest) => Promise<Response> };
}
const sign = (body: string, id = `msg_${n++}`) => {
  const ts = String(Math.floor(Date.now() / 1000));
  return new NextRequest('http://localhost/api/whop/webhook', { method: 'POST', body, headers: { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': 'v1,' + crypto.createHmac('sha256', SECRET).update(`${id}.${ts}.${body}`).digest('base64') } });
};
const pay = (data: Record<string, unknown> = {}) => JSON.stringify({ id: 'msg_x', type: 'payment.succeeded', account_id: 'biz_ours', data: { id: 'pay_late', status: 'paid', substatus: 'succeeded', usd_total: 49, currency: 'usd', user: { email: EMAIL, name: 'Late Buyer' }, plan: { id: PLAN.m }, company: { id: 'biz_ours' }, ...data } });
let ipN = 0;
const claimReq = (token = 'tok_late', ip = `10.0.0.${++ipN}`) => new NextRequest('http://localhost/api/whop/claim', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': ip } });
const claimBody = (token: string, body: string | undefined, ip = `10.1.0.${++ipN}`) => new NextRequest('http://localhost/api/whop/claim', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': ip, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body } : {}) });
const fresh = () => { db.reset(); sentry().length = 0; };
const pendings = () => [...db.events.values()].filter((e) => e.event === 'lhq.pending_claim');
const reviews = () => sentry().filter((a) => /NEEDS MANUAL REVIEW/.test(String((a[0] as Error)?.message)));
const days = (iso: unknown) => (new Date(String(iso)).getTime() - Date.now()) / 86400_000;

test('R1. a payment BEFORE any account: review and ONE pending claim; after sign-up the claim grants ONCE and closes; claiming again grants nothing', async () => {
  const { hook, claim } = await load(); fresh();
  const r = await hook(sign(pay())); assert.equal((await r.json()).review, 'no_account_for_payer_email');
  assert.equal(pendings().length, 1); assert.equal(db.subs.size, 0);
  db.addUser();
  const c = await claim(claimReq()); assert.deepEqual(await c.json(), { granted: 1 });
  const row = db.subs.get(UID)!; assert.equal(row.role, 'pro'); assert.equal(row.billing_provider, 'whop'); assert.equal(row.plan, 'monthly');
  assert.ok(days(row.current_period_end) > 28 && days(row.current_period_end) < 32);
  assert.equal(pendings().length, 0);
  const end = row.current_period_end;
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 0 }); assert.equal(db.subs.get(UID)!.current_period_end, end, 'a second claim extended again');
});

test('R2. the same payment delivered again with different bytes AFTER the claim is still counted once; the same bytes are a replay', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); db.addUser(); await claim(claimReq());
  const end = db.subs.get(UID)!.current_period_end;
  assert.equal((await (await hook(sign(pay({ extra: 1 })))).json()).ignored, 'payment_already_counted');
  assert.equal((await (await hook(sign(pay()))).json()).ignored, 'replay');
  assert.equal(db.subs.get(UID)!.current_period_end, end); assert.equal(pendings().length, 0);
});

test('R3. two claims racing for one payment: exactly one grants, one month only', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); db.addUser();
  const [a, b] = await Promise.all([claim(claimReq('tok_late', '2.2.2.2')), claim(claimReq('tok_late', '3.3.3.3'))]);
  assert.equal((await a.json()).granted + (await b.json()).granted, 1);
  assert.ok(days(db.subs.get(UID)!.current_period_end) > 27 && days(db.subs.get(UID)!.current_period_end) < 33, 'one month only');
});

test('R4. the grant fails: the claim is PUT BACK (not lost), nothing is granted, and the next claim grants', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); db.addUser(); db.failSubsWrite = true;
  const c = await claim(claimReq()); assert.equal(c.status, 500); assert.equal(pendings().length, 1, 'the claim was lost on a failed grant'); assert.equal(db.subs.size, 0);
  assert.equal((pendings()[0].body as Record<string, unknown>).payer_email, EMAIL);
  db.failSubsWrite = false; assert.deepEqual(await (await claim(claimReq())).json(), { granted: 1 }); assert.equal(pendings().length, 0);
});

test('R5. an unconfirmed address claims nothing; a different account claims nothing; no token and a bad token are 401', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay()));
  db.addUser(EMAIL, null); assert.deepEqual(await (await claim(claimReq())).json(), { granted: 0 }); assert.equal(pendings().length, 1);
  db.addUser(OTHER, '2026-01-01T00:00:00Z', OTHER_ID, 'tok_other');
  assert.deepEqual(await (await claim(claimReq('tok_other'))).json(), { granted: 0 }); assert.equal(db.subs.size, 0); assert.equal(pendings().length, 1);
  assert.equal((await claim(new NextRequest('http://localhost/api/whop/claim', { method: 'POST' }))).status, 401);
  assert.equal((await claim(claimReq('nope'))).status, 401);
  assert.equal(db.subs.size, 0);
});

test('R6. an account that exists but is unconfirmed when the payment arrives: a pending claim; once confirmed, the claim grants', async () => {
  const { hook, claim } = await load(); fresh(); db.addUser(EMAIL, null);
  const r = await hook(sign(pay())); assert.equal((await r.json()).review, 'account_email_not_confirmed'); assert.equal(pendings().length, 1);
  db.users.get(UID)!.email_confirmed_at = '2026-02-02T00:00:00Z';
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 1 });
});

test('R7. the rules are re-applied at claim time: a plan that left the table, a company mismatch, then the right settings: nothing granted and the claim kept, then granted', async () => {
  let t = await load(); fresh(); await t.hook(sign(pay())); db.addUser();
  t = await load({ WHOP_PLAN_ID_MONTHLY: undefined });
  assert.deepEqual(await (await t.claim(claimReq())).json(), { granted: 0 }); assert.equal(db.subs.size, 0); assert.equal(pendings().length, 1); assert.ok(reviews().length >= 1);
  t = await load({ WHOP_COMPANY_ID: 'biz_other' });
  assert.deepEqual(await (await t.claim(claimReq())).json(), { granted: 0 }); assert.equal(pendings().length, 1);
  t = await load();
  assert.deepEqual(await (await t.claim(claimReq())).json(), { granted: 1 });
});

test('R8. a $0, unknown-plan, hidden-test-plan, unpaid or negative payment leaves NO pending claim (nothing to recover)', async () => {
  const { hook } = await load();
  for (const over of [{ usd_total: 0 }, { usd_total: -49 }, { plan: { id: 'plan_UNKNOWN' } }, { plan: { id: 'plan_Lt14d8fRCCBIa' } }, { status: 'open' }]) { fresh(); await hook(sign(pay(over))); assert.equal(pendings().length, 0, JSON.stringify(over)); }
});

test('R9. two payments before sign-up: both pending, both granted, the periods ADD UP', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay({ id: 'pay_1' }))); await hook(sign(pay({ id: 'pay_2' }))); assert.equal(pendings().length, 2); db.addUser();
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 2 });
  assert.ok(days(db.subs.get(UID)!.current_period_end) > 57 && days(db.subs.get(UID)!.current_period_end) < 64, 'two months expected');
});

test('R10. an admin-granted account: the claim is refused and kept, and the account is untouched', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); db.addUser(); db.subs.set(UID, { user_id: UID, role: 'pro', current_period_end: null, billing_provider: null });
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 0 }); assert.equal(pendings().length, 1); assert.equal(db.subs.get(UID)!.current_period_end, null);
});

test('C1. if the email filter on the lookup ever misbehaves, someone else\'s claim is refused and put back under ITS OWN address, and the real payer can still claim it', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); // a pending claim for late@example.test
  db.addUser(OTHER, '2026-01-01T00:00:00Z', OTHER_ID, 'tok_other');
  db.relaxEmailFilter = true; // the lookup now returns every pending claim, whoever it belongs to
  const r = await claim(claimReq('tok_other'));
  assert.deepEqual(await r.json(), { granted: 0 }); assert.equal(db.subs.size, 0, 'a stranger received someone else\'s payment');
  assert.equal(pendings().length, 1, 'the claim must still exist');
  assert.equal((pendings()[0].body as Record<string, unknown>).payer_email, EMAIL, 'the claim was re-keyed to the caller\'s address');
  db.relaxEmailFilter = false; db.addUser();
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 1 }); assert.equal(db.subs.get(UID)!.role, 'pro'); assert.equal(db.subs.has(OTHER_ID), false);
});

test('C2. the claim route says only how many it applied: the same answer for nothing to claim, an unconfirmed address and a wrong account; no address, name or payment detail in any answer', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay()));
  db.addUser(EMAIL, null); db.addUser(OTHER, '2026-01-01T00:00:00Z', OTHER_ID, 'tok_other');
  const answers = [await (await claim(claimReq('tok_late'))).text(), await (await claim(claimReq('tok_other'))).text()];
  db.users.get(UID)!.email_confirmed_at = '2026-01-01T00:00:00Z'; answers.push(await (await claim(claimReq('tok_late'))).text());
  assert.deepEqual(answers, ['{"granted":0}', '{"granted":0}', '{"granted":1}']);
  const reports = sentry().map((a) => String((a[0] as Error)?.message)).join('\n');
  for (const text of [...answers, reports, await (await claim(new NextRequest('http://localhost/api/whop/claim', { method: 'POST' }))).text()]) {
    assert.ok(!/@/.test(text), 'an address leaked: ' + text.slice(0, 100)); assert.ok(!/Late Buyer/.test(text)); assert.ok(!text.includes(SECRET));
  }
});

test('C3. the pending claim row holds only the delivery hash, the payer address and the reason (no name, no amount), and one row per payment however often the payment arrives', async () => {
  const { hook } = await load(); fresh();
  await hook(sign(pay())); await hook(sign(pay({ extra: 1 }))); await hook(sign(pay({ extra: 2 })));
  assert.equal(pendings().length, 1);
  assert.deepEqual(Object.keys(pendings()[0].body as object).sort(), ['delivery_hash', 'payer_email', 'reason']);
  assert.equal((pendings()[0].body as Record<string, unknown>).payer_email, EMAIL);
});

test('C4. the claim route is rate limited per account and address: the 11th call in a minute is 429 and touches nothing', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); db.addUser(EMAIL, null); // unconfirmed: every call is a cheap "nothing"
  const ip = '77.7.7.7';
  for (let i = 0; i < 10; i++) assert.equal((await claim(claimReq('tok_late', ip))).status, 200, `call ${i + 1}`);
  const r = await claim(claimReq('tok_late', ip)); assert.equal(r.status, 429); assert.deepEqual(await r.json(), { granted: 0 });
  assert.equal(pendings().length, 1);
});

test('C5. more claims than one lookup returns (10): the first sign-in grants ten, the next grants the rest, and every period adds up', async () => {
  const { hook, claim } = await load(); fresh();
  for (let i = 0; i < 11; i++) await hook(sign(pay({ id: `pay_${i}` })));
  assert.equal(pendings().length, 11); db.addUser();
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 10 });
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 1 });
  assert.equal(pendings().length, 0);
  assert.ok(days(db.subs.get(UID)!.current_period_end) > 11 * 29, 'eleven months expected');
});

/* ── #2423 paid-time rule (owner, final): a delayed grant counts from the delivery's own received_at; if the period that started then has ALREADY FULLY ELAPSED the buyer gets one full period from now;
      invalid or future received_at counts from now. Expectations are the rule as dates, not computed with paidAt. ───────────────────────────────────────────────────────────────────────────── */
async function claimAfter(receivedDaysAgo: number | string | null) {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); assert.equal(pendings().length, 1);
  for (const row of db.events.values()) {
    if (String(row.event ?? '').startsWith('lhq.')) continue;
    row.received_at = typeof receivedDaysAgo === 'string' ? receivedDaysAgo : receivedDaysAgo === null ? undefined : new Date(Date.now() - receivedDaysAgo * 86400_000).toISOString();
  }
  db.addUser();
  assert.deepEqual(await (await claim(claimReq())).json(), { granted: 1 });
  return days(db.subs.get(UID)!.current_period_end);
}

test('T1. a monthly payment received 20 days ago, claimed now: the period runs from RECEIPT, so it ends about 10 days from now (not 30)', async () => {
  const d = await claimAfter(20); assert.ok(d > 8 && d < 12, `expected about 10 days, got ${d.toFixed(2)}`);
});

test('T2. a monthly payment received 40 days ago: that period fully elapsed with no access, so ONE FULL PERIOD from now (about a month), never nothing', async () => {
  const d = await claimAfter(40); assert.ok(d > 28 && d < 32, `expected about 30 days, got ${d.toFixed(2)}`);
});

test('T3. received_at invalid, missing or in the future: counted from now (a full period)', async () => {
  for (const [label, v] of [['garbage', 'not a date'], ['missing', null], ['future', new Date(Date.now() + 3 * 86400_000).toISOString()]] as const) {
    const d = await claimAfter(v); assert.ok(d > 28 && d < 32, `${label}: expected about 30 days, got ${d.toFixed(2)}`);
  }
});

/* #3445 (142y): `{ "recheck": true }`. A buyer who paid under address B changes the account's email to B. The token still carries the OLD address for up to an hour, but Auth already says B. The ordinary call looks for a claim under the token's address and answers at once; with recheck it asks Auth for the CURRENT confirmed address. Every case below uses a token signed here (email claim = the OLD address) and a stand-in Auth that answers with the NEW one. */
const OLD_ADDR = 'old-address@example.test';
async function recheckWorld(confirmed: string | null = '2026-01-01T00:00:00Z') {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay())); assert.equal(pendings().length, 1);          // the payment, under EMAIL (the NEW address), no account yet
  db.addUser(EMAIL, confirmed);                                          // what Auth says NOW: the account's address is EMAIL
  const tok = await jwt(OLD_ADDR, UID); db.tokens.set(tok, UID);        // what the token still says: the OLD address
  return { claim, tok };
}

test('RC1. recheck with an old-address token and the new address in Auth grants the waiting payment; without recheck the same call grants nothing and never asks Auth', async () => {
  const { claim, tok } = await recheckWorld();
  assert.deepEqual(await (await claim(claimBody(tok, undefined))).json(), { granted: 0 }); assert.equal(db.authCalls, 0, 'the ordinary call asked Auth');
  assert.deepEqual(await (await claim(claimBody(tok, '{}'))).json(), { granted: 0 }); assert.equal(db.authCalls, 0, '{} is the ordinary call too');
  assert.equal(db.subs.size, 0); assert.equal(pendings().length, 1, 'the payment must still be waiting');
  assert.deepEqual(await (await claim(claimBody(tok, JSON.stringify({ recheck: true })))).json(), { granted: 1 });
  assert.ok(db.authCalls >= 1, 'recheck must read the CURRENT address from Auth');
  const row = db.subs.get(UID)!; assert.equal(row.role, 'pro'); assert.equal(row.billing_provider, 'whop'); assert.equal(pendings().length, 0);
  assert.deepEqual(await (await claim(claimBody(tok, JSON.stringify({ recheck: true })))).json(), { granted: 0 }, 'a second recheck grants nothing more');
});

test('RC2. only recheck === true counts: no body, empty, not JSON, a string, a number, an array, null, an unrelated key and an OVER-SIZE body are all the ordinary call (granted 0, Auth never asked, payment kept)', async () => {
  const { claim, tok } = await recheckWorld();
  const big = JSON.stringify({ recheck: true, pad: 'a'.repeat(8000) });
  for (const body of [undefined, '', 'not json', '{"recheck":"true"}', '{"recheck":1}', '{"recheck":false}', '[]', 'null', '{"other":true}', big]) {
    assert.deepEqual(await (await claim(claimBody(tok, body))).json(), { granted: 0 }, `body ${body === undefined ? '(none)' : JSON.stringify(String(body).slice(0, 30))}`);
  }
  assert.equal(db.authCalls, 0, 'a non-recheck body must not cost an Auth round trip'); assert.equal(pendings().length, 1); assert.equal(db.subs.size, 0);
});

test('RC3. recheck grants only for a CONFIRMED current address, and the payment is kept until it is', async () => {
  const { claim, tok } = await recheckWorld(null);
  assert.deepEqual(await (await claim(claimBody(tok, '{"recheck":true}'))).json(), { granted: 0 }); assert.equal(pendings().length, 1); assert.equal(db.subs.size, 0);
  db.users.get(UID)!.email_confirmed_at = '2026-01-02T00:00:00Z';
  assert.deepEqual(await (await claim(claimBody(tok, '{"recheck":true}'))).json(), { granted: 1 }); assert.equal(db.subs.get(UID)!.role, 'pro');
});

test('RC4. recheck cannot name an address or a user: extra body fields are ignored, another address\'s payment stays, and a token for someone else is 401', async () => {
  const { hook, claim } = await load(); fresh();
  await hook(sign(pay({ user: { email: 'victim@example.test', name: 'V' }, id: 'pay_victim' }))); assert.equal(pendings().length, 1);
  db.addUser(EMAIL, '2026-01-01T00:00:00Z');                             // the caller: Auth says EMAIL, which has no payment waiting
  const tok = await jwt(OLD_ADDR, UID); db.tokens.set(tok, UID);
  const r = await claim(claimBody(tok, JSON.stringify({ recheck: true, email: 'victim@example.test', payer_email: 'victim@example.test', user_id: OTHER_ID })));
  assert.deepEqual(await r.json(), { granted: 0 }); assert.equal(pendings().length, 1, 'the victim\'s payment was taken'); assert.equal(db.subs.size, 0);
  // the token says one account, Auth says another: refused
  const stray = await jwt(OLD_ADDR, OTHER_ID); db.tokens.set(stray, UID);
  assert.equal((await claim(claimBody(stray, '{"recheck":true}'))).status, 401); assert.equal(db.subs.size, 0);
});

test('RC5. recheck keeps the rate limit: the 11th call in a minute is 429 and asks Auth no more', async () => {
  const { claim, tok } = await recheckWorld(null);                       // unconfirmed: each call is a cheap "nothing", but it does ask Auth
  const ip = '88.8.8.8';
  for (let i = 0; i < 10; i++) assert.equal((await claim(claimBody(tok, '{"recheck":true}', ip))).status, 200, `call ${i + 1}`);
  const asked = db.authCalls; assert.ok(asked >= 10);
  const r = await claim(claimBody(tok, '{"recheck":true}', ip)); assert.equal(r.status, 429); assert.deepEqual(await r.json(), { granted: 0 }); assert.equal(db.authCalls, asked, 'the 429 call asked Auth');
});

test('S1. source: the claim route takes the address from the verified token\'s user and never from the request body; only POST is exported', () => {
  const src = stripTsComments(read('app/api/whop/claim/route.ts'));
  /* #3445 re-anchor: the body is read in ONE place, through the capped reader, and only the boolean `recheck` comes out of it. Never an address or an id. */
  assert.ok(!/req\.(json|formData|text|arrayBuffer|blob)\(/.test(src), 'the claim route reads the request body directly (use readJsonCapped)');
  assert.equal([...src.matchAll(/readJsonCapped\(/g)].length, 1, 'the body is read in more or fewer than one place');
  assert.ok(/readJsonCapped\(req, 1024\)/.test(src), 'the body cap is not the 1 KB one');
  assert.ok(/const recheck = !tooLarge && \(value as \{ recheck\?: unknown \} \| null\)\?\.recheck === true;/.test(src), 'recheck is not "not too large, and exactly true"');
  assert.ok(!/\bvalue\b[^;]*\.(email|user_id|userId|id|payer_email)\b/.test(src.replace(/const recheck[^;]*;/, '')), 'something other than recheck is read from the body');
  assert.ok(src.indexOf('rateLimit(') < src.indexOf('fetchAuthUser(token)'), 'the rate limit must run before the Auth round trip');
  assert.ok(/if \(!recheck && \(await hasPendingClaim\(admin, local\.email\)\) === false\)/.test(src), 'the pending-claim shortcut is not skipped ONLY by recheck');
  // #1397 follow-up: the route now asks Auth through fetchAuthUser (lib/authUser.ts), only when a claim is waiting for the token's address.
  assert.ok(/user\.email/.test(src) && /fetchAuthUser\(token\)/.test(src));
  assert.deepEqual([...src.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1]).filter((x) => x !== 'dynamic'), ['POST']);
});

test('U1. 142y source: the Settings link on /upgrade shows only for a signed-in, not-Pro buyer after the wait; the new default text names no address and no support; the pages that claim send only recheck', () => {
  const page = stripTsComments(read('app/(main)/upgrade/page.tsx'));
  const m = /\{!isPro && user && checkGaveUp && \(\s*<div[^>]*>\s*<Link href="\/settings"([^>]*)>/.exec(page);
  assert.ok(m, 'the Settings link is not gated by !isPro && user && checkGaveUp');
  assert.ok(/data-testid="upgrade-purchase-settings"/.test(m![1]) && /minHeight: 44/.test(m![1]), 'the link lost its test id or its 44 px height');
  assert.equal([...page.matchAll(/upgrade-purchase-settings/g)].length, 1, 'the Settings link appears more than once');
  for (const f of ['lib/labelDefaults.en.json', 'lib/labelDefaults.rest.json']) {
    const v = (JSON.parse(read(f)) as Record<string, string>).UPGRADE_PURCHASE_PENDING_LATE;
    assert.ok(v && /Settings/.test(v) && /another email/i.test(v), `${f}: the line must send the buyer to Settings`);
    assert.ok(!/@|support|contact/i.test(v), `${f}: the line names an address or support: ${v}`);
  }
  for (const rel of ['app/(main)/upgrade/page.tsx', 'components/ChangeEmail.tsx']) {
    const src = stripTsComments(read(rel));
    for (const m2 of src.matchAll(/fetch\('\/api\/whop\/claim'[\s\S]*?\)\s*;/g)) assert.ok(/body: JSON\.stringify\(\{ recheck: true \}\)/.test(m2[0]), `${rel}: a claim call sends something other than { recheck: true }`);
    assert.ok(/\/api\/whop\/claim/.test(src), `${rel}: CONTROL: no claim call found`);
  }
});
