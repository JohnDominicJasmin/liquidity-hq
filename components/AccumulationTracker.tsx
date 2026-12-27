'use client';
import { useMemo } from 'react';
import { fundingBandOf } from '@/lib/fundingBands';
import { useMarket, COINS, CoinId, CoinData, fmtPrice, COIN_DEC } from '@/lib/marketStore';
import { SkeletonBar } from './Skeleton';
import Tip from '@/components/Tip';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { cvdSourceExists } from '@/lib/cvdRule';

/* ── Accumulation score ─────────────────────────────────────────────────────
   Detects coins being quietly loaded BEFORE the move: price still flat while
   smart-money footprints stack up (CVD absorption, aggressive taker buys,
   open interest building, whales positioned long, crowd not yet paying
   attention via funding). High score = stealth accumulation phase. */

interface AccumRow {
  id: CoinId;
  score: number;
  price: number;
  change: number;
  reasons: string[];
  /** #661: how many of the score's inputs had data, and how many there are.
   *  Carried so a partial score is distinguishable from a complete one.
   *  Not yet displayed - see the note at the return in scoreCoin. */
  inputsPresent: number;
  inputsTotal: number;
  /** How many signals beyond the baseline fired: buying outpacing selling, taker buys of 55% or more, open interest building, shorts paying, whales 55% long or more, volume waking. A flat price, calm funding and a 52-55% whale share are the baseline. */
  footprints: number;
}

function scoreCoin(id: CoinId, d: CoinData | undefined): AccumRow | null {
  if (!d?.price) return null;

  /* Refuse to score without a price change, rather than defaulting it (#661).
     This was `Math.abs(d.change ?? 0)`, and 0 is the one value that is not a
     neutral default here - it sits in the centre of the "flat" band. A coin
     with no change data therefore did three wrong things at once: it survived
     the > 3.5 filter that exists to exclude it, it took the MAXIMUM 20 of
     section 1, and it pushed the literal string 'Price flat' into the reasons
     the card renders. Missing data did not weaken the claim, it manufactured
     the strongest one.
     Same handling as lib/distribution.ts:36, which returns null when its own
     gating input is absent instead of substituting a value. */
  if (d.change == null) return null;
  const chg = Math.abs(d.change);
  // Already moving hard - the accumulation window is over
  if (chg > 3.5) return null;

  /* A taker ratio from the 500-trade sample (Bybit-only coins, seconds to minutes long) is not scored and not counted as read, as in the squeeze score (path 12 hunt). */
  const taker = d.takerBasis === 'trades' ? null : d.takerBuyRatio;

  let score = 0;
  let footprints = 0;
  const reasons: string[] = [];

  // 1 - Quiet price (max 20): the stealth ingredient
  if      (chg <= 1) { score += 20; reasons.push('Price flat'); }
  else if (chg <= 2) { score += 14; reasons.push('Price quiet'); }
  else               { score += 8; }

  // 2 - Smart buying (max 30): someone absorbing sells / lifting offers
  if (d.cvdDivergence === 'bullish') { score += 18; footprints++; reasons.push('CVD absorption'); }
  if (taker != null) {
    if      (taker >= 0.60) { score += 12; footprints++; reasons.push(`${Math.round(taker * 100)}% taker buys`); }
    else if (taker >= 0.55) { score += 8;  footprints++; reasons.push(`${Math.round(taker * 100)}% taker buys`); }
  }

  // 3 - Positions building (max 20): open interest rising into flat price
  if      (d.oiTrend === 'strong_up') { score += 20; footprints++; reasons.push('OI building'); }
  else if (d.oiTrend === 'weak_up')   { score += 10; footprints++; reasons.push('OI drifting up'); }

  // 4 - Crowd asleep (max 15): funding neutral-to-negative = longs not crowded yet
  if (d.fundingRate != null) {
    const fb = fundingBandOf(d.fundingRate);   // the one band set (lib/fundingBands.ts)
    if (fb === 'neutral') { score += 15; reasons.push('Funding calm'); }
    else if (fb === 'mildNeg' || fb === 'heavyNeg') { score += 10; footprints++; reasons.push('Shorts paying'); }
  }

  // 5 - Whales positioned (max 15): Binance top-trader dollar-weighted longs
  if (d.bnWhaleLongRatio != null) {
    if      (d.bnWhaleLongRatio >= 0.55) { score += 15; footprints++; reasons.push(`Whales ${Math.round(d.bnWhaleLongRatio * 100)}% long`); }
    else if (d.bnWhaleLongRatio >= 0.52) { score += 8;  reasons.push(`Whales ${Math.round(d.bnWhaleLongRatio * 100)}% long`); }
  }

  // Bonus - volume waking up without a price move yet
  if (d.volRatio != null && d.volRatio >= 1.3) { score += 5; footprints++; reasons.push(`Vol ${d.volRatio.toFixed(1)}x`); }

  /* How many of the score's independent inputs actually had data (#661).
     47 of the 100 points sit behind `!= null` guards - takerBuyRatio 12,
     fundingRate 15, bnWhaleLongRatio 15, volRatio 5 - against a MIN_SCORE of
     45, so more than the display threshold can drop out with nothing in the
     output to say it did.
     Counted from the inputs rather than incremented inside the branches on
     purpose: this measures how much was KNOWN, not how much FIRED. A funding
     rate that was read and scored nothing is complete data; an absent one is
     not, and the two are indistinguishable from the score alone.
     Modelled on lib/marketStore.ts:290, which already refuses to label unless
     >= 2 independent signals agree - the correct handling already exists in
     this repo, one file over from the two scorers that lack it.
     Rendered as of #661's ruling: show the score, disclose the completeness.
     Not withheld and not re-weighted - a partial score keeps its signal while
     admitting the gap. The chip appears only when present < total. */
  /* INPUTS ARE COUNTED BY THE DATA THAT ARRIVED, NOT BY THE SIGNAL (#1651 scanners hunt): cvdDivergence and oiTrend are null in their normal quiet state, so counting them said "partial" on almost every row. The CVD and open-interest readings themselves are the inputs. */
  /* A coin that cannot have a CVD (no Binance candles, lib/cvdRule.ts) is not missing one: the input is left out of the count, not counted absent. */
  const INPUTS = [d.change, ...(cvdSourceExists(id) ? [d.cvd] : []), taker, d.oi, d.fundingRate, d.bnWhaleLongRatio, d.volRatio];
  const inputsPresent = INPUTS.filter(v => v != null).length;

  return {
    id, score: Math.min(100, score), price: d.price, change: d.change, reasons,
    inputsPresent, inputsTotal: INPUTS.length, footprints,
  };
}

