// Pure logic for the dashboard's "Market Read" hero - the single answer-first
// verdict that replaces the old RaidMeter + Smart Money Score + Sentiment
// Extremes stack. Kept framework-free so it's trivially testable and so the
// hero component stays presentation-only.
//
// Three inputs merged, each preserving its original math:
//  - Conditions score (0-100): session timing, day, Fear & Greed, funding
//    (was RaidMeter.calcRPM). Order-wall proximity was removed (#1651): on the
//    markets it was read for it was always "tight", so it carried no information.
//  - Smart Money (-N..+N): 6-signal composite, shown as one factor
//    (was SmartMoneyScore)
//  - Contrarian flag: fires only at sentiment extremes (was SentimentExtremesAlert)
import type { MarketStore } from '@/lib/marketStore';
import { fngWordFrom } from '@/lib/fng';
import { fundingBandOf, SHARE_EDGES } from '@/lib/fundingBands';
import { isGodTier, isPrime, isMonEvening, isLondon, isDead, getCurrentWindow } from '@/lib/session';

export type Band = 'good' | 'mid' | 'weak';
export type FundingSide = 'pos' | 'neg' | 'neu';

export interface Factor { key: string; label: string; value: string; sub?: string }
export interface Contrarian { dir: 'bull' | 'bear'; label: string; count: number; desc: string }
export interface MarketRead {
  /* PENDING (#1494): Fear & Greed or funding has not loaded yet. There is no
     score, no band and no verdict then - only a "reading" line - because the
     old defaults (F&G 50, funding 'neu') scored as real, pessimistic inputs and
     a cold load read "Weak setup - better to wait" at 40/100 before any data
     existed. `missing` names what is still loading. */
  pending: boolean;
  missing: Array<'fng' | 'funding'>;
  score: number | null;
  band: Band | null;
  verdict: string;
  sub: string;
  factors: Factor[];
  fundingSide: FundingSide;    // effective side used (after any manual override)
  autoFundingSide: FundingSide; // what the data alone says
  contrarian: Contrarian | null;
  /** The score's two directional inputs (Fear & Greed and funding) lean opposite ways (F12, PM 2026-12-10). The headline then says the signals are mixed, never that most agree. */
  mixed: boolean;
}

/* ── Smart Money composite (from SmartMoneyScore, 6 signals ±2 each) ── */
export function computeSmartMoney(store: MarketStore) {
  const coin = store.coins[store.selectedCoin];
  const s: number[] = [];

  const cb = store.cbPremiumPct;
  if (cb != null) s.push(cb > 0.05 ? 2 : cb > 0.01 ? 1 : cb < -0.05 ? -2 : cb < -0.01 ? -1 : 0);

  const flow = store.btcExchangeNetFlow;
  if (flow != null) s.push(flow > 100 ? -2 : flow > 50 ? -1 : flow < -100 ? 2 : flow < -50 ? 1 : 0);

  /* A taker ratio from the 500-trade sample (Bybit-only coins) is not a reading here, as in the squeeze score (path 12). */
  const taker = coin?.takerBasis === 'trades' ? null : coin?.takerBuyRatio;
  if (taker != null) { const b = Math.round(taker * 100); s.push(b >= 65 ? 2 : b >= 55 ? 1 : b <= 35 ? -2 : b <= 45 ? -1 : 0); }

  const oi = coin?.oiTrend;
  if (oi != null) s.push(oi === 'strong_up' ? 2 : oi === 'weak_up' ? 1 : oi === 'weak_down' ? -1 : -2);

  const fr = coin?.fundingRate;
  if (fr != null) { const p = fr * 100; s.push(p >= 0.05 ? -2 : p >= 0.02 ? -1 : p <= -0.03 ? 2 : p <= -0.01 ? 1 : 0); }

  const lr = coin?.longRatio;
  if (lr != null) { const l = Math.round(lr * 100); s.push(l >= 65 ? -2 : l >= 55 ? -1 : l <= 35 ? 2 : l <= 45 ? 1 : 0); }

  const total = s.reduce((a, b) => a + b, 0);
  const max = s.length * 2 || 12;
  /* NO INPUT LOADED IS NOT NEUTRAL (F14, PM 2026-12-10): with none of the six readings in, the total is 0 and the label used to be "Neutral", which is what a real even market reads. */
  /* ONE READING IS NOT ENOUGH FOR A WORD (QA, #3256): a single mild reading is a share of -50% of a possible 2, which would read "Bearish" under "1 of 6 read". Fewer than two readings say Not available, and the tile still says how many were read. */
  if (s.length < 2) return { total, max, label: 'Not available', available: false, read: s.length, of: 6 };
  /* THE LABEL SCALES TO THE READINGS THAT ARRIVED (path 13 hunt): the cut-offs were +-2 and +-5 whatever the count, so with two readings "Bullish" could never show and with six it could. The same shares of the possible total now apply (5 of 12 and 2 of 12),
     and the tile says how many of the six were read. */
  const share = total / max;
  const label = share >= 5 / 12 ? 'Bullish' : share >= 2 / 12 ? 'Leaning bull'
    : share <= -5 / 12 ? 'Bearish' : share <= -2 / 12 ? 'Leaning bear' : 'Neutral';
  return { total, max, label, available: true, read: s.length, of: 6 };
}

