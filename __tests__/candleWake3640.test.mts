/* QA, #3640 (row 216: the Arena's call, the EMA marks and the market structure read again after a sleep). Pure cells for the shared wake rule (lib/candleWake.ts) and the signal sound (lib/useArenaSounds.ts); nothing is rendered, nothing is sent.
 *   W1 timerOverdue: no due time = false; 15 s late = false; 16 s late = true
 *   W2 newerCandleClosed: 15m and 4h, false until the open + 2 periods + CLOSE_SKEW_MS, true after; no read = false
 *   W3 wakeWhenOverdue: calls back on resume, online and the 30 s tick ONLY when overdue; a tab switch that is not overdue calls nothing; hidden = nothing; the cleanup removes all three; without a page it is a no-op
 *   K1 the sound: a new signal on an ordinary candle rings (control)       K2 a signal that fired during a sleep (a reading after a gap of more than 1.5 candles) does not ring, and the next ordinary signal rings
 *   K3 a loading state is not a reading                                      K4 4h, then 15m: the reading clock starts over on the change, so the next new 15m signal rings
 * The sound cells run the REAL effect text of useArenaSounds with a fake clock and a recording ping; each is proven by a planted fault (qa plant batch). */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { timerOverdue, newerCandleClosed, wakeWhenOverdue, WAKE_CHECK_MS, WAKE_GRACE_MS } from '../lib/candleWake.ts';
import { CLOSE_SKEW_MS, TF_MS } from '../lib/candles.ts';
import { pingForSignalChange, signalIdentity, signalTsOf } from '../lib/arenaSoundTriggers.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('W1. timerOverdue: no due time is false, 15 s late is false, 16 s late is true', () => {
  const due = 1_900_000_000_000;
  assert.equal(timerOverdue(null, due + 1e9), false); assert.equal(timerOverdue(undefined, due + 1e9), false); assert.equal(timerOverdue(NaN, due + 1e9), false);
  assert.equal(timerOverdue(due, due), false, 'on time'); assert.equal(timerOverdue(due, due + WAKE_GRACE_MS), false, 'exactly 15 s late is a busy page, not a sleep');
  assert.equal(timerOverdue(due, due + WAKE_GRACE_MS + 1_000), true, '16 s late'); assert.equal(WAKE_GRACE_MS, 15_000, 'CONTROL: the grace is 15 s as the PR says');
});

test('W2. newerCandleClosed: false until open + 2 periods + CLOSE_SKEW_MS, true after; no read is false', () => {
  for (const tf of ['15m', '4h'] as const) {
    const ms = TF_MS[tf]; const T = Math.floor(1_900_000_000_000 / ms) * ms;   // the newest closed candle of the last read opened at T
    assert.equal(newerCandleClosed(T, ms, T + 2 * ms + CLOSE_SKEW_MS - 1), false, `${tf}: one millisecond before the next candle's closed copy is served`);
    assert.equal(newerCandleClosed(T, ms, T + 2 * ms + CLOSE_SKEW_MS), true, `${tf}: the moment its closed copy is served`);
    assert.equal(newerCandleClosed(T, ms, T + ms), false, `${tf}: the candle after T is still running`);
    assert.equal(newerCandleClosed(T, ms, T + 5 * ms), true, `${tf}: after a sleep of three candles`);
  }
  assert.equal(newerCandleClosed(null, TF_MS['15m'], 1e15), false, 'no read yet'); assert.equal(newerCandleClosed(undefined, TF_MS['15m'], 1e15), false); assert.equal(newerCandleClosed(1, 0, 1e15), false, 'no period');
});

