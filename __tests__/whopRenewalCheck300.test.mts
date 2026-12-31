/* QA (1 Jan): the hourly check of paid ends that passed with no renewal recorded, and how a late payment meets what it recorded (#3778, rows 298 and 300).
 * The REAL functions run (lib/whopRenewalCheck.ts checkLapsedRenewals, lib/whopGrant.ts grantOnce / renewalCoversPayment / membershipStateForAccount) against a FAKE database
 * client (plain objects in memory) and a STAND-IN provider (injected calls, a fixed clock). No network, no real account, no real id.
 *   A1  a paid end 3 h past, the provider shows the next period: the end moves one period; the link keeps the mark (plan, start, end); the end moves once
 *   A2  the late payment of that period: marker written, end unchanged, mark used; a second one, another plan, no paid time, one near the period end: time is added (the window edges are pinned)
 *   A3  the provider's end only 40 min past ours: nothing written, no mark; a later real renewal is recorded and its late payment adds nothing
 *   A4  a switch to the yearly plan (our end a month after the provider's start): the end moves one year; the late payment adds nothing
 *   A5  nothing is written: not active, no period end, plan not ours / a stand-in test plan / not the linked plan / none, end too far, a link of another account (and a mark of another account is not used)
 *   A6  no answer: nothing written; one ops mail from 46 h on, none again for the same paid end; a mail that failed is tried again
 *   A7  30 accounts, 15 with only cancelled links: those are never asked; 10 asked a run; the other 15 asked within two runs
 *   A7b the links are read in groups of 50
 *   A8  an end moved by another delivery while the provider is asked: no write, and the mark that was written first is gone
 *   A9  outside the 48 h or not yet past the end: not read; no key: nothing asked, nothing read; a run past its deadline asks nobody
 *   A10 a mark that cannot be written: the end is not moved
 *   G1  (row 298) the renewal date the payment carries is kept on the link and is what Settings reads, on both grant paths
 * WHAT IT CANNOT PROVE: the real provider's answers, the real database (conditional updates and JSON filters are imitated), the hourly job actually firing, or the ops mail leaving the building (the alert is a stand-in). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLapsedRenewals, RENEWAL_ASK, RENEWAL_ALERT_LEAD_MS } from '../lib/whopRenewalCheck.ts';
import type { BillingCheckDeps } from '../lib/whopRenewalCheck.ts';
import { grantOnce, appliedHash, membershipHash, membershipStateForAccount, renewalCoversPayment, WHOP_MEMBERSHIP_EVENT } from '../lib/whopGrant.ts';
import type { WhopMembershipNow, WhopCancelResult } from '../lib/whopCancel.ts';
import { T } from '../lib/tables.ts';

/* ---------- the fake database client: tables of plain rows, the query calls the code makes, nothing else ---------- */
type Row = Record<string, unknown>;
function clone<X>(x: X): X { return structuredClone(x); }
function pick(row: Row, col: string): unknown {
  const parts = col.split(/->>?/);
  let v: unknown = row[parts[0]];
  for (const p of parts.slice(1)) { if (v && typeof v === 'object') v = (v as Row)[p]; else return undefined; }
  return v;
}
function world() {
  const tables = new Map<string, Row[]>();
  const rows = (t: string): Row[] => { let r = tables.get(t); if (!r) { r = []; tables.set(t, r); } return r; };
  const state = { rpc: 0, reads: 0, seq: 0, inLists: [] as number[], failEventUpdate: null as null | ((body: Row) => boolean), history: new Map<string, Row[]>() };
  const pk = (t: string) => (t === T.user_subscriptions ? 'user_id' : 'payload_hash');
  type Result = { data: unknown; error: { code?: string; message: string } | null };
  function from(table: string) {
    const preds: Array<(r: Row) => boolean> = [];
    const orders: Array<{ col: string; asc: boolean }> = [];
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let payload: Row = {};
    let cols = '*';
    let wantRows = false;
    let single = false;
    let max = Infinity;
    let conflict = pk(table);
    const proj = (r: Row): Row => {
      if (cols === '*') return clone(r);
      const out: Row = {};
      for (const c of cols.split(',').map((s) => s.trim())) out[c] = clone(r[c]);
      return out;
    };
    const run = (): Result => {
      const all = rows(table);
      const hit = () => all.filter((r) => preds.every((p) => p(r)));
      if (op === 'select') {
        state.reads++;
        const h = hit().sort((a, b) => {
          for (const o of orders) {
            const x = String(pick(a, o.col) ?? ''), y = String(pick(b, o.col) ?? '');
            if (x !== y) return (x < y ? -1 : 1) * (o.asc ? 1 : -1);
          }
          return 0;
        });
        const out = h.slice(0, max).map(proj);
        return { data: single ? (out[0] ?? null) : out, error: null };
      }
      if (op === 'insert') {
        const p = clone(payload);
        if (all.some((r) => r[conflict] === p[conflict])) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
        if (table === T.whop_webhook_events && p.received_at === undefined) p.received_at = new Date(Date.UTC(2027, 0, 1) + state.seq++ * 1000).toISOString();
        all.push(p);
        return { data: null, error: null };
      }
      if (op === 'update') {
        if (table === T.whop_webhook_events && state.failEventUpdate && state.failEventUpdate(payload)) return { data: null, error: { message: 'stand-in write failure' } };
        const h = hit();
        for (const r of h) {
          Object.assign(r, clone(payload));
          if (table === T.whop_webhook_events) { const k = String(r.payload_hash); state.history.set(k, [...(state.history.get(k) ?? []), clone((r.body ?? {}) as Row)]); }
        }
        return { data: wantRows ? h.map(proj) : null, error: null };
      }
      if (op === 'delete') {
        const h = hit();
        for (const r of h) all.splice(all.indexOf(r), 1);
        return { data: wantRows ? h.map(proj) : null, error: null };
      }
      const p = clone(payload);
      const ex = all.find((r) => r[conflict] === p[conflict]);
      if (ex) Object.assign(ex, p); else all.push(p);
      return { data: null, error: null };
    };
    const b: Record<string, unknown> = {};
    b.select = (c?: string) => { if (op !== 'select') wantRows = true; cols = c ?? '*'; return b; };
    b.insert = (p: Row) => { op = 'insert'; payload = p; return b; };
    b.update = (p: Row) => { op = 'update'; payload = p; return b; };
    b.upsert = (p: Row, o?: { onConflict?: string }) => { op = 'upsert'; payload = p; conflict = o?.onConflict ?? conflict; return b; };
    b.delete = () => { op = 'delete'; return b; };
    b.eq = (c: string, v: unknown) => { preds.push((r) => { const x = pick(r, c); return c.includes('->>') ? (x === undefined || x === null ? false : String(x) === String(v)) : x === v; }); return b; };
    b.in = (c: string, list: unknown[]) => { if (table === T.whop_webhook_events) state.inLists.push(list.length); preds.push((r) => list.map(String).includes(String(pick(r, c)))); return b; };
    b.lt = (c: string, v: unknown) => { preds.push((r) => { const x = pick(r, c); return x !== undefined && x !== null && String(x) < String(v); }); return b; };
    b.gt = (c: string, v: unknown) => { preds.push((r) => { const x = pick(r, c); return x !== undefined && x !== null && String(x) > String(v); }); return b; };
    b.not = (c: string, o: string, v: unknown) => { if (o !== 'is' || v !== null) throw new Error('stand-in does not know this not() form'); preds.push((r) => pick(r, c) !== undefined && pick(r, c) !== null); return b; };
    b.is = (c: string, v: unknown) => { if (v !== null) throw new Error('stand-in does not know this is() form'); preds.push((r) => pick(r, c) === undefined || pick(r, c) === null); return b; };
    b.order = (c: string, o?: { ascending?: boolean }) => { orders.push({ col: c, asc: o?.ascending !== false }); return b; };
    b.limit = (n: number) => { max = n; return b; };
    b.maybeSingle = () => { single = true; return b; };
    b.then = (ok?: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, bad);
    return b;
  }
  /* the atomic extension function is "not installed" here, so a grant that adds time takes its plain read-and-write path */
  const client = { from, rpc: async () => { state.rpc++; return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }; } };
  const addSub = (userId: string, end: string) => { rows(T.user_subscriptions).push({ user_id: userId, role: 'pro', billing_provider: 'whop', current_period_end: end }); };
  const addLink = (membershipId: string, accountId: string, plan: string, extra: Row = {}, receivedAt = '2027-01-01T00:00:00.000Z') => {
    rows(T.whop_webhook_events).push({ payload_hash: membershipHash(membershipId), event: WHOP_MEMBERSHIP_EVENT, resource_id: membershipId, received_at: receivedAt, body: { account_id: accountId, plan, cancel_at_period_end: false, canceled_at: null, ...extra } });
  };
  const sub = (userId: string): Row => { const r = rows(T.user_subscriptions).find((x) => x.user_id === userId); assert.ok(r, `CONTROL: no subscription row for ${userId}`); return r; };
  const event = (hash: string): Row | undefined => rows(T.whop_webhook_events).find((x) => x.payload_hash === hash);
  const body = (membershipId: string): Row => { const r = event(membershipHash(membershipId)); assert.ok(r, `CONTROL: no link row for ${membershipId}`); return r.body as Row; };
  return { client: client as never, state, rows, addSub, addLink, sub, event, body };
}
type World = ReturnType<typeof world>;

