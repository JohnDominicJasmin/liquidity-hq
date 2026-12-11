import { fundingBandOf } from './fundingBands.ts';

/* THE BRIEFING'S "NOTABLE SIGNALS", IN ONE PLACE (path 13 hunt, PM 2026-12-12). The page lists these as chips and the AI summary is told the same list with the same cut-offs, so
   the paragraph "what stands out" cannot name a reading the page does not show, or miss one it does. This module only decides WHICH readings are notable; the page turns each into a
   translated chip and the AI line is written in English from the same objects. */

export type NotableKind = 'rsi_high' | 'rsi_low' | 'funding_pos' | 'funding_neg' | 'volume' | 'oi_up' | 'oi_down' | 'cvd_bull' | 'cvd_bear';
export interface Notable { kind: NotableKind; /** The reading itself where it has one: RSI, funding in percent per 8 h, volume ratio. */ value?: number }

/** The cut-offs, stated to the AI and used by the page: RSI is the 15-minute RSI; funding is "heavy" by the one band set (lib/fundingBands.ts); volume is against its 20-candle average. */
export const NOTABLE_RSI_HIGH = 70;
export const NOTABLE_RSI_LOW = 30;
export const NOTABLE_VOLUME_RATIO = 1.5;

export interface NotableInput {
  rsi14?: number | null;
  fundingRate?: number | null;
  volRatio?: number | null;
  oiTrend?: 'strong_up' | 'weak_up' | 'strong_down' | 'weak_down' | null;
  cvdDivergence?: 'bullish' | 'bearish' | null;
}

export function notableSignals(c: NotableInput): Notable[] {
  const out: Notable[] = [];
  if (c.rsi14 != null) {
    if (c.rsi14 >= NOTABLE_RSI_HIGH) out.push({ kind: 'rsi_high', value: c.rsi14 });
    else if (c.rsi14 <= NOTABLE_RSI_LOW) out.push({ kind: 'rsi_low', value: c.rsi14 });
  }
  if (c.fundingRate != null) {
    const band = fundingBandOf(c.fundingRate);
    if (band === 'heavyPos') out.push({ kind: 'funding_pos', value: c.fundingRate * 100 });
    else if (band === 'heavyNeg') out.push({ kind: 'funding_neg', value: c.fundingRate * 100 });
  }
  if (c.volRatio != null && c.volRatio >= NOTABLE_VOLUME_RATIO) out.push({ kind: 'volume', value: c.volRatio });
  if (c.oiTrend === 'strong_up') out.push({ kind: 'oi_up' });
  else if (c.oiTrend === 'strong_down') out.push({ kind: 'oi_down' });
  if (c.cvdDivergence === 'bullish') out.push({ kind: 'cvd_bull' });
  else if (c.cvdDivergence === 'bearish') out.push({ kind: 'cvd_bear' });
  return out;
}

/** The same notable reading as one English phrase for the AI context. */
export function notableEnglish(n: Notable): string {
  switch (n.kind) {
    case 'rsi_high':    return `15-minute RSI ${Math.round(n.value ?? 0)} (70 or above)`;
    case 'rsi_low':     return `15-minute RSI ${Math.round(n.value ?? 0)} (30 or below)`;
    case 'funding_pos': return `funding +${(n.value ?? 0).toFixed(3)}% per 8 h (longs paying, 0.05% or above)`;
    case 'funding_neg': return `funding ${(n.value ?? 0).toFixed(3)}% per 8 h (shorts paying, -0.03% or below)`;
    case 'volume':      return `volume ${(n.value ?? 0).toFixed(1)}x its 20-candle average (1.5x or above)`;
    case 'oi_up':       return 'open interest rising with price over 60 minutes';
    case 'oi_down':     return 'open interest rising as price falls over 60 minutes';
    case 'cvd_bull':    return 'bullish CVD divergence';
    case 'cvd_bear':    return 'bearish CVD divergence';
  }
}
