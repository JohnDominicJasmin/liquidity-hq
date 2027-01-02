import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* #2678 (#1185 audit A10 + A15, owner's feature-freeze order: where real data can be missing show the LAST GOOD value with its AGE, not a failure line). Written rule (PR body):
 *   - useStrategySignal (the Strategy call box): a failed refresh keeps the previous call and marks it `staleSince` = when it was last confirmed; `error` (the "Read unavailable" box) only when there never was a call; the next try is 45 s later (not at the next candle close: 15 min on 15m, 4 h on 4h, 24 h on 1D); a good refresh clears the mark
 *   - useEMAStrategy (the EMA card + the Confluence score's EMA factor): a failed refresh keeps the previous signal with `staleSince`; the red "Signal unavailable right now" only when there never was a signal; a coin/timeframe change or a good refresh clears it
 *   - both cards print the age in the existing freshness labels: under a minute "just now", under an hour "N min ago", else "N h ago"; a clock skew (negative age) reads 0
 * The REAL reducers, the retry-delay expression and the age expression are cut out of the sources and run on tables.
 *   T1 strategy hook reducer   T2 EMA hook reducer   T3 retry delay   T4 only a failure sets the mark, success and resets clear it   T5 the age text in both cards (identical, thresholds)   T6 the render gates */
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (s: string, re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m![1]; };
const ev = (expr: string, v: Record<string, unknown>) => new Function(...Object.keys(v), `return (${expr});`)(...Object.values(v));
const strat = src('lib/useStrategySignal.ts'), ema = src('lib/useEMAStrategy.ts'), emaCard = src('components/EMASignal.tsx'), callBox = src('components/StrategyCallBox.tsx');

test('T1. strategy hook: a failure keeps the previous call with its age; with no call the FIRST failed read keeps the loading skeleton and the error state shows from the SECOND in a row; an already-stale call keeps its ORIGINAL time', () => {
  /* RE-PINNED 2026-11-20 for #2732 (PM option A, "retries first, the word only after them"): this pin said that with no call a failure IS the error state. That expectation is older than the change: the reducer now reads the hook's `fails` counter, and a failure with no call is the error state only when fails >= 2 (the second failed read in a row, 45 s after the first); at fails === 1 it is the LOADING skeleton. The kept-call rows are unchanged and are asserted at BOTH counts (a good call is kept whatever the counter says). */
  const body = must(strat, /if \(!cancelled\) setState\(prev => (\(!prev\.result \? [\s\S]+?\))\);\n\s*failed = true;/, 'strategy failure reducer');
  const reduce = (prev: Record<string, unknown>, lastOkAt: number, fails: number) => ev(`((prev) => ${body})`, { lastOkAt, fails })(prev) as Record<string, unknown>;
  const call = { result: { call: 'BUY' }, loading: false, error: false };
  for (const fails of [1, 2, 5]) assert.deepEqual(reduce(call, 1000, fails), { result: { call: 'BUY' }, loading: false, error: false, staleSince: 1000 }, `fails=${fails}: the previous call must stay, marked with when it was last confirmed`);
  for (const fails of [1, 2, 5]) assert.deepEqual(reduce({ ...call, staleSince: 500 }, 1000, fails), { result: { call: 'BUY' }, loading: false, error: false, staleSince: 500 }, `fails=${fails}: a second failure must keep the ORIGINAL confirmation time`);
  assert.deepEqual(reduce({ result: null, loading: false, error: false }, 1000, 2), { result: null, loading: false, error: true }, 'never a call, second failed read in a row: the error state');
  assert.deepEqual(reduce({ result: null, loading: false, error: false }, 1000, 1), { result: null, loading: true, error: false }, 'never a call, FIRST failed read: the loading skeleton, not the error state');
  assert.deepEqual(reduce({ result: null, loading: true, error: false }, 1000, 2), { result: null, loading: false, error: true }, 'still loading the first call, second failed read in a row: the error state');
  assert.deepEqual(reduce({ result: null, loading: true, error: false }, 1000, 1), { result: null, loading: true, error: false }, 'still loading the first call, FIRST failed read: stays the loading skeleton');
  for (const fails of [1, 2]) assert.equal('staleSince' in reduce({ result: null, loading: false, error: false }, 1000, fails), false, `fails=${fails}: neither the error state nor the skeleton carries an age`);
  for (const fails of [1, 2, 5]) assert.equal(reduce({ ...call, error: true }, 7, fails).error, false, `fails=${fails}: a kept call is not an error`);
});
test('T2. EMA hook: a failure keeps a good signal with its age; a loading, errored or LOADING-verdict signal becomes the unavailable state', () => {
  const body = must(ema, /setSig\(prev => (\(!prev\.loading && !prev\.error && prev\.verdict !== 'LOADING' \? [\s\S]+?\}\))\);/, 'EMA failure reducer');
  const LOADING = { verdict: 'LOADING', loading: true, error: null }; const reduce = (prev: Record<string, unknown>) => ev(`((prev) => ${body})`, { STRATEGY_LOADING: LOADING, err: new Error('boom'), lastGoodAtRef: { current: 4242 } })(prev) as Record<string, unknown>;
  const good = { verdict: 'BULLISH', loading: false, error: null, levels: [1, 2] };
  assert.deepEqual(reduce(good), { ...good, staleSince: 4242 }, 'a good signal must stay, marked with the last confirmation'); assert.equal(reduce(good).error, null, 'a kept signal is not an error');
  assert.deepEqual(reduce({ ...good, staleSince: 100 }), { ...good, staleSince: 100 }, 'a repeated failure keeps the ORIGINAL time');
  for (const prev of [LOADING, { ...good, loading: true }, { ...good, error: 'X' }, { ...good, verdict: 'LOADING' }]) { const r = reduce(prev); assert.equal(r.loading, false); assert.match(String(r.error), /boom/, `${JSON.stringify(prev)}: must be the unavailable state`); assert.equal('staleSince' in r, false); }
  /* RE-ANCHORED 2026-12-25 (#3580 E3b): the last-confirmed time is set ONLY on the load success path, just before the candles are kept; it no longer follows every signal change (a funding tick re-derives the signal and must not move it). */
  assert.match(ema, /lastGoodAtRef\.current = Date\.now\(\);\s*candlesRef\.current = \{ coin, tf, cRibbon, c1d \};/, 'the last-confirmed time is set on the load success path, right before the candles are kept');
  assert.equal((ema.match(/lastGoodAtRef\.current = Date\.now\(\)/g) ?? []).length, 1, 'exactly one place sets the last-confirmed time');
  assert.doesNotMatch(ema, /useEffect\(\(\) => \{[^}]*lastGoodAtRef\.current = Date\.now\(\)[^}]*\}, \[sig\]\)/, 'no effect follows every signal change to move the last-confirmed time (it would read "just now" forever after a funding tick)');
});
test('T3. the retry: 45 s after a failure; after a success the wait runs to the close PLUS the settle time and one second (CLOSE_SKEW_MS + 1 s, floored at 5 s)', () => {
  /* RE-PINNED for E1 (Arena numbers) and #3580 (Dev's rule: close + CLOSE_SKEW_MS + 1 s): this pinned "+ 2_000". The rule is the PM statement "at a candle close the verdict never uses the unfinished candle": the klines route hands out the just-closed candle CLOSE_SKEW_MS after the boundary
     (its cache key rolls then, lib/candles.ts closedCandleKey), so a read earlier than that is served the previous window's body, forming bar included. The wait after a success is therefore CLOSE_SKEW_MS plus one second past the close (the second is the margin for a timer that fires early). The behaviour itself is run in __tests__/arenaNumbersE1AtClose.test.mts. */
  /* RE-ANCHORED for #3640 (row 216): the delay is now `const wait = ...;` and the timer is armed with it, the due time recorded next to it for the wake-up */
  /* RE-ANCHORED for #3820 (2 Jan 2027): the wait after a success is now `untilClose`, and a read that answered but should come again soon (readSoon) takes min(45 s, untilClose) on a short timeframe and 45 s on 1W / 1M; a failed read keeps 45 s */
  const untilExpr = must(strat, /const untilClose = (Math\.max\(5_000, msUntilNextClose\(tfMs, Date\.now\(\)\) \+ CLOSE_SKEW_MS \+ 1_000\));\n\s*const wait = failed \? waitAfterFailedRead\(firstFail, fails, called, 45_000\) : readSoon \? \(longTf \? 45_000 : Math\.min\(45_000, untilClose\)\) : late \? LATE_REPEAT_MS : longTf \? 3_600_000 : untilClose;\n\s*dueAt = Date\.now\(\) \+ wait;\n\s*timer = setTimeout\(run, wait\);/, 'strategy retry delay (untilClose, wait), its due time and its timer');
  const waitExpr = 'failed ? waitAfterFailedRead(firstFail, fails, called, 45_000) : readSoon ? (longTf ? 45_000 : Math.min(45_000, untilClose)) : late ? LATE_REPEAT_MS : longTf ? 3_600_000 : untilClose';
  assert.ok(strat.includes('const wait = ' + waitExpr + ';'), 'CONTROL: the wait expression is the one run below');
  /* REHEARSAL ONLY, never merged: the first failed read with no call on screen comes sooner (lib/firstFailRetry.ts); here the helper is a stand-in that returns the usual wait, so every case below is the usual one */
  const expr = `(() => { const waitAfterFailedRead = (s, n, c, u) => u; const firstFail = null, fails = 2, called = false; const untilClose = ${untilExpr}; return (${waitExpr}); })()`;
  for (const [failed, until] of [[true, 900_000], [true, 86_400_000], [true, 0], [false, 900_000], [false, 14_400_000], [false, 1_000], [false, 0]] as const) { const got = ev(expr, { readSoon: false, failed, late: false, longTf: false, LATE_REPEAT_MS: 5_000, tfMs: 1, msUntilNextClose: () => until, Date, CLOSE_SKEW_MS: 3_000 }) as number; const want = failed ? 45_000 : Math.max(5_000, until + 3_000 + 1_000); assert.equal(got, want, `failed=${failed} until=${until}`); }
  assert.equal(ev(expr, { readSoon: false, failed: true, late: false, longTf: false, LATE_REPEAT_MS: 5_000, tfMs: 1, msUntilNextClose: () => 86_400_000, Date, CLOSE_SKEW_MS: 3_000 }), 45_000, 'a failed 1D read must not wait a day');
  assert.equal(ev(expr, { readSoon: false, failed: false, late: true, longTf: false, LATE_REPEAT_MS: 5_000, tfMs: 1, msUntilNextClose: () => 14_400_000, Date, CLOSE_SKEW_MS: 3_000 }), 5_000, 'a late venue (the answer ended before the candle that just closed) is read again after LATE_REPEAT_MS, not at the next close');
  /* 1 Jan 2027 (#3796): 1W and 1M are read again every hour, a failed read still after 45 s, a late answer after LATE_REPEAT_MS */
  const long = (failed: boolean, late: boolean) => ev(expr, { readSoon: false, failed, late, longTf: true, LATE_REPEAT_MS: 5_000, tfMs: 7 * 86_400_000, msUntilNextClose: () => 6 * 86_400_000, Date, CLOSE_SKEW_MS: 3_000 });
  assert.equal(long(false, false), 3_600_000, 'a 1W / 1M read is repeated hourly, not at the next close days away'); assert.equal(long(true, false), 45_000, 'a failed 1W / 1M read is tried again after 45 s'); assert.equal(long(false, true), 5_000);
  /* #3820 (2 Jan 2027): a read that answered but should come again soon (readSoon: a refused input, stand-in candles) waits min(45 s, the next close) on a short timeframe, so on 1m it can never pass the next close, and 45 s on 1W / 1M; a FAILED read still 45 s whatever readSoon says */
  const soon = (over: Record<string, unknown>) => ev(expr, { readSoon: true, failed: false, late: false, longTf: false, LATE_REPEAT_MS: 5_000, tfMs: 60_000, msUntilNextClose: () => 30_000, Date, CLOSE_SKEW_MS: 3_000, ...over }) as number;
  assert.equal(soon({}), 34_000, '1m, 30 s to the close: the wait is the close plus the settle time and a second (34 s), not a flat 45 s that would pass it'); assert.equal(soon({ msUntilNextClose: () => 900_000 }), 45_000, 'a far close: 45 s'); assert.equal(soon({ msUntilNextClose: () => 1_000 }), 5_000, 'the 5 s floor of untilClose holds');
  assert.equal(soon({ longTf: true, tfMs: 7 * 86_400_000, msUntilNextClose: () => 6 * 86_400_000 }), 45_000, '1W / 1M: 45 s'); assert.equal(soon({ failed: true, msUntilNextClose: () => 30_000 }), 45_000, 'a failed read keeps 45 s even when readSoon is set'); assert.equal(soon({ readSoon: false }), 34_000, 'CONTROL: without readSoon the wait is the plain close wait');
});
test('T4. only a failure sets the mark: successes, "too few candles", coin/timeframe changes build fresh objects without it', () => {
  for (const m of strat.matchAll(/setState\(\{ result: [^;]*?\}\);/g)) assert.equal(/staleSince/.test(m[0]), false, `a success/other state carries the mark: ${m[0].slice(0, 90)}`);
  /* RE-ANCHORED for #3659: the success state now carries the past marks still on the chart (`carried`) until the new read has worked them out again, so the result is `carried.length ? { ...first, overlay: { ...first.overlay, history: carried } } : first`; it still carries no mark (the loop above covers it). */
  assert.match(strat, /setState\(\{ result: carried\.length \? \{ \.\.\.first, overlay: \{ \.\.\.first\.overlay, history: carried \} \} : first, loading: false, error: false,/); assert.match(strat, /setState\(\{ result: null, loading: true, error: false \}\);/);
  /* RE-ANCHORED for #3580 E3 ("the EMA stale mark is cleared only by a successful load"): a recompute from the cached candles (funding or open-interest tick) now KEEPS the mark while the candles are still stale, so the success state may carry it, but only from staleSinceRef. A good load clears the ref before it computes; a new coin or timeframe clears it too. Run as behaviour in arenaNumbersE3StaleMark.test.mts. */
  assert.match(ema, /setSig\(\{\n\s*\.\.\.\(staleSinceRef\.current != null \? \{ staleSince: staleSinceRef\.current \} : \{\}\),\n\s*verdict, phase,/, 'the EMA compute must carry the mark only from staleSinceRef');
  assert.match(ema, /candlesRef\.current = \{ coin, tf, cRibbon, c1d \};\n\s*staleSinceRef\.current = null;\n\s*parkedSigRef\.current = null;[^\n]*\n\s*computeRef\.current\(\);/, 'a successful load must clear the mark before it computes');
  assert.match(ema, /staleSinceRef\.current = null;[^\n]*new coin or timeframe/, 'a new coin or timeframe must clear the mark');
  assert.match(ema, /setSig\(STRATEGY_LOADING\);/, 'a coin/timeframe change resets to LOADING (which has no mark)'); assert.equal(/staleSince/.test(ema.slice(ema.indexOf('STRATEGY_LOADING', ema.indexOf('const STRATEGY_LOADING')), ema.indexOf('STRATEGY_LOADING', ema.indexOf('const STRATEGY_LOADING')) + 400)), false);
});
test('T5. the age text is identical in both cards: just now under 60 s, N min ago under an hour, else N h ago; a negative age reads 0', () => {
  const grab = (s: string) => must(s, /const (?:freshness|age) = (secs < 60 \? t\('ARENA_FRESHNESS_JUST_NOW'\) : secs < 3600 \? t\('ARENA_FRESHNESS_MINUTES_AGO', \{ n: Math\.floor\(secs \/ 60\) \}\) : t\('ARENA_FRESHNESS_HOURS_AGO', \{ n: Math\.floor\(secs \/ 3600\) \}\));/, 'age expression');
  const a = grab(emaCard), b = grab(callBox); assert.equal(a, b, 'the two cards compute the age differently');
  const t = (k: string, v?: { n: number }) => (v ? `${k}:${v.n}` : k);
  for (const [secs, want] of [[0, 'ARENA_FRESHNESS_JUST_NOW'], [59, 'ARENA_FRESHNESS_JUST_NOW'], [60, 'ARENA_FRESHNESS_MINUTES_AGO:1'], [125, 'ARENA_FRESHNESS_MINUTES_AGO:2'], [3599, 'ARENA_FRESHNESS_MINUTES_AGO:59'], [3600, 'ARENA_FRESHNESS_HOURS_AGO:1'], [7300, 'ARENA_FRESHNESS_HOURS_AGO:2'], [90_000, 'ARENA_FRESHNESS_HOURS_AGO:25']] as const) assert.equal(ev(a, { secs, t }), want, `${secs} s`);
  for (const s of [emaCard, callBox]) assert.match(s, /const secs = Math\.max\(0, Math\.floor\(\(Date\.now\(\) - (?:signal|state)\.staleSince\) \/ 1000\)\);/, 'the age must be clamped at 0 (clock skew)');
  const defaults = JSON.parse(src('lib/labelDefaults.en.json')) as Record<string, string>; for (const k of ['ARENA_FRESHNESS_JUST_NOW', 'ARENA_FRESHNESS_MINUTES_AGO', 'ARENA_FRESHNESS_HOURS_AGO', 'ARENA_UPDATED_FRESHNESS']) assert.ok(defaults[k], `${k} has no default`); assert.match(defaults.ARENA_UPDATED_FRESHNESS, /\{freshness\}/);
});
test('T6. the render gates: the EMA card shows the age only for a kept (non-error) signal; the call box shows it whenever a kept call is marked', () => {
  assert.match(emaCard, /\{signal\.staleSince != null && !signal\.error && \(\(\) => \{/); assert.match(callBox, /\{state\.staleSince != null && \(\(\) => \{/);
  assert.match(emaCard, /data-testid="ema-signal-stale"/); assert.match(callBox, /data-testid="strategy-call-stale"/);
});