/* ---------- the stand-in provider: the injected calls, each recorded ---------- */
type Answer = WhopMembershipNow | null | (() => WhopMembershipNow | null);
function provider(answers: Record<string, Answer>) {
  const asked: string[] = [];
  const alerts: Array<{ subject: string; lines: string[] }> = [];
  const knob = { alertOk: true };
  const deps: BillingCheckDeps = {
    membershipNow: async (id) => { asked.push(id); const a = answers[id]; return typeof a === 'function' ? a() : (a ?? null); },
    cancelAtPeriodEnd: async (): Promise<WhopCancelResult> => ({ ok: false, ended: false, status: 500 }),
    billingState: async () => 'unknown',
    alert: async (subject, lines) => { alerts.push({ subject, lines }); return knob.alertOk; },
  };
  return { deps, asked, alerts, knob, answers };
}
async function quiet<X>(f: () => Promise<X>): Promise<{ value: X; logs: string[] }> {
  const real = console.error; const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
  try { return { value: await f(), logs }; } finally { console.error = real; }
}

/* ---------- fixed clock and data ---------- */
const H = 3_600_000, D = 86_400_000, FAR = Number.MAX_SAFE_INTEGER;
const E = '2027-01-15T09:00:00.000Z';                 // the stored paid end
const NOW = new Date('2027-01-15T12:00:00.000Z');     // 3 h past it
const E_MONTH = '2027-02-15T09:00:00.000Z';           // one monthly period later
const FROM = Date.parse(E);
const ENV = { WHOP_API_KEY: 'key_stand_in', WHOP_PLAN_ID_MONTHLY: 'plan_m_stand', WHOP_PLAN_ID_ANNUAL: 'plan_y_stand' };
const ACCT = 'acct_a', MEM = 'mem_a1';
const MONTHLY = { months: 1 }, ANNUAL = { months: 12 };
const iso = (ms: number) => new Date(ms).toISOString();
const ans = (over: Partial<WhopMembershipNow> = {}): WhopMembershipNow => ({ status: 'active', cancelAtPeriodEnd: false, renewalPeriodStart: E, renewalPeriodEnd: E_MONTH, planId: 'plan_m_stand', ...over });
function setup(plan = 'monthly', end = E): World { const w = world(); w.addSub(ACCT, end); w.addLink(MEM, ACCT, plan); return w; }
const check = (w: World, p: ReturnType<typeof provider>, now: Date = NOW, env: Record<string, string | undefined> = ENV, deadline = FAR) => checkLapsedRenewals(w.client, p.deps, now, deadline, env);
const pay = (w: World, id: string, paidAtMs: number | null | undefined, plan = 'monthly', add: { months?: number } = MONTHLY, account = ACCT, membershipId: string | null = MEM) =>
  grantOnce(w.client, id, account, { plan, add, membershipId, paidAtMs }, NOW);
