/* QA (1 Jan): an older plan that the provider refused to stop is stopped by the hourly job, and what that job does with a customer's Resume, a plan that cannot bill and a provider that does not answer (#3778, row 299).
 * The REAL functions run (lib/whopGrant.ts stopSupersededMemberships / setLinkField / applyWhopMembershipEvent, lib/whopRenewalCheck.ts retryOwedStops) against a FAKE database client (plain objects in memory)
 * and STAND-IN provider calls (an injected set for the hourly job; a replaced fetch for the call made while the new plan is granted, which only answers the provider's own address). Fixed clock. No network.
 *   S1  a refused stop at grant: the old link keeps stop_owed (attempts 1, the status), nothing else changes; a stop the provider confirms, and a 4xx on a membership that cannot bill, are recorded as stopped
 *   S2  a confirmed retry: the cancel state is recorded on the old link and the mark is removed; a 4xx on a membership that cannot bill counts as stopped, one that still bills does not
 *   S3  two refusals: one email; a third: no second email, the mark is kept; an email that did not go is tried again
 *   S4  after the customer's Resume (resumed_at, written by app/api/subscription/cancel): not stopped, one email; a notice that only moved state_at is not a Resume
 *   S5  the replacing plan cannot bill: not stopped, one email; its state cannot be read: nothing touched; already set to cancel: mark cleared quietly; a batch is ten; no key: nothing asked; a run past its deadline checks nobody
 * WHAT IT CANNOT PROVE: the real provider's answers, the real database, the hourly job firing, or the mail leaving the building (the alert is a stand-in). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retryOwedStops, STOP_BATCH } from '../lib/whopRenewalCheck.ts';
import type { BillingCheckDeps } from '../lib/whopRenewalCheck.ts';
import { stopSupersededMemberships, applyWhopMembershipEvent, setLinkField, membershipHash, WHOP_MEMBERSHIP_EVENT } from '../lib/whopGrant.ts';
import type { WhopCancelResult } from '../lib/whopCancel.ts';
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


async function quiet<X>(f: () => Promise<X>): Promise<{ value: X; logs: string[] }> {
  const real = console.error; const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
  try { return { value: await f(), logs }; } finally { console.error = real; }
}
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ---------- the provider's address, answered by a stand-in; any other address fails the test ---------- */
const realFetch = globalThis.fetch;
const wire = { calls: [] as Array<{ url: string; method: string; body: string }>, answer: (() => new Response('{}', { status: 500 })) as (url: string) => Response };
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith('https://api.whop.com/api/v1/memberships/')) throw new Error(`stray request ${url}`);
  wire.calls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '' });
  return wire.answer(url);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* ---------- the stand-in calls of the hourly job ---------- */
function stopDeps() {
  const cancels: string[] = []; const billingCalls: string[] = []; const alerts: Array<{ subject: string; lines: string[] }> = [];
  const knob = { cancel: { ok: true } as WhopCancelResult, billing: {} as Record<string, 'over' | 'billing' | 'unknown'>, alertOk: true };
  const deps: BillingCheckDeps = {
    membershipNow: async () => null,
    cancelAtPeriodEnd: async (id) => { cancels.push(id); return knob.cancel; },
    billingState: async (id) => { billingCalls.push(id); return knob.billing[id] ?? 'billing'; },
    alert: async (subject, lines) => { alerts.push({ subject, lines }); return knob.alertOk; },
  };
  return { deps, cancels, billingCalls, alerts, knob };
}

