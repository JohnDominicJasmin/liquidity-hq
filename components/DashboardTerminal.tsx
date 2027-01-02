'use client';
/* Monochrome Terminal rendering of the dashboard (Desk 2a, #413).
 *
 * Rendered by app/dashboard/page.tsx (it used to be selected there by useDesignMode(); #1111).
 * Mirrors Dashboard's data logic and component structure exactly; the only
 * differences are visual: no GlobalSpotlight, no mb-glow-card, border-radius
 * 0 on any inline style that sets one. CSS token overrides in globals.css
 * handle the class-level radii (--radius-card → 0, --radius-data → 0, plus
 * targeted rules for hardcoded px values like .edge-card and .scc-card). */

import LivePrice from '@/components/LivePrice';
import { fundingBandOf } from '@/lib/fundingBands';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import { useOnboarding } from '@/components/OnboardingProvider';
import {
  useMarket, COINS, COIN_DEC, fmtPrice, fmtChg,
  computeCoinHealth, classifyFunding, computeSqueezeScore, FUNDING_TIP_KEY,
} from '@/lib/marketStore';
import type { CoinId } from '@/lib/marketStore';
import { scoredAccountRatio } from '@/lib/accountRatioVenue';
import { useOI1h, oi1hSignal } from '@/lib/useOI1h';
import { oiTrend1h } from '@/lib/oiTrend1h';
import { useSettings } from '@/lib/settings';
import CoinMultiSelect from '@/components/CoinMultiSelect';
import { useAuth } from '@/components/AuthProvider';
import SOTD from '@/components/SOTD';
import MarketRead from '@/components/MarketRead';
import GlobalMacroContext from '@/components/GlobalMacroContext';
import EconCalendarWidget from '@/components/EconCalendarWidget';
import MarketConditionsWidget from '@/components/MarketConditionsWidget';
import SpotlightTour from '@/components/SpotlightTour';
import Tip from '@/components/Tip';
import { coinBadgeColor } from '@/lib/coinBadge';
import { withAlpha } from '@/lib/color';
import { healthGradeA11y } from '@/lib/healthGradeA11y';
import Sparkline24h from '@/components/Sparkline24h';
import { MemoCoinIcon as CoinIcon } from '@/components/CoinIcon';
import { SkeletonBar } from '@/components/Skeleton';
import { useGraceElapsed } from '@/lib/useGrace';
import { useNow } from '@/lib/useNow';
import { ageLabel } from '@/lib/ageLabel';
import { readLastGood } from '@/lib/lastGoodAge';
import { useLabels } from '@/lib/labels';
import StalePriceAge from '@/components/StalePriceAge';
import ReadingGap from '@/components/ReadingGap';
import { fundingWord, setupWord, patternWord } from '@/lib/shortWords';
import { firstPattern, patternSide } from '@/lib/patterns';

/** A funding percentage with its sign and FOUR decimals (the Funding tile's precision), for a label: +0.0500% / −0.0300%. A value that rounds to zero is plain 0.0000%, never a signed zero ("−0.00%" read next to "−0.0040%", #1651). */
const fmtSignedPct = (pct: number): string => {
  const body = Math.abs(pct).toFixed(4);
  if (Number(body) === 0) return '0.0000%';
  return (pct > 0 ? '+' : '−') + body + '%';
};
import { coinRow } from '@/lib/coins';
import type { LabelKey } from '@/lib/labelKeys';
import PageHint from '@/components/PageHint';
import PerpSpotCard from '@/components/PerpSpotCard';
import SetupProgressRow from '@/components/SetupProgressRow';

const SPARK_W = 36;

const OI_TREND_META: Record<string, { txtKey: LabelKey; subKey: LabelKey; col: string }> = {
  strong_up:   { txtKey: 'OI_TREND_STRONG_UP_TXT',   subKey: 'OI_TREND_STRONG_UP_SUB',   col: 'var(--green)' },
  strong_down: { txtKey: 'OI_TREND_STRONG_DOWN_TXT', subKey: 'OI_TREND_STRONG_DOWN_SUB', col: 'var(--red)' },
  weak_up:     { txtKey: 'OI_TREND_WEAK_UP_TXT',     subKey: 'OI_TREND_WEAK_UP_SUB',     col: 'var(--amber)' },
  weak_down:   { txtKey: 'OI_TREND_WEAK_DOWN_TXT',   subKey: 'OI_TREND_WEAK_DOWN_SUB',   col: 'var(--txt3)' },
};

/* EIGHT, on the owner's ruling for #745: "show a fixed number of coins and
   then show the data below". Eight fills the rail to roughly its natural height
   so the data panels start without a gap and no row is cut mid-way.
   The count alone was never the scroll - the list was already capped at 7 while
   the rail held 1128px in a 548px box - so globals.css removes the rail's own
   overflow in the same change. This number is the owner's; that removal is what
   makes it visible. */
const SIDEBAR_DEFAULT = 8;

