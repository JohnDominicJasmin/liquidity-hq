/* QA: #3625 "deleting a price alert or Research evidence is sent at once, and Undo puts it back" (PM 2026-12-26; cells written from the PR text, "What QA asserts").
 * Real source is transpiled and run (typescript transpileModule); the routes run against a fake database that RECORDS every call (table, operation, filters, patch, insert) and answers from a script.
 * The alerts PAGE cells (the delete goes out in the toast's handler, the commit sends nothing, Undo awaits the delete, a refused put-back says UNDO_FAILED) are J3c to J3g in alertsSettingsGroupJ.test.mts.
 *   S1 lib/undoSeal: the round trip     S2 null with another purpose, another key, after 60 s, one changed character, no key (seal too), junk     S3 the row is not readable in the value
 *   A1 price-alert restore: the UPDATE sets active = true AND created_at to now (armed again)     A2 evaluatePriceAlert with created_at at the restore time does not fire on a wick from before it (control: it does with the old created_at)
 *   A3 409 ALERT_LIMIT at the cap, and no UPDATE     A4 the UPDATE carries id, the caller, active = false and triggered_at is null     A5 409 NOT_RESTORABLE when no row changed, { ok: true } when one did     A6 the Pro gate: a free account is refused, no UPDATE
 *   E1 evidence DELETE: restore only from the deleted row (none without a row)     E2 PATCH 409 for another account's value, another hypothesis id, a hypothesis that is gone, a value that does not open
 *   E3 the insert carries the sealed id and created_at; 23505 is 409; success answers { ok: true, evidence }     E4 an over-size PATCH body is 413     E5 401 without a token
 *   H1 the evidence page: the DELETE goes out before undo.start, the commit sends nothing new, Undo awaits the delete before its PATCH, a failed put-back shows UNDO_FAILED and the row stays off
 *   L1 the new label: keys, English defaults, `alertErrorText` maps NOT_RESTORABLE to it, the migration is five languages and upserts only */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const transpile = (rel: string) => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const load = (rel: string, mocks: Record<string, unknown>) => {
  const m: { exports: Record<string, unknown> } = { exports: {} };
  new Function('exports', 'module', 'require', transpile(rel))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unmocked require ${id} in ${rel}`); });
  return m.exports;
};

process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa-test-service-role-key-3625';
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'qa-test-service-role-key-3625' };
const UID = '11111111-2222-4333-8444-555555555555';
const UID2 = '99999999-2222-4333-8444-555555555555';
const HYP = 'aaaaaaaa-2222-4333-8444-555555555555';
const EVID = 'eeeeeeee-2222-4333-8444-555555555555';

type Seal = { sealUndo: (p: string, row: Record<string, unknown>, env?: Record<string, string | undefined>, now?: number) => string | null; openUndo: (p: string, v: unknown, env?: Record<string, string | undefined>, now?: number) => Record<string, unknown> | null; UNDO_TTL_MS: number };
const SEAL = load('lib/undoSeal.ts', { 'node:crypto': nodeCrypto }) as unknown as Seal;
const LIMITS = load('lib/ownRowLimits.ts', {}) as { ACTIVE_ALERT_CAP: number; limitRefusal: (e: unknown) => unknown };
const BODY = load('lib/requestBody.ts', {}) as { BODY_CAPS: Record<string, number>; readJsonCapped: unknown };

/* ---------- a recording fake database for the user client ---------- */
type Call = { table: string; op: 'select' | 'update' | 'delete' | 'insert'; patch?: Record<string, unknown>; row?: Record<string, unknown>; eq: Array<[string, unknown]>; is: Array<[string, unknown]>; in: Array<[string, unknown]>; head?: boolean };
function fake(respond: (c: Call) => { data?: unknown; error?: unknown; count?: number }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const c: Call = { table, op: 'select', eq: [], is: [], in: [] };
    const run = () => { calls.push(c); return Promise.resolve(respond(c)); };
    const b: Record<string, unknown> = {
      select: (_cols?: string, opts?: { head?: boolean }) => { if (opts?.head) c.head = true; return b; },
      update: (p: Record<string, unknown>) => { c.op = 'update'; c.patch = p; return b; }, delete: () => { c.op = 'delete'; return b; }, insert: (r: Record<string, unknown>) => { c.op = 'insert'; c.row = r; return b; },
      eq: (k: string, v: unknown) => { c.eq.push([k, v]); return b; }, is: (k: string, v: unknown) => { c.is.push([k, v]); return b; }, in: (k: string, v: unknown) => { c.in.push([k, v]); return b; }, limit: () => b, order: () => b,
      maybeSingle: () => run(), single: () => run(), then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
    };
    return b;
  };
  return { client: { from }, calls };
}
let DB: ReturnType<typeof fake>['client'] = fake(() => ({})).client;
let PRO = true;
const json = (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 });
const AUTH = { getUserCompat: async (t: string) => ({ data: { user: t === 'good' ? { id: UID } : t === 'other' ? { id: UID2 } : null } }) };
const COMMON = {
  'next/server': { NextRequest: class {}, NextResponse: { json } },
  '@/lib/apiError': { apiError: (_t: string, e: unknown) => ({ body: { error: 'server' }, status: 500, e }) },
  '@/lib/tables': { T: { price_alerts: 'price_alerts', hypotheses: 'hypotheses', hypothesis_evidence: 'hypothesis_evidence' } },
  '@/lib/ownRowLimits': LIMITS, '@/lib/requestBody': BODY, '@/lib/authUser': AUTH, '@/lib/supabase-user': { userClient: () => DB },
  '@/lib/bearerToken': { bearerToken: (h: Headers) => h.get('authorization')?.replace(/^Bearer /, '') || null }, '@/lib/undoSeal': SEAL,
};
type Res = { body: Record<string, unknown>; status: number };
const PRICE = load('app/api/price-alerts/route.ts', { ...COMMON, '@/lib/entitlements': { hasProFeatures: async () => PRO }, '@/lib/coins': { COINS: ['btc'] } }) as { PATCH: (r: unknown) => Promise<Res> };
const EVID_ROUTE = load('app/api/hypotheses/[id]/evidence/route.ts', COMMON) as { DELETE: (r: unknown) => Promise<Res>; PATCH: (r: unknown, c: unknown) => Promise<Res> };
const rq = (token: string | null, url: string, body?: unknown, method = 'PATCH') => { const r = new Request(url, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }); (r as unknown as { nextUrl: URL }).nextUrl = new URL(url); return r; };

test('S1. a sealed value opens with the same purpose and key and gives the row back', () => {
  const row = { id: EVID, content: 'secret thesis note', user_id: UID };
  const v = SEAL.sealUndo('evidence', row, ENV, 1_000_000)!; assert.equal(typeof v, 'string', 'CONTROL: a value is made');
  assert.deepEqual(SEAL.openUndo('evidence', v, ENV, 1_000_001), row, 'the row does not come back as it went in');
});

test('S2. null with another purpose, another key, after 60 s, one changed character, no key (seal too), and junk', () => {
  const row = { id: EVID, content: 'x', user_id: UID }; const v = SEAL.sealUndo('evidence', row, ENV, 2_000_000)!;
  assert.ok(SEAL.openUndo('evidence', v, ENV, 2_000_000 + SEAL.UNDO_TTL_MS), 'CONTROL: still open at exactly 60 s');
  assert.equal(SEAL.openUndo('alert', v, ENV, 2_000_001), null, 'a value made for evidence opens as another purpose');
  assert.equal(SEAL.openUndo('evidence', v, { SUPABASE_SERVICE_ROLE_KEY: 'another' }, 2_000_001), null, 'opens with another key');
  assert.equal(SEAL.openUndo('evidence', v, ENV, 2_000_000 + SEAL.UNDO_TTL_MS + 1), null, 'opens after 60 s');
  const i = Math.floor(v.length / 2); assert.equal(SEAL.openUndo('evidence', v.slice(0, i) + (v[i] === 'A' ? 'B' : 'A') + v.slice(i + 1), ENV, 2_000_001), null, 'opens with one character changed');
  assert.equal(SEAL.sealUndo('evidence', row, {}, 2_000_000), null, 'a value is made without a key'); assert.equal(SEAL.openUndo('evidence', v, {}, 2_000_001), null, 'a value opens without a key');
  for (const junk of ['', 'nope', '%%%', 'A'.repeat(40_000), null, undefined, 7, {}, ['x']]) assert.equal(SEAL.openUndo('evidence', junk, ENV, 2_000_001), null, `junk ${String(junk).slice(0, 10)} opens`);
});

test('S3. the row is not readable in the value (raw or base64-decoded)', () => {
  const v = SEAL.sealUndo('evidence', { id: EVID, content: 'a very private research sentence', user_id: UID }, ENV, 3_000_000)!;
  assert.ok(!v.includes('private') && !Buffer.from(v, 'base64url').toString('latin1').includes('private'), 'the content is readable in the value');
});

test('A1. price-alert restore: the UPDATE sets active = true and created_at to now (armed again from the Undo)', async () => {
  const f = fake((c) => (c.head ? { count: 3 } : { data: [{ id: 'a1' }] })); DB = f.client; PRO = true;
  const before = Date.now(); const r = await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true }));
  const u = f.calls.find((c) => c.op === 'update')!; assert.equal(r.status, 200, 'CONTROL: the restore answers'); assert.deepEqual(r.body, { ok: true });
  assert.equal(u.patch!.active, true, 'the alert is not switched on');
  const at = Date.parse(String(u.patch!.created_at)); assert.ok(Number.isFinite(at) && at >= before - 1000 && at <= Date.now() + 1000, `created_at is not moved to the Undo time: ${String(u.patch!.created_at)}`);
});

test('A2. an alert restored now does not fire on a wick candle from before the restore (control: with its old created_at it does)', () => {
  const EVAL = load('lib/priceAlertEval.ts', {}) as { evaluatePriceAlert: (a: { direction: string; target_price: number; created_at?: string | null }, last: number | null, c: Array<{ startMs: number; high: number; low: number }>) => unknown };
  const now = Date.UTC(2026, 11, 26, 10, 30, 20); const wick = [{ startMs: Date.UTC(2026, 11, 26, 10, 10, 0), high: 105, low: 99 }];
  assert.ok(EVAL.evaluatePriceAlert({ direction: 'above', target_price: 100, created_at: new Date(now - 3600_000).toISOString() }, 90, wick), 'CONTROL: the old created_at fires on the wick');
  assert.equal(EVAL.evaluatePriceAlert({ direction: 'above', target_price: 100, created_at: new Date(now).toISOString() }, 90, wick), null, 'a restored alert fires on a wick that came while it was deleted');
  assert.ok(EVAL.evaluatePriceAlert({ direction: 'above', target_price: 100, created_at: new Date(now).toISOString() }, 101, wick), 'a live price past the level must still fire');
});

test('A3. 409 ALERT_LIMIT at the cap, and no UPDATE', async () => {
  const f = fake((c) => (c.head ? { count: LIMITS.ACTIVE_ALERT_CAP } : { data: [{ id: 'a1' }] })); DB = f.client; PRO = true;
  const r = await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true }));
  assert.equal(r.status, 409); assert.equal(r.body.error, 'ALERT_LIMIT'); assert.equal(f.calls.filter((c) => c.op === 'update').length, 0, 'the alert is switched on over the cap');
});

test('A4. the UPDATE carries the alert id, the caller, active = false and triggered_at is null', async () => {
  const f = fake((c) => (c.head ? { count: 0 } : { data: [{ id: 'a1' }] })); DB = f.client; PRO = true;
  await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true }));
  const u = f.calls.find((c) => c.op === 'update')!;
  assert.ok(u.eq.some(([k, v]) => k === 'id' && v === 'a1'), 'no .eq(id)'); assert.ok(u.eq.some(([k, v]) => k === 'user_id' && v === UID), 'no .eq(user_id, caller)');
  assert.ok(u.eq.some(([k, v]) => k === 'active' && v === false), `no .eq(active, false): a live alert could be "restored": ${JSON.stringify(u.eq)}`);
  assert.ok(u.is.some(([k, v]) => k === 'triggered_at' && v === null), 'no .is(triggered_at, null): a fired alert (history) could be restored');
  /* b6d1fabc8 (PM): an alert the run switched off itself because its coin is no longer covered is not brought back */
  assert.ok(u.in.some(([k, v]) => k === 'coin' && Array.isArray(v) && (v as string[]).includes('btc')), `no .in(coin, COINS): an alert for a coin the run no longer covers could be restored: ${JSON.stringify(u.in)}`);
});

test('A5. 409 NOT_RESTORABLE when no row changed, { ok: true } when one did', async () => {
  PRO = true; let f = fake((c) => (c.head ? { count: 0 } : { data: [] })); DB = f.client;
  const none = await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true })); assert.equal(none.status, 409, 'a restore that changed nothing is answered ok'); assert.equal(none.body.error, 'NOT_RESTORABLE');
  f = fake((c) => (c.head ? { count: 0 } : { data: [{ id: 'a1' }] })); DB = f.client;
  const one = await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true })); assert.deepEqual(one.body, { ok: true });
});

test('A6. a free account is refused (the Pro gate), and nothing is written', async () => {
  const f = fake(() => ({ data: [{ id: 'a1' }], count: 0 })); DB = f.client; PRO = false;
  try { const r = await PRICE.PATCH(rq('good', 'http://x/api/price-alerts?id=a1', { restore: true })); assert.equal(r.status, 403); assert.equal(f.calls.length, 0, 'the database is asked for a free account'); } finally { PRO = true; }
});

test('E1. evidence DELETE: the restore value holds the deleted row, and there is none without a row', async () => {
  const row = { id: EVID, hypothesis_id: HYP, user_id: UID, type: 'note', content: 'kept', source: null, created_at: '2026-12-20T10:00:00.000Z' };
  let f = fake(() => ({ data: [row] })); DB = f.client;
  const r = await EVID_ROUTE.DELETE(rq('good', `http://x/api/hypotheses/${HYP}/evidence?evidenceId=${EVID}`, undefined, 'DELETE'));
  assert.equal(r.body.ok, true); assert.deepEqual(SEAL.openUndo('evidence', r.body.restore, ENV), row, 'the restore value is not the deleted row');
  const del = f.calls.find((c) => c.op === 'delete')!; assert.ok(del.eq.some(([k, v]) => k === 'user_id' && v === UID), 'the delete is not for the caller');
  f = fake(() => ({ data: [] })); DB = f.client;
  const gone = await EVID_ROUTE.DELETE(rq('good', `http://x/api/hypotheses/${HYP}/evidence?evidenceId=${EVID}`, undefined, 'DELETE'));
  assert.equal(gone.status, 404); assert.equal(gone.body.restore, undefined, 'a restore value is handed out without a deleted row');
});

