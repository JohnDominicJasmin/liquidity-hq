// Distribution detector - the mirror image of the Accumulation Tracker.
// Scores how strongly the footprints say big players are EXITING into strength
// (taking profit): sellers hitting bids while price is still up, open interest
// unwinding into the rally, top-trader positioning leaning out, retail still
// paying positive funding (buying what the whales are selling), and heavy
// sell-side volume.
//
// Pure module - no React, no fetch - shared by the Dashboard card, the Arena
// chip + AI context, and the server-side Telegram alert so all three surfaces
// apply exactly the same rules. Without wallet-level on-chain data this is an
// inference from derivatives + flow, not a literal "whale wallet moved" alert;
// the run-up gate keeps it from firing on ordinary red days.

export interface DistributionInputs {
  change24hPct:   number | null;   // 24h % move - distribution needs prior strength
  /** Sellers into strength over the last closed 12 hours (lib/cvdRule.ts, the same rule as the Telegram alert): true = price up 1%+ while
   *  takers net selling, false = read and not seen, null = unknown. Row 225: it was the hourly CVD divergence, whose null meant both. */
  sellers12h:     boolean | null;
  takerBuyRatio:  number | null;   // 0–1 · low = aggressive sellers hitting bids
  /** 'trades' = the last-500-trades sample of a Bybit-only coin (seconds to minutes): it is counted as MISSING here, as the squeeze score does (S11). */
  takerBasis?:    'candles' | 'trades';
  oiTrend:        'strong_up' | 'weak_up' | 'strong_down' | 'weak_down' | null;
  whaleLongRatio: number | null;   // top-trader dollar-weighted long share (0–1)
  fundingRatePct: number | null;   // funding in percent units (0.045 = +0.045%)
  volRatio:       number | null;   // current volume / 20-period average
  priceBelowVwap: boolean | null;  // still green on the day but trading under VWAP
}

export interface DistributionScore {
  score:   number;    // 0–100
  reasons: string[];
  label:   'Distribution' | 'Early distribution' | 'Quiet';
  /** #661: how many of the eight inputs had data. Carried, not yet displayed -
   *  a partial score must be distinguishable from a complete one. */
  inputsPresent: number;
  inputsTotal:   number;
  /** #673: the highest score these inputs could have produced, capped at 100.
   *  A caller gating on an absolute threshold must scale it by this, or it is
   *  comparing a partial score against a bar set for a complete one. */
  scoreableMax: number;
}

/* Gate: profit-taking is only meaningful after strength. Coins that haven't run
   have nothing for big players to take profit ON - no run-up, no signal. */
const MIN_RUNUP_PCT = 1.5;