function TMarketPulseStrip() {
  const { store } = useMarket();
  const { t } = useLabels();
  /* THE VOLATILITY CHIP READS THE CURRENT CACHE KEY (path 13 hunt): it read `lhq_vol_regime`, the retired single key that VolatilityRegime now deletes and never writes, so the chip could not show. The BTC entry is the last good 30-day read; it is shown with its age. */
  const [vol, setVol] = useState<{ regime: 'low' | 'neutral' | 'high'; ts: number } | null>(null);
  const graceOver = useGraceElapsed();
  const now = useNow(60_000);
  useEffect(() => {
    const c = readLastGood<{ regime?: 'low' | 'neutral' | 'high' }>('lhq_vol_regime_btc');
    if (c && Date.now() - c.ts < 4 * 60 * 60 * 1000 && c.v.regime) setVol({ regime: c.v.regime, ts: c.ts });
  }, []);

  const dom = store.btcDom;
  const alt = store.altSeasonScore;

  // --green/--red, not -soft (#546 C9 - see the fuller note at sqCol below).
  const altColor = alt == null ? 'var(--txt3)'
    : alt >= 75 ? 'var(--green)'
    : alt >= 50 ? 'var(--green)'
    : alt >= 25 ? 'var(--red)'
    : 'var(--red)';

  /* A volatility regime is a reading, not good or bad: one ink for all three. */
  const volColor = 'var(--txt)';
  const volWord = vol == null ? '' : t(vol.regime === 'low' ? 'VOLATILITY_REGIME_LABEL_LOW' : vol.regime === 'high' ? 'VOLATILITY_REGIME_LABEL_HIGH' : 'VOLATILITY_REGIME_LABEL_NEUTRAL');
  /* "ALT SEASON" under a low dominance claimed the same thing as the ALT cell beside it, which can disagree (dominance 47, ALT 30): the dominance note now says only that it is low. */
  const domNote = dom == null ? '' : dom >= 60 ? t('DASH_PULSE_NOTE_BTC_LEADS') : dom >= 55 ? t('DASH_PULSE_NOTE_ELEVATED') : dom >= 48 ? t('DASH_PULSE_NOTE_NORMAL') : t('DASH_PULSE_NOTE_LOW');
  /* WINDOW AND AGE ON EVERY CHIP (path 13 hunt): what the number is measured over and how old the reading is; the age is left out when the time is unknown. */
  const metaOf = (windowKey: 'DASH_PULSE_META_DOM' | 'DASH_PULSE_META_ALT' | 'DASH_PULSE_META_VOL', at: number | null) =>
    [t(windowKey), at != null ? ageLabel(Math.max(0, now - at), t) : ''].filter(Boolean).join(', ');
  const altNote = alt == null ? '' : alt >= 75 ? t('DASH_PULSE_NOTE_ALT_SEASON') : alt >= 50 ? t('DASH_PULSE_NOTE_LEAN_ALTS') : alt >= 25 ? t('DASH_PULSE_NOTE_BTC_LEADS') : t('DASH_PULSE_NOTE_BTC_SEASON');

  type Chip = { label: string; value: React.ReactNode; note: string; color: string; meta?: string };
  /* A MISSING READING SAYS WHICH KIND OF MISSING (#1651, PM): an ellipsis while the CoinMarketCap read is still coming. Once it has failed, or its wait is over, the chip is left out instead of saying "Unavailable" (#1185 D3). */
  const domWaiting = dom == null && store.btcDomStatus === 'pending' && !graceOver;
  const altWaiting = alt == null && store.altSeasonStatus === 'pending' && !graceOver;
  const chips: Chip[] = [
    ...(dom != null || domWaiting ? [{ label: t('DASH_PULSE_BTC_DOM_LABEL'), value: dom != null ? dom.toFixed(1) + '%' : <ReadingGap loading />, note: domNote, color: 'var(--txt)', meta: dom != null ? metaOf('DASH_PULSE_META_DOM', store.btcDomAt) : undefined }] : []),
    ...(alt != null || altWaiting ? [{ label: t('DASH_PULSE_ALT_LABEL'), value: alt != null ? String(alt) : <ReadingGap loading />, note: altNote, color: altColor, meta: alt != null ? metaOf('DASH_PULSE_META_ALT', store.altSeasonAt) : undefined }] : []),
    ...(vol ? [{ label: t('DASH_PULSE_VOL_LABEL'), value: volWord, note: t('DASH_PULSE_VOL_NOTE'), color: volColor, meta: metaOf('DASH_PULSE_META_VOL', vol.ts) }] : []),
  ];
  if (chips.length === 0) return null;

  return (
    <div style={{
      background: 'var(--bg1)',
      border: '1px solid var(--bdr)',
      borderRadius: 0,
      padding: '10px 12px',
      display: 'grid',
      gridTemplateColumns: `repeat(${chips.length}, 1fr)`,
      gap: 2,
    }}>
      {chips.map(chip => (
        <div key={chip.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', fontFamily: 'var(--font-mono), monospace' }}>
            {chip.label}
          </div>
          <div style={{ fontSize: 'var(--fs-data)', fontWeight: 800, color: chip.color, fontFamily: 'var(--font-mono), monospace', lineHeight: 1 }}>
            {chip.value}
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.2 }}>
            {chip.note}
          </div>
          {chip.meta && <div className="dash-pulse-meta">{chip.meta}</div>}
        </div>
      ))}
    </div>
  );
}

