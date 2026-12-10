// Pure calculation for the P&L calculator, extracted from components/PnLCalc.tsx so QA's unit tests can import it directly.

export type PnLDir = 'long' | 'short';

export interface PnLResult {
  pnl:      number;
  pnlPct:   number;
  roe:      number;
  notional: number;
  quantity: number;
  /** The exit is past the point where the margin is gone (F3, math hunt #1651): the position would have been liquidated first, so the loss is the margin and no more. */
  liquidated: boolean;
}

export function calcPnl(dir: PnLDir, entry: number, exit: number, margin: number, lev: number): PnLResult | null {
  if (entry <= 0 || exit <= 0 || margin <= 0 || lev <= 0) return null;
  const notional = margin * lev;
  const quantity = notional / entry;
  const raw      = dir === 'long' ? (exit - entry) * quantity : (entry - exit) * quantity;
  const liquidated = raw <= -margin;
  const pnl      = liquidated ? -margin : raw;
  const pnlPct   = (pnl / margin) * 100;
  return { pnl, pnlPct, roe: pnlPct, notional, quantity, liquidated };
}