/* The reasons are built as English ids (they key the chips and are what the rows carry); the screen translates them here (#1185). */
const REASON_KEYS: Record<string, LabelKey> = {
  'Price flat': 'ACCUMULATION_REASON_PRICE_FLAT', 'Price quiet': 'ACCUMULATION_REASON_PRICE_QUIET', 'CVD absorption': 'ACCUMULATION_REASON_CVD',
  'OI building': 'ACCUMULATION_REASON_OI_BUILDING', 'OI drifting up': 'ACCUMULATION_REASON_OI_DRIFTING', 'Funding calm': 'ACCUMULATION_REASON_FUNDING_CALM',
  'Shorts paying': 'ACCUMULATION_REASON_SHORTS_PAYING',
};
function reasonText(reason: string, t: (k: LabelKey, v?: Record<string, string | number>) => string): string {
  const fixed = REASON_KEYS[reason];
  if (fixed) return t(fixed);
  let m = reason.match(/^(\d+)% taker buys$/);
  if (m) return t('ACCUMULATION_REASON_TAKER', { n: m[1] });
  m = reason.match(/^Whales (\d+)% long$/);
  if (m) return t('ACCUMULATION_REASON_WHALES', { n: m[1] });
  m = reason.match(/^Vol ([\d.]+)x$/);
  if (m) return t('ACCUMULATION_REASON_VOL', { x: m[1] });
  return reason;
}