function TCoinSidebar() {
  const { store, selectCoin } = useMarket();
  const { t } = useLabels();
  const { settings, update, settingsLoadStatus } = useSettings();
  const { user } = useAuth();
  const watchlist = settings.watchlist ?? [];
  const pinned = watchlist.filter((id): id is CoinId => (COINS as string[]).includes(id));
  const rest    = COINS.filter(id => !watchlist.includes(id));
  /* ROW 305: every picked coin shows, the others fill up to SIDEBAR_DEFAULT; "+N more" counts the coins really left out. Past SIDEBAR_DEFAULT the list
     scrolls inside the height of its first SIDEBAR_DEFAULT cards (measured, cards differ in height), so a long watchlist does not push the rail down. */
  const visibleCoins = [...pinned, ...rest].slice(0, Math.max(SIDEBAR_DEFAULT, pinned.length));
  const notShown = COINS.length - visibleCoins.length;
  const scrolls = visibleCoins.length > SIDEBAR_DEFAULT;
  const listRef = useRef<HTMLDivElement>(null);
  const shownKey = visibleCoins.join(',');
  const [listMax, setListMax] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || !scrolls) { setListMax(null); return; }
    const measure = () => {
      const first = el.children[0] as HTMLElement | undefined, last = el.children[SIDEBAR_DEFAULT - 1] as HTMLElement | undefined;
      if (first && last) setListMax(last.offsetTop + last.offsetHeight - first.offsetTop);
    };
    measure();
    /* THE CARDS ARE OBSERVED, NOT THE LIST (QA 31 Dec: nine coins crushed every card to about 20 px). The list's height is the result of the measure, so
       observing it fed the measure its own output; the first SIDEBAR_DEFAULT cards are what it reads, and they cannot shrink (csb2-coin-list > * is
       flex-shrink 0), so a card that grows later (price, signal) is measured again and nothing else is. */
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    for (const c of Array.from(el.children).slice(0, SIDEBAR_DEFAULT)) ro?.observe(c);
    return () => ro?.disconnect();
  }, [scrolls, shownKey]);   // the cards observed are the ones shown now (a changed list with the same length too)

  return (
    <div className="csb2-container">
      {/* THE LETTERS HAVE WORDS (#1185, PM 2026-11-17): a trader who does not know the A to F scale could not read the chips. One muted legend line says what each letter means, in the words the chips already announce to a screen reader. */}
      <div className="csb2-grade-legend" data-testid="csb2-grade-legend">
        {(['A', 'B', 'C', 'D', 'F'] as const).map(g => <span key={g}><strong style={{ color: 'var(--txt2)' }}>{g}</strong> {t(`COIN_HEALTH_GRADE_${g}` as const)}</span>)}
      </div>
      {/* 142df: the watchlist is changed where it shows. Not offered until the saved list is read, so an edit cannot replace it with an empty one. */}
      {user && settingsLoadStatus === 'ready' && (
        <div data-testid="csb2-watchlist-edit" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0 8px' }}>
          <span className="csb2-grade-legend" style={{ flexShrink: 0 }}>{t('SETTINGS_SECTION_WATCHLIST')}</span>
          <CoinMultiSelect label={t('SETTINGS_SECTION_WATCHLIST')} value={watchlist} onChange={next => update({ watchlist: next })} />
        </div>
      )}
      <div ref={listRef} data-testid="csb2-coin-list" className="csb2-coin-list" style={{ display: 'flex', flexDirection: 'column', gap: 6, position: 'relative', ...(scrolls && listMax ? { maxHeight: listMax, overflowY: 'auto', overscrollBehavior: 'contain' } : {}) }}>
      {visibleCoins.map(id => {
        const d      = store.coins[id];
        const dec    = COIN_DEC[id];
        /* AN UNKNOWN CHANGE IS NOT ZERO (#1651, PM, data integrity). `?? 0` turned a coin with no quote into "+0.00%" with a green up arrow, a real-looking reading of a flat market. Null stays null and
           draws NOTHING; the price cell beside it says why (No data, or the figure when there is one). */
        const chg    = d?.change ?? null;
        const up     = chg != null && chg >= 0;
        const sel    = store.selectedCoin === id;
        /* #1494 class: null, not 50. A coin whose taker ratio has not arrived used to draw this bar half-full,
           which is a real reading of balanced flow - the same picture a genuinely 50/50 coin gets. Unknown now
           draws nothing, the same way price falls back to '-' twenty lines below rather than to a number. */
        const tbp    = d?.takerBuyRatio != null && d.takerBasis !== 'trades' ? Math.round(d.takerBuyRatio * 100) : null;   // the 500-trade sample of a Bybit-only coin is seconds long: no bar, as the squeeze score does not score it
        const health = computeCoinHealth(d, id);
        const badgeCol = coinBadgeColor(id);

        /* SHORT WORDS ON THE CHIP, THE SENTENCE IN ITS TITLE (PM, item L 7): the chip is capped at 130 px with an ellipsis, so the funding and divergence
           chips carry a few words and the full sentence is on hover. */
        let sig: { text: string; col: string; title?: string } | null = null;
        if (d?.fundingRate != null) {
          const fr = d.fundingRate * 100;
          /* The same funding bands as classifyFunding and the scanner (S9): heavy positive at +0.05%, heavy negative at -0.03% (this used 0.04 / -0.02, so one coin read differently on different screens). */
          if (fr >= 0.05)       sig = { text: t('DASH_SIDEBAR_SIG_LONGS_PAY', { pct: Math.abs(fr).toFixed(4) + '%' }), col: 'var(--red)', title: t('DASH_SIDEBAR_SIG_LONGS_OVERCROWDED', { pct: fmtSignedPct(fr) }) };
          else if (fr <= -0.03) sig = { text: t('DASH_SIDEBAR_SIG_SHORTS_PAY', { pct: Math.abs(fr).toFixed(4) + '%' }), col: 'var(--green)', title: t('DASH_SIDEBAR_SIG_SHORTS_SQUEEZED', { pct: fmtSignedPct(fr) }) };
        }
        if (!sig && d?.cvdDivergence === 'bullish') sig = { text: t('DASH_SIDEBAR_SIG_FELL_BUYERS'), col: 'var(--green)', title: t('DASH_SIDEBAR_SIG_SMART_BUYERS') };
        if (!sig && d?.cvdDivergence === 'bearish') sig = { text: t('DASH_SIDEBAR_SIG_ROSE_SELLERS'), col: 'var(--red)', title: t('DASH_SIDEBAR_SIG_SMART_SELLERS') };
        if (!sig && d?.oiTrend === 'strong_up')     sig = { text: t('DASH_SIDEBAR_SIG_NEW_BUYERS'),  col: 'var(--green)' };
        if (!sig && d?.oiTrend === 'strong_down')   sig = { text: t('DASH_SIDEBAR_SIG_NEW_SELLERS'), col: 'var(--red)' };
        if (!sig && d?.chartPattern) {
          /* The side of the name that is SHOWN, the first, from lib/patterns.ts's one table (row 360), never a word match over the whole list. */
          const shown  = firstPattern(d.chartPattern);
          const side   = patternSide(shown);
          const isBull = side === 'bull', isBear = side === 'bear';
          /* The window is stated (S8): the pattern is read from the last 25 closed 15-minute bars, about 6 hours. */
          const label  = patternWord(t, shown.split('(')[0].trim()) + ', 15m';
          if (isBull)       sig = { text: label, col: 'var(--green)' };
          else if (isBear)  sig = { text: label, col: 'var(--red)' };
          else if (label)   sig = { text: label, col: 'var(--txt3)' };
        }
        if (!sig && d?.oiTrend === 'weak_up')   sig = { text: t('DASH_SIDEBAR_SIG_SHORTS_CLOSING'),   col: 'var(--amber)' };
        /* I3 (release review; PM's review of #3614): `weak_down` is open interest AND price falling over the last 60 minutes, which is longs closing:
           the "Long exits" the cards on this page say. (The 24-hour change is another window and decides nothing here.) */
        if (!sig && d?.oiTrend === 'weak_down')  sig = { text: t('OI_1H_SIGNAL_LONG_EXITS'),   col: 'var(--txt3)' };
        if (!sig && d?.fundingRate != null && d.fundingRate !== 0) {
          const fr = d.fundingRate * 100;
          const fb = fundingBandOf(d.fundingRate);   // the one band set (lib/fundingBands.ts)
          if      (fb === 'heavyPos') sig = { text: t('DASH_SIDEBAR_SIG_FUNDING_VERY_HIGH'),     col: 'var(--red)' };
          else if (fb === 'mildPos')  sig = { text: t('DASH_SIDEBAR_SIG_FUNDING_SLIGHTLY_HIGH'), col: 'var(--red)' };
          else if (fb === 'heavyNeg') sig = { text: t('DASH_SIDEBAR_SIG_FUNDING_VERY_LOW'),      col: 'var(--green)' };
          else if (fb === 'mildNeg')  sig = { text: t('DASH_SIDEBAR_SIG_FUNDING_SLIGHTLY_LOW'),  col: 'var(--green)' };
          else                        sig = { text: t('DASH_SIDEBAR_SIG_FUNDING_NEUTRAL'),        col: 'var(--txt3)' };
        }

        const barCol = tbp == null ? 'var(--txt3)' : tbp >= 60 ? 'var(--green)' : tbp <= 40 ? 'var(--red)' : 'var(--txt3)';

        return (
          <div
            key={id}
            className={`csb2-card${sel ? ' csb2-sel' : ''}`}
            onClick={() => selectCoin(id)}
          >
            <div className="csb2-top">
              <CoinIcon coin={id} size={18} color={badgeCol} bg={withAlpha(badgeCol, '24')} />
              {/* THE COIN NAME IS THE CONTROL, not the row (#943). The row keeps
                  its onClick for the mouse; this is the keyboard path.

                  Not a row-as-button: that names the whole row to a screen
                  reader - "BTC 64,213 -2.34% smart buyers" - which is reachable
                  and unusable.

                  aria-current rather than aria-pressed: this is "which of the
                  eight is selected", not a toggle that can be off on its own. */}
              <button
                type="button"
                className="csb2-name csb2-name-btn"
                aria-current={sel ? 'true' : undefined}
                onClick={e => { e.stopPropagation(); selectCoin(id); }}
              >
                {id.toUpperCase()}
              </button>
              {/* No fontSize here - it lives in globals.css (#718 revert). The
                  pre-canvas markup set it inline, which outranks the terminal
                  rule's 9.5px and left that rule dead: the shape #660 and #681
                  fixed, now ratcheted by terminalTypographyOwnership.test.mts.
                  A base .csb2-health-badge rule carries the current design's
                  size, so only ownership moved, not the rendering. */}
              {/* NOT gated on price (#899) - see the twin of this comment in
                  app/dashboard/page.tsx for the measurement. Short version:
                  computeCoinHealth's `none` branch carries COIN_HEALTH_NO_DATA,
                  and `d?.price &&` made that label unreachable here while
                  /arena and /markets announced it. Removing the guard changes
                  no geometry - row height, card height and the x of the name
                  and price are identical with the badge present and absent,
                  verified against a control probe that did move them. */}
              <span
                className={`csb2-health-badge grade-${health.grade.toLowerCase()}`}
                {...healthGradeA11y(health.grade, health.labelKey, t)}
                style={{
                fontWeight: 800, lineHeight: 1,
                padding: '2px 4px', borderRadius: 0,
                /* THE LETTER IN ITS OWN INK, NO CHIP (PM, 2 Jan 2027): the chip's ground is taken away (globals.css, the Dashboard polish block), so every grade is its own readable ink on the row; grade F in --txt2, like the "-" of a partial read. It was the one inverted grade, drawn in --bg0 for a ground that no longer shows: nearly black on black. */
                color: health.color,
                border: `1px solid var(--bdr)`,
                flexShrink: 0,
              }}>
                {health.partial ? '-' : health.grade}
              </span>
              <span className="csb2-price">
                {d?.price ? <LivePrice value={d.price} text={'$' + fmtPrice(d.price, dec)} resetKey={id} coin={id} /> : <QuoteGap coin={id} />}
              </span>
            </div>

            <div className="csb2-bottom" style={{ '--csb2-spark-w': `${SPARK_W}px` } as React.CSSProperties}>
              {chg != null && (
                <span className={`csb2-chg ${up ? 'chg-up' : 'chg-dn'}`}>
                  {fmtChg(chg)}
                </span>
              )}
              <Sparkline24h coin={id} width={SPARK_W} height={14} />
              {sig && (
                <span className="csb2-sig" title={sig.title ?? sig.text} style={{ color: sig.col }}>
                  {sig.text}
                </span>
              )}
            </div>

            <div className="csb2-bar-track">
              <div className="csb2-bar-fill" style={{ width: (tbp ?? 0) + '%', background: barCol }} />
            </div>
          </div>
        );
      })}
      </div>

      {notShown > 0 && <Link
        href="/markets"
        style={{
          display: 'block', width: '100%', background: 'none', border: 'none',
          borderTop: '1px solid var(--bdr)', padding: '7px 0',
          fontSize: 'var(--fs-caption)', color: 'var(--txt3)', cursor: 'pointer',
          textAlign: 'center', textDecoration: 'none',
        }}
      >
        {t('DASH_SIDEBAR_MORE_COINS', { count: notShown })}
      </Link>}
    </div>
  );
}