const ROW = { id: EVID, hypothesis_id: HYP, user_id: UID, type: 'note', content: 'kept', source: null, created_at: '2026-12-20T10:00:00.000Z' };
const sealed = (row: Record<string, unknown> = ROW) => SEAL.sealUndo('evidence', row)!;
const patchEvidence = (token: string | null, id: string, restore: unknown, respond?: (c: Call) => { data?: unknown; error?: unknown }) => {
  const f = fake(respond ?? ((c) => (c.table === 'hypotheses' ? { data: { id: HYP } } : { data: { ...ROW } }))); DB = f.client;
  return EVID_ROUTE.PATCH(rq(token, `http://x/api/hypotheses/${id}/evidence`, { restore }), { params: Promise.resolve({ id }) }).then((r) => ({ r, calls: f.calls, inserts: f.calls.filter((c) => c.op === 'insert') }));
};

test('E2. evidence PATCH: 409 for another account\'s value, another hypothesis id, a hypothesis that is gone, a value that does not open (and no insert)', async () => {
  const ok = await patchEvidence('good', HYP, sealed()); assert.equal(ok.r.status, 200, 'CONTROL: the restore works'); assert.equal(ok.inserts.length, 1);
  const other = await patchEvidence('other', HYP, sealed()); assert.equal(other.r.status, 409, 'another account\'s value is accepted'); assert.equal(other.inserts.length, 0, 'another account\'s row is written');
  const wrongHyp = await patchEvidence('good', 'bbbbbbbb-2222-4333-8444-555555555555', sealed()); assert.equal(wrongHyp.r.status, 409, 'a value for another hypothesis is accepted'); assert.equal(wrongHyp.inserts.length, 0);
  const goneHyp = await patchEvidence('good', HYP, sealed(), (c) => (c.table === 'hypotheses' ? { data: null } : { data: ROW })); assert.equal(goneHyp.r.status, 409, 'a hypothesis that is gone is accepted'); assert.equal(goneHyp.inserts.length, 0);
  const junk = await patchEvidence('good', HYP, 'not-a-value'); assert.equal(junk.r.status, 409); assert.equal(junk.calls.length, 0, 'the database is asked for a value that does not open');
});