test('W3. wakeWhenOverdue calls back only when overdue, on resume / online / the 30 s tick, and removes all three', (t: TestContext) => {
  const g = globalThis as unknown as Record<string, unknown>; const saved = { window: g.window, document: g.document };
  try {
    delete g.window; delete g.document;
    const noop = wakeWhenOverdue(() => 0, () => assert.fail('a call without a page')); assert.equal(typeof noop, 'function'); noop();   // without a page it is a no-op
    const handlers: Record<string, Array<(e?: unknown) => void>> = {}; const add = (type: string, fn: (e?: unknown) => void) => { (handlers[type] ??= []).push(fn); }; const rem = (type: string, fn: (e?: unknown) => void) => { handlers[type] = (handlers[type] ?? []).filter((x) => x !== fn); };
    let visibility = 'visible';
    g.window = { addEventListener: add, removeEventListener: rem }; g.document = { addEventListener: add, removeEventListener: rem, get visibilityState() { return visibility; } };
    t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_900_000_000_000 });
    let due: number | null = Date.now() + 60_000; let calls = 0;
    const off = wakeWhenOverdue(() => due, () => { calls += 1; });
    const fire = (type: string, e?: unknown) => (handlers[type] ?? []).slice().forEach((fn) => fn(e));
    // a short tab switch: nothing is overdue
    fire('visibilitychange'); fire('online'); t.mock.timers.tick(WAKE_CHECK_MS); assert.equal(calls, 0, 'a tab switch (or the 30 s tick) before the due time calls nothing');
    // 10 s late: still inside the grace
    due = Date.now() - 10_000; fire('visibilitychange'); fire('online'); assert.equal(calls, 0, '10 s late is not a sleep (a busy page): resume and online find it inside the grace');
    t.mock.timers.tick(WAKE_CHECK_MS); assert.ok(calls >= 1, 'CONTROL: the 30 s tick wakes it once it is overdue (a laptop that slept with the tab in front fires no event)');
    // events when overdue
    due = Date.now() - 20_000; const before = calls;
    fire('visibilitychange'); assert.equal(calls, before + 1, 'resume (visible) when overdue'); fire('online'); assert.equal(calls, before + 2, 'online when overdue');
    visibility = 'hidden'; fire('visibilitychange'); assert.equal(calls, before + 2, 'hidden is not a resume');
    visibility = 'visible'; fire('pageshow', { persisted: false }); assert.equal(calls, before + 2, 'pageshow that is not from the back-forward cache does nothing'); fire('pageshow', { persisted: true }); assert.equal(calls, before + 3, 'pageshow from the cache');
    // cleanup
    off(); const after = calls; fire('visibilitychange'); fire('online'); fire('resume'); fire('pageshow', { persisted: true }); t.mock.timers.tick(WAKE_CHECK_MS * 3);
    assert.equal(calls, after, 'after the cleanup nothing wakes it'); assert.deepEqual(Object.values(handlers).map((a) => a.length), Object.values(handlers).map(() => 0), 'every listener was removed');
  } finally { t.mock.timers.reset(); g.window = saved.window; g.document = saved.document; if (saved.window === undefined) delete g.window; if (saved.document === undefined) delete g.document; }
});

/* ───────────── the sound ───────────── */
function soundHarness(t: TestContext, tf: string, start: number) {
  const src = read('lib/useArenaSounds.ts');
  const a = src.indexOf('useEffect(() => {\n    const key = `${coin}|${tf}|${strategyId'); const end = src.indexOf('}, [coin, tf, strategyId, id, loading, enabled, signal]);');
  assert.ok(a > 0 && end > a, 'CONTROL: the signal effect was not found');
  const body = strip(`function effect(): unknown { ${src.slice(a + 'useEffect(() => {'.length, end)} }`);
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const pings: string[] = []; const baseRef = { current: { key: '', id: undefined as string | null | undefined, newest: null as number | null } }; const lastReadingAtRef = { current: null as number | null };
  const intervalToMs = (x: string) => TF_MS[x as keyof typeof TF_MS] ?? null;
  const ctx = { coin: 'btc', tf, strategyId: 'ema_cross' as string | null, enabled: true };
  const step = (over: Partial<typeof ctx> & { signal?: { loading?: boolean; signalTimestamp?: number | null; signalDir?: 'long' | 'short' | null } | null }) => {
    Object.assign(ctx, over, {}); const signal = over.signal === undefined ? null : over.signal; const id = signalIdentity(signal); const loading = !!signal?.loading;
    const scope = { coin: ctx.coin, tf: ctx.tf, strategyId: ctx.strategyId, enabled: ctx.enabled, signal, id, loading, baseRef, lastReadingAtRef, intervalToMs, pingForSignalChange, signalTsOf, ctxRef: { current: { prefs: { on: { signal: true }, sound: 's', volume: 1 } } }, playPing: (k: string) => { pings.push(k); return true; }, Date };
    new Function('scope', `with (scope) { ${body}; return effect(); }`)(new Proxy(scope, { has: (tg, k) => k in tg || (typeof k === 'string' && !(k in globalThis)), get: (tg, k) => (typeof k === 'symbol' ? undefined : k in tg ? (tg as Record<string, unknown>)[k as string] : () => { throw new Error(`unexpected dependency ${String(k)}`); }) }));
  };
  return { step, pings, ctx, now: () => Date.now(), advance: (ms: number) => t.mock.timers.tick(ms) };
}
const sig = (ts: number, dir: 'long' | 'short' = 'long') => ({ signalTimestamp: ts, signalDir: dir });