export function computeDistributionScore(d: DistributionInputs): DistributionScore | null {
  if (d.change24hPct == null || d.change24hPct < MIN_RUNUP_PCT) return null;

  /* A taker ratio from the 500-trade sample is not scored and not counted as present (path 12 hunt): the same rule the squeeze score applies. */
  const taker = d.takerBasis === 'trades' ? null : d.takerBuyRatio;

  let score = 0;
  const reasons: string[] = [];

  // 1 - Sellers into strength (max 25): the classic distribution tell -
  //     price still rising while cumulative delta turns net-sell.
  if (d.sellers12h === true) { score += 25; reasons.push('Sellers into strength'); }

  // 2 - Aggressive sell flow (max 15): takers hitting bids while price is up
  if (taker != null) {
    if      (taker <= 0.40) { score += 15; reasons.push(`${Math.round((1 - taker) * 100)}% taker sells`); }
    else if (taker <= 0.46) { score += 10; reasons.push(`${Math.round((1 - taker) * 100)}% taker sells`); }
  }

  // 3 - Positions unwinding (max 8): open interest and price BOTH falling over the hour (lib/oiTrend1h.ts 'weak_down' = long exits).
  //     'weak_up' is open interest falling while price RISES, which that file calls short covering: shorts closing, not longs leaving into strength. It scores
  //     nothing here (path 12 hunt: it used to score 20 as "Longs exiting into rally", the opposite of what the data says).
  if (d.oiTrend === 'weak_down') { score += 8; reasons.push('Positions unwinding'); }

  // 4 - Whales leaning out (max 15): top-trader dollar-weighted positioning
  if (d.whaleLongRatio != null) {
    if      (d.whaleLongRatio <= 0.45) { score += 15; reasons.push(`Whales ${Math.round(d.whaleLongRatio * 100)}% long`); }
    else if (d.whaleLongRatio <= 0.48) { score += 9;  reasons.push(`Whales ${Math.round(d.whaleLongRatio * 100)}% long`); }
  }

  // 5 - Retail still euphoric (max 15): positive funding = crowd buying what
  //     the big players are selling to them
  if (d.fundingRatePct != null) {
    // SCORING-ENGINE CUT-OFF (PM 2026-12-10): this detects an extreme for this model's score, a different job from the display bands the screens share (lib/fundingBands.ts); deliberately not moved to them.
    if      (d.fundingRatePct >= 0.03) { score += 15; reasons.push('Retail longs paying'); }
    else if (d.fundingRatePct >= 0.01) { score += 8;  reasons.push('Funding positive'); }
  }

  // 6 - Heavy sell-side volume (max 10): volume spike with sellers dominant
  if (d.volRatio != null && d.volRatio >= 1.5 && taker != null && taker <= 0.48) {
    score += 10; reasons.push(`Vol ${d.volRatio.toFixed(1)}x on sells`);
  }

  // 7 - VWAP lost (max 5): green on the day but distribution pushed price
  //     under the session's volume-weighted average
  if (d.priceBelowVwap === true) { score += 5; reasons.push('Lost VWAP'); }

  const capped = Math.min(100, score);
  const label: DistributionScore['label'] =
    capped >= 70 ? 'Distribution' : capped >= 45 ? 'Early distribution' : 'Quiet';

  /* Input completeness (#661). 55 of the 100 points sit behind `!= null`
     guards here - takerBuyRatio 15, whaleLongRatio 15, fundingRatePct 15, and
     the volRatio/takerBuyRatio pair 10 - against labels at 70 and 45.
     That matters more here than in the accumulation tracker, because the
     output is a LABEL. Dropping 55 moves a genuine 'Distribution' to 'Quiet',
     which is not a weakened claim but the opposite one.
     `!= null` rather than truthiness: priceBelowVwap === false is data, and
     a funding rate of exactly 0 is a reading, not an absence.
     NOT RENDERED YET - the presentation of a partial score is the owner's
     ruling. See components/AccumulationTracker.tsx for the twin. */
  const INPUTS = [
    d.change24hPct, d.sellers12h, taker, d.oiTrend,
    d.whaleLongRatio, d.fundingRatePct, d.volRatio, d.priceBelowVwap,
  ];
  const inputsPresent = INPUTS.filter(v => v != null).length;

  /* #673: POINTS, not inputs. inputsPresent counts fields; a threshold needs
     the score those fields could have reached, and the sections are not equal -
     cvd is worth 25 and VWAP 5.

     Each term is a section's maximum, added only when the input gating that
     section is present. Section 6 needs BOTH volRatio and takerBuyRatio, so it
     is unreachable if either is missing.

     THE CAP IS NOT COSMETIC. The section maxima sum to 105 while `score` is
     capped at 100, so there are 5 points of headroom: losing VWAP alone leaves
     the reachable maximum at 100 and changes nothing. The gate only moves once
     a SECOND input drops.

     That headroom is why this was invisible, and why #673 as I first wrote it
     was wrong - I said the Telegram caller had been scoring out of 95 since it
     was written. It has been scoring out of a true 100. The defect is real but
     it only bites when something else is also missing, which is the current
     staging state rather than the permanent baseline. */
  const scoreableMax = Math.min(100,
    (d.sellers12h     != null ? 25 : 0) +
    (taker            != null ? 15 : 0) +
    (d.oiTrend        != null ? 8 : 0) +
    (d.whaleLongRatio != null ? 15 : 0) +
    (d.fundingRatePct != null ? 15 : 0) +
    (d.volRatio != null && taker != null ? 10 : 0) +
    (d.priceBelowVwap != null ? 5 : 0),
  );

  return { score: capped, reasons, label, inputsPresent, inputsTotal: INPUTS.length, scoreableMax };
}

export function distributionColor(score: number): string {
  return score >= 75 ? 'var(--red)' : score >= 60 ? 'var(--orange)' : 'var(--amber)';
}
