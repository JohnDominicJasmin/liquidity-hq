// Confluence Score - combines signals that are already computed elsewhere on the
// Arena page into one weighted verdict, plus a separate macro/event risk overlay.
//
// Deliberately NOT one blended number: a technical score (EMA ribbon + order flow +
// multi-TF RSI) and a macro event ("FOMC in 40 minutes") operate on completely
// different scales and timeframes. Folding "CPI print in 2 hours" numerically into a
// per-coin technical score would produce fake precision - the technicals themselves
// haven't changed, only the risk of holding through the print has. So macro/event risk
// is surfaced as a separate caution flag that downgrades confidence in the technical
// verdict, the same way weakEdge downgrades the EMA Ribbon badge (see useEMAStrategy.ts).
//
// v1 scope: no candlestick/chart-pattern factor (would need a dedicated candle fetch
// this scorer doesn't have) and no news sentiment (headlines aren't tagged
// bullish/bearish anywhere in the codebase yet - would need Grok scoring with caching,
// a real v2 feature, not a keyword-matching stand-in).

import type { Bias } from '@/components/StopLossZone';
import type { RealYield } from './realYield.ts';
import type { LabelKey } from './labelKeys.ts';

// Mirrors app/api/econ-calendar/route.ts's CalEvent - kept local rather than imported
// since that file is a server route (matches the convention in app/econ-calendar/page.tsx).
export type CalEvent = { name: string; type: string; isoDate: string; impact: string };

// Directional factors vote bull/bear and add to the weighted score. Penalty factors
// (chop, divergence) never vote a direction - they only shrink the final score toward
// 0 when active, reducing confidence without claiming to know which way price goes.
export interface DirectionalFactor { kind: 'directional'; label: string; dir: 'bull' | 'bear' | 'neutral'; weight: number }
export interface PenaltyFactor     { kind: 'penalty';     label: string; active: boolean; weight: number }
export type ConfluenceFactorInput = DirectionalFactor | PenaltyFactor;

export interface ConfluenceResult {
  score: number;    // -100..100
  verdict: 'STRONG_BULL' | 'LEANING_BULL' | 'MIXED' | 'LEANING_BEAR' | 'STRONG_BEAR';
  factors: ConfluenceFactorInput[];
}

export function computeConfluence(factors: ConfluenceFactorInput[]): ConfluenceResult {
  let bullW = 0, bearW = 0, penaltyW = 0, directionalTotal = 0;
  for (const f of factors) {
    if (f.kind === 'penalty') { if (f.active) penaltyW += f.weight; continue; }
    directionalTotal += f.weight;
    if (f.dir === 'bull') bullW += f.weight;
    else if (f.dir === 'bear') bearW += f.weight;
  }
  // Denominator is the sum of the directional factors actually present rather
  // than a hardcoded constant - robust if the set of directional factors ever
  // changes. Today it's always EMA(30)+OrderFlow(25)+RSI(20)=75. Note GEX is a
  // PENALTY (regime modifier), not a directional vote, so it never enters here.
  let raw = directionalTotal > 0 ? ((bullW - bearW) / directionalTotal) * 100 : 0;
  // Penalties pull the score toward 0 (reduce confidence) without flipping direction.
  const shrink = Math.max(0, 1 - penaltyW / 100);
  raw *= shrink;
  const score = Math.max(-100, Math.min(100, Math.round(raw)));

  const verdict: ConfluenceResult['verdict'] =
    score >= 60  ? 'STRONG_BULL' :
    score >= 25  ? 'LEANING_BULL' :
    score <= -60 ? 'STRONG_BEAR' :
    score <= -25 ? 'LEANING_BEAR' : 'MIXED';

  return { score, verdict, factors };
}

/* ── Order Flow bias → confluence factor ── */
export function orderFlowFactor(bias: Bias): DirectionalFactor {
  return { kind: 'directional', label: 'Order Flow Setup', dir: bias === 'long' ? 'bull' : bias === 'short' ? 'bear' : 'neutral', weight: 25 };
}

/* ── Options gamma (GEX) → confluence REGIME MODIFIER (BTC-only) ──
   GEX tells you the ENVIRONMENT, not the direction - so it's a penalty (shrinks
   confidence), not a directional vote. In a LONG-gamma regime (net GEX ≥ 0)
   dealers hedge AGAINST moves and pin price: the market ranges/mean-reverts, so
   the trend-biased confluence signals (EMA ribbon, order flow) are less reliable
   → active penalty, dampen confidence. In SHORT-gamma (net GEX < 0) dealers
   AMPLIFY moves = trending, the signals run at full strength → inactive.
   (Deliberately NOT a max-pain directional vote: max-pain pull only bites near
   expiry and isn't reliable enough to move a trade bias.) */
