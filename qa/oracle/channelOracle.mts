/* INDEPENDENT CHECK OF THE CHANNEL BREAKOUT STRATEGY (QA, 25 Dec 2026; owner's order: check every strategy and its numbers; PM: channel first, short, the rule changes after the launch).
 * THE WRITTEN RULE (lib/strategies/channel.ts header, the PM and owner decisions it quotes), re-implemented HERE with nothing imported from lib/strategies or lib/strategyCore:
 *   - a channel is the existing detector's (lib/chartStructureDetect.ts, two rails, falling or rising), measured on the candles BEFORE the breakout candle  [the detector itself is NOT re-implemented: it is the definition of "a channel", and its rails are taken as facts]
 *   - BUY: the candle CLOSES above the upper rail of a FALLING channel and the candle before it did not; SELL: closes below the lower rail of a RISING channel and the candle before it did not
 *   - the broken rail has at least 3 pivots; current only while the breakout candle is one of the last 2 closed candles; otherwise WAIT; fewer than 60 candles: WAIT
 *   - entry = the breakout candle's close; stop = the last swing on the other side before the breakout (a swing low below the entry for a BUY, a swing high above it for a SELL; a swing is a candle whose high or low no candle within 3 on either side beats; ties do not break it); the channel's own opposite rail at that candle when no swing qualifies; a stop on the wrong side of the entry becomes the breakout candle's own low (BUY) or high (SELL)
 *   - target = the nearest support or resistance level in the trade's direction that is at least one risk distance (entry to stop) away; none: no target and no R:R; R:R = reward / risk
 *   [the support and resistance LEVELS are the chart's (lib/srLevels.ts computeSRLevels) and are taken as facts: the oracle checks the choice made from them]
 * Run: node --import ./qa/alias-register.mjs qa/oracle/channelOracle.mts   (reads qa/fixtures/btc-klines-2026-12-25, REAL Binance futures candles, closed only). Prints per recording and in total: signals compared, equal, different, and every difference with the candle time and both numbers. */
import { readFileSync } from 'node:fs';
import { detectStructures } from '../../lib/chartStructureDetect.ts';
import { computeSRLevels } from '../../lib/srLevels.ts';
import { CHANNEL_BREAKOUT } from '../../lib/strategies/channel.ts';   // ONLY as the thing under test (the app's answer), never to compute the expected one
import { TF_MS } from '../../lib/candles.ts';

type Row = [number, string, string, string, string, string, number];
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
const cands = (rows: Row[]): C[] => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const FRESH = 2, MIN_CANDLES = 60, RAIL_PIVOTS = 3, SWING = 3;
const WINDOWS_PER_RECORDING = Number(process.env.ORACLE_WINDOWS ?? 500);

/** the detector's channel on `cs` as two rails and a direction (facts), or null */
function channelOn(cs: C[], tf: string) {
  const res = detectStructures(cs.map((c) => ({ timestamp: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })), { timeframe: tf });
  const ch = res.structures.find((s: { kind: string }) => s.kind === 'channel') as { rails: Array<{ side: string; fit: { slope: number; intercept: number }; pivots: unknown[] }> } | undefined;
  if (!ch || ch.rails.length !== 2) return null;
  const lower = ch.rails.find((r) => r.side === 'low'), upper = ch.rails.find((r) => r.side === 'high'); if (!lower || !upper) return null;
  const dir = lower.fit.slope < 0 && upper.fit.slope < 0 ? 'falling' : lower.fit.slope > 0 && upper.fit.slope > 0 ? 'rising' : 'flat';
  return { upper, lower, dir };
}
const at = (fit: { slope: number; intercept: number }, i: number) => fit.slope * i + fit.intercept;
/** my own swing finder: a swing high is a candle whose high no candle within 3 before or after beats (a tie does not beat it) */
function swings(cs: C[]) {
  const highs: Array<{ i: number; p: number }> = [], lows: Array<{ i: number; p: number }> = [];
  for (let i = SWING; i < cs.length - SWING; i++) {
    let hi = true, lo = true;
    for (let j = i - SWING; j <= i + SWING; j++) { if (j === i) continue; if (cs[j].high > cs[i].high) hi = false; if (cs[j].low < cs[i].low) lo = false; }
    if (hi) highs.push({ i, p: cs[i].high }); if (lo) lows.push({ i, p: cs[i].low });
  }
  return { highs, lows };
}

