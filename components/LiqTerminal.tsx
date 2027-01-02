'use client';
import FeedDownNotice from '@/components/FeedDownNotice';
import LivePrice from '@/components/LivePrice';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useMarket, CoinId, COINS, BINANCE_SYMS, BYBIT_SYMS, fmtChg } from '@/lib/marketStore';
import { sentenceCase } from '@/lib/sentenceCase';
import { priceText } from '@/lib/numberFormat';
import LiqFeed, { Bucket } from '@/components/LiqFeed';
import WhaleTradesFeed from '@/components/WhaleTradesFeed';
import GexTable from '@/components/GexTable';
import { Warn } from '@/components/icons';
import { withAlpha } from '@/lib/color';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { useGraceElapsed } from '@/lib/useGrace';
import { usePriceFeed } from '@/lib/usePriceFeed';
import { computeBands, TIERS, type Band } from '@/lib/liqBands';
import { useNow } from '@/lib/useNow';
import { parseRatioPair } from '@/lib/ratioPair';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { fmtUsdCompactBody } from '@/lib/fmtUsdCompact';
import { dateLocale } from '@/lib/dateLocale';
import { useKeptChoice } from '@/lib/useKeptChoice';

type TimeRange = '12h' | '24h' | '48h' | '3d' | '1w';

const RANGE_TO_PERIOD: Record<TimeRange, string> = {
  '12h': '1h',
  '24h': '4h',
  '48h': '6h',
  '3d':  '12h',
  '1w':  '1d',
};

const RANGE_TO_BYBIT_PERIOD: Record<TimeRange, string> = {
  '12h': '1h',
  '24h': '4h',
  '48h': '4h',
  '3d':  '12h',
  '1w':  '1d',
};

const RANGES: { key: TimeRange; labelKey: LabelKey; maxDist: number; hintKey: LabelKey }[] = [
  { key: '12h', labelKey: 'LIQ_RANGE_LABEL_12H', maxDist: 0.05,  hintKey: 'LIQ_RANGE_HINT_12H' },
  { key: '24h', labelKey: 'LIQ_RANGE_LABEL_24H', maxDist: 0.10,  hintKey: 'LIQ_RANGE_HINT_24H' },
  { key: '48h', labelKey: 'LIQ_RANGE_LABEL_48H', maxDist: 0.13,  hintKey: 'LIQ_RANGE_HINT_48H' },
  { key: '3d',  labelKey: 'LIQ_RANGE_LABEL_3D',  maxDist: 0.25,  hintKey: 'LIQ_RANGE_HINT_3D' },
  { key: '1w',  labelKey: 'LIQ_RANGE_LABEL_1W',  maxDist: 0.50,  hintKey: 'LIQ_RANGE_HINT_1W' },
];

/* The stored label is in capitals; shown in sentence case (#2875 Liq item 1). Scripts without case are unchanged. */
const sentence = sentenceCase;
/* These labels already say the direction in words, so their arrow goes here and only here (#2875 Liq item 3). */
const wordsOnly = (s: string) => s.replace(/^[↑↓] */, '');