export function gexRegimeFactor(netGex: number | null): PenaltyFactor {
  const longGamma = netGex != null && netGex >= 0;
  return { kind: 'penalty', label: 'Options Gamma (GEX)', weight: 12, active: longGamma };
}

/* ── Multi-TF RSI alignment (15m/1h/4h) → confluence factor. This is now the
   sole home for this signal - the standalone MultiTFAlignment card on
   Dashboard was removed since it was a full-card duplicate of this factor.
   ALIGNED MEANS IT (row 241, PM 2026-12-28): the factor votes only when at least two timeframes agree and none is against. One timeframe alone, or two
   against one, is a neutral vote: its 20 stays in the denominator like every other neutral directional factor (the caller still drops it when no RSI
   arrived at all). It used to vote the sign of the sum, so a single 15m RSI above 57 counted as "alignment". ── */
export function multiTfRsiFactor(rsi14: number | null, rsi1h: number | null, rsi4h: number | null): DirectionalFactor {
  const dir = (r: number | null) => r == null ? 0 : r > 57 ? 1 : r < 43 ? -1 : 0;
  const votes = [dir(rsi14), dir(rsi1h), dir(rsi4h)];
  const bull = votes.filter(v => v === 1).length, bear = votes.filter(v => v === -1).length;
  return { kind: 'directional', label: 'Multi-TF RSI Alignment', dir: bull >= 2 && bear === 0 ? 'bull' : bear >= 2 && bull === 0 ? 'bear' : 'neutral', weight: 20 };
}

export interface ReasonPart { key: LabelKey; vars?: Record<string, string | number>; whenKey?: LabelKey; whenN?: number }

/* ── Macro / event risk overlay - separate from the score above ── */
export interface MacroRisk {
  level: 'none' | 'caution' | 'danger';
  reasons: string[];
  /* The same reasons as label keys, one per entry of `reasons` and in the same order (null where a reason has no key), so the page can show them in its language (142qe3).
     `reasons` stays the English text the AI context and the Telegram message use. `whenKey` is a label that fills {when}. */
  reasonParts?: (ReasonPart | null)[];
  /* True when the verdict was computed from a calendar we cannot vouch for
     (#298). `level: 'none'` then means "nothing found in an incomplete set",
     which is not the same claim as "nothing scheduled" - and the two are
     indistinguishable to a reader unless one of them says so. */
  unknown?: boolean;
}

const EVENT_DANGER_MS = 30 * 60_000;
const EVENT_CAUTION_MS = 2 * 3600_000;

/* `stale` marks the CALENDAR as untrustworthy, not the events in it (#298).
 *
 * When the econ snapshot's writer stops, expired events are still filtered out
 * correctly - NewsProvider drops anything past 24h and the window below ignores
 * anything more than five minutes old. What breaks is the SET: a release
 * scheduled or corrected since the writer stopped is simply absent, so the
 * `upcoming` search below finds nothing and this returns `level: 'none'`.
 *
 * That is a false negative delivered with the same confidence as a true one -
 * the card says there is no macro risk, on a calendar that could not have told
 * us there was. Defaults to false so every existing caller is unaffected. */
