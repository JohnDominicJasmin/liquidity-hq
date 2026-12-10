// Pure calculation for the Liquidation calculator, extracted from components/LiquidationCalc.tsx so QA's unit tests can import it directly.
// The formula is unchanged (first order, isolated margin, no fees): long = entry x (1 - 1/leverage + maintenance), short = entry x (1 + 1/leverage - maintenance).

export type LiqDir = 'long' | 'short';

export interface LiqResult {
  liqPrice:    number;
  distUSD:     number;
  distPct:     number;
  initMargin:  number;
  maintMargin: number;
  notional:    number;
}

/** The highest leverage the margin rate allows: 1 / rate. At or above it the position is liquidated the moment it opens. */
export function maxLeverageFor(mmrPct: number): number {
  return mmrPct > 0 ? 100 / mmrPct : Infinity;
}

/** null: an input is missing or not above zero. 'over': the leverage is at or above 1 / maintenance rate (F1, math hunt #1651): the formula would put the liquidation price
 *  on the wrong side of entry (a long liquidated above where it opened), so no price is given. */
export function calcLiquidation(entry: number, margin: number, lev: number, mmr: number, dir: LiqDir): LiqResult | 'over' | null {
  if (entry <= 0 || margin <= 0 || lev <= 0 || mmr <= 0) return null;
  if (lev >= maxLeverageFor(mmr)) return 'over';
  const notional   = margin * lev;
  const initMargin = margin;
  const maintMargin = notional * (mmr / 100);
  const liqPrice = dir === 'long'
    ? entry * (1 - 1 / lev + mmr / 100)
    : entry * (1 + 1 / lev - mmr / 100);
  if (liqPrice <= 0) return null;
  const distUSD = Math.abs(entry - liqPrice);
  const distPct = (distUSD / entry) * 100;
  return { liqPrice, distUSD, distPct, initMargin, maintMargin, notional };
}
