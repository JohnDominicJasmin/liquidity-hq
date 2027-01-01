/* QA, row 354 (PM, 1 Jan; #3789): an alert pass ends by its deadline, a hung check costs only its own alerts, and only a pass's own end frees the lock (lib/alertPassDeadline.ts, app/api/telegram/alert/route.ts, lib/alertCooldown.ts). The REAL library runs; the route's own lines (the checks, the cutoff, the flush, the deadline) are CUT OUT and run over stand-ins for the checks and the flush, on Node's mocked clock. Numbers are written out (3 min = 180_000, 30 s, 4 min = 240_000, 5 min = 300_000).
 *   D1 checksCutoffAt: 3 min from the pass's start, but never under 30 s after the checks began
 *   D2 the lock: held at 4:30, free at 5:01 (and exactly 5:00); releaseLock clears it only for the pass that holds it
 *   D3 sendAllowed / markAllowed: always outside a pass; no new send once closing; no mark once closed; a continuation after a timer still belongs to its pass
 *   D4 closeAtDeadline: the sends on their way are awaited, then delivered = committed, nothing delivered = discarded; the pass is closed; a send past it starts nothing
 *   D5 closeChecksAtCutoff: sends on their way are awaited, atClose runs after them, the pass is then closed (neither committed nor discarded)
 *   D6 beforeDeadline / deadlineAt: the answer if it comes first, else DEADLINE at the named moment
 *   D7 lib/alertCooldown.ts markSent keeps no mark in a closed pass (staged or not), and keeps it outside a pass and in an open one
 *   R1 a check that never answers beside one that queued a signal: the signal is sent ONCE and its mark kept, the checks end at the cutoff (180_000; never under 30_000 of checks)
 *   R2 the hung check answers AFTER the cutoff: what it queues, sends and marks reaches nobody and leaves no mark; the flushed copy does not hold it
 *   R3 a send on its way at the cutoff is awaited and its mark (set after it) is kept
 *   R4 a flush cut at 4 min: something delivered = the marks are committed; nothing delivered = discarded
 *   R5 a normal pass: same sends and marks, no cutoff, no deadline, every check's answer kept
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import * as L from '../lib/alertPassDeadline.ts';
import * as C from '../lib/alertCooldown.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ROUTE = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
afterEach(() => { mock.timers.reset(); });

/* ── D: the library ── */
test('D1. the checks\' cutoff', () => {
  assert.equal(L.ALERT_CHECKS_CUTOFF_MS, 180_000); assert.equal(L.ALERT_CHECKS_MIN_MS, 30_000); assert.equal(L.ALERT_PASS_DEADLINE_MS, 240_000); assert.equal(L.ALERT_RUN_LOCK_MS, 300_000);
  assert.equal(L.checksCutoffAt(1_000, 1_000), 181_000, '3 min from the pass\'s start');
  assert.equal(L.checksCutoffAt(1_000, 161_000), 191_000, 'the checks began 160 s in: 30 s after them (191_000) is later than 3 min (181_000)');
  assert.equal(L.checksCutoffAt(0, 150_000), 180_000, 'the checks began 150 s in: exactly 30 s left: the same');
  assert.equal(L.checksCutoffAt(0, 150_001), 180_001);
  assert.equal(L.checksCutoffAt(0, 170_000), 200_000, 'never under 30 s of checks');
});

test('D2. the lock: held at 4:30, free at 5:01; released only by its own pass', () => {
  assert.equal(L.runLockHeld(1_000, 1_000 + 270_000), true, 'held at 4:30');
  assert.equal(L.runLockHeld(1_000, 1_000 + 299_999), true);
  assert.equal(L.runLockHeld(1_000, 1_000 + 300_000), false, 'free at exactly 5:00');
  assert.equal(L.runLockHeld(1_000, 1_000 + 301_000), false, 'free at 5:01');
  assert.equal(L.runLockHeld(null, 5), false, 'no run');
  assert.equal(L.releaseLock(1_000, 1_000), null, 'the pass that holds the lock frees it');
  assert.equal(L.releaseLock(400_000, 1_000), 400_000, 'an older pass\'s end does not clear a newer pass\'s lock');
  assert.equal(L.releaseLock(null, 1_000), null);
});