/** The world after the first check has recorded the renewal (A1). */
async function renewed(): Promise<World> { const w = setup(); const p = provider({ [MEM]: ans() }); await check(w, p); return w; }
const noMark = (w: World, m = MEM) => assert.equal('renewal_seen' in w.body(m), false, 'a renewal mark was left on the link');

test('whopRenewalCheck300 A1. the end moves one period, once; the link keeps plan, start and end', async () => {
  const w = setup(); const p = provider({ [MEM]: ans() });
  const out = await check(w, p);
  assert.deepEqual(out, { read: 1, asked: 1, recorded: 1, ended: 0, unanswered: 0, alerted: 0 });
  assert.deepEqual(p.asked, [MEM]);
  assert.equal(w.sub(ACCT).current_period_end, E_MONTH);
  assert.deepEqual(w.body(MEM).renewal_seen, { from: E, to: E_MONTH, plan: 'monthly', whop_start: E, whop_end: E_MONTH, recorded_at: NOW.toISOString(), consumed_by: null });
  assert.equal(w.body(MEM).renewal_asked_at, NOW.toISOString());
  const again = await check(w, p);   // the moved end is in the future: not read again
  assert.deepEqual(again, { read: 0, asked: 0, recorded: 0, ended: 0, unanswered: 0, alerted: 0 });
  assert.equal(w.sub(ACCT).current_period_end, E_MONTH, 'the end moved a second time');
});