/* ---------- fixed clock and data ---------- */
const FAR = Number.MAX_SAFE_INTEGER;
const E = '2027-01-15T09:00:00.000Z';
const NOW = new Date('2027-01-15T12:00:00.000Z');
const SINCE = '2027-01-10T09:00:00.000Z';
const ENV = { WHOP_API_KEY: 'key_stand_in' };
const ACCT = 'acct_a', OLD = 'mem_old1', NEW = 'mem_new1';
const REFUSED: WhopCancelResult = { ok: false, ended: false, status: 500 };
const run = (w: World, d: ReturnType<typeof stopDeps>, env: Record<string, string | undefined> = ENV, deadline = FAR) => retryOwedStops(w.client, d.deps, NOW, deadline, env);
function twoLinks(): World {
  const w = world(); w.addSub(ACCT, E);
  w.addLink(OLD, ACCT, 'monthly', {}, '2027-01-01T00:00:00.000Z');
  w.addLink(NEW, ACCT, 'annual', {}, '2027-01-10T00:00:00.000Z');
  return w;
}
/** The old plan's link carries the owed stop; the replacing plan's link is newer. */
function owedWorld(extra: Row = {}, owedOver: Row = {}): World {
  const w = world(); w.addSub(ACCT, E);
  w.addLink(NEW, ACCT, 'annual', {}, '2027-01-10T00:00:00.000Z');
  w.addLink(OLD, ACCT, 'monthly', { stop_owed: { paying_membership_id: NEW, account_id: ACCT, since: SINCE, attempts: 1, last_status: 500, ...owedOver }, ...extra }, '2027-01-01T00:00:00.000Z');
  return w;
}
const stopped = (w: World, id = OLD) => assert.equal('stop_owed' in w.body(id), false, 'the owed-stop mark is still on the link');

test('whopOwedStops299 S1a. a refused stop at grant: the old link keeps the owed stop (attempts 1, the status) and nothing else changes', async () => {
  const w = twoLinks(); wire.calls = []; wire.answer = () => reply(500);
  const t0 = Date.now();
  const { logs } = await quiet(() => stopSupersededMemberships(w.client, ACCT, NEW, ENV));
  const t1 = Date.now();
  assert.equal(wire.calls.length, 1, 'only the older membership is asked');
  assert.equal(wire.calls[0].url, 'https://api.whop.com/api/v1/memberships/mem_old1/cancel');
  assert.equal(wire.calls[0].method, 'POST');
  assert.deepEqual(JSON.parse(wire.calls[0].body), { cancel_at_period_end: true });
  const owed = w.body(OLD).stop_owed as Row;
  assert.deepEqual({ ...owed, since: 'x' }, { paying_membership_id: NEW, account_id: ACCT, since: 'x', attempts: 1, last_status: 500 });
  const since = Date.parse(String(owed.since));
  assert.ok(since >= t0 && since <= t1, `since ${String(owed.since)} is not the time of the refusal`);
  assert.equal(w.body(OLD).cancel_at_period_end, false, 'the old plan was recorded as stopped although it was refused');
  assert.equal('stop_owed' in w.body(NEW), false, 'the replacing plan carries an owed stop');
  assert.ok(logs.some((l) => /OLD PLAN WAS NOT STOPPED/.test(l) && l.includes(OLD) && /hourly job tries again/.test(l)), `not reported: ${logs.join(' | ')}`);
});

test('whopOwedStops299 S1b. a stop the provider confirms, and a 4xx on a membership that cannot bill, are recorded as stopped; a 4xx on one that still bills is kept owed', async () => {
  const ok = twoLinks(); wire.calls = []; wire.answer = () => reply(200, { cancel_at_period_end: true });
  await quiet(() => stopSupersededMemberships(ok.client, ACCT, NEW, ENV));
  assert.equal(ok.body(OLD).cancel_at_period_end, true); stopped(ok);
  assert.equal(ok.sub(ACCT).cancel_at_period_end, false, 'the plan row says cancelled while the replacing plan renews');
  assert.equal(wire.calls.length, 1);

  const over = twoLinks(); wire.calls = []; wire.answer = () => reply(404);
  await quiet(() => stopSupersededMemberships(over.client, ACCT, NEW, ENV));
  assert.equal(over.body(OLD).cancel_at_period_end, true, 'a membership the provider cannot bill was not recorded as stopped'); stopped(over);
  assert.deepEqual(wire.calls.map((c) => c.method), ['POST', 'GET']);

  const billing = twoLinks(); wire.calls = []; wire.answer = (url) => (url.endsWith('/cancel') ? reply(404) : reply(200, { id: OLD, status: 'active' }));
  await quiet(() => stopSupersededMemberships(billing.client, ACCT, NEW, ENV));
  assert.equal(billing.body(OLD).cancel_at_period_end, false, 'a membership that still bills was recorded as stopped');
  assert.equal((billing.body(OLD).stop_owed as Row).last_status, 404);
  assert.equal((billing.body(OLD).stop_owed as Row).attempts, 1);
});