export function computeMacroRisk(
  events: CalEvent[], jpyUsd: number | null, nowMs: number = Date.now(),
  stale = false, real10y: RealYield | null = null,
): MacroRisk {
  const reasons: string[] = [];
  const reasonParts: (ReasonPart | null)[] = [];
  let level: MacroRisk['level'] = 'none';

  const upcoming = events
    .map(e => ({ e, ms: new Date(e.isoDate).getTime() - nowMs }))
    .filter(x => x.ms >= -5 * 60_000 && x.ms <= EVENT_CAUTION_MS) // include events up to 5min past (release lag)
    .sort((a, b) => a.ms - b.ms);

  if (upcoming.length > 0) {
    const { e, ms } = upcoming[0];
    const mins = Math.round(ms / 60_000);
    const when = mins <= 0 ? 'releasing now' : mins < 60 ? `in ${mins}m` : `in ${(mins / 60).toFixed(1)}h`;
    const whenKeyOf: LabelKey = mins <= 0 ? 'CONFLUENCE_REASON_WHEN_NOW' : mins < 60 ? 'CONFLUENCE_REASON_WHEN_MIN' : 'CONFLUENCE_REASON_WHEN_HOUR';
    const whenN = mins < 60 ? mins : Number((mins / 60).toFixed(1));
    if (ms <= EVENT_DANGER_MS) {
      level = 'danger';
      reasons.push(`${e.name} ${when} - high-impact event within 30 min`);
      reasonParts.push({ key: 'CONFLUENCE_REASON_EVENT_DANGER', vars: { name: e.name }, whenKey: whenKeyOf, whenN });
    } else {
      level = 'caution';
      reasons.push(`${e.name} ${when}`);
      reasonParts.push({ key: 'CONFLUENCE_REASON_EVENT', vars: { name: e.name }, whenKey: whenKeyOf, whenN });
    }
  }

  if (jpyUsd != null) {
    if (jpyUsd >= 160) {
      level = 'danger';
      reasons.push(`USD/JPY ${jpyUsd.toFixed(1)} - at or above 160`);
      reasonParts.push({ key: 'CONFLUENCE_REASON_JPY_HIGH', vars: { rate: jpyUsd.toFixed(1) } });
    } else if (jpyUsd >= 158 && level !== 'danger') {
      level = 'caution';
      reasons.push(`USD/JPY ${jpyUsd.toFixed(1)} - between 158 and 160`);
      reasonParts.push({ key: 'CONFLUENCE_REASON_JPY_MID', vars: { rate: jpyUsd.toFixed(1) } });
    }
  }

  /* ── 10Y real yield (#311) - the rates backdrop, on its own line ─────────
   *
   * Sits beside the USD/JPY line and DOES NOT MOVE THE SCORE. The score comes
   * from computeConfluence(factors) and this never enters `factors`. That is
   * deliberate and was the explicit ask: the number people have learned to
   * read keeps meaning what it meant, and this adds context next to it rather
   * than silently re-weighting it.
   *
   * Only 'tightening' and 'unknown' surface here. This is the card's RISK band
   * - amber and red - and an easing real yield is a tailwind, not a risk.
   * Putting good news inside a warning box teaches people to read the colour as
   * decoration, which costs more than the missing line gains. 'neutral' is
   * silent for the same reason a quiet market needs no banner. */
  let yieldUnknown = false;
  /* IN THE PAGE'S LANGUAGE (row 168): these two lines had no label key (reasonParts null), so the card showed the English note in every language.
     They now carry keys built from the same numbers as the note; `reasons` keeps the English note for the AI read and the logs. */
  if (real10y) {
    if (real10y.signal === 'tightening') {
      if (level !== 'danger') level = 'caution';
      reasons.push(real10y.note);
      reasonParts.push(real10y.value != null && real10y.changeBp != null
        ? { key: 'CONFLUENCE_REASON_REAL_YIELD_TIGHT', vars: { value: real10y.value.toFixed(2), change: `${real10y.changeBp >= 0 ? '+' : ''}${real10y.changeBp}` } }
        : null);
    } else if (real10y.signal === 'unknown') {
      yieldUnknown = true;
      reasons.push(real10y.note);
      reasonParts.push(real10y.asOf != null && real10y.stale
        ? { key: 'CONFLUENCE_REASON_REAL_YIELD_STALE', vars: { days: Math.floor((nowMs - real10y.asOf) / 86_400_000) } }
        : { key: 'CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE' });
    }
  }

  /* THE CALENDAR'S OWN FINDING decides this, not the band's level (#1651, QA's econ-staleness cells).
     A stale calendar that still surfaced a real release has done its job for that release, so no note.
     But the USD/JPY line and the real-yield line above do not come from the calendar at all, and this
     used to wait for `level === 'none'`: ANY finding from those two hid the fact that the calendar
     could not be checked. Measured on the deployed qa tree: a 48-hour-old calendar rendered only
     "10Y real yield 2.78% (+12bp) - tighter conditions, headwind for risk", so the card said nothing
     about releases it had no way of seeing, on the day the yield happened to be moving.
     The note is now written whenever the calendar is stale and found nothing in the window. The LEVEL
     is untouched by it, and `unknown` (the quiet-band flag) still needs the level to be 'none'. */
  const calendarUnknown = stale && upcoming.length === 0;
  if (calendarUnknown) {
    reasonParts.push({ key: 'CONFLUENCE_REASON_CALENDAR_STALE' });
    reasons.push('Macro risk excludes the event calendar, which is out of date.');   // says what was used, no failure wording (PM 2026-11-20)
  }

  // Two independent things can be unmeasurable at once, and the band shows both
  // rather than letting whichever is checked first hide the other.
  if (level === 'none' && (calendarUnknown || yieldUnknown)) {
    return { level: 'none', unknown: true, reasons, reasonParts };
  }

  return { level, reasons, reasonParts };
}