function TCascadeAlertBanner() {
  const { store, setStore } = useMarket();
  const { t } = useLabels();
  const alert = store.cascadeAlert;

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setStore(s => ({ ...s, cascadeAlert: null })), 3 * 60_000);
    return () => clearTimeout(timer);
  }, [alert?.ts]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!alert) return null;

  /* THE NAMED SIDE'S OWN AMOUNT (PM, item L 9): "Long liquidation cascade: $X in 60 seconds. Longs were liquidated" read the longs and shorts
     together. A banner that names a side shows that side's amount; only the one that names no side (both, or neither ahead) shows the total. */
  const amount = alert.side === 'LONG' ? alert.longUsd ?? alert.totalUsd : alert.side === 'SHORT' ? alert.shortUsd ?? alert.totalUsd : alert.totalUsd;
  const usdStr = amount >= 1e6
    ? `$${(amount / 1e6).toFixed(1)}M`
    : `$${(amount / 1e3).toFixed(0)}K`;
  const label = alert.side === 'LONG' ? t('DASH_CASCADE_LABEL_LONG2')
              : alert.side === 'SHORT' ? t('DASH_CASCADE_LABEL_SHORT2')
              : t('DASH_CASCADE_LABEL_NEUTRAL2');
  const hint = alert.side === 'LONG'  ? t('DASH_CASCADE_HINT_LONG2')
             : alert.side === 'SHORT' ? t('DASH_CASCADE_HINT_SHORT2')
             : t('DASH_CASCADE_HINT_NEUTRAL2');
  const col = alert.side === 'LONG' ? 'var(--red)'
            : alert.side === 'SHORT' ? 'var(--green)'
            : 'var(--amber)';
  const bdr = alert.side === 'LONG' ? 'rgba(248,113,113,0.35)'
            : alert.side === 'SHORT' ? 'rgba(52,211,153,0.35)'
            : 'rgba(251,191,36,0.35)';

  return (
    <div className="cascade-alert" style={{ borderColor: bdr }}>
      <div className="cascade-dot" style={{ background: col }} />
      <div className="cascade-body">
        <div className="cascade-title" style={{ color: col }}>
          {t('DASH_CASCADE_TITLE', { coin: alert.coin, label })}
        </div>
        <div className="cascade-sub">{t('DASH_CASCADE_SUB2', { usd: usdStr, hint })}</div>
      </div>
      <button
        className="cascade-dismiss"
        onClick={() => setStore(s => ({ ...s, cascadeAlert: null }))}
        aria-label={t('A11Y_DISMISS_ALERT')}
      >✕</button>
    </div>
  );
}

