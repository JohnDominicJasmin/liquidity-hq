import type { LabelKey } from '../labelKeys.ts';
import { CHASE_LIMIT_ATR, RIBBON_CHASE_LIMIT_ATR, chaseMoveAtr } from '../chaseGuard.ts';
import { atrArr } from '../strategyCore.ts';
import { WAIT, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';

/* NO CHASED SIGNAL, FOR EVERY STRATEGY (owner via PM, 2026-12-26; the check is lib/chaseGuard.ts). Wrapped around each detector in the registry
   (lib/strategies/index.ts), so every caller of `def.detect` gets the same answer: the Arena's call box and its forming mark (lib/useStrategySignal.ts), the
   past marks (chartDrawings.ts recentSignals), the AI's strategy read (lib/arenaStrategyRead.ts) and the fire log (app/api/strategies/track).

   A Buy or Sell whose signal candle closed more than the strategy's limit in ATR(14) away from the 12-candle extreme is answered as a WAIT with its own
   reason. Its marker, entry, stop and target are taken off the drawing (a WAIT does not show a trade); what the strategy was watching stays. */

/* THE LIMITS (PM 2026-12-26, from the measurement on BTC and ETH, 5m to 4h): 3 ATR for every strategy and the ribbon (lib/chaseGuard.ts CHASE_LIMIT_ATR),
   4 ATR for the three whose signal IS the breaking candle, so a strong close is the signal itself, not a chase:
   - liq_sweep_mss: the market structure shift it waits for is a forceful close through the last swing, so the signal candle itself is a large move.
   - bb_squeeze: it fires on the candle that breaks out of the squeeze, and a squeeze releases in one wide candle by design.
   - ny_open_breakout: it fires on the close beyond the opening range, which is the opening move itself.
   A move exactly AT the limit is kept: only a move above it counts as chased. */
export const STRATEGY_CHASE_LIMIT: Readonly<Record<string, number>> = { liq_sweep_mss: 4, bb_squeeze: 4, ny_open_breakout: 4,
  /* the EMA stack takes the ribbon's limit (row 364, the owner's decision of 1 Jan 2027): one number for both, in lib/chaseGuard.ts */
  ema_stack: RIBBON_CHASE_LIMIT_ATR - 1 };

/** Strategies whose own rule limits the distance from the line it trades, so the 12-candle chase limit does not apply to them (owner's yes 2026-12-28). */
export const NO_CHASE_GATE: ReadonlySet<string> = new Set(['ema_cross', 'sr_flip', 'fvg'])   // cvd_absorption keeps today's rule and its chase gate (PM 2026-12-28, after the 2026 table);

/* NO CHASING, MEASURED FROM THE LINE A STRATEGY TRADES (owner's yes 2026-12-28, PM's build order rules 5 and 6): a Support / resistance flip or Fair value gap
   call is skipped when its signal candle closed more than LINE_LIMIT_ATR ATR(14) (Wilder, at the signal candle) beyond that line: the flipped level; the
   gap's near edge (its top for a Buy, its bottom for a Sell). Exactly at the limit is kept. */
export const LINE_LIMIT_ATR = 1;
const TRADED_LINE: Readonly<Record<string, (p: StrategyResult['params'], dir: 'long' | 'short') => number | null>> = {
  sr_flip: p => (typeof p.level === 'number' ? p.level : null),
  fvg: (p, dir) => { const v = dir === 'long' ? p.gapHi : p.gapLo; return typeof v === 'number' ? v : null; },
};

/** True when the call's signal candle closed more than LINE_LIMIT_ATR ATR beyond the line its strategy trades (only for the strategies in TRADED_LINE). */
function beyondTradedLine(id: string, r: StrategyResult, candles: readonly import('../strategyCore.ts').OHLCV[]): boolean {
  const lineOf = TRADED_LINE[id];
  if (!lineOf || r.signalTimestamp == null || !r.signalDir) return false;
  const line = lineOf(r.params, r.signalDir);
  if (line == null || !Number.isFinite(line)) return false;
  let i = candles.length - 1;
  while (i >= 0 && candles[i].time > r.signalTimestamp) i--;
  if (i < 0 || candles[i].time !== r.signalTimestamp) return false;
  const a = atrArr(candles.slice(0, i + 1) as import('../strategyCore.ts').OHLCV[], 14)[i];
  if (!(a > 0)) return false;
  const d = r.signalDir === 'long' ? 1 : -1;
  return d * (candles[i].close - line) > LINE_LIMIT_ATR * a;
}

export function strategyChaseLimit(id: string): number {
  return STRATEGY_CHASE_LIMIT[id] ?? CHASE_LIMIT_ATR;
}

const TRADE_LEVELS: ReadonlySet<string> = new Set(['STRAT_OV_ENTRY', 'STRAT_OV_STOP', 'STRAT_OV_TARGET']);

export function waitOverlay(o: StrategyOverlay | undefined): StrategyOverlay | undefined {
  if (!o) return undefined;
  return { ...o, marker: null, levels: o.levels.filter(l => l.role !== 'invalid' && !TRADE_LEVELS.has(l.labelKey)) };
}

/** `r` as the wrapped strategy answers it: a chased Buy / Sell becomes a WAIT that says why. Pure; reads only the candles up to the signal. */
export function chaseChecked(def: Pick<StrategyDef, 'id'>, r: StrategyResult, candles: readonly import('../strategyCore.ts').OHLCV[]): StrategyResult {
  const chasedAt = (ts: number, dir: 'long' | 'short'): boolean => {
    let i = candles.length - 1;
    while (i >= 0 && candles[i].time > ts) i--;
    if (i < 0 || candles[i].time !== ts) return false;
    /* THE NEW RULES CARRY THEIR OWN DISTANCE LIMIT (owner's yes 2026-12-28, PM's build order): a strategy in NO_CHASE_GATE is not measured from the
       12-candle extreme at all; its rule already limits how far the close may be from the line it trades. */
    if (NO_CHASE_GATE.has(def.id)) return false;
    const move = chaseMoveAtr(candles, i, dir);
    /* Row 239's LATE rule (lib/chaseGuard.ts isLateMove) is OFF for every strategy until PM switches it on. */
    return move != null && move > strategyChaseLimit(def.id);
  };
  /* A CALL THAT "ENDED" WAS A CALL (VWAP reclaim's "Buy ended", which names its signal candle in `endedAt`): when that call was a skipped one, the reader never
     saw it, so the plain wait reason stands instead. */
  if (r.verdict === 'wait') {
    const at = r.params.endedAt, dir = r.params.endedBuy === true ? 'long' : r.params.endedSell === true ? 'short' : null;
    if (typeof at === 'number' && dir && chasedAt(at, dir)) {
      const { endedBuy: _b, endedSell: _s, endedAt: _a, ...rest } = r.params;
      return { ...r, params: rest };
    }
    return r;
  }
  if (r.signalTimestamp == null || !r.signalDir) return r;
  /* The detector's own newest call is the skipped one, and it is answered as a wait: an older signal never comes back in its place. */
  if (chasedAt(r.signalTimestamp, r.signalDir) || beyondTradedLine(def.id, r, candles)) return { ...WAIT, params: { ...r.params, chased: true }, overlay: waitOverlay(r.overlay) };
  /* NO CALL WITH ITS STOP ON THE ENTRY (row 240, PM 2026-12-28): when the signal candle closes exactly at the level that would end the trade (it closed at its own
     low for a Buy, high for a Sell, and that extreme is the stop), or beyond it, there is no trade to give. Answered as a wait with its own reason, the same way
     as a chased call, on the page and on the server alike. */
  if (stopAtEntry(r, candles)) return { ...WAIT, params: { ...r.params, stopAtEntry: true }, overlay: waitOverlay(r.overlay) };
  return r;
}

/** True when the call's stop sits at or past its entry: the entry the box uses (params.entry, else the signal candle's close), the stop params.stop, else params.inv. */
function stopAtEntry(r: StrategyResult, candles: readonly import('../strategyCore.ts').OHLCV[]): boolean {
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const stop = num(r.params.stop) ?? num(r.params.inv);
  if (stop == null || r.signalTimestamp == null) return false;
  let i = candles.length - 1;
  while (i >= 0 && candles[i].time > r.signalTimestamp) i--;
  const entry = num(r.params.entry) ?? (i >= 0 && candles[i].time === r.signalTimestamp ? candles[i].close : null);
  if (entry == null) return false;
  return r.signalDir === 'long' ? stop >= entry : stop <= entry;
}

export function withChaseGuard(def: StrategyDef): StrategyDef {
  return {
    ...def,
    reasonKeyFor: (r, lastDir): LabelKey | null => (r.params.repeat === true ? 'STRAT_WAIT_REPEAT' : r.params.chased === true ? 'STRAT_WAIT_CHASED' : r.params.stopAtEntry === true ? 'STRAT_WAIT_STOP_AT_ENTRY' : def.reasonKeyFor?.(r, lastDir) ?? null),
    detect(candles, ctx) {
      return chaseChecked(def, def.detect(candles, ctx), candles);
    },
  };
}