test('E3. evidence PATCH: the insert carries the sealed id and created_at; 23505 is 409; success answers { ok, evidence }', async () => {
  const ok = await patchEvidence('good', HYP, sealed()); const ins = ok.inserts[0].row!;
  assert.equal(ins.id, EVID, 'the row comes back under a new id'); assert.equal(ins.created_at, ROW.created_at, 'the row loses its place (created_at)'); assert.equal(ins.user_id, UID); assert.equal(ins.hypothesis_id, HYP);
  assert.equal(ok.r.body.ok, true); assert.ok(ok.r.body.evidence, 'no evidence in the answer');
  const dup = await patchEvidence('good', HYP, sealed(), (c) => (c.table === 'hypotheses' ? { data: { id: HYP } } : { error: { code: '23505', message: 'duplicate key' } }));
  assert.equal(dup.r.status, 409, 'a second use of a value is not refused'); assert.equal(dup.r.body.error, 'NOT_RESTORABLE');
});

test('E4. evidence PATCH: a body over the cap is 413 and nothing is read from the database', async () => {
  const big = 'x'.repeat(BODY.BODY_CAPS.evidence + 10);
  const f = fake(() => ({ data: {} })); DB = f.client;
  const r = await EVID_ROUTE.PATCH(rq('good', `http://x/api/hypotheses/${HYP}/evidence`, JSON.stringify({ restore: big })), { params: Promise.resolve({ id: HYP }) });
  assert.equal(r.status, 413); assert.equal(f.calls.length, 0);
});

