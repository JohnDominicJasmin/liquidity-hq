/* QA (1 Jan): an owed email is claimed before it is sent, so two hourly runs at the same time send it once (#3778, lib/whopMailRetry.ts, belongs with rows 298-300's hourly job).
 * The REAL function runs (retryOwedMails with its claim step) against a FAKE database client (plain objects in memory) and a stand-in sender. No network, no real address (a made-up one).
 *   M1  an owed mail is sent once and its mark removed
 *   M2  a claim younger than the hold time (another run's) is left alone: not sent, mark unchanged
 *   M3  a claim older than the hold time is taken: sent
 *   M4  a failed send counts one attempt and ends the claim; a thrown send counts the same; the try limit gives up and clears the mark
 *   M5  two runs at the same time: the second one, started while the first is sending, sends nothing
 *   M6  a mail that is no longer true (its payment was applied meanwhile) is cleared, not sent
 * WHAT IT CANNOT PROVE: the real database's conditional update (imitated), two real processes racing, the mail leaving the building. The hold time is read against the real clock (the claim stamps use it), so the stamps here are set relative to it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { retryOwedMails, CLAIM_MS, MAIL_MAX_ATTEMPTS } from '../lib/whopMailRetry.ts';
import type { MailRetryDeps } from '../lib/whopMailRetry.ts';
import { appliedHash, pendingClaimHash, membershipHash, WHOP_MEMBERSHIP_EVENT, WHOP_PENDING_CLAIM_EVENT } from '../lib/whopGrant.ts';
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
const HASH = 'h_mail_stand_in', PAY = 'pay_w1', EMAIL = 'buyer@example.test';
const MINUTE = 60_000;
function mailWorld(mail: Row = {}, applied = false): World {
  const w = world();
  w.rows(T.whop_webhook_events).push({ payload_hash: HASH, event: 'lhq.delivery', received_at: '2027-01-01T00:00:00.000Z', body: { mail_owed: { kind: 'pro_waiting', email: EMAIL, why: 'no_account', paymentId: PAY, ...mail } } });
  w.rows(T.whop_webhook_events).push({ payload_hash: pendingClaimHash(PAY), event: WHOP_PENDING_CLAIM_EVENT, received_at: '2027-01-01T00:00:01.000Z', body: {} });
  if (applied) w.rows(T.whop_webhook_events).push({ payload_hash: appliedHash(PAY), event: 'lhq.applied', received_at: '2027-01-01T00:00:02.000Z', body: {} });
  return w;
}
const mark = (w: World): Row | undefined => ((w.event(HASH)?.body ?? {}) as Row).mail_owed as Row | undefined;
function sender(result: boolean | 'throw' = true) {
  const sent: Array<{ email: string; why: string }> = [];
  const deps: MailRetryDeps = {
    sendPaymentFailed: async () => true,
    sendProWaiting: async (email, why) => { sent.push({ email, why }); if (result === 'throw') throw new Error('stand-in sender down'); return result; },
  };
  return { deps, sent };
}
const run = (w: World, s: ReturnType<typeof sender>) => retryOwedMails(w.client, s.deps);

test('whopMailRetryClaim3778 M1. an owed mail is sent once and its mark removed', async () => {
  const w = mailWorld(); const s = sender();
  assert.deepEqual(await run(w, s), { checked: 1, sent: 1, failed: 0, gaveUp: 0 });
  assert.deepEqual(s.sent, [{ email: EMAIL, why: 'no_account' }]);
  assert.equal(mark(w), undefined, 'the mark is still on the row');
  assert.deepEqual(await run(w, s), { checked: 0, sent: 0, failed: 0, gaveUp: 0 });
  assert.equal(s.sent.length, 1, 'sent again');
});

test('whopMailRetryClaim3778 M2. a claim younger than the hold time is another run\'s: not sent, the mark unchanged', async () => {
  assert.equal(CLAIM_MS, 30 * MINUTE, 'CONTROL: the hold time');
  for (const age of [1 * MINUTE, 29 * MINUTE]) {
    const w = mailWorld({ claimed_at: new Date(Date.now() - age).toISOString() }); const s = sender();
    const before = structuredClone(mark(w));
    assert.deepEqual(await run(w, s), { checked: 1, sent: 0, failed: 0, gaveUp: 0 }, `${age / MINUTE} min`);
    assert.deepEqual(s.sent, []);
    assert.deepEqual(mark(w), before, 'the mark changed');
  }
});

test('whopMailRetryClaim3778 M3. a claim older than the hold time is taken over: sent', async () => {
  for (const age of [31 * MINUTE, 120 * MINUTE]) {
    const w = mailWorld({ claimed_at: new Date(Date.now() - age).toISOString() }); const s = sender();
    assert.deepEqual(await run(w, s), { checked: 1, sent: 1, failed: 0, gaveUp: 0 }, `${age / MINUTE} min`);
    assert.equal(s.sent.length, 1);
    assert.equal(mark(w), undefined);
  }
});

test('whopMailRetryClaim3778 M4. a failed or thrown send counts one attempt and ends the claim; the try limit gives up and clears the mark', async () => {
  for (const result of [false, 'throw'] as const) {
    const w = mailWorld(); const s = sender(result);
    assert.deepEqual(await run(w, s), { checked: 1, sent: 0, failed: 1, gaveUp: 0 }, String(result));
    assert.deepEqual(mark(w), { kind: 'pro_waiting', email: EMAIL, why: 'no_account', paymentId: PAY, attempts: 1 }, 'the claim stayed on the mark or the attempt was not counted');
    assert.deepEqual(await run(w, s), { checked: 1, sent: 0, failed: 1, gaveUp: 0 }, 'the next run did not try again');
    assert.equal((mark(w) as Row).attempts, 2);
    assert.equal(s.sent.length, 2);
  }
  assert.equal(MAIL_MAX_ATTEMPTS, 24, 'CONTROL: the try limit');
  const w = mailWorld({ attempts: MAIL_MAX_ATTEMPTS - 1 }); const s = sender(false);
  const { value: out, logs } = await quiet(() => run(w, s));
  assert.deepEqual(out, { checked: 1, sent: 0, failed: 1, gaveUp: 1 });
  assert.equal(mark(w), undefined, 'a mail given up on stays owed for ever');
  assert.ok(logs.some((l) => /MAIL STILL OWED after 24 tries/.test(l)), `not reported: ${logs.join(' | ')}`);
});

test('whopMailRetryClaim3778 M5. two runs at the same time send the mail once', async () => {
  const w = mailWorld();
  const inner = sender();
  let innerOut: Awaited<ReturnType<typeof retryOwedMails>> = null;
  const outer: MailRetryDeps = {
    sendPaymentFailed: async () => true,
    sendProWaiting: async () => { innerOut = await retryOwedMails(w.client, inner.deps); return true; },
  };
  const out = await retryOwedMails(w.client, outer);
  assert.deepEqual(out, { checked: 1, sent: 1, failed: 0, gaveUp: 0 });
  assert.deepEqual(innerOut, { checked: 1, sent: 0, failed: 0, gaveUp: 0 }, 'the run started while the first was sending took the mail too');
  assert.deepEqual(inner.sent, []);
  assert.equal(mark(w), undefined);
});

test('whopMailRetryClaim3778 M6. a mail that is no longer true is cleared, not sent', async () => {
  const w = mailWorld({}, true); const s = sender();
  assert.deepEqual(await run(w, s), { checked: 1, sent: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(s.sent, []);
  assert.equal(mark(w), undefined);
});
