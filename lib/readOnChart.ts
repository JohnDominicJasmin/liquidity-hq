import type { CombinedResult } from './grok.ts';
import { stopTooClose } from './strategies/shared.ts';

/* WHAT A READ DRAWS ON THE CHART (owner, 2026-12-21: "Quick/Deep read results drawn on the chart"; PM: draw only what the read carries, no new advice).
 * A read has no entry, stop or target and never gets one here. It carries support and resistance levels, the server's fixed nearest levels above and below, and a text where liquidations cluster.
 * This turns exactly those into lines and one band. PURE: the same input always draws the same thing, and a test can assert it. */

export type ReadLevelKind = 'support' | 'resistance' | 'watch' | 'cancel';
export interface ReadDrawing {
  levels: Array<{ price: number; kind: ReadLevelKind }>;
  /** The liquidity band, only when the read's raidTarget text is a price range. */
  band: { lo: number; hi: number } | null;
}

const fin = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const MAX_LINES = 6;
/** Two levels this close are one line (the nearer to the watch or cancel role keeps its name). */
const SAME_LEVEL_PCT = 0.0005;

/** The read's raidTarget text as a price range, or null. Conservative on purpose: exactly two numbers outside any brackets, the high no more than 20% above the low, and the range within 30% of the price the read was made at. A single price, three numbers or any other shape draws nothing. */
export function parseRaidRange(text: string | null | undefined, refPrice: number): { lo: number; hi: number } | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  const clean = text.replace(/\([^)]*\)/g, ' ');
  const toks = clean.match(/\d[\d,]*(?:\.\d+)?\s*[kK]?/g) ?? [];
  const nums = toks.map(t => { const k = /[kK]\s*$/.test(t); const n = Number(t.replace(/[,\sKk]/g, '')); return k ? n * 1000 : n; });
  if (nums.length !== 2 || !nums.every(fin)) return null;
  const lo = Math.min(nums[0], nums[1]), hi = Math.max(nums[0], nums[1]);
  if (lo === hi || hi / lo > 1.2) return null;
  if (fin(refPrice) && (hi < refPrice * 0.7 || lo > refPrice * 1.3)) return null;
  return { lo, hi };
}

/** The lines and band to draw for a read, or null when it carries nothing to draw. The watch and cancel levels follow the card's own rule (lib/plainSummary.ts): for a bullish read the nearest resistance is the one to watch and the nearest support cancels it; bearish is the mirror; a flat read has neither. */
export function readDrawingFrom(
  r: Pick<CombinedResult, 'signal' | 'levels' | 'fixedLevels' | 'raidTarget'>,
  refPrice: number,
): ReadDrawing | null {
  const supports: number[] = [], resistances: number[] = [];
  for (const l of r.levels ?? []) {
    if (!fin(l?.price)) continue;
    if (l.type === 'support') supports.push(l.price); else if (l.type === 'resistance') resistances.push(l.price);
  }
  const fb = r.fixedLevels?.below, fa = r.fixedLevels?.above;
  if (fin(fb)) supports.push(fb);
  if (fin(fa)) resistances.push(fa);
  const nearestSupport = supports.length ? Math.max(...supports) : null;
  const nearestResistance = resistances.length ? Math.min(...resistances) : null;
  const bullish = r.signal === 'BULLISH' || r.signal === 'LEAN BULLISH';
  const bearish = r.signal === 'BEARISH' || r.signal === 'LEAN BEARISH';
  const watch = bullish ? nearestResistance : bearish ? nearestSupport : null;
  const cancel = bullish ? nearestSupport : bearish ? nearestResistance : null;

  const all: Array<{ price: number; kind: ReadLevelKind }> = [
    ...supports.map(price => ({ price, kind: 'support' as const })),
    ...resistances.map(price => ({ price, kind: 'resistance' as const })),
  ];
  for (const l of all) {
    if (watch != null && l.price === watch && (bullish ? l.kind === 'resistance' : l.kind === 'support')) l.kind = 'watch';
    else if (cancel != null && l.price === cancel && (bullish ? l.kind === 'support' : l.kind === 'resistance')) l.kind = 'cancel';
  }
  const rank = (k: ReadLevelKind): number => (k === 'watch' || k === 'cancel' ? 0 : 1);
  all.sort((a, b) => a.price - b.price);
  const merged: typeof all = [];
  for (const l of all) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(l.price - prev.price) / prev.price <= SAME_LEVEL_PCT) { if (rank(l.kind) < rank(prev.kind)) merged[merged.length - 1] = l; continue; }
    merged.push(l);
  }
  const ref = fin(refPrice) ? refPrice : 0;
  const kept = merged
    .map(l => ({ l, d: ref ? Math.abs(l.price - ref) : 0 }))
    .sort((a, b) => rank(a.l.kind) - rank(b.l.kind) || a.d - b.d)
    .slice(0, MAX_LINES)
    .map(x => x.l)
    .sort((a, b) => a.price - b.price);
  const band = parseRaidRange(r.raidTarget, refPrice);
  if (!kept.length && !band) return null;
  return { levels: kept, band };
}