test('K1. a new signal on an ordinary candle rings (control)', (t) => {
  const h = soundHarness(t, '15m', 1_900_000_000_000); const T = TF_MS['15m'];
  h.step({ signal: sig(1_900_000_000_000 - 4 * T) });      // first reading: the baseline, no ping
  assert.deepEqual(h.pings, [], 'the first reading is a baseline');
  h.advance(T); h.step({ signal: sig(1_900_000_000_000 - 4 * T) }); assert.deepEqual(h.pings, [], 'the same signal read again never rings');
  h.advance(T); h.step({ signal: sig(1_900_000_000_000 + T, 'short') }); assert.deepEqual(h.pings, ['sell'], 'a later signal one candle on rings');
});

test('K2. a signal that fired during a sleep does not ring; the next ordinary one does', (t) => {
  const h = soundHarness(t, '15m', 1_900_000_000_000); const T = TF_MS['15m']; const t0 = 1_900_000_000_000;
  h.step({ signal: sig(t0 - 10 * T) });
  h.advance(3 * T);   // the device sleeps for three candles; a signal fired on one of them
  h.step({ signal: sig(t0 + T, 'long') }); assert.deepEqual(h.pings, [], 'the first reading after a gap of more than 1.5 candles is the new baseline, no ping');
  h.advance(T); h.step({ signal: sig(t0 + 4 * T, 'short') }); assert.deepEqual(h.pings, ['sell'], 'the next ordinary new signal rings again');
});

test('K3. a loading state is not a reading: it neither rings nor restarts the gap', (t) => {
  const h = soundHarness(t, '15m', 1_900_000_000_000); const T = TF_MS['15m']; const t0 = 1_900_000_000_000;
  h.step({ signal: sig(t0 - 10 * T) });
  h.advance(3 * T); h.step({ signal: { loading: true } }); assert.deepEqual(h.pings, [], 'the loading state after a wake rings nothing');
  h.advance(10_000); h.step({ signal: sig(t0 + T) }); assert.deepEqual(h.pings, [], 'the reading that follows the loading state is still after the gap: baseline, no ping (loading did not restart the clock)');
});

test('K4. 4h, then 15m about 35 minutes later: the reading clock starts over, so the next new 15m signal rings', (t) => {
  const h = soundHarness(t, '4h', 1_900_000_000_000); const t0 = 1_900_000_000_000;
  h.step({ signal: sig(t0 - 40 * TF_MS['4h']) });
  h.advance(1_000); h.step({ signal: sig(t0 - 40 * TF_MS['4h']) });   // an ordinary 4h reading: the reading clock is set             // the 4h reading
  h.advance(35 * 60_000); h.step({ tf: '15m', signal: { loading: true } });   // the switch: loading
  h.advance(5_000); h.step({ signal: sig(t0 - 3 * TF_MS['15m']) });            // the first finished 15m reading (baseline)
  assert.deepEqual(h.pings, [], 'the switch and its first reading never ring');
  h.advance(TF_MS['15m']); h.step({ signal: sig(t0 + 20 * TF_MS['15m'], 'long') });
  assert.deepEqual(h.pings, ['buy'], 'the next 15m close brings a new Buy: it rings (the clock started over on the change; measured from the 4h reading it would be 50 minutes, more than 1.5 candles, and silent)');
});

test('K4b. the same switch when the new chart\'s reading is already there (a cached read, no loading state): the clock starts over on the change', (t) => {
  const h = soundHarness(t, '4h', 1_900_000_000_000); const t0 = 1_900_000_000_000;
  h.step({ signal: sig(t0 - 40 * TF_MS['4h']) });
  h.advance(1_000); h.step({ signal: sig(t0 - 40 * TF_MS['4h']) });   // an ordinary 4h reading: the reading clock is set
  h.advance(35 * 60_000); h.step({ tf: '15m', signal: sig(t0 - 3 * TF_MS['15m']) });   // the switch with a finished reading at once: the baseline
  assert.deepEqual(h.pings, [], 'the switch never rings');
  h.advance(TF_MS['15m']); h.step({ signal: sig(t0 + 20 * TF_MS['15m'], 'long') });
  assert.deepEqual(h.pings, ['buy'], 'the next 15m close brings a new Buy: it rings (measured from the 4h reading it would be 50 minutes and silent)');
});