test('whopRenewalCheck300 A2a. a late payment inside the window writes its marker, leaves the end, and uses the mark (window edges included)', async () => {
  const MID = FROM + (Date.parse(E_MONTH) - FROM) / 2;
  for (const [label, at] of [['3 days before the start', FROM - 3 * D], ['1 day before the start', FROM - D], ['the start', FROM], ['1 day after', FROM + D], ['just before the middle', MID - 1]] as const) {
    const w = await renewed();
    const rpcBefore = w.state.rpc;
    const r = await pay(w, 'pay_1', at);
    assert.equal(r.kind, 'granted', label);
    assert.equal(r.kind === 'granted' ? r.periodEnd.toISOString() : '', E_MONTH, `${label}: the answer names the recorded end`);
    assert.equal(w.sub(ACCT).current_period_end, E_MONTH, `${label}: the end changed`);
    assert.equal(w.state.rpc, rpcBefore, `${label}: time was added through the extension call`);
    const marker = w.event(appliedHash('pay_1'));
    assert.ok(marker, `${label}: no applied marker`); assert.equal(marker.event, 'lhq.applied');
    assert.equal((w.body(MEM).renewal_seen as Row).consumed_by, 'pay_1', `${label}: the mark was not used`);
  }
});

test('whopRenewalCheck300 A2e. (#3778 follow-up) the used mark is written once more when the first write fails; both refused is reported once; the grant answer is the same in all three', async () => {
  const outcome = async (refuse: number) => {
    const w = await renewed(); let n = 0; w.state.failEventUpdate = (payload) => (((payload.body as Row | undefined)?.renewal_seen as Row | undefined)?.consumed_by === 'pay_1' && ++n <= refuse);
    const { value, logs } = await quiet(() => pay(w, 'pay_1', FROM - D));
    return { r: value, logs: logs.filter((l) => l.includes('renewal mark not written')), consumed: (w.body(MEM).renewal_seen as Row).consumed_by, writes: n };
  };
  const ok = await outcome(0), once = await outcome(1), twice = await outcome(2);
  assert.equal(ok.logs.length, 0); assert.equal(once.logs.length, 0, 'the second write took: nothing is reported'); assert.equal(twice.logs.length, 1, 'both writes refused: one report');
  assert.equal(ok.consumed, 'pay_1'); assert.equal(once.consumed, 'pay_1', 'the retry marked the renewal as used'); assert.notEqual(twice.consumed, 'pay_1', 'both refused: the mark is not used');
  for (const x of [ok, once, twice]) { assert.equal(x.r.kind, 'granted'); assert.equal(x.r.kind === 'granted' ? x.r.periodEnd.toISOString() : '', E_MONTH, 'the grant answer names the recorded end in all three'); }
  assert.equal(ok.writes, 1, 'one write'); assert.equal(once.writes, 2); assert.equal(twice.writes, 2, 'tried twice, not more');
});

test('whopRenewalCheck300 A2b. a payment outside the window adds a period as before (the window edges are pinned)', async () => {
  const MID = FROM + (Date.parse(E_MONTH) - FROM) / 2;
  for (const [label, at] of [['just before the window', FROM - 3 * D - 1], ['exactly the middle', MID], ['near the period end', Date.parse('2027-02-10T09:00:00.000Z')], ['a month on', FROM + 30 * D]] as const) {
    const w = await renewed();
    const r = await pay(w, 'pay_1', at);
    assert.equal(r.kind, 'granted', label);
    assert.equal(w.sub(ACCT).current_period_end, '2027-03-15T09:00:00.000Z', `${label}: one more period was not added`);
    assert.equal((w.body(MEM).renewal_seen as Row).consumed_by, null, `${label}: the mark was used`);
    assert.ok(w.event(appliedHash('pay_1')), `${label}: no applied marker`);
  }
});