function TEdgeSignals() {
  const { store } = useMarket();
  const { t } = useLabels();
  const coin = store.selectedCoin;
  const d    = store.coins[coin];
  const oi1h = useOI1h(coin);
  /* Restarts on every coin switch: after the first 15 s on the page a switch used to show "Unavailable" before the new coin's read could land (#1185 D5). */
  const oiGraceOver = useGraceElapsed(15_000, coin);

  const cbPct = store.cbPremiumPct;
  const cbCol = cbPct == null ? 'var(--txt3)'
    : cbPct >= 0.05  ? 'var(--green)'
    : cbPct <= -0.05 ? 'var(--red)'
    : 'var(--txt2)';
  const cbSig = cbPct == null ? t('DASH_EDGE_CB_LOADING')
    : cbPct >= 0.1   ? t('DASH_EDGE_CB_WELL_ABOVE')
    : cbPct >= 0.05  ? t('DASH_EDGE_CB_ABOVE')
    : cbPct <= -0.1  ? t('DASH_EDGE_CB_WELL_BELOW')
    : cbPct <= -0.05 ? t('DASH_EDGE_CB_BELOW')
    : t('DASH_EDGE_CB_CLOSE');

  const price     = d?.price;
  const vwap      = d?.vwap;
  const vwapAbove = vwap != null && price != null ? price > vwap : null;
  const vwapPct   = vwap && price ? ((price - vwap) / vwap) * 100 : null;
  const vwapCol   = vwapAbove === null ? 'var(--txt3)' : vwapAbove ? 'var(--green)' : 'var(--red)';
  /* THE VWAP, not the price - the same defect as CoinMarketSnapshot, and the same reasoning (#1263).
   * The sub-line that used to print the VWAP underneath is gone with it: the value IS the VWAP now,
   * so keeping it would say the same number twice. The relation to price stays below. */
  const vwapStr = vwap != null ? '$' + fmtPrice(vwap, COIN_DEC[coin]) : null;

  /* ONE HOUR FOR BOTH OI CARDS (#1185, PM audit 2026-11-17: "New buyers opening" beside "-1.23%, short covering"). When the 1h samples answered (OI change AND price change), this card's
     words come from them, the same samples as the "OI 1h" card below; the store's own trend is only the fallback while they have not (or on a coin with no price in them). */
  const oi1hAnswered = oi1h.pct != null && oi1h.pricePct != null;
  const oiTrendKey = oi1hAnswered ? oiTrend1h(oi1h.pct, oi1h.pricePct) : d?.oiTrend ?? null;
  const oiMeta = oiTrendKey ? OI_TREND_META[oiTrendKey] : null;

  const fr     = d?.fundingRate;
  const frPct  = fr != null ? fr * 100 : null;
  const frInfo = fr != null ? classifyFunding(fr) : null;
  // --green/--red, not the -soft variants (#546 C9): --green-soft/--red-soft
  // are undeclared in terminal's 16-token palette (same gap #542 found for
  // --amber), and unlike --amber design hasn't confirmed a terminal value for
  // them. Collapsing to the base tone here - narrower than adding two more
  // governed tokens on a guess, and light theme already sets this precedent
  // ("no separate soft tier... collapse to the same audited colour").
  const frBand = frPct == null ? null : fundingBandOf(frPct / 100);   // the one band set (lib/fundingBands.ts)
  const frCol  = frBand == null ? 'var(--txt3)'
    : frBand === 'heavyPos' || frBand === 'mildPos' ? 'var(--red)'
    : frBand === 'heavyNeg' || frBand === 'mildNeg' ? 'var(--green)'
    : 'var(--txt2)';

  /* #1613: the trend text must come from the SAME hour as the % beside it, so it is derived from the 1h samples, not from the store's oiTrend (another window). */
  const { key: oi1hKey, col: oi1hCol } = oi1hSignal(oi1h.pct, oiTrend1h(oi1h.pct, oi1h.pricePct));
  const oi1hPctStr = oi1h.pct != null ? (oi1h.pct >= 0 ? '+' : '') + oi1h.pct.toFixed(2) + '%' : null;

  const sq    = computeSqueezeScore(d);
  // --txt2, not --txt-dim (#546 C9): --txt-dim isn't in terminal's 16-token
  // palette, and every sibling ladder in this file (cbCol, frCol) already
  // uses --txt2 for its own "quiet" state - this brings squeeze in line.
  const sqCol = sq.dir === 'SHORT_SQ' ? 'var(--green)' : sq.dir === 'LONG_LIQ' ? 'var(--red)' : 'var(--txt2)';

  return (
    <>
      <div className="edge-grid edge-grid-aligned">
        <div className="edge-card">
          <div className="edge-card-label">
            <Tip text={t('DASH_EDGE_VWAP_TIP2')}>{t('DASH_EDGE_VWAP_LABEL', { coin: coin.toUpperCase() })}</Tip>
          </div>
          <div className="edge-card-value" style={{ color: vwapCol }}>
            {vwapStr ?? <ReadingGap loading={store.snapshotStatus === 'loading'} />}
          </div>
          <div className="edge-card-signal" style={{ color: vwapCol }}>
            {vwapStr == null ? null : vwapAbove === null ? t('STATE_UNAVAILABLE') : vwapAbove ? t('DASH_EDGE_VWAP_SIG_ABOVE2') : t('DASH_EDGE_VWAP_SIG_BELOW2')}
          </div>
        </div>

        <div className="edge-card">
          <div className="edge-card-label">
            <Tip width={260} text={t('DASH_EDGE_OI_TIP')}>{t('DASH_EDGE_OI_LABEL', { coin: coin.toUpperCase() })}</Tip>
          </div>
          {oiMeta ? (
            <>
              <div className="edge-card-value is-label" title={t(oiMeta.txtKey)} style={{ color: oiMeta.col }}>{t(oiMeta.txtKey)}</div>
              <div className="edge-card-signal" style={{ color: oiMeta.col }}>{t(oiMeta.subKey)}</div>
            </>
          ) : (
            <div className="edge-card-signal" style={{ color: 'var(--txt3)', marginTop: 4 }}>
              {/* FLAT ONLY WHEN IT WAS MEASURED (path 13 hunt): an open interest reading with no 60-minute baseline yet is not "flat". */}
              {(oi1hAnswered || d?.oiTrendAnswered) ? t('DASH_EDGE_OI_FLAT') : d?.oi != null ? t('DASH_EDGE_OI_MEASURING') : (oiGraceOver ? <ReadingGap loading={false} /> : <SkeletonBar width={90} height={11} radius={4} />)}
            </div>
          )}
        </div>

        <div className="edge-card">
          <div className="edge-card-label">
            <Tip text={t(frInfo ? FUNDING_TIP_KEY[frInfo.band] : 'DASH_EDGE_FUNDING_TIP2')}>{t('DASH_EDGE_FUNDING_LABEL', { coin: coin.toUpperCase() })}</Tip>
          </div>
          <div className="edge-card-value" style={{ color: frCol }}>
            {frPct != null ? (frPct >= 0 ? '+' : '') + frPct.toFixed(4) + '%' : <ReadingGap loading={store.scannerFeed.universe === 'pending'} />}
          </div>
          <div className="edge-card-signal" style={{ color: frCol }}>
            {frInfo ? fundingWord(t, frInfo.band) : store.scannerFeed.universe === 'pending' ? <SkeletonBar width={70} height={11} radius={4} /> : null}
          </div>
        </div>

        <div className="edge-card">
          <div className="edge-card-label">
            <Tip width={260} text={t('DASH_EDGE_SETUP_TIP')}>{t('DASH_EDGE_SETUP_LABEL', { coin: coin.toUpperCase() })}</Tip>
          </div>
          <div className="edge-card-value" style={{ color: sqCol }}>
            {sq.score}
            <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, marginLeft: 6 }}>{setupWord(t, sq.label)}</span>
          </div>
          {/* ONE grid cell for both lines (#2452 added the second). The aligned subgrid pins every direct .edge-card-signal to row 3, so a second sibling was auto-placed into a NEW COLUMN of the card and widened the page in Russian (QA, 401 px at 390). The wrapper takes row 3 and stacks them. */}
          <div className="edge-card-signals">
          <div className="edge-card-signal" style={{ color: sqCol }}>
            {sq.dir === 'SHORT_SQ' ? t('DASH_EDGE_SETUP_SHORT_SQ')
             : sq.dir === 'LONG_LIQ' ? t('DASH_EDGE_SETUP_LONG_LIQ')
             : !sq.enough ? t('DASH_EDGE_SETUP_NOT_ENOUGH_DATA')
             : t('DASH_EDGE_SETUP_BALANCED')}
          </div>
          {/* The numbers behind the label (funding and the share of the heavier side), so the card states what it saw instead of only a name. */}
          {sq.enough && (d?.fundingRate != null || scoredAccountRatio(d) != null) && (
            <div className="edge-card-signal" style={{ color: 'var(--txt3)' }}>
              {[
                d?.fundingRate != null ? t('DASH_EDGE_SETUP_DETAIL_FUNDING', { pct: fmtSignedPct(d.fundingRate * 100) }) : null,
                sq.dir === 'SHORT_SQ' && scoredAccountRatio(d) != null ? t('DASH_EDGE_SETUP_DETAIL_SHORT_SHARE', { pct: Math.round(scoredAccountRatio(d)!.short * 100), venue: scoredAccountRatio(d)!.venue })
                  : scoredAccountRatio(d) != null ? t('DASH_EDGE_SETUP_DETAIL_LONG_SHARE', { pct: Math.round(scoredAccountRatio(d)!.long * 100), venue: scoredAccountRatio(d)!.venue }) : null,
              ].filter(Boolean).join(', ')}
            </div>
          )}
          </div>
        </div>
      </div>

      <div className="edge-grid edge-grid-aligned" style={{ marginTop: 8 }}>
        <div className="edge-card">
          <div className="edge-card-label">
            <Tip text={t('DASH_EDGE_CB_TIP2')}>{t('DASH_EDGE_CB_LABEL')}</Tip>
          </div>
          <div className="edge-card-value" style={{ color: cbCol }}>
            {cbPct != null ? (cbPct >= 0 ? '+' : '') + cbPct.toFixed(3) + '%' : <ReadingGap loading={store.cbPremiumStatus === 'pending'} />}
          </div>
          <div className="edge-card-signal" style={{ color: cbCol }}>
            {cbPct == null ? (store.cbPremiumStatus === 'pending' ? <SkeletonBar width={90} height={11} radius={4} /> : null) : cbSig}
          </div>
        </div>

        <div className="edge-card">
          <div className="edge-card-label">
            <Tip text={t('DASH_EDGE_OI1H_TIP')}>{t('DASH_EDGE_OI1H_LABEL', { coin: coin.toUpperCase() })}</Tip>
          </div>
          <div className="edge-card-value" style={{ color: oi1hCol }}>
            {oi1h.loading ? <span role="img" aria-label={t('ARENA_SCANNER_LOADING_TITLE')} title={t('ARENA_SCANNER_LOADING_TITLE')}>{'\u2026'}</span>
              : oi1hPctStr ?? <span title={t('ARENA_SCANNER_UNAVAILABLE_NONE_TITLE')}>{t('ARENA_SCANNER_UNAVAILABLE')}</span>}
          </div>
          <div className="edge-card-signal" style={{ color: oi1hCol }}>
            {oi1h.loading ? <SkeletonBar width={70} height={11} radius={4} /> : oi1hPctStr == null || oi1hKey == null ? null : t(oi1hKey)}
          </div>
        </div>
      </div>
    </>
  );
}

