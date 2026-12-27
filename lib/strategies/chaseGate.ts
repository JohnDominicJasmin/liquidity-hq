import type { LabelKey } from '../labelKeys.ts';
import { CHASE_LIMIT_ATR, chaseMoveAtr, isLateMove } from '../chaseGuard.ts';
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
export const STRATEGY_CHASE_LIMIT: Readonly<Record<string, number>> = { liq_sweep_mss: 4, bb_squeeze: 4, ny_open_breakout: 4 };

export function strategyChaseLimit(id: string): number {
  return STRATEGY_CHASE_LIMIT[id] ?? CHASE_LIMIT_ATR;
}

const TRADE_LEVELS: ReadonlySet<string> = new Set(['STRAT_OV_ENTRY', 'STRAT_OV_STOP', 'STRAT_OV_TARGET']);

function waitOverlay(o: StrategyOverlay | undefined): StrategyOverlay | undefined {
  if (!o) return undefined;
  return { ...o, marker: null, levels: o.levels.filter(l => l.role !== 'invalid' && !TRADE_LEVELS.has(l.labelKey)) };
}

/** `r` as the wrapped strategy answers it: a chased Buy / Sell becomes a WAIT that says why. Pure; reads only the candles up to the signal. */
export function chaseChecked(def: Pick<StrategyDef, 'id'>, r: StrategyResult, candles: readonly import('../strategyCore.ts').OHLCV[]): StrategyResult {
  const chasedAt = (ts: number, dir: 'long' | 'short'): boolean => {
    let i = candles.length - 1;
    while (i >= 0 && candles[i].time > ts) i--;
    if (i < 0 || candles[i].time !== ts) return false;
    const move = chaseMoveAtr(candles, i, dir);
    /* Row 239: a late call (lib/chaseGuard.ts isLateMove) is skipped the same way and says the same thing. */
    return (move != null && move > strategyChaseLimit(def.id)) || isLateMove(candles, i, dir);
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
  if (r.signalTimestamp == null || !r.signalDir || !chasedAt(r.signalTimestamp, r.signalDir)) return r;
  /* The detector's own newest call is the skipped one, and it is answered as a wait: an older signal never comes back in its place. */
  return { ...WAIT, params: { ...r.params, chased: true }, overlay: waitOverlay(r.overlay) };
}

export function withChaseGuard(def: StrategyDef): StrategyDef {
  return {
    ...def,
    reasonKeyFor: (r): LabelKey | null => (r.params.chased === true ? 'STRAT_WAIT_CHASED' : def.reasonKeyFor?.(r) ?? null),
    detect(candles, ctx) {
      return chaseChecked(def, def.detect(candles, ctx), candles);
    },
  };
}