test('whopRenewalCheck300 A2c. a second payment in the same window adds; another plan adds; no paid time adds', async () => {
  const w = await renewed();
  await pay(w, 'pay_1', FROM + D);
  assert.equal(w.sub(ACCT).current_period_end, E_MONTH);
  await pay(w, 'pay_2', FROM + D);
  assert.equal(w.sub(ACCT).current_period_end, '2027-03-15T09:00:00.000Z', 'the second payment added nothing');
  assert.equal((w.body(MEM).renewal_seen as Row).consumed_by, 'pay_1', 'the mark moved to the second payment');
  const other = await renewed();
  await pay(other, 'pay_3', FROM + D, 'annual', ANNUAL);
  assert.equal(other.sub(ACCT).current_period_end, '2028-02-15T09:00:00.000Z', 'another plan did not add its own period');
  assert.equal((other.body(MEM).renewal_seen as Row).consumed_by, null);
  for (const none of [null, undefined]) {
    const x = await renewed();
    await pay(x, 'pay_4', none);
    assert.equal(x.sub(ACCT).current_period_end, '2027-03-15T09:00:00.000Z', `paid time ${String(none)}: nothing was added`);
    assert.equal((x.body(MEM).renewal_seen as Row).consumed_by, null);
  }
});

test('whopRenewalCheck300 A2d. renewalCoversPayment itself: no mark, a used mark, no paid time and a broken period are all "not covered"', () => {
  const seen = { from: E, to: E_MONTH, plan: 'monthly', whop_start: E, whop_end: E_MONTH, recorded_at: E, consumed_by: null };
  assert.equal(renewalCoversPayment(seen, FROM + D), true, 'CONTROL: the plain case is covered');
  assert.equal(renewalCoversPayment(null, FROM + D), false);
  assert.equal(renewalCoversPayment(undefined, FROM + D), false);
  assert.equal(renewalCoversPayment({ ...seen, consumed_by: 'pay_9' }, FROM + D), false);
  assert.equal(renewalCoversPayment(seen, null), false);
  assert.equal(renewalCoversPayment(seen, Number.NaN), false);
  assert.equal(renewalCoversPayment({ ...seen, whop_end: E }, FROM + D), false, 'an end that is not after the start covers nothing');
  assert.equal(renewalCoversPayment({ from: E, to: E_MONTH, recorded_at: E }, FROM + D), true, 'a mark without the provider period falls back to its own from/to');
});

test('whopRenewalCheck300 A3. the provider end only 40 min past ours: nothing written; a later real renewal is recorded and its late payment adds nothing', async () => {
  const near = ans({ renewalPeriodStart: '2026-12-15T09:00:00.000Z', renewalPeriodEnd: iso(FROM + 40 * 60_000) });
  const w = setup(); const p = provider({ [MEM]: near });
  const out = await check(w, p);
  assert.deepEqual(out, { read: 1, asked: 1, recorded: 0, ended: 1, unanswered: 0, alerted: 0 });
  assert.equal(w.sub(ACCT).current_period_end, E, 'the end moved');
  noMark(w);
  /* CONTROL: with no mark on the link a payment is not swallowed, it adds */
  await pay(w, 'pay_1', Date.parse('2027-01-15T10:00:00.000Z'));
  assert.equal(w.sub(ACCT).current_period_end, '2027-02-15T12:00:00.000Z', 'a payment after the 40 minute answer added nothing');
  /* the real renewal arrives on a later run */
  const x = setup(); const q = provider({ [MEM]: near });
  await check(x, q);
  q.answers[MEM] = ans();
  const out2 = await check(x, q, new Date(NOW.getTime() + H));
  assert.equal(out2?.recorded, 1);
  assert.equal(x.sub(ACCT).current_period_end, E_MONTH);
  await pay(x, 'pay_2', FROM + D);
  assert.equal(x.sub(ACCT).current_period_end, E_MONTH, 'the late payment of the recorded renewal added time');
  assert.equal((x.body(MEM).renewal_seen as Row).consumed_by, 'pay_2');
});

test('whopRenewalCheck300 A4. a switch to the yearly plan: the end moves one year from ours; the late payment adds nothing', async () => {
  const START = '2026-12-15T09:00:00.000Z', END = '2027-12-15T09:00:00.000Z', TO = '2028-01-15T09:00:00.000Z';
  const w = setup('annual'); const p = provider({ [MEM]: ans({ planId: 'plan_y_stand', renewalPeriodStart: START, renewalPeriodEnd: END }) });
  const out = await check(w, p);
  assert.deepEqual(out, { read: 1, asked: 1, recorded: 1, ended: 0, unanswered: 0, alerted: 0 });
  assert.equal(w.sub(ACCT).current_period_end, TO, 'the new end is our end plus a year');
  assert.deepEqual(w.body(MEM).renewal_seen, { from: E, to: TO, plan: 'annual', whop_start: START, whop_end: END, recorded_at: NOW.toISOString(), consumed_by: null });
  const r = await pay(w, 'pay_y1', Date.parse(START), 'annual', ANNUAL);
  assert.equal(r.kind, 'granted');
  assert.equal(w.sub(ACCT).current_period_end, TO, 'the yearly payment added a year on top');
  assert.equal((w.body(MEM).renewal_seen as Row).consumed_by, 'pay_y1');
  await pay(w, 'pay_y2', Date.parse(START), 'annual', ANNUAL);
  assert.equal(w.sub(ACCT).current_period_end, '2029-01-15T09:00:00.000Z', 'CONTROL: a second yearly payment adds a year');
});