/* A COIN WITH NO QUOTE SAYS WHICH KIND OF NO (#1651, PM): the read that prices it is still in flight (an ellipsis), or it answered or failed (the plain words, with the cause on hover). Never a bare dash.
   The same states as the scanner and the landing (#2245, #2246); the words are the scanner's own label keys. */
function QuoteGap({ coin }: { coin: string }) {
  const { store } = useMarket();
  const { t } = useLabels();
  const feed = coinRow(coin)?.bybit ? store.scannerFeed.universe : store.scannerFeed.binanceOnly;
  if (feed === 'pending') return <span role="img" aria-label={t('ARENA_SCANNER_LOADING_TITLE')} title={t('ARENA_SCANNER_LOADING_TITLE')}>{'\u2026'}</span>;
  return <span title={feed === 'failed' ? t('ARENA_SCANNER_UNAVAILABLE_FAILED_TITLE') : t('ARENA_SCANNER_UNAVAILABLE_NONE_TITLE')}>{t('ARENA_SCANNER_UNAVAILABLE_NARROW')}</span>;
}

/* A READING THAT IS NOT HERE SAYS WHICH KIND OF NOT (#1651, PM): still coming (an ellipsis) or not available (the plain word, cause on hover). Never a bare dash. For the VWAP, Funding and CB premium cards. */
function TCoinSignalsHeader() {
  const { store } = useMarket();
  const { t } = useLabels();
  return (
    <div className="dash-section dash-section-hot">
      {t('DASH_COIN_SIGNALS_HEADER', { coin: store.selectedCoin.toUpperCase() })}
    </div>
  );
}