test('D3. sendAllowed / markAllowed', async () => {
  assert.equal(L.sendAllowed(), true, 'outside a pass'); assert.equal(L.markAllowed(), true);
  const pass = L.newAlertPass();
  L.runInPass(pass, () => { assert.equal(L.sendAllowed(), true); assert.equal(L.markAllowed(), true); });
  pass.closing = true;
  L.runInPass(pass, () => { assert.equal(L.sendAllowed(), false, 'closing: no new send'); assert.equal(L.markAllowed(), true, 'a mark may still land while closing'); });
  pass.closed = true;
  L.runInPass(pass, () => { assert.equal(L.sendAllowed(), false); assert.equal(L.markAllowed(), false, 'closed: no mark'); });
  /* a continuation after a timer belongs to its pass: a check that answers late sees the closed pass */
  const p2 = L.newAlertPass(); let seen: [boolean, boolean] | null = null;
  const late = L.runInPass(p2, async () => { await new Promise((r) => setTimeout(r, 5)); seen = [L.sendAllowed(), L.markAllowed()]; });
  p2.closing = true; p2.closed = true; await late;
  assert.deepEqual(seen, [false, false], 'the late continuation lost its pass');
  assert.equal(L.sendAllowed(), true, 'and the caller outside is unaffected');
});

test('D4. closeAtDeadline: in-flight sends awaited, then commit or discard by what was delivered', async () => {
  for (const [delivers, expect] of [[true, 'committed'], [false, 'discarded']] as const) {
    const pass = L.newAlertPass(); let delivered = 0, commits = 0, discards = 0; const order: string[] = [];
    L.runInPass(pass, () => { void L.trackSend(new Promise<void>((r) => setTimeout(() => { if (delivers) delivered++; order.push('send settled'); r(); }, 20))); });
    const out = await L.closeAtDeadline(pass, () => { order.push('delivered read'); return delivered; }, () => { commits++; order.push('commit'); }, () => { discards++; order.push('discard'); });
    assert.equal(out, expect); assert.deepEqual([commits, discards], delivers ? [1, 0] : [0, 1]);
    assert.deepEqual(order, ['send settled', 'delivered read', delivers ? 'commit' : 'discard'], 'the send on its way must settle before what was delivered is read');
    assert.equal(pass.closed, true); assert.equal(pass.closing, true); assert.equal(pass.inflight.size, 0);
    L.runInPass(pass, () => assert.equal(L.sendAllowed(), false));
  }
});

test('D5. closeChecksAtCutoff: in-flight sends awaited, atClose after them, then closed; nothing committed or discarded', async () => {
  const pass = L.newAlertPass(); const order: string[] = [];
  L.runInPass(pass, () => { void L.trackSend(new Promise<void>((r) => setTimeout(() => { order.push('send settled'); r(); }, 20))); });
  await L.closeChecksAtCutoff(pass, () => { order.push(`atClose (closed ${pass.closed}, closing ${pass.closing})`); });
  assert.deepEqual(order, ['send settled', 'atClose (closed false, closing true)'], 'atClose runs after the sends and before the pass is closed');
  assert.equal(pass.closed, true);
});

test('D6. beforeDeadline / deadlineAt', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const d = L.deadlineAt(1_000_000 + 5_000);
  let done: string | null = null;
  const work = new Promise<string>((r) => setTimeout(() => r('answer'), 9_000));
  void L.beforeDeadline(work, d.hit).then((v) => { done = v === L.DEADLINE ? 'DEADLINE' : String(v); });
  t.mock.timers.tick(4_999); await settle(); assert.equal(done, null, 'before the deadline');
  t.mock.timers.tick(1); await settle(); assert.equal(done, 'DEADLINE', 'at the deadline');
  const d2 = L.deadlineAt(1_000_000 + 60_000); const quick = L.beforeDeadline(Promise.resolve('first'), d2.hit); d2.stop(); assert.equal(await quick, 'first', 'an answer that comes first is the answer');
  assert.equal(L.deadlineAt(10, 50).hit instanceof Promise, true, 'a moment already past answers at once');
});

