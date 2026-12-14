/* ONE FUNDING BAND SET FOR THE WHOLE APP (#1651 scanners hunt, PM 2026-12-10). Five places used five different cut-offs for the same number (the dashboard words, the Funding page, the squeeze score, the Markets signal,
 * the accumulation tracker), so one coin could be "Mildly negative", "Shorts crowded" and "no signal" at once. The band is the one the market read already used (lib/marketRead.ts readFundingSide):
 * +0.01% per 8 hours is the exchanges' default rate, so from -0.005% up to +0.02% says nothing about which side is crowded.
 *
 *   heavyPos   +0.05% or more          (longs pay heavily)
 *   mildPos    +0.02% up to +0.05%     (longs pay)
 *   neutral    -0.005% up to +0.02%    (nobody pays a premium)
 *   mildNeg    below -0.005% down to -0.03% exclusive (shorts pay)
 *   heavyNeg   -0.03% or less          (shorts pay heavily)
 *
 * Everything that reads a funding rate goes through fundingBandOf. Pure, import-free. */
export type FundingBandId = 'heavyPos' | 'mildPos' | 'neutral' | 'mildNeg' | 'heavyNeg';

/** The edges, in percent per 8 hours. */
export const FUNDING_EDGES = { heavyPos: 0.05, pos: 0.02, neg: -0.005, heavyNeg: -0.03 } as const;

export function fundingBandOfPct(pct: number): FundingBandId {
  if (pct >= FUNDING_EDGES.heavyPos) return 'heavyPos';
  if (pct >= FUNDING_EDGES.pos) return 'mildPos';
  if (pct <= FUNDING_EDGES.heavyNeg) return 'heavyNeg';
  if (pct < FUNDING_EDGES.neg) return 'mildNeg';
  return 'neutral';
}

/** THE LONG / SHORT SHARE EDGES, one set for every screen that calls an account share crowded: from 58% a side is leaning (mild), from 65% it is heavy (path 13 hunt). */
export const SHARE_EDGES = { mild: 0.58, heavy: 0.65 } as const;

/** `rate` is the decimal funding rate per 8 hours (0.0001 = 0.01%). */
export const fundingBandOf = (rate: number): FundingBandId => fundingBandOfPct(rate * 100);