/* ── Contrarian flag (from SentimentExtremesAlert, fires at 2/3+) ── */
export function computeContrarian(store: MarketStore): Contrarian | null {
  const coin = store.coins[store.selectedCoin];
  if (!coin || store.fng == null || coin.fundingRate == null || coin.longRatio == null) return null;
  /* THE SHARED BANDS (path 13 hunt): funding is "heavy" at the edges lib/fundingBands.ts defines (+0.05% / -0.03%) and an account share at SHARE_EDGES.heavy (65%), the same ones the squeeze score and the sidebar use. It used its own 0.04 / -0.02 and 60 / 40. */
  const fng = store.fng, band = fundingBandOf(coin.fundingRate), longShare = coin.longRatio, shortShare = 1 - coin.longRatio;
  const bear = [fng >= 75, band === 'heavyPos', longShare >= SHARE_EDGES.heavy].filter(Boolean).length;
  const bull = [fng <= 25, band === 'heavyNeg', shortShare >= SHARE_EDGES.heavy].filter(Boolean).length;
  if (bear < 2 && bull < 2) return null;
  const isBear = bear >= bull, count = isBear ? bear : bull;
  return {
    dir: isBear ? 'bear' : 'bull',
    count,
    label: isBear ? 'Longs overcrowded' : 'Shorts overcrowded',
    desc: isBear
      ? (count >= 3 ? 'All 3 crowd signals show heavy long positioning.' : '2 of 3 crowd signals show heavy long positioning.')
      : (count >= 3 ? 'All 3 crowd signals show heavy short positioning.' : '2 of 3 crowd signals show heavy short positioning.'),
  };
}

/* THE FUNDING SIDE THE SCORE USES (F12b, PM 2026-12-10): +0.01% per 8 hours is the standard default rate on Binance and Bybit (the interest component), so a rate near it says nothing about
   which side is crowded. The band from -0.005% up to +0.02% reads as neutral; at or above +0.02% longs are paying, below -0.005% shorts are. classifyFunding keeps its own words for the pages that show a rate. */
export function readFundingSide(rate: number): FundingSide {
  const pct = rate * 100;
  if (pct >= 0.02) return 'pos';
  if (pct < -0.005) return 'neg';
  return 'neu';
}

/* ── The full read ── */
/** `partial`: score WITHOUT a funding rate the selected coin does not have (a coin with no perpetual never gets one), taken out of the
 *  maximum as well as out of the sum. Off by default: the read then waits for funding (#1494). The dashboard turns it on once its wait is over (#1185 D1). A missing Fear & Greed
 *  still has no read: it is global and recovers on its own. */