test('whopOwedStops299 S2a. a confirmed retry records the cancel state on the old link and removes the mark', async () => {
  const w = owedWorld(); const d = stopDeps();
  const out = await run(w, d);
  assert.deepEqual(out, { checked: 1, stopped: 1, dropped: 0, failed: 0, alerted: 0 });
  assert.deepEqual(d.cancels, [OLD]);
  assert.deepEqual(d.billingCalls, [NEW], 'the replacing plan was not checked first');
  const b = w.body(OLD);
  assert.equal(b.cancel_at_period_end, true); assert.equal(b.canceled_at, NOW.toISOString()); assert.equal(b.state_at, NOW.toISOString()); stopped(w);
  assert.equal(b.account_id, ACCT);
  assert.deepEqual(d.alerts, []);
  assert.equal(w.body(NEW).cancel_at_period_end, false, 'the replacing plan was touched');
  assert.equal(w.sub(ACCT).cancel_at_period_end, false, 'the plan row follows the links: the replacing plan still renews');
});

test('whopOwedStops299 S2b. a 4xx on a membership that cannot bill counts as stopped; on one that still bills it counts as a refusal', async () => {
  const over = owedWorld(); const d1 = stopDeps(); d1.knob.cancel = { ok: false, ended: true, status: 404 }; d1.knob.billing[OLD] = 'over';
  assert.deepEqual(await run(over, d1), { checked: 1, stopped: 1, dropped: 0, failed: 0, alerted: 0 });
  assert.equal(over.body(OLD).cancel_at_period_end, true); stopped(over);
  assert.deepEqual(d1.billingCalls, [NEW, OLD]);
  const still = owedWorld(); const d2 = stopDeps(); d2.knob.cancel = { ok: false, ended: true, status: 404 }; d2.knob.billing[OLD] = 'billing';
  assert.deepEqual(await run(still, d2), { checked: 1, stopped: 0, dropped: 0, failed: 1, alerted: 1 });
  assert.equal(still.body(OLD).cancel_at_period_end, false);
  assert.equal((still.body(OLD).stop_owed as Row).attempts, 2);
  assert.equal((still.body(OLD).stop_owed as Row).last_status, 404);
});

test('whopOwedStops299 S3a. two refusals send one email; a third sends none and the mark is kept', async () => {
  const w = owedWorld(); const d = stopDeps(); d.knob.cancel = REFUSED;
  assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 0, failed: 1, alerted: 1 });
  assert.equal(d.alerts.length, 1);
  assert.equal(d.alerts[0].subject, 'an older plan could not be stopped');
  const text = d.alerts[0].lines.join('\n');
  assert.ok(text.includes(OLD) && text.includes(NEW), 'the mail does not name both memberships');
  assert.ok(text.includes('2 times'), text);
  assert.equal(text.includes(ACCT), false, 'the mail carries the account id itself instead of its short tag');
  assert.deepEqual(w.body(OLD).stop_owed, { paying_membership_id: NEW, account_id: ACCT, since: SINCE, attempts: 2, alerted: true, last_status: 500 });
  for (const attempts of [3, 4]) {
    assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 0, failed: 1, alerted: 0 });
    assert.equal(d.alerts.length, 1, `a second email at attempt ${attempts}`);
    assert.deepEqual(w.body(OLD).stop_owed, { paying_membership_id: NEW, account_id: ACCT, since: SINCE, attempts, alerted: true, last_status: 500 }, 'the mark was not kept');
  }
  assert.equal(w.body(OLD).cancel_at_period_end, false);
});

test('whopOwedStops299 S3b. an email that did not go is tried again at the next refusal', async () => {
  const w = owedWorld(); const d = stopDeps(); d.knob.cancel = REFUSED; d.knob.alertOk = false;
  assert.equal((await run(w, d))?.alerted, 0);
  assert.equal((w.body(OLD).stop_owed as Row).alerted, false);
  d.knob.alertOk = true;
  assert.equal((await run(w, d))?.alerted, 1);
  assert.equal(d.alerts.length, 2);
  assert.equal((w.body(OLD).stop_owed as Row).alerted, true);
});