function TSelectedCoinCard() {
  const { store } = useMarket();
  const { t } = useLabels();
  const id  = store.selectedCoin;
  const d   = store.coins[id];
  const dec = COIN_DEC[id];
  const chg = d?.change ?? null;   // unknown stays null: never a real-looking +0.00% (#1651)
  const up  = chg != null && chg >= 0;
  const badgeCol = coinBadgeColor(id);
  /* ONE SURFACE, ONE ANSWER (#1185, PM 2026-11-19, QA's note on #2650): the selected-coin card takes its OI word from the same 1h samples as the OI cards (the store's own trend is another window and could disagree); the store trend is only the fallback while the
     1h samples have not answered. */
  const oi1h = useOI1h(id);
  const oi1hAnswered = oi1h.coin === id && oi1h.pct != null && oi1h.pricePct != null;   // the hook hands back the previous coin's snapshot for one render after a coin change
  const oiKey = oi1hAnswered ? oiTrend1h(oi1h.pct, oi1h.pricePct) : d?.oiTrend ?? null;
  const oi = oiKey ? OI_TREND_META[oiKey] : null;
  const patternName = patternWord(t, d?.chartPattern?.split(';')[0].split('(')[0].trim());
  const pattern = patternName ? patternName + ', 15m' : patternName;   // the window is stated (S8)
  const sigText = oi ? t(oi.txtKey) : (pattern || null);
  const sigCol  = oi?.col ?? 'var(--txt3)';

  return (
    <Link
      href={`/arena?coin=${id}`}
      className="scc-card"
      title={t('DASH_SELECTED_COIN_OPEN_ARENA', { coin: id.toUpperCase() })}
    >
      <CoinIcon coin={id} size={30} color={badgeCol} bg={withAlpha(badgeCol, '24')} />
      <div className="scc-id">
        <span className="scc-ticker">{id.toUpperCase()}</span>
        <span className="scc-price">{d?.price ? <LivePrice value={d.price} text={'$' + fmtPrice(d.price, dec)} resetKey={id} coin={id} /> : <QuoteGap coin={id} />}</span>
        {d?.price ? <StalePriceAge coin={id} /> : null}
      </div>
      <div className="scc-meta">
        {chg != null && <span className={`scc-chg ${up ? 'scc-up' : 'scc-dn'}`}>{fmtChg(chg)}</span>}
        <span className="scc-sig" title={sigText || undefined} style={{ color: sigCol }}>{sigText || (d?.price ? t('DASH_SELECTED_COIN_NO_SIGNAL') : store.pricesFailed ? null : <SkeletonBar width={80} height={11} radius={4} />)}{/* row 313: no loading bar once the price read has failed (the price cell says why, QuoteGap) */}</span>
      </div>
      <span className="scc-arrow" aria-hidden="true">›</span>
    </Link>
  );
}

