/* QA: branch tmp/call-ends-at-break (PM 2026-12-24, on #3545): a VWAP reclaim CALL ENDS when a later CLOSED candle breaks its own level. The level is the VWAP on the signal candle (params.inv): a BUY ends on a later close BELOW it, a SELL on a later close ABOVE it; the
 * strategy then answers WAIT with the VWAP line still drawn. The real strategy, the real closedCandles and the real fire-log route run; every candle in the test is hand-built and the expected levels come from a hand-rolled running VWAP, never from the strategy.
 *   D1  the control: a candle that holds leaves the BUY (and the SELL) standing, with its marker, its invalidation level (= the signal candle's VWAP, to the bit) and the full line
 *   D2  a BUY ends on a close below its level, a SELL on a close above it: WAIT, the VWAP line still drawn (one line, a point per candle), no marker, no level, no zone
 *   D3  a WICK through the level without a close does not end it (both sides)
 *   D4  a close EXACTLY on the level does not end it; one tick past it does (both sides)
 *   D5  THE LEVEL IS THE SIGNAL CANDLE'S VWAP, NOT TODAY'S: a close above the call's level but below the VWAP of the day so far (a long wick pulls it up) does not end a BUY; the mirror for a SELL
 *   D6  THE FORMING CANDLE NEVER ENDS A CALL: through the real closedCandles, one millisecond before the breaking candle closes the BUY stands, at the instant it closes it ends
 *   L1  THE TRACK RECORD (the real /api/strategies/track over stand-ins): a call is logged ONCE, at the close of its own candle and at that candle's close price (BUY and SELL); the pass that comes after the break (the replay still looks at the signal candle) logs nothing more and nothing changes;
 *       a first pass that runs only after the break logs the same row; a forming candle that has already broken the level at the time of the pass changes nothing
 * WHAT THIS CANNOT PROVE: how the ended call LOOKS on the chart (the owner's picture), the real exchanges, the real database. A call on the FIFTH candle of the day is first shown one candle late (the six-candle rule), so if that very candle breaks it, it is never shown and never logged: not pinned here, said in the PR comment. */
