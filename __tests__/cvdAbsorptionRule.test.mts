/* QA, cvd_absorption against ITS WRITTEN RULE (PM, 25 Dec): fixed candles and fixed taker volume in; the expected Buy, Sell or wait with entry and stop comes from my own calculation of the comment at the top of lib/strategies/cvdAbsorption.ts, never from its code. The only things taken from the app are the thing under test (CVD_ABSORPTION.detect) and the chart's support / resistance levels (lib/srLevels.ts), which the written rule names as the target source.
 *   WRITTEN RULE, as read: taker delta of a candle = taker buy volume - taker sell volume (sell = volume - buy). THE WINDOW = the 8 candles immediately BEFORE the trigger candle (the last closed candle). z = (the window's summed delta - the mean of the 100 rolling 8-candle sums that END BEFORE the window) / their standard deviation (population).
 *   BUY: z <= -1.0, the window's lowest low no more than 0.2 ATR below the lowest low of the 20 candles before the window, its net change (last close - first open) at least -0.3 ATR, and the trigger candle closes above the previous candle's high. SELL: the mirror. Entry = the trigger's close; stop = the window low (BUY) / high (SELL); target = the first level at least one risk distance away, else none. ATR = the mean of the last 14 true ranges up to the window's last candle. A coin without the taker split answers wait, with "needs taker data": never a guess.
 *   C1 BUY, C2 SELL, C3 no signal (a mild window), C4 the volume missing (none at all, and one candle of the needed range missing) = wait, never a signal. C5 the cells are not vacuous: each of the Buy and Sell series fails if one number of the rule is bent in my calculation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CVD_ABSORPTION } from '../lib/strategies/cvdAbsorption.ts';   // the thing under test
import { computeSRLevels } from '../lib/srLevels.ts';                   // the chart's levels (a fact the rule names)

type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
const T0 = 1_900_000_000_000, TF = 3_600_000;
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A fixed series of n candles (flat noise around 100) with taker volume; the window of 8 before the last candle carries `windowBuyShare`, the last candle closes `trigger` ('up' above the previous high, 'down' below the previous low, 'none' inside). */
function series(opts: { n?: number; windowBuyShare: number; trigger: 'up' | 'down' | 'none'; seed?: number }) {
  const n = opts.n ?? 170; const r = rng(opts.seed ?? 7); const cs: C[] = []; const taker = new Map<number, { buy: number; sell: number }>(); let p = 100;
  for (let i = 0; i < n; i++) {
    const t = T0 + i * TF; const move = (r() - 0.5) * 0.6; const o = p, c = p + move; const hi = Math.max(o, c) + 0.1 + r() * 0.2, lo = Math.min(o, c) - 0.1 - r() * 0.2;
    const inWindow = i >= n - 9 && i <= n - 2;   // the 8 candles before the last (trigger) candle
    const share = inWindow ? opts.windowBuyShare : 0.5 + (r() - 0.5) * 0.1; const volume = 100;
    cs.push({ time: t, open: o, high: hi, low: lo, close: c, volume }); taker.set(t, { buy: volume * share, sell: volume * (1 - share) }); p = c;
  }
  /* keep the price HELD in the window (no new extreme beyond the 20 candles before it) and shape the trigger candle */
  const k = n - 1, prev = cs[k - 1]; const x = cs[k];
  if (opts.trigger === 'up') { x.open = prev.close; x.close = prev.high + 0.3; x.high = x.close + 0.1; x.low = prev.low; }
  else if (opts.trigger === 'down') { x.open = prev.close; x.close = prev.low - 0.3; x.low = x.close - 0.1; x.high = prev.high; }
  else { x.open = prev.close; x.close = (prev.high + prev.low) / 2; x.high = prev.high; x.low = prev.low; }
  return { cs, taker };
}