test('whopOwedStops299 S4a. after the customer\'s Resume (resumed_at later than the owed stop): not stopped, one email, the mark is cleared', async () => {
  const w = owedWorld({ resumed_at: '2027-01-10T10:00:00.000Z' }); const d = stopDeps();
  assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 1, failed: 0, alerted: 0 });
  assert.deepEqual(d.cancels, [], 'a resumed membership was stopped');
  assert.deepEqual(d.billingCalls, []);
  assert.equal(d.alerts.length, 1);
  assert.equal(d.alerts[0].subject, 'an older plan was resumed by its customer');
  const text = d.alerts[0].lines.join('\n');
  assert.ok(text.includes(OLD) && text.includes(NEW), text);
  assert.equal(text.includes(ACCT), false);
  stopped(w);
  assert.equal(w.body(OLD).resumed_at, '2027-01-10T10:00:00.000Z');
  assert.equal(w.body(OLD).cancel_at_period_end, false);
});

test('whopOwedStops299 S4b. a Resume that is not later than the owed stop does not protect it (same moment, earlier)', async () => {
  for (const resumed of [SINCE, '2027-01-10T08:00:00.000Z']) {
    const w = owedWorld({ resumed_at: resumed }); const d = stopDeps();
    assert.deepEqual(await run(w, d), { checked: 1, stopped: 1, dropped: 0, failed: 0, alerted: 0 }, resumed);
    assert.deepEqual(d.cancels, [OLD]);
    assert.equal(d.alerts.length, 0);
  }
});

test('whopOwedStops299 S4c. a notice that only moved state_at is not a Resume; the Resume the cancel route wrote survives a later notice', async () => {
  const event = { type: 'membership.cancel_at_period_end_changed', timestamp: '2027-01-10T12:00:00.000Z', data: { id: OLD, cancel_at_period_end: false } };
  const plain = owedWorld(); const d1 = stopDeps();
  const o = await applyWhopMembershipEvent(plain.client, { event }, {}, NOW);
  assert.equal(o.kind, 'recorded');
  assert.equal(plain.body(OLD).state_at, '2027-01-10T12:00:00.000Z', 'CONTROL: the notice did not move state_at, so this cell proves nothing');
  assert.equal('resumed_at' in plain.body(OLD), false, 'a notice wrote a Resume');
  assert.ok('stop_owed' in plain.body(OLD), 'the notice dropped the owed stop');
  assert.deepEqual(await run(plain, d1), { checked: 1, stopped: 1, dropped: 0, failed: 0, alerted: 0 });
  assert.deepEqual(d1.cancels, [OLD]);

  const resumed = owedWorld(); const d2 = stopDeps();
  assert.equal(await setLinkField(resumed.client, OLD, 'resumed_at', '2027-01-10T10:00:00.000Z'), true);
  assert.equal((await applyWhopMembershipEvent(resumed.client, { event }, {}, NOW)).kind, 'recorded');
  assert.equal(resumed.body(OLD).resumed_at, '2027-01-10T10:00:00.000Z', 'a later notice wiped the Resume');
  assert.deepEqual(await run(resumed, d2), { checked: 1, stopped: 0, dropped: 1, failed: 0, alerted: 0 });
  assert.deepEqual(d2.cancels, []);
});

test('whopOwedStops299 S4d. the cancel route writes resumed_at on a Resume only, dated from the start of the request (wiring)', () => {
  const src = read('app/api/subscription/cancel/route.ts');
  const line = "if (!cancel && !(await setLinkField(db, m.membershipId, 'resumed_at', startedAt.toISOString())))";
  assert.ok(src.includes(line), 'CONTROL: the Resume mark line moved or changed');
  assert.ok(src.indexOf('const startedAt = new Date()') >= 0 && src.indexOf('const startedAt = new Date()') < src.indexOf('setWhopCancelAtPeriodEnd(m.membershipId, cancel)'), 'the time of the Resume is not taken before the provider is called');
  assert.ok(src.indexOf('changed += 1;') < src.indexOf(line), 'the Resume mark is written before the provider took the change');
});