test('whopRenewalCheck300 A5. nothing is written when the provider answer does not qualify', async () => {
  const cases: Array<{ name: string; answer: Partial<WhopMembershipNow>; plan?: string; env?: Record<string, string | undefined> }> = [
    { name: 'not active (canceled)', answer: { status: 'canceled' } },
    { name: 'not active (past_due)', answer: { status: 'past_due' } },
    { name: 'gone', answer: { status: 'gone', renewalPeriodStart: null, renewalPeriodEnd: null, planId: null } },
    { name: 'no period end', answer: { renewalPeriodEnd: null } },
    { name: 'a plan id that is not ours', answer: { planId: 'plan_other_stand' } },
    { name: 'a stand-in test plan', answer: { planId: 'plan_test_stand' }, env: { ...ENV, WHOP_TEST_PLAN_ID: 'plan_test_stand' } },
    { name: 'no plan id', answer: { planId: null } },
    { name: 'not the linked plan', answer: {}, plan: 'annual' },
    { name: 'an end more than one period and 7 days past ours', answer: { renewalPeriodEnd: iso(FROM + 38 * D + 1) } },
  ];
  for (const c of cases) {
    const w = setup(c.plan ?? 'monthly'); const p = provider({ [MEM]: ans(c.answer) });
    const out = await check(w, p, NOW, c.env ?? ENV);
    assert.deepEqual(out, { read: 1, asked: 1, recorded: 0, ended: 1, unanswered: 0, alerted: 0 }, c.name);
    assert.equal(w.sub(ACCT).current_period_end, E, `${c.name}: the end moved`);
    noMark(w);
  }
  const edge = setup(); const pe = provider({ [MEM]: ans({ renewalPeriodEnd: iso(FROM + 38 * D) }) });
  assert.equal((await check(edge, pe))?.recorded, 1, 'CONTROL: an end exactly one period and 7 days past ours is still recorded');
});

test('whopRenewalCheck300 A5b. a link of another account is not asked, and a mark of another account covers no payment', async () => {
  const w = world(); w.addSub(ACCT, E); w.addLink('mem_b1', 'acct_b', 'monthly');
  const p = provider({ mem_b1: ans() });
  const out = await check(w, p);
  assert.deepEqual(out, { read: 1, asked: 0, recorded: 0, ended: 1, unanswered: 0, alerted: 0 });
  assert.deepEqual(p.asked, [], 'the provider was asked about a membership of another account');
  assert.equal(w.sub(ACCT).current_period_end, E);
  const x = world(); x.addSub(ACCT, E_MONTH);
  x.addLink('mem_b1', 'acct_b', 'monthly', { renewal_seen: { from: E, to: E_MONTH, plan: 'monthly', whop_start: E, whop_end: E_MONTH, recorded_at: E, consumed_by: null } });
  await pay(x, 'pay_1', FROM + D, 'monthly', MONTHLY, ACCT, 'mem_b1');
  assert.equal(x.sub(ACCT).current_period_end, '2027-03-15T09:00:00.000Z', 'a mark of another account was used for this account');
  assert.equal((x.body('mem_b1').renewal_seen as Row).consumed_by, null);
});