import test, { after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.CRON_SECRET = 'cron_stand_in_secret';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
const TF = 900_000, DAY = 86_400_000, DAY0 = Date.UTC(2026, 11, 24, 0, 0, 0);
/** a candle that opens where it closes: its typical price is its close, so the running VWAP of such candles is easy to follow by hand */
const bar = (time: number, close: number, o: { hi?: number; lo?: number; open?: number; vol?: number } = {}): Bar => {
  const open = o.open ?? close;
  return { time, open, high: o.hi ?? Math.max(open, close) + 0.5, low: o.lo ?? Math.min(open, close) - 0.5, close, volume: o.vol ?? 100 };
};
/** the running VWAP exactly as the strategy defines it: the same arithmetic in the same order */
const hand = (cs: Bar[]): number[] => { let pv = 0, vol = 0; return cs.map((c) => { const v = c.volume > 0 ? c.volume : 0; pv += ((c.high + c.low + c.close) / 3) * v; vol += v; return vol > 0 ? pv / vol : NaN; }); };
/* the day before: 40 quiet candles, so the window holds more than the strategy's minimum and the day starts inside it */
const prev: Bar[] = Array.from({ length: 40 }, (_, i) => bar(DAY0 - (40 - i) * TF, 100 + (i % 2) * 0.2));
const BUY_DAY = [110, 108, 106, 104, 103, 102, 125];   /* six closes under the running VWAP (the first one equal), then a candle that closes over it: a BUY on candle 6 */
const SELL_DAY = [110, 112, 114, 116, 117, 118, 95];   /* the mirror: a SELL on candle 6 */
const dayBars = (closes: number[]) => closes.map((c, i) => bar(DAY0 + i * TF, c));
const ctx = { coin: 'btc', tf: '15m', tfMs: TF, historyComplete: true } as never;

const { detectVwapReclaim } = await import('../lib/strategies/vwapReclaim.ts');
const { closedCandles } = await import('../lib/ribbonCandles.ts');
type Result = ReturnType<typeof detectVwapReclaim>;
const run = (day: Bar[]): Result => detectVwapReclaim([...prev, ...day], ctx);
const levelOf = (closes: number[]) => hand(dayBars(closes))[closes.length - 1];   /* the VWAP on the signal candle (the last of `closes`) */
const BUY_L = levelOf(BUY_DAY), SELL_L = levelOf(SELL_DAY);
const nx = (c: number, o: { hi?: number; lo?: number; vol?: number } = {}): Bar => bar(DAY0 + 7 * TF, c, o);
const standing = (r: Result, verdict: 'buy' | 'sell', level: number, points: number) => {
  assert.equal(r.verdict, verdict); assert.equal(r.signalTimestamp, DAY0 + 6 * TF, 'the call stands on candle 6'); assert.equal(r.params.inv, level, 'the invalidation level is the signal candle\'s VWAP, to the bit');
  assert.ok(r.overlay?.marker, 'the call lost its marker'); assert.equal(r.overlay.levels.length, 1); assert.equal(r.overlay.levels[0].price, level); assert.equal(r.overlay.lines[0].points.length, points);
};
const ended = (r: Result, points: number) => {
  assert.equal(r.verdict, 'wait'); assert.ok(r.overlay, 'an ended call must keep the VWAP line');
  assert.equal(r.overlay.lines.length, 1); assert.equal(r.overlay.lines[0].labelKey, 'STRAT_OV_VWAP'); assert.equal(r.overlay.lines[0].points.length, points);
  assert.equal(r.overlay.marker, null, 'an ended call must not keep its marker'); assert.deepEqual(r.overlay.levels, []); assert.deepEqual(r.overlay.zones, []);
};

test('D1. the control: a candle that holds leaves the call standing, with its marker, its level to the bit and the whole line', () => {
  /* the fixtures are real calls: the BUY candle is over its VWAP after six candles under it (hand-checked below), the SELL the mirror */
  const b = hand(dayBars(BUY_DAY)); assert.ok(BUY_DAY[6] > b[6] && [1, 2, 3, 4, 5].every((i) => BUY_DAY[i] < b[i]), 'the BUY fixture is not a reclaim');
  const s = hand(dayBars(SELL_DAY)); assert.ok(SELL_DAY[6] < s[6] && [1, 2, 3, 4, 5].every((i) => SELL_DAY[i] > s[i]), 'the SELL fixture is not a loss');
  assert.equal(run(dayBars(BUY_DAY)).verdict, 'buy', 'with no later candle the BUY must stand');
  standing(run([...dayBars(BUY_DAY), nx(126)]), 'buy', BUY_L, 8);
  standing(run([...dayBars(SELL_DAY), nx(94)]), 'sell', SELL_L, 8);
});

test('D2. a BUY ends on a close below its level, a SELL on a close above it: WAIT, the line still drawn, no marker, no level', () => {
  for (const c of [BUY_L - 0.01, 100, 60]) ended(run([...dayBars(BUY_DAY), nx(c)]), 8);
  for (const c of [SELL_L + 0.01, 130, 190]) ended(run([...dayBars(SELL_DAY), nx(c)]), 8);
  /* a close on the WRONG side of the level for its direction does not end it: a BUY is not ended by a close above, a SELL not by one below */
  standing(run([...dayBars(BUY_DAY), nx(BUY_L + 40)]), 'buy', BUY_L, 8);
  standing(run([...dayBars(SELL_DAY), nx(SELL_L - 40)]), 'sell', SELL_L, 8);
});

test('D3. a wick through the level without a close does not end it', () => {
  standing(run([...dayBars(BUY_DAY), nx(126, { lo: BUY_L - 30 })]), 'buy', BUY_L, 8);
  standing(run([...dayBars(SELL_DAY), nx(94, { hi: SELL_L + 30 })]), 'sell', SELL_L, 8);
  /* the control that the wick candle is in the line (not dropped): its low is in the typical price, so the line moved */
  const plain = run([...dayBars(BUY_DAY), nx(126)]).overlay!.lines[0].points[7].price, wicked = run([...dayBars(BUY_DAY), nx(126, { lo: BUY_L - 30 })]).overlay!.lines[0].points[7].price;
  assert.ok(wicked < plain, 'the wick did not reach the line: it is not in the candle that was read');
});

test('D4. a close exactly on the level does not end it; one tick past it does', () => {
  standing(run([...dayBars(BUY_DAY), nx(BUY_L)]), 'buy', BUY_L, 8);
  standing(run([...dayBars(SELL_DAY), nx(SELL_L)]), 'sell', SELL_L, 8);
  ended(run([...dayBars(BUY_DAY), nx(BUY_L - 1e-6)]), 8);
  ended(run([...dayBars(SELL_DAY), nx(SELL_L + 1e-6)]), 8);
});

test('D5. the level is the signal candle\'s VWAP, not the day\'s so far: a close over the call\'s level but under today\'s VWAP does not end a BUY (the mirror for a SELL)', () => {
  /* the next candle closes a little over the BUY's level while a very long wick above pulls its typical price (and so today's VWAP) well over its close */
  const longUp = nx(BUY_L + 0.05, { hi: BUY_L + 60, lo: BUY_L - 0.45 });
  const today = hand([...dayBars(BUY_DAY), longUp])[7];
  assert.ok(longUp.close > BUY_L && longUp.close < today, `fixture: the close ${longUp.close} must be over the level ${BUY_L} and under today's VWAP ${today}`);
  standing(run([...dayBars(BUY_DAY), longUp]), 'buy', BUY_L, 8);
  const longDown = nx(SELL_L - 0.05, { lo: SELL_L - 60, hi: SELL_L + 0.45 });
  const todayS = hand([...dayBars(SELL_DAY), longDown])[7];
  assert.ok(longDown.close < SELL_L && longDown.close > todayS, `fixture: the close ${longDown.close} must be under the level ${SELL_L} and over today's VWAP ${todayS}`);
  standing(run([...dayBars(SELL_DAY), longDown]), 'sell', SELL_L, 8);
});

test('D6. the forming candle never ends a call: the real closedCandles keeps it out until the instant it closes', () => {
  for (const [day, last, verdict, level] of [[BUY_DAY, 100, 'buy', BUY_L], [SELL_DAY, 130, 'sell', SELL_L]] as const) {
    const all = [...prev, ...dayBars(day), bar(DAY0 + 7 * TF, last)];
    const beforeClose = DAY0 + 8 * TF - 1, atClose = DAY0 + 8 * TF;
    assert.equal(closedCandles(all, '15m', beforeClose).length, all.length - 1, 'the forming candle was counted as closed');
    const forming = detectVwapReclaim(closedCandles(all, '15m', beforeClose), ctx); assert.equal(forming.verdict, verdict, 'the forming candle ended the call'); assert.equal(forming.params.inv, level);
    assert.equal(closedCandles(all, '15m', atClose).length, all.length, 'the candle was not counted at the instant it closed');
    assert.equal(detectVwapReclaim(closedCandles(all, '15m', atClose), ctx).verdict, 'wait', 'the closed candle did not end the call');
  }
});

/* ── L1: the real fire-log route over stood-in exchanges and a stood-in table ── */
type Plan = { closes: Array<{ c: number; hi?: number; lo?: number }> };
/* `wide`: the 15m candles BEFORE the day carry a 10-point wick each side (true range about 20, so ATR(14) about 20) instead of the quiet +-0.5. NO CHASED SIGNAL (#3659): a call is not given (and so not logged) when its candle closed more than 3 ATR(14) from the extreme of the 12 candles ending at it; on the quiet days these hand-built calls are 20 to 25 ATR runs, so they are skipped, and on the wide ones they are 1 to 2 ATR runs and stand. */
const w = { now: DAY0, plan: { closes: [] } as Plan, fires: [] as Array<Record<string, unknown>>, unsupported: [] as string[], wide: false };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
const TFS: Record<string, number> = { '1m': 60_000, '3m': 180_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': DAY };
/** the exchange's answer for BTC at `w.now`: `limit` candles of the timeframe ending with the forming one. 15m carries the plan from 00:00 UTC of the day; every other timeframe and every other coin is quiet (a flat price) */
function klines(tfMs: number, limit: number, planned: boolean): Bar[] {
  const last = Math.floor(w.now / tfMs) * tfMs, out: Bar[] = [];
  for (let t = last - (limit - 1) * tfMs; t <= last; t += tfMs) {
    if (planned && tfMs === TF && t >= DAY0) { const p = w.plan.closes[(t - DAY0) / TF] ?? { c: 100 }; out.push(bar(t, p.c, { hi: p.hi, lo: p.lo })); }
    else if (planned && tfMs === TF && w.wide) { const c = 100 + (Math.round(t / tfMs) % 2) * 0.2; out.push(bar(t, c, { hi: c + 10, lo: c - 10 })); }
    else out.push(bar(t, 100 + (Math.round(t / tfMs) % 2) * 0.2));
  }
  return out;
}
const standIn = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'fapi.binance.com') {
    return json(200, klines(TFS[url.searchParams.get('interval') ?? ''] ?? TF, Number(url.searchParams.get('limit') ?? 300), url.searchParams.get('symbol') === 'BTCUSDT').map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume]));
  }
  if (url.host === 'api.bybit.com') return json(200, { result: { list: [] } });
  if (url.host === 'www.okx.com') return json(200, { code: '0', data: [] });
  if (url.host !== 'stand-in.invalid') throw new Error(`a request left for ${url.host}`);
  const p = url.pathname;
  if (p.includes('/rpc/')) return new Response(null, { status: 204 });
  if (p.endsWith('_alert_fires')) {
    if (req.method === 'POST') { const rows = JSON.parse(await req.text()) as Array<Record<string, unknown>>; for (const r of rows) w.fires.push({ id: w.fires.length + 1, ...r }); return new Response(null, { status: 201 }); }
    let rows = [...w.fires];
    for (const [k, v] of url.searchParams) {
      if (['select', 'limit', 'order'].includes(k)) continue;
      const m = /^(eq|gte)\.(.*)$/.exec(v);
      if (!m) { w.unsupported.push(`${k}=${v}`); return json(500, { message: 'the stand-in does not answer this filter' }); }
      rows = rows.filter((r) => (m[1] === 'eq' ? String(r[k]) === m[2] : String(r[k] ?? '') >= m[2]));
    }
    return json(200, rows.slice(0, Number(url.searchParams.get('limit') ?? rows.length)));
  }
  return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
}) as typeof fetch;
globalThis.fetch = standIn;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });

