import { fundingBandOf } from './fundingBands.ts';

/* THE ONE SQUEEZE ENGINE (path 12 hunt, PM 2026-12-12). The Scanner, the Markets grade, the dashboard and the Telegram alert all score "how one-sided is positioning" with
   this function, so the number a customer's alert threshold is compared with is the number the page shows for the same inputs. Until then the alert job had its own copy
   (funding and long share only, with the weak rungs the page dropped, and no two-signal gate), so a coin could alert at a score the Scanner called Balanced.

   Pure: no React, no fetch. Three independent inputs, counted by PRESENCE, and a direction is named only when at least two of them agree:
     1. funding rate         (max 40)  lib/fundingBands.ts edges: longs from +0.02% (22) and +0.05% (40), shorts below -0.005% (22) and from -0.03% (40)
     2. long/short share     (max 40)  from 58% (22) and 65% (40)
     3. taker buy/sell flow  (max 15)  the 2-hour candle window only; the 500-trade sample of Bybit-only coins is seconds to minutes long and is not scored (S11)
   Volume is a bonus (max 20) that lifts the score and is not a direction signal. These cut-offs are rules of thumb, not measured edges. */

export interface SqueezeInputs {
  /** Funding as a fraction per 8 h (0.0005 = 0.05%). */
  fundingRate?: number | null;
  longRatio?: number | null;
  shortRatio?: number | null;
  /** 0 to 1: buy volume over total volume. */
  takerBuyRatio?: number | null;
  /** 'trades' = the last-500-trades sample: present on the coin but NOT scored. */
  takerBasis?: 'candles' | 'trades';
  /** Current volume over its average. */
  volRatio?: number | null;
}

export interface SqueezeResult {
  score: number;
  dir: 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL';
  label: string;
  /** How many of the three inputs arrived, and their plain-word names (data presence, not threshold-crossing). */
  signalsPresent: number;
  present: string[];
  /** True only when at least two of the three inputs arrived. Below that `dir` is NEUTRAL as a placeholder: the coin is UNKNOWN, not balanced. */
  enough: boolean;
}

export function squeezeEngine(c: SqueezeInputs): SqueezeResult {
  const present: string[] = [];
  if (c.fundingRate != null) present.push('funding');
  if (c.longRatio != null && c.shortRatio != null) present.push('long/short');
  const takerScored = c.takerBuyRatio != null && c.takerBasis !== 'trades';
  if (takerScored) present.push('taker flow');

  let longRisk = 0;    // longs overleveraged: price dump incoming
  let shortRisk = 0;   // shorts overleveraged: price pump incoming
  let longSignals = 0; // count of independent sources confirming long risk
  let shortSignals = 0;

  // Signal 1: funding rate (max 40 pts)
  if (c.fundingRate != null) {
    const fb = fundingBandOf(c.fundingRate);
    if (fb === 'heavyPos')     { longRisk += 40; longSignals++; }
    else if (fb === 'mildPos') { longRisk += 22; longSignals++; }
    else if (fb === 'heavyNeg') { shortRisk += 40; shortSignals++; }
    else if (fb === 'mildNeg')  { shortRisk += 22; shortSignals++; }
  }

  // Signal 2: long/short share (max 40 pts)
  if (c.longRatio != null && c.shortRatio != null) {
    if (c.longRatio >= 0.65)       { longRisk += 40; longSignals++; }
    else if (c.longRatio >= 0.58)  { longRisk += 22; longSignals++; }
    else if (c.shortRatio >= 0.65) { shortRisk += 40; shortSignals++; }
    else if (c.shortRatio >= 0.58) { shortRisk += 22; shortSignals++; }
  }

  // Signal 3: taker buy/sell ratio (max 15 pts), the 2-hour candle window only
  if (takerScored && c.takerBuyRatio != null) {
    if (c.takerBuyRatio <= 0.38)      { longRisk += 15; longSignals++; }
    else if (c.takerBuyRatio <= 0.42) { longRisk += 8;  longSignals++; }
    else if (c.takerBuyRatio >= 0.62) { shortRisk += 15; shortSignals++; }
    else if (c.takerBuyRatio >= 0.58) { shortRisk += 8;  shortSignals++; }
  }

  // Volume spike: lifts the score only, never a direction signal
  const volBonus = c.volRatio != null
    ? (c.volRatio >= 2 ? 20 : c.volRatio >= 1.5 ? 12 : c.volRatio >= 1.2 ? 5 : 0)
    : 0;

  const dominant = Math.max(longRisk, shortRisk);
  const score = Math.min(100, dominant + (dominant > 10 ? volBonus : 0));

  const signalsPresent = present.length;
  /* A direction needs two agreeing inputs AND the dominant side at 40 points or more (S3): two weak readings (22 + 8, say) are not a setup. */
  if (longRisk > shortRisk && longSignals >= 2 && longRisk >= 40)
    return { score, dir: 'LONG_LIQ', label: 'Long-heavy', signalsPresent, present, enough: true };
  if (shortRisk > longRisk && shortSignals >= 2 && shortRisk >= 40)
    return { score, dir: 'SHORT_SQ', label: 'Short-heavy', signalsPresent, present, enough: true };
  /* FEWER THAN TWO INPUTS IS "NOT ENOUGH DATA", NOT "BALANCED" (S2). */
  if (signalsPresent < 2) return { score: 0, dir: 'NEUTRAL', label: 'Not enough data', signalsPresent, present, enough: false };
  return { score, dir: 'NEUTRAL', label: 'Balanced', signalsPresent, present, enough: true };
}

/** The highest score the engine can return: 40 + 40 + 15 = 95 from the three inputs, plus the 20-point volume bonus, capped at 100. */
export const SQUEEZE_ENGINE_MAX = 100;