test('D7. markSent: no mark from a closed pass', () => {
  C._resetAlertCooldownState();
  const closed = L.newAlertPass(); closed.closed = true;
  L.runInPass(closed, () => C.markSent('k1')); assert.equal(C.lastSentAt('k1'), undefined, 'a mark was kept from a closed pass');
  C.beginStagedMarks(); L.runInPass(closed, () => C.markSent('k2')); C.commitStagedMarks(); assert.equal(C.lastSentAt('k2'), undefined, 'a staged mark from a closed pass was committed');
  C.beginStagedMarks(); L.runInPass(L.newAlertPass(), () => C.markSent('k3')); C.commitStagedMarks(); assert.ok(C.lastSentAt('k3'), 'an open pass lost its mark');
  C.markSent('k4'); assert.ok(C.lastSentAt('k4'), 'outside a pass a mark was refused');
  const closing = L.newAlertPass(); closing.closing = true; L.runInPass(closing, () => C.markSent('k5')); assert.ok(C.lastSentAt('k5'), 'a closing (not closed) pass may still mark');
  C._resetAlertCooldownState();
});

/* ── R: the route's own lines, cut out ── */
const a = ROUTE.indexOf('const checksStartedAt = Date.now();');
const b0 = ROUTE.indexOf('if (deadlineReached) deadlineEnd = await closeAtDeadline(pass, () => sendTally.ok, commitStagedMarks, () => { discardStagedMarks(); });', a);
if (a < 0 || b0 < 0) throw new Error('CONTROL: the route\'s checks-to-deadline block was not found');
const BLOCK_SRC = ROUTE.slice(a, b0) + 'if (deadlineReached) deadlineEnd = await closeAtDeadline(pass, () => sendTally.ok, commitStagedMarks, () => { discardStagedMarks(); });';
/* the block declares `let deadlineEnd` a few lines before its use; it also reads `checksPass`, `queue`... which it declares itself */
const BLOCK_JS = strip(`async function __pass() {\n${BLOCK_SRC}\nreturn { results, queue, eligible, deadlineReached, deadlineEnd, checksCut };\n}`);
const scopeOf = (stubs: Record<string, unknown>) => new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
  set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; return true; },
});
const CHECKS = ['checkRSI', 'checkRapidMove', 'checkWhales', 'checkNews', 'checkFearGreed', 'checkDailySummary', 'checkOISpike', 'checkCVD', 'checkPriceAlerts', 'checkSentimentExtremes', 'checkSqueezeAlerts', 'checkDistribution'] as const;
type Entry = { id: string };
interface World { st: { sent: string[]; staged: string[]; committed: number; discarded: number; flushCalls: number; flushQueue: string[] }; signalQueue: Entry[]; late: { resolve: () => void }; run: () => Promise<Record<string, unknown>>; }
function world(o: { passStartOffset?: number; good?: boolean; hungCheck?: string; lateOnAnswer?: boolean; slowSendMs?: number; cool?: { hang: boolean }; flushDelayMs?: number; flushMode?: 'normal' | 'hang-after-first' | 'hang-first'; queue?: string[] } = {}): World {
  const st = { sent: [] as string[], staged: [] as string[], committed: 0, discarded: 0, flushCalls: 0, flushQueue: [] as string[] };
  const signalQueue: Entry[] = []; const sendTally = { ok: 0, failed: 0, paused: false };
  let lateResolve!: () => void; const lateP = new Promise<void>((r) => { lateResolve = r; });
  const sendStub = (id: string) => { if (!L.sendAllowed()) return null; return L.trackSend(Promise.resolve().then(() => { st.sent.push(id); sendTally.ok++; })); };
  const markStub = (id: string) => { if (!L.markAllowed()) return; st.staged.push(id); };
  const never = () => new Promise<string[]>(() => { /* never answers */ });
  const behave: Record<string, (...a: unknown[]) => Promise<string[]>> = {};
  for (const n of CHECKS) behave[n] = async () => [];
  if (o.good) behave.checkCVD = async (_s: unknown, q: unknown) => { for (const id of o.queue ?? ['A']) (q as Entry[]).push({ id }); return ['cvd']; };
  if (o.hungCheck) behave[o.hungCheck] = o.lateOnAnswer
    ? async (...args: unknown[]) => { await lateP; const q = (args.find((x) => Array.isArray(x)) ?? signalQueue) as Entry[]; q.push({ id: 'LATE' }); const p = sendStub('LATE'); markStub('LATE'); if (p) await p; return ['late']; }
    : never;
  const DAY4H = 4 * 60 * 60_000;
  if (o.cool) {
    behave.checkCVD = async (_s: unknown, q: unknown) => { if (!C.onCooldown('A', DAY4H)) (q as Entry[]).push({ id: 'A' }); return ['cvd']; };
    behave.checkSqueezeAlerts = o.cool.hang ? never : async (...args: unknown[]) => { if (!C.onCooldown('B', DAY4H)) (args[4] as Entry[]).push({ id: 'B' }); return ['sq']; };
  }
  if (o.slowSendMs) behave.checkFearGreed = async () => { const p = L.trackSend(new Promise<void>((r) => setTimeout(() => { st.sent.push('S'); sendTally.ok++; r(); }, o.slowSendMs!))); await p; markStub('S'); return ['fear']; };
  const flushSignals = async (_t: unknown, _r: unknown, _m: unknown, _th: unknown, _s: unknown, q: Entry[]) => {
    st.flushCalls++; st.flushQueue = q.map((e) => e.id);
    if (o.cool) { for (const e of q) { for (const chat of ['c1', 'c2']) { const p = sendStub(e.id + '@' + chat); if (p) await p; } C.markSent(e.id); } return q.length; }
    for (const [i, e] of q.entries()) {
      if (o.flushMode === 'hang-first' || (o.flushMode === 'hang-after-first' && i === 1)) await new Promise<void>(() => { /* a send that never returns */ });
      if (o.flushDelayMs) await new Promise<void>((r) => setTimeout(r, o.flushDelayMs));
      const p = sendStub(e.id); if (p) await p; markStub(e.id);
    }
    return q.length;
  };
  const scope = scopeOf({
    ...behave, flushSignals, sendTally, commitStagedMarks: () => { st.committed++; }, discardStagedMarks: () => { st.discarded++; return 0; },
    signalQueue, stamp: 'stamp', skipCounts: {}, prices: {}, recipients: [], thresholdsByUser: new Map(), token: 't', mutedByUser: new Map(), frMap: {}, lsMap: {}, squeezeExtras: {}, proUserIds: new Set(), fullyMutedCoins: new Set(), fullyMutedTfs: new Set(), unusedStructureTfs: new Set(),
    EMA_SIGNAL_TFS: ['15m', '1h'], STRUCTURE_TFS: ['4h'], FIRST_READS_MAX_WAIT_MS: 6_000, alertPhase: '', pass: L.newAlertPass(), passStartedAt: 0,
    checkEMASignal: async () => [], checkStructureSignal: async () => [],
    newAlertPass: L.newAlertPass, runInPass: L.runInPass, deadlineAt: L.deadlineAt, checksCutoffAt: L.checksCutoffAt, beforeDeadline: L.beforeDeadline, DEADLINE: L.DEADLINE, closeChecksAtCutoff: L.closeChecksAtCutoff, closeAtDeadline: L.closeAtDeadline, ALERT_PASS_DEADLINE_MS: L.ALERT_PASS_DEADLINE_MS,
  });
  const T0 = Date.now(); (scope as unknown as Record<string, number>).passStartedAt = T0 + (o.passStartOffset ?? 0);
  const fn = new Function('scope', `with (scope) { ${BLOCK_JS}\nreturn __pass; }`)(scope) as () => Promise<Record<string, unknown>>;
  return { st, signalQueue, late: { resolve: lateResolve }, run: () => L.runInPass((scope as unknown as { pass: L.AlertPass }).pass, fn) };
}
const T0 = Date.UTC(2027, 0, 1, 12, 0, 0);
const enable = (t: import('node:test').TestContext) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 });
const advance = async (t: import('node:test').TestContext, ms: number) => { let left = ms; while (left > 0) { const step = Math.min(left, 500); t.mock.timers.tick(step); left -= step; await settle(); } };

