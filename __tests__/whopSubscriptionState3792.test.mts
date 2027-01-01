/* QA, #3792 rows 362 and 363: the subscription state follows the membership state at Whop. Unit level; no Whop call (fetch is a stand-in that answers only the cancel address), no purchase. The REAL functions run.
 *   S1 setWhopCancelAtPeriodEnd: a 200 with an ended status (canceled, completed, expired) is a cancel that is done; controls: active / an unknown status / resume unchanged / a 2xx that says the opposite
 *   S4 decideWhopMembership and applyWhopMembershipEvent: an ended status stops the membership whether the flag is false or absent; controls: active and an unknown status as before; our own cancel first and a later ended notice stays stopped; a delayed older notice is ignored
 *   S3 reportChargeOnReplacedMembership: one report when (older link stopped at T) and (a newer link exists) and (paid at least one hour after T); controls: only one link, a charge 10 minutes after the stop, a resumed link, the newest link
 *   S0 the two status lists: exact, disjoint, and their module imports nothing
 *   S5 the four buttons under the notices on /upgrade are 44 px high (the measured cells are qa/e2e/upgrade-states2*.spec.ts, 390 and 1280)
 * NOT HERE: GET /api/subscription (the one Whop read for a lapsed account with an open renewal failure) needs the route harness; asked of PM. Each cell is proven by a planted fault (qa plant batch). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setWhopCancelAtPeriodEnd } from '../lib/whopCancel.ts';
import { ENDED_STATUSES, BILLING_STATUSES } from '../lib/whopStatuses.ts';
import { decideWhopMembership } from '../lib/whopEntitlement.ts';
import { applyWhopMembershipEvent, reportChargeOnReplacedMembership, membershipHash, WHOP_MEMBERSHIP_EVENT } from '../lib/whopGrant.ts';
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
const ENV = { WHOP_API_KEY: 'key_stand_in' };
const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
const answer = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch; };

test('S0. the two status lists', () => {
  assert.deepEqual([...ENDED_STATUSES], ['canceled', 'completed', 'expired']);
  assert.deepEqual([...BILLING_STATUSES], ['trialing', 'active', 'past_due', 'scheduled', 'unresolved']);
  assert.ok(!ENDED_STATUSES.some((s) => BILLING_STATUSES.includes(s)), 'a status is in both lists');
  assert.ok(!/^\s*import\s/m.test(read('lib/whopStatuses.ts')), 'lib/whopStatuses.ts must import nothing (neither reader gains an import of the other)');
});

test('S1. a cancel answered with an ended status is done; every control is as before', async () => {
  for (const st of ['canceled', 'completed', 'expired']) { answer(200, { status: st, cancel_at_period_end: false }); assert.deepEqual(await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV), { ok: true }, `status ${st}`); }
  answer(200, { status: 'active', cancel_at_period_end: false }); const a = await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV); assert.equal(a.ok, false, 'active with the flag false is a refusal'); assert.equal((a as { ended: boolean }).ended, false);
  answer(200, { status: 'something_new', cancel_at_period_end: false }); assert.equal((await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV)).ok, false, 'an unknown status is not an ended one');
  answer(200, { status: 'canceled', cancel_at_period_end: false }); assert.deepEqual(await setWhopCancelAtPeriodEnd('mem_abc1', false, ENV), { ok: true }, 'a resume asked for false and got false: as before, the new rule does not touch it');
  answer(200, { status: 'canceled', cancel_at_period_end: true }); assert.equal((await setWhopCancelAtPeriodEnd('mem_abc1', false, ENV)).ok, false, 'a resume that answers true is the opposite of what was asked: as before');
  answer(200, { cancel_at_period_end: true }); assert.deepEqual(await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV), { ok: true }, 'a plain cancel answer is still done');
  answer(200, { status: 'active', cancel_at_period_end: true }); assert.deepEqual(await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV), { ok: true });
  answer(500, {}); assert.equal((await setWhopCancelAtPeriodEnd('mem_abc1', true, ENV)).ok, false, 'a 500 is a refusal');
});

const ev = (data: Record<string, unknown>, timestamp = '2027-01-15T12:00:00.000Z') => ({ type: 'membership.updated', timestamp, data: { id: 'mem_old1', ...data } });
test('S4a. decideWhopMembership: an ended status is a stop whatever the flag says; the controls are as before', () => {
  for (const st of ['canceled', 'completed', 'expired']) {
    assert.equal(decideWhopMembership(ev({ status: st, cancel_at_period_end: false })).kind, 'cancelled', `${st}, flag false`);
    assert.equal(decideWhopMembership(ev({ status: st })).kind, 'cancelled', `${st}, flag absent`);
    assert.equal(decideWhopMembership(ev({ status: st, cancel_at_period_end: true })).kind, 'cancelled', `${st}, flag true`);
  }
  assert.equal(decideWhopMembership(ev({ status: 'active', cancel_at_period_end: false })).kind, 'uncancelled', 'active, flag false clears the stop, as today');
  assert.equal(decideWhopMembership(ev({ status: 'something_new', cancel_at_period_end: false })).kind, 'uncancelled', 'an unknown status with the flag false is as today');
  assert.equal(decideWhopMembership(ev({ status: 'something_new' })).kind, 'ignore', 'an unknown status with no flag is ignored, as today');
  assert.equal(decideWhopMembership(ev({})).kind, 'ignore', 'no status and no flag is ignored');
  assert.equal(decideWhopMembership(ev({ status: 'active', cancel_at_period_end: true })).kind, 'cancelled', 'the flag true still stops');
  assert.equal(decideWhopMembership({ type: 'membership.updated', data: { status: 'canceled' } }).kind, 'review', 'an ended notice with no membership id is for a person');
  assert.equal(decideWhopMembership({ type: 'payment.succeeded', data: { id: 'pay_1', status: 'canceled' } }).kind, 'ignore', 'not a membership event');
});

const ACCT = 'acct_a', OLD = 'mem_old1', NEW = 'mem_new1'; const NOW = new Date('2027-01-15T12:00:00.000Z');
test('S4b. applyWhopMembershipEvent: an ended notice records the stop; active clears it; our own cancel first stays stopped; a delayed older notice is ignored', async () => {
  const w1 = world(); w1.addLink(OLD, ACCT, 'monthly', { cancel_at_period_end: false });
  assert.equal((await applyWhopMembershipEvent(w1.client, { event: ev({ status: 'canceled', cancel_at_period_end: false }) }, {}, NOW)).kind, 'recorded');
  assert.equal(w1.body(OLD).cancel_at_period_end, true, 'the ended notice (flag false) did not stop the link');
  const w2 = world(); w2.addLink(OLD, ACCT, 'monthly', { cancel_at_period_end: false });
  await applyWhopMembershipEvent(w2.client, { event: ev({ status: 'expired' }) }, {}, NOW); assert.equal(w2.body(OLD).cancel_at_period_end, true, 'the ended notice (flag absent) did not stop the link');
  const w3 = world(); w3.addLink(OLD, ACCT, 'monthly', { cancel_at_period_end: true, canceled_at: '2027-01-15T09:00:00.000Z' });
  await applyWhopMembershipEvent(w3.client, { event: ev({ status: 'active', cancel_at_period_end: false }, '2027-01-15T10:00:00.000Z') }, {}, NOW); assert.equal(w3.body(OLD).cancel_at_period_end, false, 'CONTROL: an active notice with the flag false clears the stop');
  const w4 = world(); w4.addLink(OLD, ACCT, 'monthly', { cancel_at_period_end: true, canceled_at: '2027-01-15T09:00:00.000Z', state_at: '2027-01-15T09:00:00.000Z' });
  await applyWhopMembershipEvent(w4.client, { event: ev({ status: 'canceled', cancel_at_period_end: false }, '2027-01-15T11:00:00.000Z') }, {}, NOW); assert.equal(w4.body(OLD).cancel_at_period_end, true, 'our cancel first, then the ended notice: still stopped');
  await applyWhopMembershipEvent(w4.client, { event: ev({ status: 'active', cancel_at_period_end: false }, '2027-01-15T08:00:00.000Z') }, {}, NOW); assert.equal(w4.body(OLD).cancel_at_period_end, true, 'a delayed OLDER notice must not clear the stop');
});

const logsOf = async (f: () => Promise<void>) => { const real = console.error; const logs: string[] = []; console.error = (...a: unknown[]) => { logs.push(a.join(' ')); }; try { await f(); } finally { console.error = real; } return logs; };
const T_STOP = '2027-01-10T09:00:00.000Z'; const at = (ms: number) => Date.parse(T_STOP) + ms; const H = 3_600_000;
const twoLinks = (oldExtra: Record<string, unknown> = { cancel_at_period_end: true, canceled_at: T_STOP }) => { const w = world(); w.addLink(OLD, ACCT, 'monthly', oldExtra, '2027-01-01T00:00:00.000Z'); w.addLink(NEW, ACCT, 'standard_monthly', {}, '2027-01-05T00:00:00.000Z'); return w; };
test('S3. reportChargeOnReplacedMembership: one report on the replaced link; quiet in every other order of events', async () => {
  const w = twoLinks(); const l = await logsOf(() => reportChargeOnReplacedMembership(w.client, ACCT, OLD, at(2 * H)));
  assert.equal(l.filter((x) => x.includes('PAYMENT ON A MEMBERSHIP ALREADY REPLACED')).length, 1, `one report expected: ${l.join(' | ')}`);
  assert.equal(l.filter((x) => x.includes('PAYMENT ON A MEMBERSHIP ALREADY REPLACED')).length, 1); assert.ok(l[0].includes(OLD), 'the report names the membership');
  const quiet = async (w2: ReturnType<typeof world>, id: string | null, ms: number, why: string) => { const ll = await logsOf(() => reportChargeOnReplacedMembership(w2.client, ACCT, id, ms)); assert.equal(ll.filter((x) => x.includes('ALREADY REPLACED')).length, 0, `${why}: ${ll.join(' | ')}`); };
  { const one = world(); one.addLink(OLD, ACCT, 'monthly', { cancel_at_period_end: true, canceled_at: T_STOP }); await quiet(one, OLD, at(2 * H), 'one link only (the customer cancelled)'); }
  await quiet(twoLinks(), OLD, at(10 * 60_000), 'a charge 10 minutes after the stop was already under way');
  await quiet(twoLinks(), OLD, at(H - 1), 'one millisecond inside the hour');
  { const ll = await logsOf(() => reportChargeOnReplacedMembership(twoLinks().client, ACCT, OLD, at(H))); assert.equal(ll.filter((x) => x.includes('ALREADY REPLACED')).length, 1, 'exactly one hour after the stop is reported'); }
  await quiet(twoLinks({ cancel_at_period_end: false, canceled_at: T_STOP }), OLD, at(2 * H), 'the older link was resumed (its old stop time is still on the row)');
  await quiet(twoLinks(), NEW, at(2 * H), 'a payment on the newest link');
  await quiet(twoLinks(), null, at(2 * H), 'a payment with no membership id');
  await quiet(twoLinks(), 'mem_unknown9', at(2 * H), 'a membership that is not linked to the account');
});

test('S5. the four buttons under the notices are 44 px high (source; measured at 390 and 1280 by upgrade-states2)', () => {
  const p = read('app/(main)/upgrade/page.tsx');
  for (const id of ['upgrade-return-contact', 'upgrade-return-signin', 'upgrade-return-signup']) assert.match(p, new RegExp(`data-testid="${id}" style=\\{\\{ minHeight: 44 \\}\\}`), `${id} has no 44 px minimum`);
  assert.match(p, /aria-label=\{t\('PAYMENT_FAILED_LINK_LABEL'\)\} style=\{\{ minHeight: 44 \}\}/, 'the Update card button has no 44 px minimum');
});
