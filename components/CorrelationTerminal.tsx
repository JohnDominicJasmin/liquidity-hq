'use client';
import { Fragment, useState, useEffect, useRef } from 'react';
import { deadlineSignal } from '@/lib/deadlineSignal';
import MacroStrip from '@/components/MacroStrip';
import LoadingState from '@/components/LoadingState';
import LoadFailedNotice from '@/components/LoadFailedNotice';
import Tip from '@/components/Tip';
import { COINS, BINANCE_SYMS, BYBIT_SYMS, COIN_LABELS, type CoinId } from '@/lib/marketStore';
import { binanceKlineSource } from '@/lib/coins';
import { withAlpha } from '@/lib/color';
import { useLabels } from '@/lib/labels';
import { tintPct } from '@/lib/correlationRamp';
import type { LabelKey } from '@/lib/labelKeys';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { wakeWhenOverdue } from '@/lib/candleWake';
import { useNow } from '@/lib/useNow';
import { ageLabel } from '@/lib/ageLabel';
import { closedCloses, pctReturns, pearson, btcAltAverage, weakestPairs } from '@/lib/correlationMath';
import { useKeptChoice } from '@/lib/useKeptChoice';
import { useMoreToRight } from '@/lib/useMoreToRight';

const RANGES = [
  { key: '24h', label: '24h', interval: '1h',  limit: 25  },
  { key: '7d',  label: '7d',  interval: '1h',  limit: 169 },
  { key: '30d', label: '30d', interval: '4h',  limit: 181 },
] as const;
type RangeKey = typeof RANGES[number]['key'];
const RANGE_LABEL_KEYS: Record<RangeKey, LabelKey> = {
  '24h': 'CORRELATION_RANGE_24H',
  '7d':  'CORRELATION_RANGE_7D',
  '30d': 'CORRELATION_RANGE_30D',
};

/* PER-REQUEST DEADLINE. One slow or hung candle read used to hold the WHOLE page (every pair waited for the slowest coin, ~10 s cold on a phone). Each coin now has its own deadline and the matrix fills in as each coin's candles arrive;
   a coin that misses the deadline simply has no data (its cells show a dash). */
const FETCH_DEADLINE_MS = 8_000;
const COIN_DEADLINE_MS = 10_000;
const withDeadline = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(res => setTimeout(() => res(fallback), ms))]);

async function fetchCloses(id: CoinId, interval: string, limit: number): Promise<number[]> {
  const binSym = (BINANCE_SYMS as Record<string, string>)[id];
  const bbSym  = (BYBIT_SYMS  as Record<string, string>)[id];
  if (binSym) {
    try {
      /* A coin listed on Binance FUTURES only (SPXUSDT) has no spot market: a spot klines call is a 400 on every load. Route it to the futures klines (lib/coins.ts BINANCE_SPOT_SYMS vs BINANCE_SYMS). */
      const binSource = binanceKlineSource(id);
      const res = await fetch(`/api/market/klines?source=${binSource}&symbol=${binSym}&interval=${interval}&limit=${limit}`, { signal: deadlineSignal(FETCH_DEADLINE_MS) });
      // #1107: this used to skip straight to `res.json()` with no `res.ok`
      // check. The route (app/api/market/klines/route.ts) always returns a
      // non-2xx with an error body on a refused upstream request - never a
      // fake-empty 200 - so a refusal parsed as an object, `.map` threw, and
      // the catch below happened to swallow it. That was accidental safety,
      // not a check: an error body shaped so `.map` doesn't throw would have
      // silently returned wrong data instead of falling through to Bybit.
      if (!res.ok) throw new Error(`binance klines ${res.status}`);
      const data = await res.json() as Array<unknown[]>;
      return data.map(c => parseFloat(c[4] as string));
    } catch { /* fall through */ }
  }
  if (bbSym) {
    // #1080: shared retry (lib/bybitKlines.ts) - this call had NO `r.ok`
    // check at all, not just no retry. A refused request's error body
    // parsed as `data?.result?.list ?? []`, indistinguishable from a
    // genuinely short history - the exact #1079 conflation, just landing
    // softly here: `closes.length >= 5` already excludes it, the matrix
    // builder's `!ra || !rb` renders it as the existing dash cell rather
    // than a wrong number. Still a real gap - a refusal retried zero times
    // and looked identical to real data insufficiency - just not the
    // plausible-but-wrong shape #1079 was.
    const bbInt = interval === '1h' ? '60' : '240';
    const d = await fetchBybitKlinesRetry(bbSym, bbInt, limit, { attemptTimeoutMs: FETCH_DEADLINE_MS });
    if (d === null) return [];
    return ((d.result?.list ?? []) as string[][]).map(c => parseFloat(c[4])).reverse();
  }
  return [];
}