test('E5. evidence PATCH: 401 without a token and for a token Auth does not know', async () => {
  assert.equal((await patchEvidence(null, HYP, sealed())).r.status, 401); assert.equal((await patchEvidence('nobody', HYP, sealed())).r.status, 401);
});

const TRACKER = read('components/HypothesisTracker.tsx');
const del = (() => { const s = TRACKER.indexOf('const deleteEvidence'); assert.ok(s >= 0, 'deleteEvidence not found'); const e = TRACKER.indexOf("'evidence');", s); return TRACKER.slice(s, e + 12); })();
test('H1. evidence page: the DELETE goes out before undo.start, the commit sends nothing new, Undo awaits the delete before its PATCH, a failed put-back shows UNDO_FAILED and the row stays off', () => {
  const sent = del.indexOf('const sent'), start = del.indexOf('undo.start('), fetchDel = del.indexOf("method: 'DELETE'");
  assert.ok(sent >= 0 && fetchDel > sent && start > fetchDel, 'the DELETE is not started before the toast timer');
  assert.match(del, /undo\.start\(\(\) => sent\.then\(\(\) => undefined\), \(\) => \{/, 'the toast\'s time-up step does more than wait for the delete');
  const aw = del.indexOf('await sent'), patch = del.indexOf("method: 'PATCH'"); assert.ok(aw >= 0 && patch > aw, 'the PATCH is sent before the delete has answered');
  const tail = del.slice(patch); assert.match(tail, /else setCardError\(\{[^}]*t\('UNDO_FAILED'\)/, 'a failed put-back does not say UNDO_FAILED'); assert.match(tail, /if \(res\?\.ok\) putItBack\(\);/, 'the row is shown again only after a put-back that worked');
});

test('L1. UNDO_FAILED is in the keys, the English defaults, alertErrorText and a migration with five languages and upserts only', () => {
  assert.match(read('lib/labelKeys.ts'), /'UNDO_FAILED'/); const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.match(en.UNDO_FAILED ?? '', /stays removed/i, 'the English words are missing or changed');
  assert.match(read('lib/alertErrorText.ts'), /case 'NOT_RESTORABLE':\s+return t\('UNDO_FAILED'\)/, 'NOT_RESTORABLE is not mapped to UNDO_FAILED');
  const sql = read('supabase/migrations/20261226d_labels_undo_failed.sql'); for (const l of ['en', 'ko', 'zh', 'ru', 'ar']) assert.match(sql, new RegExp(`'${l}'`), `no ${l} row`);
  assert.doesNotMatch(sql, /\b(delete\s+from|drop\s|alter\s|truncate)\b/i, 'not upserts only'); assert.match(sql, /on conflict/i);
});