test('R1. a check that never answers beside one that queued a signal: the signal is sent once, its mark kept, the checks end at 3 min', async (t) => {
  enable(t); const w = world({ good: true, hungCheck: 'checkDistribution' }); let out: Record<string, unknown> | null = null;
  void w.run().then((v) => { out = v; });
  await advance(t, 179_000); assert.equal(w.st.flushCalls, 0, 'the checks were cut before 3 min'); assert.equal(out, null);
  await advance(t, 1_500); await settle();
  assert.equal(w.st.flushCalls, 1, 'the flush did not start after the cutoff'); assert.deepEqual(w.st.flushQueue, ['A']);
  assert.deepEqual(w.st.sent, ['A'], 'the signal is sent once'); assert.deepEqual(w.st.staged, ['A'], 'its mark is kept');
  assert.ok(out, 'the pass did not end'); const r = out as unknown as { checksCut: boolean; results: unknown[]; deadlineReached: boolean };
  assert.equal(r.checksCut, true); assert.equal(r.deadlineReached, false); assert.ok(r.results.length > 0 && r.results.length < 15, `the answers of the checks that finished are kept (${r.results.length} of 15)`);
});

test('R1b. never under 30 s of checks: the pass started long ago', async (t) => {
  enable(t); const w = world({ good: true, hungCheck: 'checkDistribution', passStartOffset: -170_000 }); void w.run();
  await advance(t, 29_000); assert.equal(w.st.flushCalls, 0, 'cut under 30 s');
  await advance(t, 1_500); assert.equal(w.st.flushCalls, 1, 'not cut at 30 s');
});