/* #570: was a hardcoded rgba(52,211,153/248,113,113) ramp, uncapped up to
   92-96% alpha, with --txt3 as the default text colour and --txt reserved
   for |r| >= 0.8. Three bugs compounding: the hardcoded colour isn't
   theme-aware, so the same ramp ran over a near-black card and a
   near-white one; the text-colour switch sat far past where the tint
   started mattering, so 2292 of 2368 dark failures were mid-band cells
   still on --txt3; and at high alpha the tint itself gets bright/saturated
   enough (worst measured 1.66:1) that not even --txt could save it - the
   ramp had to stop short, not just change which token painted it.
   var(--green)/var(--red) fixes theme-awareness for free (each already has
   its own dark/light value). Text is always --txt now; at the low end that's
   compositing against a nearly-untinted card (4% alpha), which --txt already
   passes everywhere else in the app.

   CAPS, re-measured. The first pass said "red's two thresholds sit close
   together (~72-73% either theme) so 65% covers both". That was wrong: it
   measured dark and assumed light matched. Swept alpha 0-100 against --txt
   over --bg0/--bg1/--bg2 in both themes, first failure of 4.5:1:

                     dark            light
       --green    61-64%          74-78%
       --red      74-76%          61-66%     <- light red is the binding case

   The two colours have OPPOSITE worst themes, which is why one assumed pair
   of thresholds could not hold for both. Light red at the old 65% cap
   measured 4.09:1 on --bg2 - a residual AA failure on strongly negative
   correlations that survived the first fix.

   Green 50% against a 61% floor, red 56% against a 61% floor. 60% is red's
   true crossing (4.52:1, passing by 0.02), so 56% carries real margin rather
   than sitting on the line. */
function cellBg(r: number | null, diag: boolean): string {
  if (diag)     return 'var(--accent-bdr)';
  if (r == null) return 'rgba(255,255,255,0.03)';
  const pct = tintPct(r);
  const tok = r > 0 ? '--green' : '--red';
  return `color-mix(in srgb, var(${tok}) ${pct.toFixed(1)}%, transparent)`;
}

function cellColor(r: number | null, diag: boolean): string {
  /* #570 reopen: --accent on --accent-bdr measured 3.59:1 in light - the
     diagonal carries no data (self-correlation placeholder, always "-"),
     so there's nothing here that needs an accent highlight strong enough
     to risk failing. --txt keeps the accent-tinted background as the
     visual marker and is always safe against a composited card surface,
     same as the numeric cells below. 10.99:1 light, comfortable margin
     over dark's prior 5.43:1 too. */
  if (diag) return 'var(--txt)';
  /* #679: --txt-dash, not --txt3. The null cell paints
     rgba(255,255,255,0.03) over the card, and that overlay lightens the ground
     toward --txt3 - 4.40 on --bg1, 4.46 on --bg2, dark. Same composited shape
     as /liq's "<- current price" marker and as #559's empty-cell placeholder,
     which is the token this was made for. 4.90 / 4.97 here. --txt3 is not the
     problem and does not move: it passes on every bare ground. */
  if (r == null) return 'var(--txt-dash)';
  return 'var(--txt)';
}

interface AltSig { labelKey: LabelKey; descKey: LabelKey | null; avg: number | null; color: string; bg: string; }
function altSignal(avg: number | null): AltSig {
  if (avg == null) return { labelKey: 'CORRELATION_ALT_SIG_LOADING_LABEL', descKey: null, avg, color: 'var(--txt-dim)', bg: 'transparent' };
  if (avg < 0.30)  return { labelKey: 'CORRELATION_ALT_SIG_ALT_SEASON_LABEL', color: 'var(--green-2)', bg: 'rgba(52,211,153,0.08)', descKey: 'CORRELATION_ALT_SIG_ALT_SEASON_DESC', avg };
  if (avg < 0.55)  return { labelKey: 'CORRELATION_ALT_SIG_MIXED_LABEL', color: 'var(--amber)', bg: 'rgba(251,191,36,0.07)', descKey: 'CORRELATION_ALT_SIG_MIXED_DESC', avg };
  if (avg < 0.75)  return { labelKey: 'CORRELATION_ALT_SIG_BTC_LEADING_LABEL', color: 'var(--fr-slight-long)', bg: 'rgba(212,180,131,0.06)', descKey: 'CORRELATION_ALT_SIG_BTC_LEADING_DESC', avg };
  return { labelKey: 'CORRELATION_ALT_SIG_LOCKSTEP_LABEL', color: 'var(--red)', bg: 'rgba(248,113,113,0.07)', descKey: 'CORRELATION_ALT_SIG_LOCKSTEP_DESC', avg };
}