const { GET: track } = await import('../app/api/strategies/track/route.ts');
const { clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
beforeEach(() => { w.fires = []; w.unsupported = []; w.wide = false; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
const KEY = 'strat_vwap_reclaim_15m';
const rows = () => w.fires.filter((r) => r.rule_key === KEY);
/** one pass of the fire log at `now` */
async function pass(now: number) {
  /* a module loaded after the first assignment can put the real fetch back (found: the route hit the real Binance), so it is set again at every pass */
  globalThis.fetch = standIn;
  mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now }); w.now = now; clearCandleCache();
  const res = await track(new Request('https://app.stand-in.invalid/api/strategies/track', { headers: { 'x-cron-secret': 'cron_stand_in_secret' } }));
  assert.equal(res.status, 200); const body = await res.json() as { evaluated: number; fires: { failed: number } };
  assert.ok(body.evaluated >= 3, `only ${body.evaluated} units were evaluated: the stand-in is not feeding the route`); assert.equal(body.fires.failed, 0);
  assert.deepEqual(w.unsupported, [], 'the stand-in refused a read it cannot answer');
}
const closeOf = (i: number) => DAY0 + (i + 1) * TF;   /* the moment candle i closes */

for (const [name, day, dir, last, price] of [['BUY', BUY_DAY, 'long', 100, 125], ['SELL', SELL_DAY, 'short', 130, 95]] as const) {
  test(`L1. ${name}: logged once, at the close of its own candle and at that candle's close; the break changes nothing in the log, whether the pass before it ran or not`, async () => {
    w.wide = true;   /* a run of 1 to 2 ATR, not chased: the call stands */
    w.plan = { closes: [...day.map((c) => ({ c })), { c: last }, { c: 100 }] };   /* candle 7 is the breaking one, candle 8 is quiet */
    const want = { rule_key: KEY, coin: 'btc', dir, price_at_fire: price, fired_at: new Date(closeOf(6)).toISOString() };
    /* pass A: candle 6 has just closed and candle 7 is FORMING with the break already in its close (the forming candle must change nothing) */
    await pass(closeOf(6) + 20_000);
    assert.equal(rows().length, 1, `the call was not logged once at its own candle (rows: ${rows().length}); the forming candle that had broken the level ended it`);
    const first = rows()[0]; for (const [k, v] of Object.entries(want)) assert.equal(first[k], v, `the row's ${k}`);
    /* pass B: candle 7 has closed, broken the level: the call has ended, the replay still looks at candle 6 and finds it already logged */
    await pass(closeOf(7) + 20_000);
    assert.equal(rows().length, 1, 'the break logged the call again, or logged a second call'); assert.deepEqual(rows()[0], first, 'the logged row changed');
    /* pass C: a log that did not run before the break (a missed tick): the same row, written once, from the replay of candle 6 */
    w.fires = [];
    await pass(closeOf(7) + 20_000);
    assert.equal(rows().length, 1, 'a first pass after the break lost the call'); const { id: _a, ...a } = first, { id: _b, ...b } = rows()[0]; assert.deepEqual(b, a, 'a first pass after the break wrote a different row');
  });
}

for (const [name, day, last] of [['BUY', BUY_DAY, 100], ['SELL', SELL_DAY, 130]] as const) {
  test(`L2. ${name}: a CHASED call (a run of 20 ATR or more into its candle) is never logged: not at its own candle, not after the break, not on a first pass that ran late`, async () => {
    w.wide = false;   /* the quiet days: ATR about 1 */
    w.plan = { closes: [...day.map((c) => ({ c })), { c: last }, { c: 100 }] };
    await pass(closeOf(6) + 20_000); assert.equal(rows().length, 0, 'a chased call was logged at its own candle');
    await pass(closeOf(7) + 20_000); assert.equal(rows().length, 0, 'a chased call was logged after the break');
    w.fires = []; await pass(closeOf(7) + 20_000); assert.equal(rows().length, 0, 'a chased call was logged by a pass that ran late');
  });
}