export function computeMarketRead(store: MarketStore, manualFund: FundingSide | null = null, opts: { partial?: boolean } = {}): MarketRead {
  const coin = store.coins[store.selectedCoin];

  /* An input that has not loaded is not scored (#1494). "Unknown reads as no"
     is the defect class: `store.fng ?? 50` and a missing funding rate read as
     'neu' used to score as Neutral F&G (12/25) and neutral funding (8/30, the
     lowest funding score). F&G and funding are too central to the score to
     leave out, so the read waits for them. A manual funding override counts as
     the funding input - the visitor has supplied it. */
  const missing: Array<'fng' | 'funding'> = [];
  if (store.fng == null) missing.push('fng');
  if (coin?.fundingRate == null && manualFund == null) missing.push('funding');
  const fng = store.fng;

  const autoFundingSide: FundingSide = coin?.fundingRate != null ? readFundingSide(coin.fundingRate) : 'neu';
  const fundingSide = manualFund ?? autoFundingSide;

  // Session detection MUST come from lib/session.ts, which anchors every
  // window to UTC. This block used to re-implement the same five windows
  // against the VIEWER'S local clock (`now.getHours()`), with thresholds that
  // were really wall-clock values in one fixed zone - so a trader in London hit the
  // "London Open" bonus at 15:00 London time, which is the NY session, while
  // the actual London window (07:00-10:00 UTC) scored nothing. Silently wrong
  // for everyone in a different zone, with no label anywhere to hint at it.
  // The two copies had already drifted apart (session.ts London = 07:00-10:00
  // UTC vs 15:00-18:00 local here), which is exactly why this is a call now
  // and not a second copy.
  const now = new Date();
  let timeScore = 10;
  /* THE SESSION NAME THE POINTS CAME FROM (path 13 hunt): the same ladder that scores it, so the tile can say which window the 30 points are. A window that scores the default 10 (NY, Pre-NY, Asia) shows its own name; hours in none show "Other hours". */
  const sessionName = isGodTier(now) ? 'God Tier' : isPrime(now) ? 'Prime' : isMonEvening(now) ? 'Mon Evening' : isLondon(now) ? 'London Open' : isDead(now) ? 'Dead Zone' : (getCurrentWindow(now)?.name ?? 'Other hours');
  if (isGodTier(now))         timeScore = 30;
  else if (isPrime(now))      timeScore = 26;
  else if (isMonEvening(now)) timeScore = 22;
  else if (isLondon(now))     timeScore = 16;
  else if (isDead(now))       timeScore = 2;

  // Day-of-week scoring is anchored to UTC too - the session windows above
  // are UTC, so reading a local day here would disagree with them either side
  // of the viewer's midnight.
  const day = now.getUTCDay();
  const dayScore = [15, 14, 11, 10, 9, 4, 12][day];
  const dayLabel = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day];

  /* ONE FEAR & GREED VOCABULARY (F13): the five words of lib/fng.ts, the same ones the Fear & Greed widget shows. Points: an extreme reading 25, fear or greed 18 (what 31-45 and 56-70 scored before), neutral 12. */
  let fngScore = 12, fngLabel: string = 'Neutral';
  if (fng == null) { fngScore = 0; fngLabel = 'Reading…'; }
  else {
    fngLabel = fngWordFrom(fng, store.fngLabel);
    fngScore = fngLabel === 'Extreme fear' || fngLabel === 'Extreme greed' ? 25 : fngLabel === 'Neutral' ? 12 : 18;
  }

  const fundScore = fundingSide === 'neu' ? 8 : 30;
  const fundLabel = missing.includes('funding') ? 'Reading…'
    : fundingSide === 'pos' ? 'Long-heavy' : fundingSide === 'neg' ? 'Short-heavy' : 'Neutral';

  const fundingLeftOut = opts.partial === true && missing.includes('funding');
  /* What the read is still WAITING on: with funding left out it is only Fear & Greed. Equal to `missing` unless `partial` is on. */
  const waiting = fundingLeftOut ? missing.filter(m => m !== 'funding') : missing;
  const pending = waiting.length > 0;
  const raw = timeScore + dayScore + fngScore + (fundingLeftOut ? 0 : fundScore);
  const maxTotal = 30 + 15 + 25 + (fundingLeftOut ? 0 : 30);
  const score = pending ? null : Math.min(100, Math.round((raw / maxTotal) * 100));

  /* THE HEADLINE REFLECTS DIRECTION (F12, PM 2026-12-10): the score says how strong conditions are, not which way. When the two directional inputs it holds lean opposite ways
     (Fear & Greed says fear while funding says longs are paying, or the reverse) a strong score reads "Signals are mixed", never "Most signals agree". A neutral input leans neither way. */
  const fngLean = fng == null ? 0 : fngLabel === 'Extreme fear' || fngLabel === 'Fear' ? -1 : fngLabel === 'Greed' || fngLabel === 'Extreme greed' ? 1 : 0;
  const fundLean = fundingLeftOut ? 0 : fundingSide === 'pos' ? 1 : fundingSide === 'neg' ? -1 : 0;
  const mixed = fngLean * fundLean === -1;
  const rawBand: Band | null = score == null ? null : score >= 70 ? 'good' : score >= 45 ? 'mid' : 'weak';
  const band: Band | null = rawBand === 'good' && mixed ? 'mid' : rawBand;
  /* THE WORDS NAME THE SCORE FOR WHAT IT IS (path 13 hunt, PM 2026-12-12): a conditions score (time of week, Fear & Greed, funding), not a count of signals that agree. 45 of its 100 points are the clock. */
  const verdict = band == null ? 'Reading the market…'
    : band === 'good' ? 'Strong conditions'
    : band === 'mid' ? 'Mixed conditions'
    : 'Weak conditions';
  /* I4 (release review): "all score high" only when each of the three does (at least 70% of its own points; time of week is the session and the day
     together). A score of 70 or more with one weak input, for example funding at 8 of 30, says some do and some do not. */
  const HIGH = 0.7;
  const allHigh = timeScore + dayScore >= HIGH * 45 && fngScore >= HIGH * 25 && !fundingLeftOut && fundScore >= HIGH * 30;
  const sub = band == null
    ? `Waiting for ${waiting.map(m => (m === 'fng' ? 'Fear & Greed' : 'funding')).join(' and ')} data before giving a read.`
    : band === 'good' && !allHigh
    ? 'Some of these readings score high and some do not.'
    : band === 'good'
    ? 'Time of week, Fear & Greed and funding all score high.'
    : mixed
    ? 'Fear & Greed and funding lean opposite ways right now.'
    : band === 'mid'
    ? 'Some of these readings score high and some do not.'
    : 'Most of these readings score low right now.';

  const sm = computeSmartMoney(store);

  const factors: Factor[] = [];
  /* EVERY FACTOR SAYS ITS SHARE OF THE 100 (path 13 hunt): session 30, day 15, Fear & Greed 25, funding 30. */
  factors.push({ key: 'session', label: 'Session', value: sessionName, sub: `${timeScore} of 30 points` });
  factors.push({ key: 'fng', label: 'Fear & Greed', value: fngLabel, sub: fng == null ? undefined : `${fng}, ${fngScore} of 25 points` });
  /* The sub says how much the weekday adds to the score (out of 15 points), in words, so the tile states what the number is (#1185, PM-B55: a bare 10/15 did not say). */
  // The weekday is the UTC weekday (the score table and the session windows are UTC), so the tile says so: 06:00 on a Thursday in Manila is still Wednesday here.
  factors.push({ key: 'day', label: 'Day', value: `${dayLabel} (UTC)`, sub: `${dayScore} of 15 points` });
  if (!fundingLeftOut) factors.push({ key: 'fund', label: 'Funding', value: fundLabel, sub: missing.includes('funding') ? undefined : `${fundScore} of 30 points` });
  /* A WORD ONLY, no "+1/10" (#1185, PM audit 2026-11-17): the denominator changed from one read to the next and nothing said what was counted. */
  /* HOW MANY OF THE SIX READINGS ARRIVED, said under the word (path 13 hunt). */
  factors.push({ key: 'sm', label: 'Smart money', value: sm.label, sub: `${sm.read} of ${sm.of} read` });

  return { pending, missing: waiting, score, band, verdict, sub, factors, fundingSide, autoFundingSide, contrarian: computeContrarian(store), mixed };
}