test('R2. the hung check answers after the cutoff: nothing of it reaches anyone and no mark stays', async (t) => {
  enable(t); const w = world({ good: true, hungCheck: 'checkSqueezeAlerts', lateOnAnswer: true }); void w.run();
  await advance(t, 181_000); assert.equal(w.st.flushCalls, 1);
  w.late.resolve(); await advance(t, 2_000);
  assert.ok(w.signalQueue.some((e) => e.id === 'LATE'), 'CONTROL: the late check did answer and queue its entry');
  assert.deepEqual(w.st.flushQueue, ['A'], 'the flushed copy holds the late entry');
  assert.deepEqual(w.st.sent, ['A'], 'the late check sent something'); assert.deepEqual(w.st.staged, ['A'], 'the late check left a mark');
});

test('R2b. the flush runs on the queue as it was at the cutoff: a late check that queues during the flush is not picked up', async (t) => {
  enable(t); const w = world({ good: true, hungCheck: 'checkSqueezeAlerts', lateOnAnswer: true, flushDelayMs: 3_000 }); void w.run();
  await advance(t, 180_500); assert.equal(w.st.flushCalls, 1, 'the flush started after the cutoff'); assert.deepEqual(w.st.sent, [], 'the flush is waiting before its first send');
  w.late.resolve(); await advance(t, 1_000); assert.ok(w.signalQueue.some((e) => e.id === 'LATE'), 'CONTROL: the late check queued its entry during the flush');
  await advance(t, 10_000);
  assert.deepEqual(w.st.sent, ['A'], 'the flush sent the late check\'s entry'); assert.deepEqual(w.st.staged, ['A']);
});