/* MY CALCULATION from the written rule (nothing of cvdAbsorption.ts is used). RE-WRITTEN 28 Dec for the new rule (owner's yes 2026-12-28, PM's build order item 3 and reading g): z is 1.0 (inclusive, either side); the trigger may be any of the 3 candles after the window, the FIRST one only (the first candle after the window whose close is beyond the PREVIOUS candle's extreme); the setup is void when any candle after the window, the trigger candle included, trades strictly beyond the window's extreme; the stop is the extreme from the window's first candle to the trigger. SEVERAL WINDOWS: for one trigger candle the window may end 1, 2 or 3 candles before it, and more than one can qualify (a window shifted by one candle still has a large sum). The rule does not say which; the app takes the EARLIEST window that arms, and so does this calculation (asked of PM, 28 Dec: pinned as the reading "the first window that arms"; the stop is then the extreme from that earlier window's start). */
function mine(cs: C[], taker: Map<number, { buy: number; sell: number }>, bend: { z?: number; hold?: number; net?: number } = {}) {
  const Z = bend.z ?? 1.0, HOLD = bend.hold ?? 0.2, NET = bend.net ?? 0.3; const n = cs.length;
  if (n < 132 || taker.size === 0) return { verdict: 'wait' as const };
  const k = n - 1; const d: number[] = cs.map((c) => { const t = taker.get(c.time); return t ? t.buy - t.sell : NaN; });
  const sum = (e: number) => { let s = 0; for (let i = e - 7; i <= e; i++) s += d[i]; return s; };
  const atrAt = (e: number) => { const tr = cs.slice(0, e + 1).map((c, i) => (i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - cs[i - 1].close), Math.abs(c.low - cs[i - 1].close)))).slice(-14); return tr.reduce((a, v) => a + v, 0) / 14; };
  const lv = (entry: number) => computeSRLevels(cs.map((c) => ({ high: c.high, low: c.low, close: c.close })), entry).map((l: { price: number }) => l.price);
  for (const dir of [1, -1] as const) {   // 1 = Buy (sellers hit the bid: z <= -Z), -1 = Sell
    for (const end of [k - 3, k - 2, k - 1]) {   // the earliest window first
      const prev: number[] = []; for (let e = end - 100; e < end; e++) prev.push(sum(e)); const cur = sum(end);
      if (!Number.isFinite(cur) || prev.some((v) => !Number.isFinite(v))) continue;
      const mean = prev.reduce((a, v) => a + v, 0) / 100; const sd = Math.sqrt(prev.reduce((a, v) => a + (v - mean) ** 2, 0) / 100); if (!(sd > 0)) continue;
      const z = (cur - mean) / sd; if (!(dir * z <= -Z)) continue;
      const win = cs.slice(end - 7, end + 1), before = cs.slice(end - 27, end - 7), atr = atrAt(end); const net = win[7].close - win[0].open;
      const lo = Math.min(...win.map((c) => c.low)), hi = Math.max(...win.map((c) => c.high));
      const held = dir === 1 ? lo >= Math.min(...before.map((c) => c.low)) - HOLD * atr && net >= -NET * atr : hi <= Math.max(...before.map((c) => c.high)) + HOLD * atr && net <= NET * atr; if (!held) continue;
      /* walk the candles after the window: a candle that trades strictly beyond the window's extreme voids it (the trigger candle included); the first candle that closes beyond the previous candle's extreme is the trigger */
      let trig = -1; for (let j = end + 1; j <= Math.min(end + 3, k); j++) { if (dir === 1 ? cs[j].low < lo : cs[j].high > hi) break; if (dir === 1 ? cs[j].close > cs[j - 1].high : cs[j].close < cs[j - 1].low) { trig = j; break; } }
      if (trig !== k) continue;
      const entry = cs[k].close; let ext = dir === 1 ? Infinity : -Infinity; for (let i = end - 7; i <= k; i++) ext = dir === 1 ? Math.min(ext, cs[i].low) : Math.max(ext, cs[i].high);
      const stop = ext, risk = dir === 1 ? entry - stop : stop - entry; if (!(risk > 0)) continue;
      const t = dir === 1 ? lv(entry).filter((q) => q > entry && q - entry >= risk).sort((a, b) => a - b)[0] ?? null : lv(entry).filter((q) => q < entry && entry - q >= risk).sort((a, b) => b - a)[0] ?? null;
      return { verdict: (dir === 1 ? 'buy' : 'sell') as 'buy' | 'sell', entry, stop, target: t, z };
    }
  }
  return { verdict: 'wait' as const };
}
const app = (cs: C[], taker: Map<number, { buy: number; sell: number }> | undefined) => CVD_ABSORPTION.detect(cs, { coin: 'btc', tf: '1h', tfMs: TF, taker } as never);