test('whopRenewalCheck300 A6. no answer: nothing written; one ops mail from 46 h on, none again for the same paid end; a failed mail is tried again', async () => {
  const early = setup(); const pe = provider({ [MEM]: null });
  const out = await check(early, pe);
  assert.deepEqual(out, { read: 1, asked: 1, recorded: 0, ended: 0, unanswered: 1, alerted: 0 });
  assert.equal(early.sub(ACCT).current_period_end, E, 'the end moved');
  noMark(early);
  assert.equal(pe.alerts.length, 0, 'a mail at 3 h');
  assert.equal(RENEWAL_ALERT_LEAD_MS, 2 * H, 'CONTROL: the mail window is the last two hours of the 48');

  const end47 = iso(NOW.getTime() - 47 * H);
  const w = setup('monthly', end47); const p = provider({ [MEM]: null });
  assert.equal((await check(w, p))?.alerted, 1);
  assert.equal(p.alerts.length, 1);
  assert.equal(p.alerts[0].subject, 'a paid plan ends with Whop unanswered');
  assert.ok(p.alerts[0].lines.join('\n').includes(MEM), 'the mail does not name the membership');
  assert.equal(p.alerts[0].lines.join('\n').includes(ACCT), false, 'the mail carries the account id itself instead of its short tag');
  assert.equal(w.body(MEM).renewal_alerted_for, end47);
  const again = await check(w, p, new Date(NOW.getTime() + 30 * 60_000));
  assert.deepEqual(again, { read: 1, asked: 1, recorded: 0, ended: 0, unanswered: 1, alerted: 0 });
  assert.equal(p.alerts.length, 1, 'a second mail for the same paid end');
  assert.equal(w.sub(ACCT).current_period_end, end47);

  const edge = setup('monthly', iso(NOW.getTime() - 46 * H)); const q = provider({ [MEM]: null });
  assert.equal((await check(edge, q))?.alerted, 1, 'at exactly 46 h the mail is due');
  const before = setup('monthly', iso(NOW.getTime() - 46 * H + 60_000)); const q2 = provider({ [MEM]: null });
  assert.equal((await check(before, q2))?.alerted, 0, 'a minute before 46 h the mail was sent');

  const failing = setup('monthly', end47); const f = provider({ [MEM]: null }); f.knob.alertOk = false;
  assert.equal((await check(failing, f))?.alerted, 0);
  assert.equal('renewal_alerted_for' in failing.body(MEM), false, 'a mail that failed was marked as sent');
  f.knob.alertOk = true;
  assert.equal((await check(failing, f, new Date(NOW.getTime() + 10 * 60_000)))?.alerted, 1, 'the failed mail was not tried again');
  assert.equal(f.alerts.length, 2);
});

test('whopRenewalCheck300 A7. 30 accounts, 15 with only cancelled links: those are never asked; 10 asked a run; all the others asked within two runs', async () => {
  const w = world(); const answers: Record<string, Answer> = {};
  for (let i = 1; i <= 30; i++) {
    const open = i % 2 === 1; const mem = `${open ? 'mem_o' : 'mem_c'}${i}`;
    w.addSub(`acct_${i}`, iso(NOW.getTime() - i * H));
    w.addLink(mem, `acct_${i}`, 'monthly', { cancel_at_period_end: !open });
    answers[mem] = ans({ status: 'canceled' });
  }
  const p = provider(answers);
  const r1 = await check(w, p);
  assert.equal(r1?.read, 30);
  assert.equal(r1?.asked, 10, 'a run asks ten accounts');
  assert.equal(r1?.ended, 25, '15 cancelled-link accounts and the 10 answered ones');
  const first = [...p.asked];
  assert.equal(new Set(first).size, 10);
  const r2 = await check(w, p, new Date(NOW.getTime() + H));
  assert.equal(r2?.asked, 10);
  const second = p.asked.slice(first.length);
  const open = Object.keys(answers).filter((m) => m.startsWith('mem_o'));
  assert.equal(open.length, 15);
  const notYet = open.filter((m) => !first.includes(m));
  assert.equal(notYet.length, 5);
  for (const m of notYet) assert.ok(second.includes(m), `${m} was not asked in the second run although it had never been asked`);
  assert.deepEqual([...new Set([...first, ...second])].sort(), [...open].sort(), 'not all 15 were asked within two runs');
  await check(w, p, new Date(NOW.getTime() + 2 * H));
  assert.equal(p.asked.some((m) => m.startsWith('mem_c')), false, 'a cancelled link was asked');
  assert.equal(RENEWAL_ASK, 10);
});

test('whopRenewalCheck300 A7b. the links are read in groups of 50 accounts', async () => {
  const w = world();
  for (let i = 1; i <= 120; i++) { w.addSub(`acct_${i}`, iso(NOW.getTime() - H - i * 60_000)); w.addLink(`mem_g${i}`, `acct_${i}`, 'monthly'); }
  const p = provider({});
  const out = await check(w, p);
  assert.equal(out?.read, 120);
  assert.deepEqual(w.state.inLists, [50, 50, 20]);
  assert.equal(out?.asked, 10);
});

test('whopRenewalCheck300 A8. an end moved by another delivery while the provider is asked: no write, and the mark written first is gone again', async () => {
  const w = setup();
  const p = provider({ [MEM]: () => { w.sub(ACCT).current_period_end = '2027-01-15T11:00:00.000Z'; return ans(); } });
  const out = await check(w, p);
  assert.equal(out?.recorded, 0);
  assert.equal(w.sub(ACCT).current_period_end, '2027-01-15T11:00:00.000Z', 'the delivery\'s end was overwritten');
  noMark(w);
  const hist = w.state.history.get(membershipHash(MEM)) ?? [];
  assert.ok(hist.some((b) => 'renewal_seen' in b), 'CONTROL: the mark was never written first, so this cell proves nothing');
  assert.equal('renewal_seen' in (hist[hist.length - 1] ?? {}), false);
});