function fmtP(price: number): string {
  if (price >= 10_000) return '$' + Math.round(price).toLocaleString('en-US');
  if (price >= 100)    return '$' + price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (price >= 1)      return '$' + price.toFixed(3);
  if (price >= 0.1)    return '$' + price.toFixed(4);
  return priceText(price);   // sub-dime prices (PEPE, BONK): decimals by size, as LiqFeed does; toFixed(4) read $0.0000 (PM's review, 2026-12-25)
}
/* Both through the one shared ladder (lib/fmtUsdCompact.ts): a figure that rounds up to the next unit is written in it, never "$1000K" or "$1000.0M". `fmtM` takes millions. */
function fmtM(v: number): string {
  return '$' + (v < 0 ? '-' : '') + fmtUsdCompactBody(Math.abs(v) * 1e6, { b: 1, m: 1, k: 0 });
}
function fmtUsd(v: number): string {
  return '$' + (v < 0 ? '-' : '') + fmtUsdCompactBody(Math.abs(v), { b: 1, m: 1, k: 0 });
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

/* THE MEASURED LEVELS THIS PAGE LISTS, in its table and in the live card under it (row 326): the same heaviest 8, so the card no longer repeats every level of the coin. */
const LIQ_TABLE_ROWS = 8;

/* The leverages the plain ladder lists. */
const PLAIN_LEVERAGES = new Set(['100x', '50x', '25x', '20x', '10x', '5x', '3x', '2x']);
/* How many levels the ladder can list at all: the tiers it keeps (PM, item L 2: "{count} of {total} leverage levels in range", both from the ladder's own list, never typed). */
const LADDER_LEVELS = TIERS.filter(x => PLAIN_LEVERAGES.has(`${x.lev}x`)).length;

function BandRow({ b }: { b: Band }) {
  const isLong = b.side === 'long';
  const accent = isLong ? 'var(--red)' : 'var(--green-2)';
  return (
    <div className={`liq-row${b.isMagnet ? ' liq-row-magnet' : ''}`} role="row">
      <span className="liq-row-price" role="cell">{fmtP(b.price)}</span>
      <span className="liq-row-dist" role="cell" style={{ color: 'var(--txt3)' }}>
        {b.distPct < 1 ? b.distPct.toFixed(1) : Math.round(b.distPct)}%
      </span>
      <span className="liq-row-lev" role="cell" style={{ color: accent }}>
        {b.lev}
      </span>
      <div className="liq-row-bar-wrap" role="cell" hidden>
        {/* #1651: the bar is omitted, not zero-width, when there is no amount. `Math.max(b.barPct, 2)` floors every bar at 2%, so an
            unknown row still painted a stub - which reads as "a little liquidity here", a value, exactly what the fix removes from the
            column beside it. The floor stays for real amounts, where it keeps the smallest tier visible. Caught by rendering it: the
            data said barPct 0 and the screen said otherwise. */}
        {b.usdM !== null && <div className="liq-row-bar" style={{
          width: Math.max(b.barPct, 2) + '%',
          background: isLong ? 'color-mix(in srgb, var(--red) 45%, transparent)' : 'color-mix(in srgb, var(--green) 45%, transparent)',
        }} />}
      </div>
      <span className="liq-row-usd" role="cell" hidden style={{ color: b.usdM === null ? 'var(--txt3)' : accent }}>{b.usdM === null ? '' : fmtM(b.usdM)}</span>
    </div>
  );
}

/* Exported so a fixture harness can render the ladder with seed buckets.
   liq_events is empty in BOTH environments - QA measured production showing the
   same "building" state as staging - so neither of us has seen this component
   draw a row, and its layout is unverified for that reason rather than because
   nobody looked.

   Exported rather than adding a fixture mode to the page: a `?fixture=` flag
   would put fabricated liquidation levels on a real route, which is the thing
   #635 and #661 both ruled against. The component takes plain props, so a
   harness can mount it with whatever rows it likes and nothing synthetic ever
   reaches a visitor. */
export function RealClusters({ clusters, currentPrice, histOnly = null, readAt = null, partial = false, live = true }: { clusters: Bucket[]; currentPrice: number; histOnly?: 'BN' | 'BB' | null; readAt?: number | null; partial?: boolean; /** false while the price feed is delayed (Y1): "Live" is not drawn */ live?: boolean }) {
  const { t, locale } = useLabels();
  /* NO CLUSTERS YET: the card is left out, not a "building, takes a few minutes" notice that stays for ever when the sockets never connect (failure-text audit A16). */
  if (clusters.length === 0) return null;

  const maxTotal = Math.max(...clusters.map(c => c.total));
  const above = clusters.filter(c => c.price > currentPrice).sort((a, b) => a.price - b.price);
  const below = clusters.filter(c => c.price <= currentPrice).sort((a, b) => b.price - a.price);
  const sorted = [...above, ...below];

  return (
    <div style={{
      borderRadius: 0, overflow: 'hidden',
      border: '0.5px solid rgba(52,211,153,0.2)',
      background: 'rgba(52,211,153,0.03)',
      marginBottom: 12,
    }}>
      <div style={{
        padding: '10px 14px 8px',
        borderBottom: '0.5px solid rgba(255,255,255,0.06)',
        display: 'flex', flexDirection: 'column', gap: 2,
      }}>
        {/* THE HEADER STACKS ON ONE COLUMN (owner, page 14): the title on its own full-width line with the live marker as one word beside it; under it one muted line saying what the table covers; the incomplete-history line only when it is true, on its own line. */}
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 }}>
          <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)' }}>
            {t('LIQ_CLUSTERS_TITLE2')}
          </span>
          {live && <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--green-2)' }}>{t('LIQ_CLUSTERS_LIVE_BADGE2')}</span>}
        </div>
        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('LIQ_CLUSTERS_WINDOW_LABEL3')}{readAt != null && <>, {t('LIQ_CLUSTERS_READ_AT', { time: new Date(readAt).toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' }) })}</>}{histOnly && <>, {t('LIQ_FEED_HISTORY_ONE_VENUE', { venue: histOnly === 'BN' ? 'Binance' : 'Bybit' })}</>}</span>
        {partial && <span className="liq-cl-note">{t('LIQ_HISTORY_PARTIAL')}</span>}
      </div>

      <div className="liq-cl-head" style={{
        display: 'grid', gridTemplateColumns: '80px 1fr 60px 44px',
        /* The right gutter (72 px at 768 and up, 14 px on a phone) is in the stylesheet, shared with the rows so the columns stay aligned: see .liq-cl-head and .liq-cl-body. */
        gap: 8,
      }}>
        {([[t('LIQ_CLUSTERS_COL_PRICE'), 'left'], [t('LIQ_CLUSTERS_COL_VOLUME3'), 'left'], [t('LIQ_CLUSTERS_COL_TOTAL'), 'right'], [t('LIQ_CLUSTERS_COL_SIDE'), 'right']] as [string, string][]).map(([h, a]) => (
          <span key={h} style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', textAlign: a as 'left' | 'right' }}>{h}</span>
        ))}
      </div>

      <div className="liq-cl-body">
        {sorted.map(c => {
          const longPct  = maxTotal > 0 ? (c.longUsd  / maxTotal) * 100 : 0;
          const shortPct = maxTotal > 0 ? (c.shortUsd / maxTotal) * 100 : 0;
          const isAbove  = c.price > currentPrice;
          const domCol   = c.longUsd > c.shortUsd ? 'var(--red)' : 'var(--green-2)';
          /* A distance in percent of the price: the same words for every coin, and no cents on a coin that trades in thousands (PM-B56). */
          const distPct  = currentPrice > 0 ? Math.abs(c.price - currentPrice) / currentPrice * 100 : 0;
          return (
            <div key={c.price} style={{
              display: 'grid', gridTemplateColumns: '80px 1fr 60px 44px',
              alignItems: 'center', gap: 8,
              padding: '5px 0',
              borderBottom: '0.5px solid rgba(255,255,255,0.04)',
            }}>
              <div>
                <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt)', fontVariantNumeric: 'tabular-nums' }}>
                  {c.label}
                </div>
                <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                  {distPct < 10 ? distPct.toFixed(1) : Math.round(distPct)}% {isAbove ? t('LIQ_CLUSTERS_ABOVE2') : t('LIQ_CLUSTERS_BELOW2')}
                </div>
              </div>
              <div style={{ height: 10, borderRadius: 0, background: 'rgba(255,255,255,0.04)', overflow: 'hidden', display: 'flex' }}>
                <div style={{ width: `${longPct}%`,  height: '100%', background: 'rgba(248,113,113,0.65)' }} />
                <div style={{ width: `${shortPct}%`, height: '100%', background: 'rgba(52,211,153,0.65)' }} />
              </div>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: domCol, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                {fmtUsd(c.total)}
              </div>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 800, color: domCol, textAlign: 'right' }}>
                {c.longUsd > c.shortUsd ? t('LIQ_CLUSTERS_DOM_LONG2') : t('LIQ_CLUSTERS_DOM_SHORT2')}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ padding: '6px 14px 8px', borderTop: '0.5px solid rgba(255,255,255,0.05)', fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)' }}>
        {t('LIQ_CLUSTERS_FOOTER_LEGEND2')}
      </div>
    </div>
  );
}

export default function LiqTerminal() {
  const { t } = useLabels();
  const graceOver = useGraceElapsed();
  const { store }  = useMarket();
  const now = useNow(30_000);   // the net line's minutes while fewer than 15 are collected (item L 12)
  /* "LIVE" ONLY WHILE IT IS (PM, Y1): while the price feed is delayed (its status, or no price change for longer than the feed chip allows,
     lib/usePriceFeed.ts) neither "Live" word is drawn; the top chip then says "Delayed, as of ..." for the same moment, and both come back with the
     next price. */
  const priceLive = usePriceFeed().state !== 'delayed';
  // V9 (navigation plan): the picked coin and range stay when the visitor comes back (lib/useKeptChoice.ts).
  const [coin, setCoin]   = useKeptChoice<CoinId>('liq-coin', 'btc', COINS);
  const [range, setRange] = useKeptChoice<TimeRange>('liq-range', '24h', RANGES.map(r => r.key));
  const [realClusters, setRealClusters] = useState<Bucket[]>([]);
  const [histReadAt, setHistReadAt] = useState<number | null>(null);
  const handleClusters = useCallback((c: Bucket[]) => setRealClusters(c), []);
  const [histOnly, setHistOnly] = useState<'BN' | 'BB' | null>(null);
  /* The feed knows when the stored history it read is not the whole 24 h; the cluster table is built from it (#1185 AUD-10). */
  const [histPartial, setHistPartial] = useState(false);
  const [whalePos, setWhalePos] = useState<{ longRatio: number; shortRatio: number } | null>(null);
  const [retailPos, setRetailPos] = useState<{ longRatio: number; shortRatio: number } | null>(null);
  const [bybitPos, setBybitPos] = useState<{ longRatio: number; shortRatio: number } | null>(null);

  /* THE THREE POSITIONING READS ARE RE-READ (bounty hunt, PM 2026-12-10): they were read once per coin and range and then never again, so a page left open or back from sleep kept a ratio hours old,
     and a coin the venue returned nothing for kept the PREVIOUS coin's ratio on screen. They now re-read every 5 minutes while the tab is visible and on coming back after a pause, keep the last good
     value when a refresh fails, and clear the moment the coin or range changes. */
  const [posTick, setPosTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) setPosTick(n => n + 1); }, 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  useRefetchOnResume(() => setPosTick(n => n + 1));
  const posKeys = useRef<Record<string, string>>({});

  useEffect(() => {
    const sym = BINANCE_SYMS[coin];
    if (!sym) { setWhalePos(null); return; }
    const kWhale = `${coin}:${range}`;
    const whaleChanged = posKeys.current.whale !== kWhale;
    posKeys.current.whale = kWhale;
    if (whaleChanged) setWhalePos(null);
    const period = RANGE_TO_PERIOD[range];
    let cancelled = false;
    fetch(`/api/proxy?type=lsr-top&symbol=${sym}&period=${period}&limit=1`)
      .then(r => r.json())
      .then((data: Array<{ longAccount: string; shortAccount: string }>) => {
        if (cancelled || !Array.isArray(data) || !data[0]) return;
        /* #1651: a bare parseFloat on a missing field is NaN, which passes every `!= null` check downstream and reaches the screen
           as "NaN%". An unusable row is unknown, and unknown is null. */
        setWhalePos(parseRatioPair(data[0].longAccount, data[0].shortAccount));
      })
      .catch(() => { if (!cancelled && whaleChanged) setWhalePos(null); });
    return () => { cancelled = true; };
  }, [coin, range, posTick]);

  useEffect(() => {
    const sym = BINANCE_SYMS[coin];
    if (!sym) { setRetailPos(null); return; }
    const kRetail = `${coin}:${range}`;
    const retailChanged = posKeys.current.retail !== kRetail;
    posKeys.current.retail = kRetail;
    if (retailChanged) setRetailPos(null);
    const period = RANGE_TO_PERIOD[range];
    let cancelled = false;
    fetch(`/api/proxy?type=lsr-global&symbol=${sym}&period=${period}&limit=1`)
      .then(r => r.json())
      .then((data: Array<{ longAccount: string; shortAccount: string }>) => {
        if (cancelled || !Array.isArray(data) || !data[0]) return;
        setRetailPos(parseRatioPair(data[0].longAccount, data[0].shortAccount));
      })
      .catch(() => { if (!cancelled && retailChanged) setRetailPos(null); });
    return () => { cancelled = true; };
  }, [coin, range, posTick]);

  useEffect(() => {
    const sym = BYBIT_SYMS[coin];
    if (!sym) { setBybitPos(null); return; }
    const kBybit = `${coin}:${range}`;
    const bybitChanged = posKeys.current.bybit !== kBybit;
    posKeys.current.bybit = kBybit;
    if (bybitChanged) setBybitPos(null);
    const period = RANGE_TO_BYBIT_PERIOD[range];
    let cancelled = false;
    fetch(`/api/proxy?type=account-ratio-1&symbol=${sym}&period=${period}&limit=1`)
      .then(r => r.json())
      .then((d: { result?: { list?: Array<{ buyRatio: string; sellRatio: string }> } }) => {
        if (cancelled) return;
        const item = d.result?.list?.[0];
        if (!item) return;
        setBybitPos(parseRatioPair(item.buyRatio, item.sellRatio));
      })
      .catch(() => { if (!cancelled && bybitChanged) setBybitPos(null); });
    return () => { cancelled = true; };
  }, [coin, range, posTick]);

  const cd         = store.coins[coin];
  const rangeConf  = RANGES.find(r => r.key === range)!;

  const bands = useMemo(() => {
    if (!cd?.price || !cd?.oi) return null;
    /* PLAIN LEVELS, NO DOLLARS (owner decision B, pending): the ladder is a leverage table applied to TODAY's price, so it carries no amount, no bar and no "densest cluster" (those came from hard-coded tier weights, not from the market).
       Passing no long/short split makes computeBands leave every amount and the magnet out; only the round leverages are listed. */
    const b = computeBands(cd.price, cd.oi, null, null, rangeConf.maxDist);
    const keep = (x: Band) => PLAIN_LEVERAGES.has(x.lev);
    return { ...b, longs: b.longs.filter(keep), shortsDisplay: b.shortsDisplay.filter(keep) };
  }, [cd?.price, cd?.oi, rangeConf.maxDist]);

  /* No positioning, no bias: "balanced" would be a claim about a split nobody measured. */
  const bias = bands && bands.totalLongM !== null && bands.totalShortM !== null
    ? bands.totalLongM > bands.totalShortM * 1.15
      ? { txt: t('LIQ_BIAS_LONG_HEAVY'), sub: t('LIQ_BIAS_LONG_HEAVY_SUB'), col: 'var(--red)' }
      : bands.totalShortM > bands.totalLongM * 1.15
      ? { txt: t('LIQ_BIAS_SHORT_HEAVY'), sub: t('LIQ_BIAS_SHORT_HEAVY_SUB'), col: 'var(--green-2)' }
      : { txt: t('LIQ_BIAS_BALANCED'), sub: t('LIQ_BIAS_BALANCED_SUB'), col: 'var(--txt-dim)' }
    : null;

  return (
    <div className="liq-term-wrap">
      <div style={{ padding: '1rem 0 0.75rem' }}>
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>
          {t('LIQ_TITLE')}
        </h1>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {t('LIQ_SUBTITLE_PLAIN')}
        </div>
      </div>

      <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ position: 'relative', display: 'inline-block' }}>
          <select
            value={coin}
            aria-label={t('PRICES_COL_COIN')}
            onChange={e => setCoin(e.target.value as CoinId)}
            style={{
              background: 'var(--bg2)',
              border: '0.5px solid rgba(60,72,200,0.45)',
              color: 'var(--txt)',
              fontSize: 'var(--fs-label)',
              fontWeight: 700,
              padding: '7px 30px 7px 12px',
              borderRadius: 0,
              cursor: 'pointer',
              appearance: 'none',
              WebkitAppearance: 'none',
              colorScheme: 'dark',
              minWidth: 150,
            }}
          >
            {COINS.map(c => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </select>
          <span style={{
            position: 'absolute', right: 9, top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none', color: 'var(--txt3)', fontSize: '0.625rem',
          }}>▼</span>
        </div>
        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {t('LIQ_COIN_COUNT', { count: COINS.length })}
        </span>
      </div>

      <div className="liq-range-row">
        {RANGES.map(r => (
          <button key={r.key} className={`liq-range-btn${range === r.key ? ' on' : ''}`} onClick={() => setRange(r.key)}>
            {`±${Math.round(r.maxDist * 100)}%`}
          </button>
        ))}
      </div>
      <div className="liq-range-hint">
        {t(rangeConf.hintKey)}
        {cd?.price && (
          <span style={{ color: 'var(--txt-dim)', marginLeft: 8 }}>
            {fmtP(cd.price * (1 - rangeConf.maxDist))} – {fmtP(cd.price * (1 + rangeConf.maxDist))}
          </span>
        )}
      </div>

      <FeedDownNotice />

      {/* NO PRICE, OR NO OPEN INTEREST, IS NEVER A FAILURE SENTENCE (failure-text audit A12, A13): the skeleton while the read is still coming, and once it is not the panel is left out. It returns by itself when the data lands. */}
      {/* THE MAP'S SPACE IS HELD WHILE IT IS COMING (#2875 item 16). A one-line placeholder let the feed below sit at the top of the screen, then
          the map arrived and pushed it off (layout shift 0.92 on a phone). A screen's height is reserved, so what moves is already out of view.
          One placeholder for every kind of waiting, so there is no gap between them; after the grace period it is left out, as before. */}
      {!(bands && cd?.price && cd?.oi) && !graceOver && (
        <TPanel style={{ textAlign: 'center', padding: '2rem', minHeight: '100svh' }}>
          <span className="sr-only">{t('LIQ_LOADING_SR', { coin: coin.toUpperCase() })}</span>
          <SkeletonBar width={140} height={14} radius={4} style={{ margin: '0 auto' }} />
        </TPanel>
      )}

      {bands && cd?.price && cd?.oi && (
        <>
          {bias && (
            <div className="liq-bias-card" style={{ borderColor: withAlpha(bias.col, '33') }}>
              <span className="liq-bias-badge" style={{ color: bias.col, background: withAlpha(bias.col, '16') }}>{bias.txt}</span>
              <span className="liq-bias-sub">{bias.sub}</span>
            </div>
          )}

          {/* THE CLUSTER CARD'S SPACE IS HELD UNTIL ITS FIRST ROWS LAND (live-site audit 2026-12-22, #1185: /liq at 1280 shifted 0.25). The card is left out while there is nothing to list and then pushed the stats row and everything under it down by its own 506-542 px. Held for the same grace the map's placeholder gets; after it the card stays left out, as before. */}
          {!graceOver && realClusters.every(c => c.coin.toLowerCase() !== coin) && (
            <div className="liq-cl-hold" aria-hidden="true"><SkeletonBar width={160} height={14} radius={4} /></div>
          )}
          <RealClusters clusters={realClusters.filter(c => c.coin.toLowerCase() === coin).slice(0, LIQ_TABLE_ROWS)} currentPrice={cd.price} live={priceLive} histOnly={histOnly} readAt={histReadAt} partial={histPartial} />

          <div className="liq-stats-row">
            {/* A SIDE WITH NO ACCOUNT SPLIT AT ALL IS HIDDEN, not drawn as a dash (failure-text audit A14). The block keeps its space so the three columns do not shift. */}
            <div className="liq-stat-item" style={(bybitPos?.longRatio ?? cd.longRatio) == null && (retailPos?.longRatio ?? cd.bnLongRatio) == null ? { visibility: 'hidden' } : undefined}>
              <div className="liq-stat-label">{t('LIQ_STAT_LONG_ACCOUNTS')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                {(bybitPos?.longRatio ?? cd.longRatio) != null && (
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--red)', fontVariantNumeric: 'tabular-nums' }}>
                    {`${((bybitPos?.longRatio ?? cd.longRatio)! * 100).toFixed(0)}%`}
                  </span>
                  <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('LIQ_STAT_BYBIT_PERIOD', { period: bybitPos ? RANGE_TO_BYBIT_PERIOD[range] : '1h' })}</span>
                </div>
                )}
                {(retailPos?.longRatio ?? cd.bnLongRatio) != null && (
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--red)', fontVariantNumeric: 'tabular-nums' }}>
                      {((retailPos?.longRatio ?? cd.bnLongRatio!) * 100).toFixed(0)}%
                    </span>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('LIQ_STAT_BINANCE_PERIOD', { period: retailPos ? RANGE_TO_PERIOD[range] : '1h' })}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="liq-stat-sep" />

            <div className="liq-stat-item" style={{ textAlign: 'center' }}>
              <div className="liq-stat-label" style={{ textAlign: 'center' }}>{t('LIQ_STAT_OPEN_INTEREST')}</div>
              <div className="liq-stat-val" style={{ color: 'var(--accent)', textAlign: 'center' }}>
                {fmtM(cd.oi / 1e6)}
              </div>
              <div className="liq-stat-sub" style={{ textAlign: 'center' }}>{t('LIQ_STAT_LEVELS_IN_RANGE', { count: String(bands.longs.length), total: String(LADDER_LEVELS) })}</div>
            </div>

            <div className="liq-stat-sep" />

            <div className="liq-stat-item" style={{ textAlign: 'right', visibility: (bybitPos?.shortRatio ?? cd.shortRatio) == null && (retailPos?.shortRatio ?? cd.bnShortRatio) == null ? 'hidden' : undefined }}>
              <div className="liq-stat-label">{t('LIQ_STAT_SHORT_ACCOUNTS')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', marginTop: 2 }}>
                {(bybitPos?.shortRatio ?? cd.shortRatio) != null && (
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('LIQ_STAT_BYBIT_PERIOD', { period: bybitPos ? RANGE_TO_BYBIT_PERIOD[range] : '1h' })}</span>
                  <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--green-2)', fontVariantNumeric: 'tabular-nums' }}>
                    {`${((bybitPos?.shortRatio ?? cd.shortRatio)! * 100).toFixed(0)}%`}
                  </span>
                </div>
                )}
                {(retailPos?.shortRatio ?? cd.bnShortRatio) != null && (
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('LIQ_STAT_BINANCE_PERIOD', { period: retailPos ? RANGE_TO_PERIOD[range] : '1h' })}</span>
                    <span style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--green-2)', fontVariantNumeric: 'tabular-nums' }}>
                      {((retailPos?.shortRatio ?? cd.bnShortRatio!) * 100).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {cd.liqDelta != null && cd.liqLongUsd != null && cd.liqShortUsd != null ? (() => {
            const netCol = cd.liqDelta! > 0 ? 'var(--red)' : cd.liqDelta! < 0 ? 'var(--green-2)' : 'var(--txt3)';
            const netTxt = cd.liqDelta! > 0
              ? t('LIQ_DELTA_NET_LONGS')
              : cd.liqDelta! < 0
              ? t('LIQ_DELTA_NET_SHORTS')
              : t('LIQ_DELTA_BALANCED');
            return (
              <div className="liq-bias-card" style={{ borderColor: withAlpha(netCol, '33'), marginTop: 10 }}>
                <span className="liq-bias-badge" style={{ color: netCol, background: withAlpha(netCol, '16') }}>
                  {cd.liqDelta! >= 0 ? '+' : '−'}{fmtM(Math.abs(cd.liqDelta!) / 1e6)}
                </span>
                <span className="liq-bias-sub">
                  {(() => {
                    /* UNTIL 15 MINUTES ARE COLLECTED THE LINE NAMES THE MINUTES IT HAS (PM, item L 12), the way Whale Trades does: this page collects the figures itself. */
                    const held = store.liqCollectSince != null ? Math.floor((now - store.liqCollectSince) / 60_000) : null;
                    const parts = { netText: netTxt, longUsd: fmtM(cd.liqLongUsd! / 1e6), shortUsd: fmtM(cd.liqShortUsd! / 1e6) };
                    return held != null && held < 15 ? t('LIQ_DELTA_SUMMARY_MIN', { ...parts, n: String(Math.max(1, held)) }) : t('LIQ_DELTA_SUMMARY', parts);
                  })()}
                </span>
              </div>
            );
          })() : null /* no liquidation delta yet, or a coin outside the tracked list: the line is left out, not "warming up" or "unavailable" (failure-text audit A15) */}

          {(whalePos != null || (cd.bnWhaleLongRatio != null && cd.bnWhaleShortRatio != null)) && (() => {
            const whaleLong  = whalePos?.longRatio  ?? cd.bnWhaleLongRatio!;
            const whaleShort = whalePos?.shortRatio ?? cd.bnWhaleShortRatio!;
            /* #1651: was `?? 0.5`. The substituted half never tripped either threshold, so an unknown retail split read as "no
               divergence" - a verdict, quietly, from a number nobody measured. Unknown now means the comparison is not made, and the
               banner's retailPct can never be an invented 50. */
            /* THE SAME RETAIL FIGURES AS THE STATS ROW ABOVE (row 323): the Binance account split read at the range's period, or the store's 1 h one while that read is missing, so the warning
               and the row never print two different shares for one thing. */
            const retailLong = retailPos?.longRatio ?? cd.bnLongRatio ?? null;
            const retailShort = retailPos ? retailPos.shortRatio : cd.bnShortRatio ?? null;

            const longSqueezeRisk  = retailLong !== null && retailLong > 0.55 && whaleShort > 0.52;
            const shortSqueezeRisk = retailLong !== null && retailLong < 0.45 && whaleLong  > 0.52;
            const hasDivergence    = longSqueezeRisk || shortSqueezeRisk;

            const whaleSide = whaleLong > whaleShort ? 'long' : 'short';
            const accentW   = whaleSide === 'long' ? 'var(--red)' : 'var(--green-2)';

            return (
              <div style={{
                borderRadius: 0, overflow: 'hidden', marginBottom: 10,
                background: hasDivergence ? 'rgba(245,158,11,0.04)' : 'var(--bg1)',
                border: `0.5px solid ${hasDivergence ? 'rgba(245,158,11,0.25)' : 'var(--bdr)'}`,
              }}>
                <div style={{
                  padding: '10px 16px 8px',
                  borderBottom: '0.5px solid var(--bdr)',
                  display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 8px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)' }}>
                      {t('LIQ_WHALE_TITLE')}
                    </span>
                    <span style={{
                      fontSize: 'var(--fs-micro)', fontWeight: 700,
                      padding: '2px 7px', borderRadius: 0,
                      background: withAlpha(accentW, '14'), color: accentW,
                      border: `0.5px solid ${withAlpha(accentW, '30')}`,
                    }}>
                      {whaleSide === 'long' ? t('LIQ_WHALE_BADGE_LONG') : t('LIQ_WHALE_BADGE_SHORT')}
                    </span>
                  </div>
                  <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginLeft: 'auto', whiteSpace: 'nowrap' }}>
                    {t('LIQ_WHALE_SOURCE_LABEL', { period: whalePos != null ? RANGE_TO_PERIOD[range] : '1h' })}
                  </span>
                </div>

                <div style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', height: 8, borderRadius: 0, overflow: 'hidden', marginBottom: 10 }}>
                    <div style={{ flex: whaleLong,  background: 'var(--red)', opacity: 0.7 }} />
                    <div style={{ flex: whaleShort, background: 'var(--green-2)', opacity: 0.7 }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <span style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--red)', fontVariantNumeric: 'tabular-nums' }}>
                        {(whaleLong * 100).toFixed(0)}%
                      </span>
                      <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginLeft: 5 }}>{t('LIQ_WHALE_LONG_SUFFIX')}</span>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginRight: 5 }}>{t('LIQ_WHALE_SHORT_SUFFIX')}</span>
                      <span style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--green-2)', fontVariantNumeric: 'tabular-nums' }}>
                        {(whaleShort * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>

                {hasDivergence && (
                  <div style={{
                    margin: '0 16px 12px',
                    padding: '10px 12px', borderRadius: 0,
                    background: 'rgba(245,158,11,0.07)',
                    border: '0.5px solid rgba(245,158,11,0.3)',
                    display: 'flex', gap: 8, alignItems: 'flex-start',
                  }}>
                    <span style={{ color: 'var(--amber)', flexShrink: 0, lineHeight: 0 }}><Warn size={13} /></span>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.6 }}>
                      {longSqueezeRisk ? (
                        <>
                          <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{t('LIQ_WHALE_LONG_SQUEEZE_TITLE')}</span>
                          {' '}{t('LIQ_WHALE_LONG_SQUEEZE_BODY', { retailPct: (retailLong * 100).toFixed(0), whalePct: (whaleShort * 100).toFixed(0) })}
                        </>
                      ) : (
                        <>
                          <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{t('LIQ_WHALE_SHORT_SQUEEZE_TITLE')}</span>
                          {' '}{t('LIQ_WHALE_SHORT_SQUEEZE_BODY', { retailPct: ((retailShort ?? 1 - retailLong) * 100).toFixed(0), whalePct: (whaleLong * 100).toFixed(0) })}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="liq-card">
            <div className="liq-section-hdr liq-section-hdr-short" role="heading" aria-level={3}>
              <span>{wordsOnly(t('LIQ_HEATMAP_SHORT_HEADER'))}</span>
              {/* #1626 finding 9 (owner, 2026-10-22): these bands are MODELLED - computeBands() above builds them from a leverage table
                  and open interest, not from exchange data. The "LIVE" tag sits in the current-price bar between the two ladders, where
                  the price, the change and the OI really are live; this says where that stops. The owner chose labelling the ladder over
                  moving or removing the badge, because the page already says "Estimated", "(model)" and "Est. USD" elsewhere. */}
              <span className="liq-section-est">{t('LIQ_HEATMAP_ESTIMATED_TAG')}</span>
              <span className="liq-section-sub">{t('LIQ_HEATMAP_SHORT_SUB', { range: `±${Math.round(rangeConf.maxDist * 100)}%` })}</span>
            </div>
            <div role="table" aria-label={t('LIQ_HEATMAP_SHORT_ARIA')}>
              <div className="liq-col-hdr" role="row">
                <span role="columnheader">{t('LIQ_HEATMAP_COL_PRICE')}</span>
                <span role="columnheader">{t('LIQ_HEATMAP_COL_PCT_AWAY')}</span>
                <span role="columnheader"><abbr title={t('LIQ_HEATMAP_COL_LEV_TITLE')}>{t('LIQ_HEATMAP_COL_LEV_ABBR')}</abbr></span>
              </div>
              {bands.shortsDisplay.map((b, i) => <BandRow key={`s${i}`} b={b} />)}
            </div>

            <div className="liq-current-bar">
              <span className="liq-current-dot" />
              <span className="liq-current-price"><LivePrice value={cd.price} text={fmtP(cd.price)} resetKey={coin} coin={coin} stale={!priceLive} /></span>
              {cd.change != null && (
                <span className="liq-current-chg" style={{ color: cd.change >= 0 ? 'var(--green-fg)' : 'var(--red)' }}>
                {fmtChg(cd.change)}
              </span>
              )}
              {priceLive && <span className="liq-current-tag">{sentence(t('LIQ_HEATMAP_LIVE_TAG'))}</span>}
              <span className="liq-current-oi">{t('LIQ_HEATMAP_OI_LABEL', { amount: fmtM(cd.oi / 1e6) })}</span>
            </div>

            <div className="liq-section-hdr liq-section-hdr-long" role="heading" aria-level={3}>
              <span>{wordsOnly(t('LIQ_HEATMAP_LONG_HEADER'))}</span>
              <span className="liq-section-est">{t('LIQ_HEATMAP_ESTIMATED_TAG')}</span>
              <span className="liq-section-sub">{t('LIQ_HEATMAP_LONG_SUB', { range: `±${Math.round(rangeConf.maxDist * 100)}%` })}</span>
            </div>
            <div role="table" aria-label={t('LIQ_HEATMAP_LONG_ARIA')}>
              {bands.longs.map((b, i) => <BandRow key={`l${i}`} b={b} />)}
            </div>
          </div>

          <div className="liq-howto">
            <div className="liq-howto-title">{t('LIQ_LEGEND_TITLE')}</div>
            <div className="liq-howto-row">
              <span className="liq-howto-dot" style={{ background: 'var(--green-2)' }} />
              <span><strong style={{ color: 'var(--green-2)' }}>{t('LIQ_LEGEND_SHORT_BOLD')}</strong> - {t('LIQ_LEGEND_SHORT_TEXT_PLAIN')}</span>
            </div>
            <div className="liq-howto-row">
              <span className="liq-howto-dot" style={{ background: 'var(--red)' }} />
              <span><strong style={{ color: 'var(--red)' }}>{t('LIQ_LEGEND_LONG_BOLD')}</strong> - {t('LIQ_LEGEND_LONG_TEXT_PLAIN')}</span>
            </div>
          </div>

          <div className="liq-disclaimer">
            {t('LIQ_ASSUMPTION')}
          </div>
        </>
      )}

      <LiqFeed onClusters={handleClusters} onHistoryVenues={setHistOnly} onHistoryReadAt={setHistReadAt} onHistoryPartial={setHistPartial} coinFilter={coin.toUpperCase()} clusterRows={LIQ_TABLE_ROWS} />
      <WhaleTradesFeed />
      <GexTable />
    </div>
  );
}
