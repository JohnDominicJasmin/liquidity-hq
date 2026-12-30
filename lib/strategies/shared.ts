import { computeSRLevels } from '../srLevels.ts';
import type { OHLCV } from '../strategyCore.ts';
import type { OverlayLevel, OverlayZone, StrategyOverlay, StrategyResult, OverlayLine } from './types.ts';

/* SHARED PIECES OF THE PHASE-1 STRATEGIES (owner decision 2026-11-17, rules on #1263). Pure, closed candles only. */

/** EMA with the standard 2/(n+1) smoothing, SEEDED WITH THE FIRST CLOSE (the QA oracle's stated choice, qa/fixtures/strategyFixtures.ts), so a cross lands on the same candle as the oracle's. */
/** Half-width of the support / resistance band drawn around a level, as a fraction of its price (the chart clusters swings within 0.3%, so a band of 0.3% in total). Moved here from lib/strategies/channel.ts when that strategy was removed (owner, 2026-12-28). */
export const SR_BAND_PCT = 0.0015;

export function emaSeeded(values: readonly number[], n: number): number[] {
  const k = 2 / (n + 1);
  const out: number[] = [];
  let e = values[0];
  for (let i = 0; i < values.length; i++) {
    e = i === 0 ? values[0] : values[i] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}

/** The support / resistance levels the chart draws (lib/srLevels.ts), as prices, computed from `candles` at `price`. */
export function srPrices(candles: readonly OHLCV[], price: number): number[] {
  return computeSRLevels(candles.map(c => ({ high: c.high, low: c.low, close: c.close })), price).map(l => l.price);
}

/** The nearest level in the trade's direction (above `entry` for a BUY, below for a SELL) that is at least `minDist` away, or null. Pass the risk distance (entry to stop) as `minDist` for the "first level at least 1R away" rule (PM, 2026-11-17): a closer level would give a reward smaller than the risk, so it is skipped; none left means no target and no R:R. */
export function nearestLevel(prices: readonly number[], entry: number, dir: 'long' | 'short', minDist = 0): number | null {
  const c = prices.filter(p => (dir === 'long' ? p - entry : entry - p) > 0 && Math.abs(p - entry) >= minDist).sort((a, b) => (dir === 'long' ? a - b : b - a));
  return c.length ? c[0] : null;
}

/* ROW 219: NO TRADE BOX WHEN THE STOP IS TOO CLOSE. Trading costs take a third of the risk or more when the stop is this close to the entry, so the
   call (Buy or Sell) stays, but no box, no entry/stop/target lines and no levels in the call box or the AI read are shown for it. One rule, used
   everywhere: the chart's position box and its plain lines, the call box, the channel "Draw setup" box and the AI read's input. The strategies log
   records every call with its levels, unchanged. */
/** The round-trip trading cost as a share of the price (0.10 %). */
export const TRADE_COST_PCT = 0.001;
/** Too close when the stop is within three times the trading cost of the entry: the cost is then a third of the risk or more. */
export const STOP_TOO_CLOSE_PCT = 3 * TRADE_COST_PCT;
/** True when the stop is too close to the entry for a trade box (the exact edge counts as too close). A missing, zero, negative or non-finite
 *  entry or stop is NOT too close: those keep today's behaviour. Relative, so a coin with a very small price is judged the same way. */
export function stopTooClose(entry: unknown, stop: unknown): boolean {
  if (typeof entry !== 'number' || typeof stop !== 'number' || !Number.isFinite(entry) || !Number.isFinite(stop) || entry <= 0 || stop <= 0) return false;
  return Math.abs(entry - stop) / entry <= STOP_TOO_CLOSE_PCT + 1e-12;   // the tolerance keeps the edge on the edge despite floating point (100 to 100.3 is 0.0030000000000001137)
}

export const rr = (entry: number, stop: number, target: number | null): number | null =>
  target == null || entry === stop ? null : Math.round((Math.abs(target - entry) / Math.abs(entry - stop)) * 10) / 10;

export interface CallInput {
  ts: number;
  dir: 'long' | 'short';
  entry: number;
  stop: number;
  target: number | null;
  /** Numbers for the verdict sentence's placeholders. */
  params?: Record<string, number | boolean>;
  levels?: OverlayLevel[];
  zones?: OverlayZone[];
  /** Lines the strategy reads and so draws (the averages of a cross), whatever the verdict. */
  lines?: OverlayLine[];
}

/** A BUY / SELL result with entry, stop, target (when there is one) and R:R, and the standard overlay: Entry, Stop ("wrong if") and Target lines, the signal arrow, plus anything the strategy adds. No target means no R:R. */
export function tradeCall(i: CallInput): StrategyResult {
  const { ts, dir, entry, stop, target } = i;
  const params: Record<string, number | boolean> = { ...(i.params ?? {}), entry, stop, inv: stop };
  if (target != null) params.target = target;
  const r = rr(entry, stop, target);
  if (r != null) params.rr = r;
  const overlay: StrategyOverlay = {
    levels: [
      ...(i.levels ?? []),
      { price: entry, role: 'confirm', fromTs: ts, labelKey: 'STRAT_OV_ENTRY' },
      { price: stop, role: 'invalid', fromTs: ts, labelKey: 'STRAT_OV_STOP' },
      ...(target != null ? [{ price: target, role: 'watch' as const, fromTs: ts, labelKey: 'STRAT_OV_TARGET' as const }] : []),
    ],
    zones: i.zones ?? [],
    lines: i.lines ?? [],
    marker: { ts, dir },
  };
  return { verdict: dir === 'long' ? 'buy' : 'sell', signalTimestamp: ts, signalDir: dir, params, overlay };
}

/** 3-bar swing pivots (a high no lower than the 3 candles each side, a low no higher) among the last `look` candles, as indexes and prices, oldest first. The pivots need 3 candles on the right, so the newest 3 never qualify. */
/** THE POSITION BOX FOR A STRATEGY THAT ONLY HAD A "WRONG IF" LEVEL (owner 2026-12-25, CC1, the seven of #1413). The verdict and the signal time
 *  are not touched. Entry = the signal candle's close; stop = the strategy's own "Wrong if" level, unchanged; target = the nearest support or
 *  resistance in the trade's direction at least one risk distance away (nearestLevel), or none, never an invented one. The result then carries the
 *  same entry, stop and target as a tradeCall strategy, so the chart's box, the call box and the strategies log read the same numbers. A stop too close
 *  for a box (stopTooClose), on the wrong side, or missing leaves the result exactly as it was: its "Wrong if" line stays everywhere, as before. */
export function withPositionBox(r: StrategyResult, candles: readonly OHLCV[]): StrategyResult {
  const ov = r.overlay;
  if ((r.verdict !== 'buy' && r.verdict !== 'sell') || !ov?.marker) return r;
  const inv = ov.levels.find(l => l.role === 'invalid' && l.labelKey === 'STRAT_OV_INVALID');
  const si = candles.findIndex(c => c.time === ov.marker!.ts);
  if (!inv || si < 0) return r;
  const dir = ov.marker.dir, entry = candles[si].close, stop = inv.price;
  if (!Number.isFinite(entry) || !Number.isFinite(stop) || (dir === 'long' ? stop >= entry : stop <= entry) || stopTooClose(entry, stop)) return r;
  /* A strategy may fix its target as a multiple of the stop distance (params.targetR: the EMA stack on 4h, 3 times, row 296); every other one keeps the
     nearest level at least one stop distance away. */
  const fixedR = typeof r.params.targetR === 'number' && r.params.targetR > 0 ? r.params.targetR : null;
  const target = fixedR != null ? entry + (dir === 'long' ? 1 : -1) * fixedR * Math.abs(entry - stop)
    : nearestLevel(srPrices(candles.slice(0, si + 1), entry), entry, dir, Math.abs(entry - stop));
  const ratio = rr(entry, stop, target);
  const params: Record<string, number | boolean> = { ...r.params, entry, stop, inv: stop };
  if (target != null) params.target = target;
  if (ratio != null) params.rr = ratio;
  const ts = ov.marker.ts;
  const levels = [
    ...ov.levels.filter(l => l !== inv),
    { price: entry, role: 'confirm' as const, fromTs: ts, labelKey: 'STRAT_OV_ENTRY' as const },
    { price: stop, role: 'invalid' as const, fromTs: inv.fromTs ?? ts, labelKey: 'STRAT_OV_STOP' as const },
    ...(target != null ? [{ price: target, role: 'watch' as const, fromTs: ts, labelKey: 'STRAT_OV_TARGET' as const }] : []),
  ];
  return { ...r, params, overlay: { ...ov, levels } };
}

export function swingPivots3(candles: readonly OHLCV[], look = 20): { highs: Array<{ i: number; p: number }>; lows: Array<{ i: number; p: number }> } {
  const from = Math.max(3, candles.length - look);
  const highs: Array<{ i: number; p: number }> = [], lows: Array<{ i: number; p: number }> = [];
  for (let i = from; i < candles.length - 3; i++) {
    const around = [...candles.slice(i - 3, i), ...candles.slice(i + 1, i + 4)];
    if (around.every(x => x.high <= candles[i].high)) highs.push({ i, p: candles[i].high });
    if (around.every(x => x.low >= candles[i].low)) lows.push({ i, p: candles[i].low });
  }
  return { highs, lows };
}

/** 14-candle average true range (the plain mean of the last 14 true ranges). */
export function atr14(candles: readonly OHLCV[], n = 14): number {
  const tr = candles.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - candles[i - 1].close), Math.abs(x.low - candles[i - 1].close))));
  const w = tr.slice(-n);
  return w.reduce((a, v) => a + v, 0) / w.length;
}