/* ───────────── the readers ───────────── */
const src = (rel: string) => read(rel);
const strat = src('lib/useStrategySignal.ts'), ema = src('lib/useEMAStrategy.ts'), ms = src('components/MarketStructure.tsx');
const must = (s: string, re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m!; };
const ev = (expr: string, v: Record<string, unknown>) => new Function(...Object.keys(v), `return (${expr});`)(...Object.values(v));

test('F1. a failed read after the wake gives the old call back with its age (the strategy call box)', () => {
  const first = must(strat, /if \(!cancelled\) setState\(prev => (\(!prev\.result \? [\s\S]+?\))\);\n\s*failed = true;/, 'strategy failure reducer')[1];
  const second = must(strat, /failed = true;\n\s*if \(!cancelled\) setState\(prev => (\(prev\.outdated \? \{ \.\.\.prev, outdated: false \} : prev\))\);/, 'the outdated clear after a failure')[1];
  const reduce = (prev: Record<string, unknown>) => ev(`((prev) => ${second})`, {})(ev(`((prev) => ${first})`, { lastOkAt: 1000, fails: 1 })(prev) as Record<string, unknown>) as Record<string, unknown>;
  const outdated = { result: { call: 'BUY' }, loading: false, error: false, outdated: true };   // what a wake leaves while the new read runs (the hook answers loading)
  const after = reduce(outdated);
  assert.deepEqual(after.result, { call: 'BUY' }, 'the old call comes back'); assert.equal(after.outdated, false, 'and it is no longer marked outdated'); assert.equal(after.staleSince, 1000, 'with the time it was last confirmed (its age)'); assert.equal(after.error, false, 'a kept call is not an error');
  assert.equal('outdated' in reduce({ result: null, loading: true, error: false }) && (reduce({ result: null, loading: true, error: false }) as { outdated?: boolean }).outdated, false, 'CONTROL: with no call there is nothing to give back');
});

test('C1. the closed-candle cutoff of a read is the moment the request STARTED, not the moment a late answer arrives', async () => {
  const { dropForming } = await import('../lib/candles.ts'); const tf = TF_MS['1h']; const boundary = Math.floor(1_900_000_000_000 / tf) * tf;
  const bars = [{ time: boundary - 2 * tf }, { time: boundary - tf }, { time: boundary }];   // the last one began at the boundary
  const requestedAt = boundary + 10 * 60_000;                   // the request left 10 minutes into the candle at `boundary`: it was still forming
  const answeredAt = boundary + 3 * tf;                          // the device slept; the answer is read three candles later
  assert.equal(dropForming(bars, tf, requestedAt - CLOSE_SKEW_MS).length, 2, 'cut at the request: the candle that was forming at the request is not counted');
  assert.equal(dropForming(bars, tf, answeredAt - CLOSE_SKEW_MS).length, 3, 'CONTROL: cut at the (late) answer it would be counted as closed with unfinished numbers');
});
test('C2. each of the three readers takes that moment BEFORE its request and cuts at it', () => {
  const i = (s: string, needle: string) => { const k = s.indexOf(needle); assert.ok(k >= 0, `CONTROL: ${needle} not found`); return k; };
  assert.ok(i(strat, 'const requestedAt = Date.now();') < i(strat, 'await Promise.all(['), 'useStrategySignal: the moment is taken before the reads');
  must(strat, /const cutoff = requestedAt - CLOSE_SKEW_MS;/, 'strategy cutoff from the request'); assert.equal(/dropForming\([^)]*Date\.now\(\)/.test(strat), false, 'useStrategySignal: no cutoff taken from now');
  assert.ok(i(ema, 'const requestedAt = Date.now();') < i(ema, 'dropForming(rawRibbon'), 'useEMAStrategy: the moment is taken before the answer is cut');
  must(ema, /dropForming\(rawRibbon, intervalMs, requestedAt - CLOSE_SKEW_MS\)/, 'EMA ribbon cut'); must(ema, /dropForming\(raw1d, TF_MS\['1d'\], requestedAt - CLOSE_SKEW_MS\)/, 'EMA daily cut');
  assert.ok(i(ms, 'const requestedAt = Date.now();') < i(ms, 'dropFormingBy(candles'), 'MarketStructure: the moment is taken before the answer is cut'); must(ms, /dropFormingBy\(candles, k => k\.t, 4 \* 3_600_000, requestedAt - CLOSE_SKEW_MS\)/, 'structure cut');
});
