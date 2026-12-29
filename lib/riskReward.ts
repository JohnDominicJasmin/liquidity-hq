// Pure calculation for the Risk/Reward calculator, extracted from
// components/RiskRewardCalc.tsx so QA's unit tests can import it directly -
// a .tsx file with JSX can't be `import`ed by `node --test`. No behavior
// change from the extraction.

export interface RRResult {
  isLong:       boolean;
  slDist:       number;
  slPct:        number;
  tpDist:       number;
  tpPct:        number;
  rr:           number;
  ev:           number;
  breakevenWR:  number;
  tpOnWrongSide: boolean;
}

/** The win rate an R:R needs to break even over many trades, before fees: 1 / (1 + R:R), in percent. ONE place for it (row 255): the Risk/Reward card and the
 *  Position Sizer show the same number for the same R:R, so their low-R:R lines agree (R:R 1 gives 50.0, R:R 1.2 gives 45.5). */
export function breakevenWinRate(rr: number): number {
  return (1 / (1 + rr)) * 100;
}

/** The break-even win rate as the cards print it: one decimal. */
export function fmtBreakeven(rr: number): string {
  return breakevenWinRate(rr).toFixed(1);
}

export function calcRiskReward(entry: number, sl: number, tp: number, wr: number): RRResult | null {
  if (entry <= 0 || sl <= 0 || tp <= 0 || sl === entry || tp === entry) return null;
  const isLong = entry > sl;
  // #1309 item 15: a TP is only a real profit target when it sits beyond
  // entry in the trade's own direction. This used Math.abs(tp - entry)
  // unconditionally, so a TP placed on the STOP side of entry (a loss, not
  // a target) still produced a positive tpDist and was scored as reward -
  // a positive R:R and expected value for what is actually a losing setup.
  const tpOnWrongSide = isLong ? tp <= entry : tp >= entry;
  const slDist = Math.abs(entry - sl);
  const tpDist = Math.abs(tp - entry);
  const slPct  = (slDist / entry) * 100;
  const tpPct  = (tpDist / entry) * 100;
  const rr     = tpDist / slDist;
  /* A WIN RATE IS 0 TO 100 (F5, math hunt #1651): 150 or -20 typed by mistake gave an expected value on a rate that cannot exist. */
  const w      = Math.min(100, Math.max(0, wr)) / 100;
  const ev     = w * tpDist - (1 - w) * slDist;
  const breakevenWR = breakevenWinRate(rr);
  return { isLong, slDist, slPct, tpDist, tpPct, rr, ev, breakevenWR, tpOnWrongSide };
}