type Expect = { verdict: 'buy' | 'sell' | 'wait'; ts?: number; entry?: number; stop?: number; target?: number | null; rr?: number | null };
const memo = new Map<string, ReturnType<typeof channelOn>>();
function expected(cs: C[], tf: string, key: string): Expect {
  const n = cs.length; if (n < MIN_CANDLES) return { verdict: 'wait' };
  for (let k = n - 1; k >= n - FRESH; k--) {
    const mk = `${key}:${k}`; let fit = memo.get(mk); if (fit === undefined) { fit = channelOn(cs.slice(0, k), tf); memo.set(mk, fit); }
    if (!fit || fit.dir === 'flat') continue;
    const buy = fit.dir === 'falling' && cs[k].close > at(fit.upper.fit, k) && !(cs[k - 1].close > at(fit.upper.fit, k - 1));
    const sell = fit.dir === 'rising' && cs[k].close < at(fit.lower.fit, k) && !(cs[k - 1].close < at(fit.lower.fit, k - 1));
    if (!buy && !sell) continue;
    if ((buy ? fit.upper : fit.lower).pivots.length < RAIL_PIVOTS) continue;
    const entry = cs[k].close; const before = cs.slice(0, k); const sw = swings(before);
    let stop = buy ? at(fit.lower.fit, k) : at(fit.upper.fit, k);
    const s = buy ? [...sw.lows].reverse().find((x) => x.p < entry) : [...sw.highs].reverse().find((x) => x.p > entry);
    if (s) stop = s.p;
    if (buy ? !(stop < entry) : !(stop > entry)) stop = buy ? cs[k].low : cs[k].high;
    const risk = Math.abs(entry - stop);
    const lv = computeSRLevels(cs.slice(0, k + 1).map((c) => ({ high: c.high, low: c.low, close: c.close })), entry) as Array<{ type: string; price: number }>;
    const cand = buy ? lv.filter((l) => l.type === 'resistance' && l.price - entry >= risk).sort((a, b) => a.price - b.price)[0] : lv.filter((l) => l.type === 'support' && entry - l.price >= risk).sort((a, b) => b.price - a.price)[0];
    const target = cand ? cand.price : null; const rr = target != null && risk > 0 ? Math.abs(target - entry) / risk : null;
    return { verdict: buy ? 'buy' : 'sell', ts: cs[k].time, entry, stop, target, rr };
  }
  return { verdict: 'wait' };
}

const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']]; const TFS = ['15m', '1h', '4h', '1d'];
const near = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? a == b : Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9));
const SIDES = { buy: 0, sell: 0 }; let total = { windows: 0, signals: 0, equal: 0, different: 0 }; const diffs: string[] = []; const perRec: string[] = [];
for (const [coin, sym] of COINS) for (const tf of TFS) {
  const all = cands(JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${tf}.json`, 'utf8')) as Row[]); const key = `${sym}:${tf}`;
  let signals = 0, equal = 0, different = 0; const from = Math.max(MIN_CANDLES, all.length - WINDOWS_PER_RECORDING);
  for (let n = from; n <= all.length; n++) {
    const cs = all.slice(0, n); total.windows++;
    const e = expected(cs, tf, key); const a = CHANNEL_BREAKOUT.detect(cs, { coin, tf, tfMs: TF_MS[tf] } as never);
    if (e.verdict === 'wait' && a.verdict === 'wait') continue;
    signals++; if ((e.verdict !== 'wait' ? e.verdict : a.verdict) === 'buy') SIDES.buy++; else SIDES.sell++;
    const p = a.params as Record<string, number | undefined>; const probs: string[] = [];
    if (e.verdict !== a.verdict) probs.push(`verdict ${a.verdict} vs ${e.verdict}`);
    else {
      if (a.signalTimestamp !== e.ts) probs.push(`candle ${a.signalTimestamp} vs ${e.ts}`);
      if (!near(p.entry, e.entry)) probs.push(`entry ${p.entry} vs ${e.entry}`); if (!near(p.stop, e.stop)) probs.push(`stop ${p.stop} vs ${e.stop}`);
      if (!near(p.target ?? null, e.target ?? null)) probs.push(`target ${p.target ?? null} vs ${e.target ?? null}`);
      const rrA = p.rr ?? null, rrE = e.rr == null ? null : Math.round(e.rr * 10) / 10; if (!near(rrA, rrE)) probs.push(`rr ${rrA} vs ${rrE}`);
    }
    if (probs.length) { different++; diffs.push(`${coin} ${tf} window ending ${new Date(all[n - 1].time).toISOString()}: ${probs.join('; ')}`); } else equal++;
  }
  perRec.push(`${coin} ${tf}: windows ${all.length - from + 1}, signals in either ${signals}, equal ${equal}, different ${different}`); total.signals += signals; total.equal += equal; total.different += different;
}
console.log(perRec.join('\n'));
console.log(`TOTAL channel: windows ${total.windows}, windows with a signal in either answer ${total.signals}, equal ${total.equal}, different ${total.different}`);
console.log(`BUY signal windows ${SIDES.buy}, SELL signal windows ${SIDES.sell}`);
console.log(total.signals < 20 ? `TOO FEW to prove anything: ${total.signals} signal windows in these recordings` : `enough signal windows: ${total.signals}`);
console.log(diffs.length ? diffs.slice(0, 40).join('\n') : 'no differences');