/** THE PICKED STRATEGY'S LIVE CALL, for the position box: its signal candle and the entry, stop and target the strategy itself computed (lib/strategies/shared.ts tradeCall puts them in its overlay). Null on a wait, or when the strategy gave no entry and stop. Nothing is calculated here except the ratio. */
export interface StrategyCall { ts: number; dir: 'long' | 'short'; entry: number; stop: number; target: number | null; rr: number | null }
export function strategyCallFrom(ov: { levels: ReadonlyArray<{ price: number; labelKey: string }>; marker: { ts: number; dir: 'long' | 'short' } | null } | null | undefined): StrategyCall | null {
  if (!ov?.marker) return null;
  const at = (key: string): number | null => { const l = ov.levels.find(x => x.labelKey === key); return l && fin(l.price) ? l.price : null; };
  const entry = at('STRAT_OV_ENTRY'), stop = at('STRAT_OV_STOP'), target = at('STRAT_OV_TARGET');
  if (entry == null || stop == null || entry === stop) return null;
  if (stopTooClose(entry, stop)) return null;   // row 219: no trade box when the stop is too close to cover trading costs
  const rr = target != null ? Math.abs(target - entry) / Math.abs(entry - stop) : null;
  return { ts: ov.marker.ts, dir: ov.marker.dir, entry, stop, target, rr };
}

/** WHERE THE CALL STANDS NOW, from the candles after its signal candle (owner 2026-12-21): `target` when a later candle's range reached the target, `stopped` when it reached the stop, else `open`. The stop wins when one candle reaches both (the same order the read card uses, so a gap through both is a stop, not a win), and the first candle that reaches either one decides. The box stays where it was drawn; this only says which colour it is. */
/** Row 219: true when the overlay's own entry and stop are too close for a trade box, so its plain Entry, Stop and Target lines are left out too. */
export function callTooClose(ov: { levels: ReadonlyArray<{ price: number; labelKey: string }> } | null | undefined): boolean {
  if (!ov) return false;
  const at = (key: string): number | null => { const l = ov.levels.find(x => x.labelKey === key); return l && fin(l.price) ? l.price : null; };
  return stopTooClose(at('STRAT_OV_ENTRY'), at('STRAT_OV_STOP'));
}

export function callStatus(bars: ReadonlyArray<{ timestamp: number; high: number; low: number }>, call: StrategyCall): 'open' | 'target' | 'stopped' {
  for (const b of bars) {
    if (b.timestamp <= call.ts) continue;
    const stopHit = call.dir === 'long' ? b.low <= call.stop : b.high >= call.stop;
    if (stopHit) return 'stopped';
    const targetHit = call.target != null && (call.dir === 'long' ? b.high >= call.target : b.low <= call.target);
    if (targetHit) return 'target';
  }
  return 'open';
}