const MIN_SCORE = 45;
/** A COIN IS LISTED ONLY WITH AT LEAST TWO SIGNALS BEYOND THE BASELINE (#1651 scanners hunt, PM 2026-12-10). A flat price, calm funding and a whale share of 52-55% are what most coins show most of the time; they alone reached 45. */
const MIN_FOOTPRINTS = 2;
const MAX_ROWS  = 6;

export default function AccumulationTracker() {
  const { store, selectCoin } = useMarket();
  const { t } = useLabels();

  const rows = useMemo<AccumRow[]>(() => {
    return COINS
      .map(id => scoreCoin(id, store.coins[id]))
      .filter((r): r is AccumRow => r != null && r.score >= MIN_SCORE && r.footprints >= MIN_FOOTPRINTS)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ROWS);
  }, [store.coins]);

  /* SIX COINS ON THE SAME SCORE LOOK LIKE PLACEHOLDER DATA (PM audit), so a tie of three or more is said once: "6 coins tie at 58". */
  const tie = useMemo(() => {
    if (rows.length < 3) return null;
    const counts = new Map<number, number>();
    for (const r of rows) counts.set(r.score, (counts.get(r.score) ?? 0) + 1);
    let best: { score: number; n: number } | null = null;
    for (const [score, n] of counts) if (n >= 3 && (!best || n > best.n)) best = { score, n };
    return best;
  }, [rows]);

  /* All three bands are tokens now (#787). The middle one was the literal
     #a3e635 between two tokens, so it alone did not follow the theme - 1.15:1
     on this card in terminal light, against 12.98 in the dark it was picked
     for. A ternary of three colours reads as one ramp; two of them adapted and
     one did not, and nothing failed. */
  const scoreCol = (s: number) => s >= 75 ? 'var(--green)' : s >= 60 ? 'var(--score-mid)' : 'var(--amber)';

  /* NO PRICE FROM ANY SOURCE AND THE READ FAILED: the whole card is left out instead of printing a failure sentence (failure-text audit A7). It returns when a price lands. */
  if (rows.length === 0 && store.pricesFailed && !COINS.some(id => store.coins[id]?.price != null)) return null;

  return (
    <div style={{
      background: 'linear-gradient(180deg, var(--bg2) 0%, var(--bg1) 100%)',
      border: '0.5px solid var(--bdr)', borderRadius: 'var(--radius-card)',
      marginBottom: 8, overflow: 'hidden', boxShadow: 'var(--nm-raise-sm)',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '10px 14px 2px' }}>
        <span style={{
          fontFamily: 'var(--font-mono), monospace', fontSize: 'var(--fs-micro)', fontWeight: 600,
          color: 'var(--txt3)',
        }}>
          <Tip width={270} text={t('ACCUMULATION_TRACKER_TOOLTIP')}>
            {t('ACCUMULATION_TRACKER_TITLE')}
          </Tip>
        </span>
        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('ACCUMULATION_TRACKER_SUBTITLE')}{tie ? `, ${t('ACCUMULATION_TRACKER_TIES', { n: tie.n, score: tie.score })}` : ''}</span>
      </div>

      {/* "Nothing found" only once something has arrived (#1185) - a cold store used to state a
          result it had not computed. A FAILED read still looks like a cold one, because
          the store now carries `pricesFailed` (#1263), so all three cases are distinguishable: this separates "no data yet"
          from "data arrived and found nothing", which is the reachable half. */}
      {rows.length === 0 && !COINS.some(id => store.coins[id]?.price != null) ? (
        /* THE SAME 245 PX AS THE EMPTY RESULT BELOW (#2902, /scanner CLS 0.18 phone, 0.34 laptop): this waiting card was about 72 px, and when the prices landed it grew to the 245 px the card already reserves for an empty result (or about 277 with rows), moving every card under it. Measured sizes are in the comment below. */
        <div className="empty-state" style={{ minHeight: 245 }}><SkeletonBar width={180} height={13} style={{ margin: '0 auto' }} /></div>
      ) : rows.length === 0 ? (
        /* minHeight holds the space the rows will occupy.

           Without it this card was 72px while prices were still arriving and
           277px once they had, and all five cards below it moved 205px down
           the page at that moment.

           Measured rather than guessed: with the reservation the empty card
           sat at 222px against a loaded 277px, so 245 closes the remaining
           55px. Sized to the typical loaded height rather than a maximum -
           over-reserving would leave a visible gap on a genuinely empty
           result, which is a real state here (no coin scores >= 45). */
        <div style={{
          padding: '10px 14px 12px', fontSize: 'var(--fs-caption)', color: 'var(--txt3)',
          minHeight: 245,
        }}>
          {t('ACCUMULATION_TRACKER_EMPTY')}
        </div>
      ) : (
        <div style={{ padding: '6px 8px 8px' }}>
          {rows.map(r => (
            <div
              key={r.id}
              className="trk-row"
              style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                padding: '7px 8px', borderRadius: 8, cursor: 'pointer',
                background: store.selectedCoin === r.id ? 'var(--accent-bg)' : 'transparent',
                border: `0.5px solid ${store.selectedCoin === r.id ? 'var(--accent-bdr)' : 'transparent'}`,
                textAlign: 'left', transition: 'background .15s',
              }}
              onMouseEnter={e => { if (store.selectedCoin !== r.id) e.currentTarget.style.background = 'rgba(26,122,255,0.05)'; }}
              onMouseLeave={e => { if (store.selectedCoin !== r.id) e.currentTarget.style.background = 'transparent'; }}
            >
              <button
                type="button"
                className="trk-main"
                onClick={() => selectCoin(r.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, padding: 0, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit' }}
              >
              <span style={{
                fontFamily: 'var(--font-mono), monospace', fontSize: 'var(--fs-caption)', fontWeight: 700,
                color: 'var(--txt)', width: 52, flexShrink: 0,
              }}>
                {r.id.toUpperCase()}
              </span>
              <span style={{
                fontFamily: 'var(--font-mono), monospace', fontSize: 'var(--fs-data)', fontWeight: 700,
                color: scoreCol(r.score), width: 34, flexShrink: 0, fontVariantNumeric: 'tabular-nums',
              }}>
                {r.score}
              </span>
              <div style={{ width: 52, height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.07)', flexShrink: 0 }}>
                <div style={{ width: `${r.score}%`, height: '100%', borderRadius: 2, background: scoreCol(r.score) }} />
              </div>
              <span className="trk-reasons" style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
                {r.reasons.slice(0, 4).map(reason => reasonText(reason, t)).join(', ')}
              </span>
              <span className="at-price" style={{
                fontFamily: 'var(--font-mono), monospace', fontSize: 'var(--fs-data)', color: 'var(--txt2)',
                flexShrink: 0, fontVariantNumeric: 'tabular-nums',
              }}>
                ${fmtPrice(r.price, COIN_DEC[r.id])}
              </span>
              <span className="at-change" style={{
                fontSize: 'var(--fs-caption)', fontWeight: 600, flexShrink: 0, width: 48, textAlign: 'right',
                color: r.change >= 0 ? 'var(--green)' : 'var(--red)', fontVariantNumeric: 'tabular-nums',
              }}>
                {r.change >= 0 ? '+' : ''}{r.change.toFixed(2)}%
              </span>
              </button>
              {/* #661: the score renders, and says what it was built from -
                  the owner's ruling was disclose, not withhold or re-weight.
                  Only when incomplete. A row that always ended "7 of 7"
                  would train people to stop reading it, which is why
                  `partial` and data-spark are omitted when there is nothing
                  to report.
                  Both scorers are purely additive - every branch is
                  `score += N` - so a missing input can only have LOWERED the
                  number. The score is therefore a floor, which is what the
                  tooltip says. */}
              {r.inputsPresent < r.inputsTotal && (
                <Tip width={250} text={t('SCORE_INPUTS_PARTIAL_TIP', { present: String(r.inputsPresent), total: String(r.inputsTotal) })}>
                  <span style={{
                    fontFamily: 'var(--font-mono), monospace',
                    fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt3)',
                    background: 'transparent', border: '0.5px dashed var(--bdr)',
                    borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap',
                  }}>
                    {t('SCORE_INPUTS_PARTIAL', { present: String(r.inputsPresent), total: String(r.inputsTotal) })}
                  </span>
                </Tip>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