test('C1. BUY: sellers hit the bid for 8 candles (z far below -1.0), price held, a close above the previous high: Buy, entry = the close, stop = the window low', () => {
  const { cs, taker } = series({ windowBuyShare: 0.15, trigger: 'up' }); const e = mine(cs, taker);
  assert.equal(e.verdict, 'buy', `CONTROL: my calculation does not call this series a Buy (z ${(e as { z?: number }).z})`);
  const a = app(cs, taker); const p = a.params as Record<string, number | undefined>;
  assert.equal(a.verdict, 'buy'); assert.equal(a.signalDir, 'long'); assert.equal(a.signalTimestamp, cs[cs.length - 1].time);
  assert.equal(p.entry, (e as { entry: number }).entry, 'entry'); assert.equal(p.stop, (e as { stop: number }).stop, 'stop'); assert.equal(p.target ?? null, (e as { target: number | null }).target, 'target');
});
test('C2. SELL: buyers lift the offer for 8 candles (z far above +1.0), price held, a close below the previous low: Sell, entry = the close, stop = the window high', () => {
  const { cs, taker } = series({ windowBuyShare: 0.85, trigger: 'down' }); const e = mine(cs, taker);
  assert.equal(e.verdict, 'sell', `CONTROL: my calculation does not call this series a Sell (z ${(e as { z?: number }).z})`);
  const a = app(cs, taker); const p = a.params as Record<string, number | undefined>;
  assert.equal(a.verdict, 'sell'); assert.equal(a.signalDir, 'short'); assert.equal(a.signalTimestamp, cs[cs.length - 1].time);
  assert.equal(p.entry, (e as { entry: number }).entry, 'entry'); assert.equal(p.stop, (e as { stop: number }).stop, 'stop'); assert.equal(p.target ?? null, (e as { target: number | null }).target, 'target');
});
test('C3. NO SIGNAL: a mild window (z inside +-1.0), or the right window with no trigger candle: wait', () => {
  const mild = series({ windowBuyShare: 0.5, trigger: 'up', seed: 11 }); assert.equal(mine(mild.cs, mild.taker).verdict, 'wait', 'CONTROL: my calculation'); assert.equal(app(mild.cs, mild.taker).verdict, 'wait');
  const noTrigger = series({ windowBuyShare: 0.15, trigger: 'none' }); assert.equal(mine(noTrigger.cs, noTrigger.taker).verdict, 'wait', 'CONTROL: my calculation'); assert.equal(app(noTrigger.cs, noTrigger.taker).verdict, 'wait', 'a strong window without a trigger candle must wait');
});
test('C4. THE VOLUME MISSING: no taker split at all, an empty map, or one candle of the needed range missing = wait with "needs taker data", never a signal', () => {
  const { cs, taker } = series({ windowBuyShare: 0.15, trigger: 'up' });
  for (const [name, tk] of [['undefined', undefined], ['empty map', new Map()]] as const) { const a = app(cs, tk as never); assert.equal(a.verdict, 'wait', name); assert.equal((a.params as Record<string, unknown>).noTaker, true, `${name}: the answer must say it needs taker data`); }
  const hole = new Map(taker); hole.delete(cs[cs.length - 5].time);   // one candle inside the window has no volume
  const a = app(cs, hole); assert.equal(a.verdict, 'wait', 'one candle without volume inside the window must not be guessed'); assert.equal((a.params as Record<string, unknown>).noTaker, true);
  const old = new Map(taker); old.delete(cs[cs.length - 60].time);   // one candle inside the 100 sums of history has no volume
  assert.equal(app(cs, old).verdict, 'wait', 'one candle without volume in the history must not be guessed');
});
test('C5. the cells are not vacuous: with one number of the rule bent in MY calculation (z 1.0 to 40, hold 0.2 to -5, net 0.3 to -5) the Buy and the Sell are no longer called', () => {
  const b = series({ windowBuyShare: 0.15, trigger: 'up' }), s = series({ windowBuyShare: 0.85, trigger: 'down' });
  for (const bend of [{ z: 40 }, { hold: -5 }, { net: -5 }]) { assert.equal(mine(b.cs, b.taker, bend).verdict, 'wait', JSON.stringify(bend)); assert.equal(mine(s.cs, s.taker, bend).verdict, 'wait', JSON.stringify(bend)); }
});