/* Flat terminal panel replacing mb-glow-card. No shadow, no glow, no radius. */
function TPanel({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <div
      id={id}
      style={{
        background: 'var(--bg1)',
        border: '1px solid var(--bdr)',
        borderRadius: 0,
      }}
    >
      {children}
    </div>
  );
}

export default function DashboardTerminal() {
  const { t } = useLabels();
  const [showTour, setShowTour] = useState(false);
  const rightRef = useRef<HTMLElement>(null);

  const { tourPending, clearTourPending } = useOnboarding();

  useEffect(() => {
    if (tourPending) {
      setShowTour(true);
      clearTourPending();
    }
  }, [tourPending, clearTourPending]);

  return (
    <div className="dashboard-grid" data-spotlight-section>
      <PageHint pageKey="dashboard" title={t('DASHBOARD_HINT_TITLE')} body={t('DASHBOARD_HINT_BODY')} />
      {/* #1309 item 23: SetupChecklist is already rendered app-wide by
          AppShell (every route, not just this one) - a second copy here
          duplicated it at the same fixed position, so dismissing one
          appeared to do nothing while the other stayed put. */}
      {showTour && <SpotlightTour onDone={() => setShowTour(false)} />}
      <TCascadeAlertBanner />

      {/* No GlobalSpotlight in terminal mode — cursor glow effects don't fit
          the flat monochrome aesthetic. */}

      <div className="dash-main">
        <SetupProgressRow />
        <MarketRead />
        {/* THE MACRO CARD IN THE MIDDLE (the owner, 2 Jan 2027: "It should be on the center. Easy to see", for everyone): right under the Market Read, the same card and
            frame as in the right column before; `wide` lays its six readings out across the column and keeps its text to a readable line. */}
        <GlobalMacroContext frame wide />

        <TPanel id="tour-best-setup">
          {/* No marginTop override (#743). Owner: "I want to add spacing
              between the market read and best setup today."
              .dash-section already declares `margin: 20px 0 10px`; this inline
              `marginTop: 0` outranked it and closed the gap, so the panel
              above and this label sat flush. Deleting the override restores
              the 20px the rule already intended - same shape as #681 and #660,
              where an inline value silently owned a property the stylesheet
              was written to own. */}
          <div className="dash-section dash-section-hot">{t('DASH_BEST_SETUP_TODAY_HEADER')}</div>
          <SOTD />
        </TPanel>

        <TSelectedCoinCard />

        <TPanel id="tour-coin-signals">
          <TCoinSignalsHeader />
          <TEdgeSignals />
        </TPanel>

        <div className="dash-conditions-row">
          <EconCalendarWidget />
          <MarketConditionsWidget />
        </div>
      </div>

      <aside className="dash-right" ref={rightRef}>
        <TCoinSidebar />
        <TMarketPulseStrip />
        <PerpSpotCard />
      </aside>
    </div>
  );
}