test('whopOwedStops299 S5a. the replacing plan cannot bill: not stopped, one email, the mark is cleared', async () => {
  const w = owedWorld(); const d = stopDeps(); d.knob.billing[NEW] = 'over';
  assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 1, failed: 0, alerted: 0 });
  assert.deepEqual(d.cancels, [], 'the old plan was stopped although its replacement cannot bill');
  assert.equal(d.alerts.length, 1);
  assert.equal(d.alerts[0].subject, 'an older plan was left running');
  const text = d.alerts[0].lines.join('\n');
  assert.ok(text.includes(OLD) && text.includes(NEW), text);
  assert.equal(text.includes(ACCT), false);
  stopped(w);
  assert.equal(w.body(OLD).cancel_at_period_end, false);
});

test('whopOwedStops299 S5b. the replacing plan\'s state cannot be read: nothing is touched, attempts unchanged, no email', async () => {
  const w = owedWorld(); const d = stopDeps(); d.knob.billing[NEW] = 'unknown';
  const before = structuredClone(w.body(OLD));
  assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 0, failed: 0, alerted: 0 });
  assert.deepEqual(w.body(OLD), before, 'the link changed');
  assert.deepEqual(d.cancels, []);
  assert.deepEqual(d.alerts, []);
});

test('whopOwedStops299 S5c. a membership already set to cancel: the mark is cleared without a call or an email', async () => {
  const w = owedWorld({ cancel_at_period_end: true }); const d = stopDeps();
  assert.deepEqual(await run(w, d), { checked: 1, stopped: 0, dropped: 1, failed: 0, alerted: 0 });
  assert.deepEqual(d.cancels, []); assert.deepEqual(d.billingCalls, []); assert.deepEqual(d.alerts, []);
  stopped(w);
});

test('whopOwedStops299 S5d. a run takes ten owed stops, oldest first; a run past its deadline checks nobody; no key: nothing asked, nothing read', async () => {
  const w = world(); w.addSub(ACCT, E);
  for (let i = 1; i <= 12; i++) w.addLink(`mem_x${i}`, ACCT, 'monthly', { stop_owed: { paying_membership_id: NEW, account_id: ACCT, since: SINCE, attempts: 1 } }, `2027-01-01T00:00:${String(i).padStart(2, '0')}.000Z`);
  assert.equal(STOP_BATCH, 10);
  const d = stopDeps();
  assert.deepEqual(await run(w, d), { checked: 10, stopped: 10, dropped: 0, failed: 0, alerted: 0 });
  assert.deepEqual(d.cancels, Array.from({ length: 10 }, (_, i) => `mem_x${i + 1}`));
  assert.ok('stop_owed' in w.body('mem_x11') && 'stop_owed' in w.body('mem_x12'), 'the eleventh and twelfth were taken in the same run');

  const late = owedWorld(); const dl = stopDeps();
  assert.deepEqual(await run(late, dl, ENV, 0), { checked: 0, stopped: 0, dropped: 0, failed: 0, alerted: 0 });
  assert.deepEqual(dl.cancels, []); assert.ok('stop_owed' in late.body(OLD));

  for (const [label, env] of [['no key', {}], ['a blank key', { WHOP_API_KEY: '  ' }]] as const) {
    const x = owedWorld(); const dx = stopDeps();
    assert.deepEqual(await run(x, dx, env), { checked: 0, stopped: 0, dropped: 0, failed: 0, alerted: 0, skipped: 'no_whop' }, label);
    assert.deepEqual(dx.cancels, [], label); assert.deepEqual(dx.billingCalls, [], label);
    assert.equal(x.state.reads, 0, `${label}: the database was read`);
  }
});

test('whopOwedStops299 CONTROL. the table names the fake answers to are the app\'s own', () => {
  assert.ok(T.whop_webhook_events.endsWith('whop_webhook_events') && T.user_subscriptions.endsWith('user_subscriptions'));
  assert.equal(membershipHash(OLD).length, 64);
  assert.equal(WHOP_MEMBERSHIP_EVENT, 'lhq.membership');
});