function TPanel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: 'var(--bg1)',
      border: '1px solid var(--bdr)',
      borderRadius: 0,
      marginBottom: 10,
      padding: 16,
      ...style,
    }}>
      {children}
    </div>
  );
}

export default function CorrelationTerminal() {
  const { t }                   = useLabels();
  /* Row 233: the matrix's right-edge fade shows only while more columns are off to the right. */
  const [gridRef, gridMore]     = useMoreToRight<HTMLDivElement>();
  const [rets, setRets]         = useState<Partial<Record<CoinId, number[]>>>({});
  // V10 (navigation plan): the search, category or range picked stays when the visitor comes back (lib/useKeptChoice.ts).
  const [rangeKey, setRangeKey] = useKeptChoice<RangeKey>('corr-range', '7d', RANGES.map(r => r.key));
  const [done, setDone]         = useState<ReadonlySet<CoinId>>(() => new Set());
  const [hovered, setHovered]   = useState<[number, number] | null>(null);
  /* When the newest returns arrived (path 17): the matrix says how old it is. */
  const [readAt, setReadAt]     = useState<number | null>(null);
  const now = useNow(60_000);
  /* Bumped to read every coin again while every read has failed (failure-text audit A22); `retryRef` tells the load effect this run is a retry of the SAME range, so it does not blank the page and flash the loading state again. */
  const [retryTick, setRetryTick] = useState(0);
  const retryRef = useRef(false);

  const loading = done.size < COINS.length;   // true while any coin is still being read; the page itself paints at once
  /* EVERY coin settled and none has data (the price feed is down): say so, instead of an alt-season panel and a heatmap of dashes that read as a result (reliability leftover, PM 2026-11-17). */
  /* QA CAN FORCE THIS STATE FOR A PICTURE (test builds only): set window.__LHQ_QA_FORCE_CORRELATION_FAIL__ = true before the page loads. NEXT_PUBLIC_APP_ENV is inlined at build,
     so on a production build this constant is false and the branch is removed, the same shape as the forced entitlement and chart failures. */
  const qaForceFail = process.env.NEXT_PUBLIC_APP_ENV !== 'prod' && typeof window !== 'undefined'
    && (window as unknown as { __LHQ_QA_FORCE_CORRELATION_FAIL__?: unknown }).__LHQ_QA_FORCE_CORRELATION_FAIL__ === true;
  const allFailed = !loading && Object.keys(rets).length === 0;
  const range = RANGES.find(r => r.key === rangeKey)!;
  const { interval, limit } = range;

  useEffect(() => {
    let cancelled = false;
    if (!retryRef.current) { setDone(new Set()); setRets({}); }
    retryRef.current = false;
    /* Every coin settles on its own: its returns are added the moment they arrive, then it is marked done (so its cells stop reading "…" and show a value, or a dash if it has no data). */
    COINS.forEach(async id => {
      const closes = await withDeadline(fetchCloses(id, interval, limit), COIN_DEADLINE_MS, [] as number[]);
      if (cancelled) return;
      /* The newest bar is still forming, so it is dropped; returns are right-aligned later (lib/correlationMath.ts). */
      const rets = pctReturns(closedCloses(closes));
      if (rets.length > 0) { setRets(prev => ({ ...prev, [id]: rets })); setReadAt(Date.now()); }
      setDone(prev => new Set(prev).add(id));
    });
    return () => { cancelled = true; };
  }, [interval, limit, retryTick]);

  /* EVERY COIN FAILED: try again by itself every 30 seconds, for as long as the page is open, instead of staying failed until the range button is pressed or the page is reloaded. */
  useEffect(() => {
    if (!allFailed) return;
    const id = setTimeout(() => { retryRef.current = true; setRetryTick(n => n + 1); }, 30_000);
    return () => clearTimeout(id);
  }, [allFailed, retryTick]);

  /* THE MATRIX IS READ AGAIN (bounty hunt, PM 2026-12-10): it was read once per range, and only an all-coins failure was retried, so a coin that failed alone stayed a dash and a page left open or back
     from sleep kept old returns. Now: some coins missing means another read in 2 minutes; every 10 minutes while the tab is visible and on coming back after a minute away, the whole matrix is read
     again without blanking the page (the same `retryRef` path as the 30 s retry above; a coin whose re-read fails keeps its last returns). */
  useEffect(() => {
    const have = Object.keys(rets).length;
    if (loading || have === 0 || have >= COINS.length) return;
    const id = setTimeout(() => { retryRef.current = true; setRetryTick(n => n + 1); }, 120_000);
    return () => clearTimeout(id);
  }, [loading, rets, retryTick]);
  /* A FROZEN 10-MINUTE TIMER IS WOKEN (the row 216 helper, lib/candleWake.ts): where timers stand still (a phone, a frozen tab, a laptop that woke with the
     tab in front, which fires no resume event) the matrix was not read again until the interval ran. The next read is due 10 minutes after the last one;
     once that is 15 s past, the matrix is read again (visible tab only, like the interval). ONE READ PER RETURN: the interval, the resume re-read and
     the wake check all go through readAgain, which moves the due time forward BEFORE the tick, so whichever comes first silences the others. */
  const corrDueRef = useRef<number>(Date.now() + 10 * 60_000);
  const readAgain = () => { corrDueRef.current = Date.now() + 10 * 60_000; retryRef.current = true; setRetryTick(n => n + 1); };
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && Date.now() >= corrDueRef.current - 30_000) readAgain(); }, 10 * 60_000);
    return () => clearInterval(id);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- readAgain only touches refs and a state setter
  useRefetchOnResume(() => { if (Date.now() >= corrDueRef.current - 9 * 60_000) readAgain(); }, 60_000);   // not when a read began within the last minute
  useEffect(() => wakeWhenOverdue(() => corrDueRef.current, () => { if (!document.hidden) readAgain(); }), []);   // eslint-disable-line react-hooks/exhaustive-deps -- as above

  const matrix: (number | null)[][] = COINS.map((a, i) =>
    COINS.map((b, j) => {
      if (i === j) return 1;
      const ra = rets[a], rb = rets[b];
      if (!ra || !rb) return null;
      return pearson(ra, rb);
    }),
  );

  /* THE AVERAGE AND ITS WORD WAIT FOR EVERY COIN (path 17): the first half of the coins to land used to print an average and a word that changed as the rest arrived. When some alts have no usable pair after all have settled, the count says so. */
  const altsUsable = matrix[0].slice(1).filter(v => v != null).length;
  const avgCorr = loading ? null : btcAltAverage(matrix[0].slice(1), COINS.length - 1);
  const sig     = altSignal(avgCorr);

  const pairs: { a: CoinId; b: CoinId; r: number }[] = [];
  COINS.forEach((a, i) => COINS.forEach((b, j) => {
    if (j <= i) return;
    const r = matrix[i][j];
    if (r !== null) pairs.push({ a, b, r });
  }));
  const strongest = [...pairs].sort((a, b) => b.r - a.r).slice(0, 5);
  const weakest   = weakestPairs(pairs, 3);

  return (
    <div>

      <MacroStrip />

      <div className="mb-header">
        <h1 className="mb-title">{t('CORRELATION_PAGE_TITLE')}</h1>
        <div className="mb-subtitle">{t('CORRELATION_PAGE_SUBTITLE', { range: t(RANGE_LABEL_KEYS[range.key]) })}</div>
      </div>

      <div className="frh-range-row">
        {RANGES.map(r => (
          <button
            key={r.key}
            className={`frh-range-btn${rangeKey === r.key ? ' on' : ''}`}
            onClick={() => setRangeKey(r.key)}
          >
            {t(RANGE_LABEL_KEYS[r.key])}
          </button>
        ))}
      </div>

      {/* The loading card that sat here took its own height and then left, moving the grid and the pair lists up. The grid below is already on screen, so the status is now spoken only (screen readers), and nothing moves. */}
      {loading && <div className="sr-only" role="status">{t('CORRELATION_LOADING_MESSAGE')}</div>}

      {/* EVERY READ FAILED: the panels stay out (no grid of blanks) and, because that would leave the whole page empty, one plain line and Try again take their place (#2875 item 10; 142gg). The retry above also runs by itself. */}
      {(allFailed || qaForceFail) && <LoadFailedNotice message={t('CORRELATION_LOAD_FAILED')} onRetry={() => { retryRef.current = true; setRetryTick(n => n + 1); }} />}
      {!allFailed && (
        <>
          {/* Alt season signal: only with a reading, or while one is still coming. Never "Loading…" for ever when BTC's candles failed (failure-text audit A23). */}
          {(avgCorr != null || loading) && <TPanel style={{ border: 'none', background: sig.bg, borderRadius: 0 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: sig.color, marginBottom: 4 }}>
                  {t(sig.labelKey)}
                  {avgCorr != null && (
                    <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 400, color: 'var(--txt3)', marginLeft: 8 }}>
                      {t('CORRELATION_AVG_BTC_ALT_LABEL', { avg: avgCorr.toFixed(2) })}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.6 }}>
                  {sig.descKey ? t(sig.descKey, { avg: sig.avg != null ? sig.avg.toFixed(2) : '' }) : ''}
                </div>
                {loading && <div data-testid="corr-loaded-count" className="corr-note">{t('CORRELATION_AVG_BASIS', { n: done.size, m: COINS.length })}</div>}
                {!loading && avgCorr != null && (
                  <div data-testid="corr-basis-note" className="corr-note">
                    {altsUsable < COINS.length - 1 && <div>{t('CORRELATION_AVG_BASIS', { n: altsUsable, m: COINS.length - 1 })}</div>}
                    {readAt != null && <div>{t('CORRELATION_AS_OF', { age: ageLabel(now - readAt, t) })}</div>}
                    <div>{t('CORRELATION_BANDS_NOTE')}</div>
                  </div>
                )}
              </div>
            </div>
          </TPanel>}

          {/* Heatmap grid */}
          <TPanel>
            <div className="lbl tip-row" style={{ marginBottom: 10, columnGap: 8 }}>
              <Tip width={260} text={t('CORRELATION_MATRIX_TIP')}>{t('CORRELATION_MATRIX_LABEL')}</Tip>
              {/* ONE short line (#1185, rule 25): the scale line that sat here repeated the legend under the grid; the tip above still gives the +1 / -1 scale. */}
            </div>
            <div className={`corr-grid-outer${gridMore ? ' more' : ''}`}>
            <div className="corr-grid-wrap" ref={gridRef} role="region" tabIndex={0} aria-label={t('CORRELATION_MATRIX_LABEL')}>
              <div
                className="corr-grid"
                style={{ gridTemplateColumns: `40px repeat(${COINS.length}, 1fr)`, minWidth: 40 + COINS.length * 34 }}
                onMouseLeave={() => setHovered(null)}
              >
                <div />
                {COINS.map((id, j) => (
                  <div
                    key={id}
                    className="corr-col-hdr"
                    style={{
                      color: hovered ? hovered[1] === j ? 'var(--txt)' : 'var(--txt3)' : undefined,
                      opacity: hovered && hovered[1] !== j ? 0.4 : 1,
                      transition: 'opacity 0.1s, color 0.1s',
                    }}
                  >
                    {COIN_LABELS[id]}
                  </div>
                ))}
                {COINS.map((a, i) => (
                  <Fragment key={a}>
                    <div
                      className="corr-row-hdr"
                      style={{
                        color: hovered ? hovered[0] === i ? 'var(--txt)' : 'var(--txt3)' : undefined,
                        opacity: hovered && hovered[0] !== i ? 0.4 : 1,
                        transition: 'opacity 0.1s, color 0.1s',
                      }}
                    >
                      {COIN_LABELS[a]}
                    </div>
                    {COINS.map((b, j) => {
                      const r       = matrix[i][j];
                      const diag    = i === j;
                      const inCross = hovered && (hovered[0] === i || hovered[1] === j);
                      const isExact = hovered && hovered[0] === i && hovered[1] === j;
                      return (
                        <div
                          key={b}
                          /* THE SAME LOOK WITH LESS HTML (PM, 2026-11-20: /correlation served 492 KB, 2,500 of these cells at about 170 bytes each): everything that is the same on every cell (radius, transition, cursor, and the blank / diagonal colours) is in the stylesheet, so a cell with no data or on the diagonal carries no inline style and only a hovered or coloured cell carries the few properties that differ. The colours below are the ones cellBg / cellColor returned for those two cases. */
                          className={diag ? 'corr-cell corr-cell-diag' : r === null ? 'corr-cell corr-cell-null' : 'corr-cell'}
                          style={diag || r === null
                            ? (hovered && !inCross ? { opacity: 0.25 } : isExact ? { outline: '1.5px solid var(--accent)', outlineOffset: '-1px' } : undefined)
                            : {
                              background: cellBg(r, diag),
                              color: cellColor(r, diag),
                              ...(hovered && !inCross ? { opacity: 0.25 } : {}),
                              ...(isExact ? { outline: '1.5px solid var(--accent)', outlineOffset: '-1px' } : {}),
                            }}
                          title={diag ? COIN_LABELS[a] : r !== null ? `${COIN_LABELS[a]} / ${COIN_LABELS[b]}: ${r.toFixed(2)}` : `${COIN_LABELS[a]} / ${COIN_LABELS[b]}`}
                          onMouseEnter={() => setHovered([i, j])}
                        >
                          {/* A pair with no shared history is left blank, never a dash; the diagonal (a coin with itself) is blank too (owner sweep 2026-11-18). */}
                          {diag ? '' : r !== null ? r.toFixed(2) : (!done.has(a) || !done.has(b)) ? '…' : ''}
                        </div>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>
            </div>
            <div className="corr-scroll-hint">{t('CORRELATION_SCROLL_HINT2')}</div>
            <div className="corr-legend">
              <span style={{ color: 'var(--green-2)' }}>{t('CORRELATION_LEGEND_GREEN_LABEL')}</span> = {t('CORRELATION_LEGEND_GREEN_DESC')} &nbsp;·&nbsp;
              <span style={{ color: 'var(--red)' }}>{t('CORRELATION_LEGEND_RED_LABEL')}</span> = {t('CORRELATION_LEGEND_RED_DESC')} &nbsp;·&nbsp;
              {t('CORRELATION_LEGEND_BRIGHTNESS_HINT')}
            </div>
          </TPanel>

          {/* Strongest pairs: a card with no rows is left out (failure-text audit A24). */}
          {strongest.length > 0 && <TPanel>
            <div className="lbl">{t('CORRELATION_STRONGEST_PAIRS_TITLE')}</div>
            {strongest.map(({ a, b, r }) => (
              <div key={`${a}-${b}`} className="corr-pair-row">
                <span className="corr-pair-coins">{COIN_LABELS[a]} / {COIN_LABELS[b]}</span>
                <div className="corr-pair-bar-wrap" style={{ borderRadius: 0 }}>
                  <div className="corr-pair-bar" style={{ width: `${Math.abs(r) * 100}%`, background: r >= 0 ? 'rgba(52,211,153,0.55)' : 'rgba(248,113,113,0.55)', borderRadius: 0 }} />
                </div>
                <span className="corr-pair-val" style={{ color: r >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
                  {r >= 0 ? '+' : ''}{r.toFixed(2)}
                </span>
              </div>
            ))}
          </TPanel>}

          {/* Weakest pairs */}
          {weakest.length > 0 && <TPanel>
            <div className="lbl">
              {t('CORRELATION_WEAKEST_PAIRS_TITLE')}
              <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 400, color: 'var(--txt3)', marginLeft: 6 }}>
                {t('CORRELATION_WEAKEST_PAIRS_HINT')}
              </span>
            </div>
            {weakest.map(({ a, b, r }) => (
              <div key={`${a}-${b}`} className="corr-pair-row">
                <span className="corr-pair-coins">{COIN_LABELS[a]} / {COIN_LABELS[b]}</span>
                <div className="corr-pair-bar-wrap" style={{ borderRadius: 0 }}>
                  <div className="corr-pair-bar" style={{ width: `${Math.abs(r) * 100}%`, background: r >= 0 ? 'rgba(52,211,153,0.55)' : 'rgba(248,113,113,0.55)', borderRadius: 0 }} />
                </div>
                <span className="corr-pair-val" style={{ color: r >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
                  {r >= 0 ? '+' : ''}{r.toFixed(2)}
                </span>
              </div>
            ))}
          </TPanel>}

        </>
      )}

    </div>
  );
}