test('whopRenewalCheck300 A9. not read outside the 48 h or before the end; no key: nothing asked, nothing read; a run past its deadline asks nobody', async () => {
  const none = { read: 0, asked: 0, recorded: 0, ended: 0, unanswered: 0, alerted: 0 };
  for (const [label, end] of [['exactly 48 h past', iso(NOW.getTime() - 48 * H)], ['49 h past', iso(NOW.getTime() - 49 * H)], ['exactly now', NOW.toISOString()], ['1 ms ahead', iso(NOW.getTime() + 1)], ['a day ahead', iso(NOW.getTime() + D)]] as const) {
    const w = setup('monthly', end); const p = provider({ [MEM]: ans() });
    assert.deepEqual(await check(w, p), none, label);
    assert.deepEqual(p.asked, [], `${label}: asked`);
    assert.equal(w.sub(ACCT).current_period_end, end, label);
  }
  for (const [label, end] of [['1 ms inside the 48 h', iso(NOW.getTime() - 48 * H + 1)], ['1 ms past the end', iso(NOW.getTime() - 1)]] as const) {
    const w = setup('monthly', end); const p = provider({ [MEM]: null });
    assert.equal((await check(w, p))?.read, 1, `CONTROL ${label}: the account is read`);
  }
  const skipped = { ...none, skipped: 'no_whop' };
  for (const [label, env] of [['no key', {}], ['a blank key', { WHOP_API_KEY: '   ' }], ['no key on a test site', { NEXT_PUBLIC_APP_ENV: 'dev' }]] as const) {
    const w = setup(); const p = provider({ [MEM]: ans() });
    assert.deepEqual(await check(w, p, NOW, env), skipped, label);
    assert.deepEqual(p.asked, [], `${label}: asked`);
    assert.equal(w.state.reads, 0, `${label}: the database was read`);
    assert.equal(w.sub(ACCT).current_period_end, E);
  }
  const late = setup(); const pl = provider({ [MEM]: ans() });
  const out = await check(late, pl, NOW, ENV, 0);
  assert.equal(out?.read, 1); assert.equal(out?.asked, 0, 'a run past its deadline started an account');
  assert.deepEqual(pl.asked, []);
});

test('whopRenewalCheck300 A10. a mark that cannot be written: the end is not moved and the next run tries again', async () => {
  const w = setup(); const p = provider({ [MEM]: ans() });
  w.state.failEventUpdate = (payload) => 'renewal_seen' in ((payload.body ?? {}) as Row);
  const { value: out, logs } = await quiet(() => check(w, p));
  assert.equal(out?.recorded, 0);
  assert.equal(w.sub(ACCT).current_period_end, E, 'the end moved without its mark');
  assert.ok(logs.some((l) => /renewal mark could not be written/.test(l)), `not reported: ${logs.join(' | ')}`);
  w.state.failEventUpdate = null;
  assert.equal((await check(w, p, new Date(NOW.getTime() + H)))?.recorded, 1, 'the next run did not record it');
});

test('whopRenewalCheck300 G1. (row 298) the renewal date a payment carries is kept on the link and is what Settings reads, on both grant paths', async () => {
  const RENEWS = '2028-01-15T09:00:00.000Z';
  const plain = setup('monthly', E_MONTH);   // a payment that adds time
  await grantOnce(plain.client, 'pay_r1', ACCT, { plan: 'monthly', add: MONTHLY, membershipId: MEM, renewsAt: RENEWS, paidAtMs: null }, NOW);
  assert.equal(plain.body(MEM).renews_at, RENEWS);
  assert.equal((await membershipStateForAccount(plain.client, ACCT))?.renewsAt, RENEWS);
  const w = await renewed();   // a payment the recorded renewal covers
  await grantOnce(w.client, 'pay_r2', ACCT, { plan: 'monthly', add: MONTHLY, membershipId: MEM, renewsAt: RENEWS, paidAtMs: FROM + D }, NOW);
  assert.equal(w.sub(ACCT).current_period_end, E_MONTH);
  assert.equal(w.body(MEM).renews_at, RENEWS);
  assert.equal((await membershipStateForAccount(w.client, ACCT))?.renewsAt, RENEWS);
});