test('R3. a send on its way at the cutoff is awaited and its mark kept', async (t) => {
  enable(t); const w = world({ good: true, hungCheck: 'checkDistribution', slowSendMs: 180_500 }); void w.run();
  await advance(t, 180_000); assert.equal(w.st.flushCalls, 0, 'the cutoff waits for the send on its way');
  await advance(t, 2_000);
  assert.ok(w.st.sent.includes('S'), 'the send on its way did not finish'); assert.ok(w.st.staged.includes('S'), 'its mark (set after it) was lost');
  assert.equal(w.st.flushCalls, 1);
});

test('R4. a flush cut at 4 min: delivered = committed, nothing delivered = discarded', async (t) => {
  for (const [mode, queue, committed, discarded, end] of [['hang-after-first', ['A', 'B'], 1, 0, 'committed'], ['hang-first', ['A'], 0, 1, 'discarded']] as const) {
    t.mock.timers.reset(); enable(t); const w = world({ good: true, queue: [...queue], flushMode: mode }); let out: Record<string, unknown> | null = null;
    void w.run().then((v) => { out = v; });
    await advance(t, 239_000); assert.equal(out, null, 'the pass ended before its deadline');
    await advance(t, 2_000);
    assert.ok(out, `${mode}: the pass did not end at 4 min`); const r = out as unknown as { deadlineReached: boolean; deadlineEnd: string };
    assert.equal(r.deadlineReached, true); assert.equal(r.deadlineEnd, end, `${mode}`); assert.deepEqual([w.st.committed, w.st.discarded], [committed, discarded], `${mode}: commits and discards`);
  }
});

test('R5. a normal pass: the same sends and marks, no cutoff, no deadline, every answer kept', async (t) => {
  enable(t); const w = world({ good: true, queue: ['A', 'B'] }); let out: Record<string, unknown> | null = null;
  void w.run().then((v) => { out = v; });
  await advance(t, 10_000);
  assert.ok(out, 'the pass did not end by itself'); const r = out as unknown as { checksCut: boolean; deadlineReached: boolean; deadlineEnd: string | null; results: unknown[]; eligible: number };
  assert.equal(r.checksCut, false); assert.equal(r.deadlineReached, false); assert.equal(r.deadlineEnd, null); assert.equal(r.results.length, 15, 'every check\'s answer'); assert.equal(r.eligible, 2);
  assert.deepEqual(w.st.sent, ['A', 'B']); assert.deepEqual(w.st.staged, ['A', 'B']); assert.deepEqual([w.st.committed, w.st.discarded], [0, 0], 'the normal end commits after the block, not inside it');
});

test('R6. a pass cut at 3 minutes, then the next pass: the cut check\'s alert goes out once to each chat, nothing already sent goes out again', async (t) => {
  enable(t); C._resetAlertCooldownState();
  /* pass 1: check A answers and is sent to both chats and marked; check B never answers and is cut at 3 min */
  C.beginStagedMarks(); const w1 = world({ cool: { hang: true }, hungCheck: 'checkDistribution' }); let out1: unknown = null; void w1.run().then((v) => { out1 = v; });
  await advance(t, 181_000); assert.ok(out1, 'pass 1 did not end'); C.commitStagedMarks();
  assert.deepEqual(w1.st.sent, ['A@c1', 'A@c2'], 'pass 1: A once to each chat, B nothing');
  assert.ok(C.onCooldown('A', 4 * 60 * 60_000), 'pass 1 kept A\'s mark'); assert.equal(C.onCooldown('B', 4 * 60 * 60_000), false, 'pass 1 marked B although it was cut');
  /* pass 2, five minutes later: both checks answer */
  await advance(t, 120_000); C.beginStagedMarks(); const w2 = world({ cool: { hang: false } }); let out2: unknown = null; void w2.run().then((v) => { out2 = v; });
  await advance(t, 10_000); assert.ok(out2, 'pass 2 did not end'); C.commitStagedMarks();
  assert.deepEqual(w2.st.sent, ['B@c1', 'B@c2'], 'pass 2: B once to each chat, A not again');
  C._resetAlertCooldownState();
});
