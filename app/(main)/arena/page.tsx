'use client';
import { signInWallHref } from '@/lib/signInWall';
import { editTook, findAdded, isTimeout, readPriceAlerts } from '@/lib/writeCheck';
import { emaStackRibbonLengths } from '@/lib/strategies/emaStack';
import { BACK_STEP_GONE, currentBackMark, useBackCloses } from '@/lib/useBackCloses';
import { CLOSE_SKEW_MS, TF_MS, dropFormingBy } from '@/lib/candles';
import { useUndoDelete } from '@/components/UndoToast';
import { useNoticeToast } from '@/components/NoticeToast';
import { notificationBlockedKey } from '@/lib/notificationHelp';
import { useUserDraft } from '@/lib/userDraft';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useDeferredValue, Suspense } from 'react';
import Link from 'next/link';
import { useNow } from '@/lib/useNow';
import { isSafeHttpUrl } from '@/lib/safeUrl';
import { REASONING_SPLIT, emphasisInner } from '@/lib/reasoningMarkup';
import { plainSummary } from '@/lib/plainSummary';
import { readDrawingFrom } from '@/lib/readOnChart';
import { coinNewsText } from '@/lib/coinNews';
import { useCryptoWeek } from '@/lib/useCryptoWeek';
import { alertErrorText } from '@/lib/alertErrorText';
import { noCascadeLine } from '@/lib/liqWatch';
import { staleAtFromHeaders } from '@/lib/staleAnswer';
import { useSearchParams } from 'next/navigation';
import { useMarket, classifyFunding, CoinId, CoinData, COINS, UNIVERSE_COINS, computeSqueezeScore, computeFibLevels, BINANCE_SYMS, BYBIT_SYMS, venueSymbols, computeCoinHealth } from '@/lib/marketStore';
import { GrokContext, CombinedResult, ChartData, calcEMA, calcSMA, calcRSI, callGrokViaProxy, GrokUsageInfo } from '@/lib/grok';
import { useGrokUsage } from '@/components/GrokUsageProvider';
import { detectPatternsStr, Candle, firstPattern, patternSide } from '@/lib/patterns';
import { getSessionName, plainSessionName } from '@/lib/session';
import { aiErrorText } from '@/lib/aiErrorText';
import { useNews } from '@/components/NewsProvider';
import { getAuthToken } from '@/lib/supabase';
import { coinMatches } from '@/lib/coinSearch';
import { ARENA_HISTORY_NAME, ARENA_RESULTS_NAME, readAccountItem, readTabItem, writeAccountItem, writeTabItem } from '@/lib/accountStorage';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/lib/settings';
import { track } from '@/lib/analytics';
import { Warn, Lock } from '@/components/icons';
import KLineProChart, { ChartTf, ChartAlert } from '@/components/KLineProChart';
import UpgradeGateModal, { LockedFeatureCard, EntitlementUnknownCard } from '@/components/UpgradeGateModal';
import ProInlineCard from '@/components/ProInlineCard';
import ArenaSettingsError from '@/components/ArenaSettingsError';
import ConfluenceScore from '@/components/ConfluenceScore';
import { SkeletonCard } from '@/components/Skeleton';
import MultiTFAlignment from '@/components/MultiTFAlignment';
import { useOI1h, oi1hSignal } from '@/lib/useOI1h';
import { oiTrend1h } from '@/lib/oiTrend1h';
import MarketStructure, { MSData } from '@/components/MarketStructure';
import AbsorptionDetector, { AbsorptionData } from '@/components/AbsorptionDetector';
import EMASignal, { emaVerdictWords } from '@/components/EMASignal';
import ArenaVerdictRow, { longestVerdictTime } from '@/components/ArenaVerdictRow';
import { signalTimeText } from '@/lib/signalTimeText';
import ArenaHeadFit from '@/components/ArenaHeadFit';
import ArenaSoundPrompt from '@/components/ArenaSoundPrompt';
import ArenaSoundLockChip from '@/components/ArenaSoundLockChip';
import { normaliseSoundPrefs } from '@/lib/arenaSoundPrefs';
import { useArenaSounds } from '@/lib/useArenaSounds';
import HigherTfMoveBadge from '@/components/HigherTfMoveBadge';
import Tip from '@/components/Tip';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';
import LiqFeed, { type Bucket } from '@/components/LiqFeed';
import { topClustersForCoin, acceptClusterEmission, formatClustersForPrompt } from '@/lib/liqClusters';
import { buildLiqLevels, liqProfile } from '@/lib/liqLayers';
import { useLiqWindow } from '@/lib/useLiqWindow';
import UsageMeter, { UsageInline, UsageUsedUpLine, useUsedUpText } from '@/components/UsageMeter';
import ArenaSoundLink from '@/components/ArenaSoundLink';
import { useEMAStrategy, strategyToGrokLine, STRATEGY_LOADING, StrategySignal, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, SIGNAL_OLD_BARS } from '@/lib/useEMAStrategy';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { useChartPrice } from '@/lib/chartLastPrice';

/* ROW 366: THE TOP PRICE IS THE CHART'S OWN LAST PRICE (the same market and moment as the candle on screen); the market store's price until the chart has one. */
function ChartHeadPrice({ coin, price, locale }: { coin: string; price: number; locale?: string }) {
  /* row 392: the changed digits roll (components/LivePrice.tsx); the text is the chart's own price as before, so useArenaPriceFit measures the same */
  const p = useChartPrice(coin, price);
  return <LivePrice value={p} text={fmtPrice(p, locale)} resetKey={coin} coin={coin} />;
}
import { computeDistributionScore, distributionColor, DistributionInputs } from '@/lib/distribution';
import { maxPainExpiryText } from '@/lib/maxPainExpiry';
import { cvdSourceExists, cvdUsdText, cvdDivergenceText } from '@/lib/cvdRule';
import { withAlpha } from '@/lib/color';
import { PageHintBox, PageHintLink } from '@/components/PageHint';
import StrategyPanel, { type RunKind } from '@/components/StrategyPanel';
import { useStrategySignal } from '@/lib/useStrategySignal';
import { findStrategy, strategyForTf } from '@/lib/strategies';
import { strategyReasonText } from '@/lib/strategies/reason';
import { publishArenaChatState } from '@/lib/arenaChatState';
import { AUTO_SET_ID, CUSTOM_SET_ID } from '@/lib/strategyRegistry';
import { describeSelection, overlayStates, selectableIds, selectionForPlan } from '@/lib/strategyRegistry';
import { ownChips, pickStrategyChips, touchChips, type StrategyChips } from '@/lib/strategyChips';
import { resetOutOfRangeParams } from '@/lib/strategyParamRange';
import { coinLockedForUnpaid, gateSignal, signalPlanFor, FREE_SIGNAL_COINS, gateStrategyState } from '@/lib/signalCoinGate';
import CoinMarketSnapshot from '@/components/CoinMarketSnapshot';
import CoinIcon from '@/components/CoinIcon';
import LivePrice from '@/components/LivePrice';
import PriceAlertReachNote from '@/components/PriceAlertReachNote';
import { useLabels, loadLocalLocale } from '@/lib/labels';
import StalePriceAge, { useHeldWhileStale } from '@/components/StalePriceAge';
import { healthGradeA11y, healthGradeName } from '@/lib/healthGradeA11y';
import type { LabelKey } from '@/lib/labelKeys';
import { arenaPriceUnit, coinKind, coinLabel, coinCaveat, coinRow, currencyPrefix, TRADFI_CATEGORY_COINS, type CoinKind } from '@/lib/coins';
import { reportShownError } from '@/lib/shownErrors';
import { GATED_TFS as LIMIT_GATED_TFS, FREE_FALLBACK_TF as LIMIT_FREE_FALLBACK_TF, CHART_TFS, ARENA_TFS } from '@/lib/limits';
import { decideOpeningTf, readPlanMemo, writePlanMemo, OPENING_PLAN_WAIT_MS, type OpeningPlan } from '@/lib/arenaOpeningTf';
import { computeSectorRotation } from '@/lib/sectorRotation';
import { latestStructureSignal, describeStructureSignal, type PASignal } from '@/lib/priceAction';
import { usePerpSpot } from '@/lib/usePerpSpot';
import { formatRsi } from '@/lib/rsi';
import { priceDigits, priceText, signedUsd } from '@/lib/numberFormat';
import { arenaNumberFields } from '@/lib/arenaContextFields';
import { announcePageCoin } from '@/lib/pageCoin';
import { ageText, utcStamp } from '@/lib/promptTime';
import { WHALE_USD_THRESHOLD } from '@/lib/aggTradesSummary';
import { fundingBandOf } from '@/lib/fundingBands';
import AiDisclaimer from '@/components/AiDisclaimer';
import ArenaAskEntry from '@/components/ArenaAskEntry';
import { ArenaStrategyRow, ArenaStrategyLine, ArenaTabs, ARENA_TABS, higherTrend, sideOfStrategy, type ArenaTabId, type ArenaWideTabId } from '@/components/ArenaPhoneControls';
import { RunIcon, RunLock } from '@/components/ArenaRunIcons';
import { useArenaPriceFit } from '@/components/ArenaPriceFit';
import { sentenceCase } from '@/lib/sentenceCase';

/* The history badge labels are stored as "▲ BULLISH", "↗ LEAN BULLISH", "- FLAT": the glyph and the capitals are dropped where they are shown, the colour of the badge carries the direction (M6 items 1 and 3). */
const histBadgeText = (s: string): string => sentenceCase(s.replace(/^[\s▲▼↗↘\-–]+/, ''));
import { dateLocale } from '@/lib/dateLocale';
import { subscribeJpy } from '@/lib/jpyRate';
import { useKeptChoice } from '@/lib/useKeptChoice';
import { arenaDefaultsStamp, arenaVisitChoice, readArenaVisit, writeArenaVisit } from '@/lib/arenaVisit';
import { showNotice } from '@/lib/showNotice';

/* Slowest rate at which realized liquidation clusters are handed to the chart.
   Matches LiqFeed's own EVENTS_EMIT_MS for the same reason: the clusters
   accumulate over 24 hours, so a faster refresh redraws overlays without
   changing what they say. */
const LIQ_CLUSTER_REFRESH_MS = 15_000;

/* ── Pattern detection - delegates to shared lib/patterns.ts ── */
function detectPatterns(candles: Candle[]): string { return detectPatternsStr(candles); }

/* ── Distribution score inputs from live store data (shared scorer in lib/distribution.ts) ── */
function distInputsFromCoin(d: CoinData, belowVwap?: boolean | null): DistributionInputs {
  return {
    change24hPct:   d.change ?? null,
    sellers12h:     d.sellers12h ?? null,
    takerBuyRatio:  d.takerBuyRatio,
    takerBasis:     d.takerBasis,
    oiTrend:        d.oiTrend,
    whaleLongRatio: d.bnWhaleLongRatio,
    fundingRatePct: d.fundingRate != null ? d.fundingRate * 100 : null,
    volRatio:       d.volRatio,
    /* `belowVwap` is the held value (a Binance-only coin whose price is stale keeps its last live answer, #2783); left out, it is worked out here as before. */
    priceBelowVwap: belowVwap !== undefined ? belowVwap : d.vwap != null && d.price ? d.price < d.vwap : null,
  };
}

/* ── Smart price formatter - preserves decimals for all coins including memes ── */
function fmtPrice(n: number, loc?: string): string {   // row 308: `loc` is the page's language (dateLocale); without it, the browser's (the AI context lines)
  if (n >= 10000)   return n.toLocaleString(loc, { maximumFractionDigits: 0 });
  if (n >= 100)     return n.toLocaleString(loc, { maximumFractionDigits: 2 });
  if (n >= 1)       return n.toLocaleString(loc, { maximumFractionDigits: 3 });
  if (n >= 0.01)    return n.toFixed(4);
  if (n >= 0.0001)  return n.toFixed(6);
  return n.toFixed(8);  // PEPE, BONK, etc.
}

/* ── Reasoning markdown renderer ─────────────────────────────────────────── */
function ReasoningText({ text }: { text: string }) {
  const { t } = useLabels();
  // Split on **bold**, *emphasis*, [text](url), [[n]](url), or newlines (lib/reasoningMarkup.ts, #2166)
  const parts = text.split(REASONING_SPLIT);
  return (
    <>
      {parts.map((seg, i) => {
        if (!seg) return null;
        if (seg === '\n') return <br key={i} />;
        if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4)
          return <strong key={i}>{seg.slice(2, -2)}</strong>;
        const emphasis = emphasisInner(seg);
        if (emphasis !== null) return <em key={i}>{emphasis}</em>;
        const link = seg.match(/^\[(\[?[^\]]*\]?)\]\(([^)]+)\)$/);
        if (link) {
          const label = link[1].replace(/^\[/, '').replace(/\]$/, '') || t('ARENA_REASONING_LINK_FALLBACK');
          /* THE URL COMES FROM MODEL-WRITTEN TEXT, so it is checked before it becomes an href
             (#1631, found by PM 2026-11-10). This used to render `href={link[2]}` with no check,
             so a `javascript:` URL in the AI's prose became a clickable link - and because Deep
             mode searches the web, a crafted page could seed that text, and the read is stored in
             history, so it persisted. Live since 2026-05-29.

             AN UNSAFE URL RENDERS THE LABEL AS PLAIN TEXT rather than dropping the segment: the
             sentence the model wrote still reads correctly, it simply is not clickable. Dropping it
             would silently edit the answer. */
          if (!isSafeHttpUrl(link[2])) return <span key={i}>{label}</span>;
          return (
            <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="reasoning-link">
              {label}
            </a>
          );
        }
        return <span key={i}>{seg}</span>;
      })}
    </>
  );
}

/* TWO QUESTIONS THAT SHARE A SET TODAY AND ARE NOT THE SAME QUESTION.
 *
 * Both derive from `COINS`, so they are equal right now. They are kept apart on purpose: a
 * convenient boolean used for two purposes is how a badge starts lying, and the day one of these
 * changes without the other, a single flag would report the wrong one with no sign on screen.
 *
 * SIGNAL_COINS  - "do we have funding, open interest and RSI for this coin?" Everything outside
 *                 it has price and 24h change and nothing else, because the rest comes from
 *                 per-coin fan-outs and widening those to 463 is a ninefold cost nobody chose.
 *                 Drives the `n/a` in the Status and Score columns - a squeeze score of 0 built
 *                 from no funding is indistinguishable from a real neutral on screen.
 *
 * READABLE_COINS - "will /api/grok accept an AI read for this coin?" Every row of the coin universe since 2026-11-19 (`parseArenaContext` accepts the 50 curated coins and any universe row,
 *                 lib/arenaContext.ts isTrackedCoin); the plan ladder still decides who may run it (Free and trial only BTC, ETH, SOL). Drives the selector's note and the error line.
 *
 * If these ever diverge, the comment above each is what says which badge was wrong. */
const SIGNAL_COINS = new Set<string>(COINS);
const READABLE_COINS = new Set<string>(UNIVERSE_COINS);

/* TRADFI NAMES AND NOTES. The label key per kind, shown on the scanner row and beside the chart. A kind with
   no entry cannot render: this is a Record over every CoinKind, so a new kind fails tsc here. */
const KIND_LABEL_KEYS: Record<CoinKind, LabelKey> = {
  stock: 'ARENA_KIND_STOCK', etf: 'ARENA_KIND_ETF', commodity: 'ARENA_KIND_COMMODITY',
  fx: 'ARENA_KIND_FX', preipo: 'ARENA_KIND_PREIPO', asset: 'ARENA_KIND_ASSET',
};
/** The name to show for a coin. Only the TradFi rows route through coinLabel: `catstock` is CAT, and the
 *  plain `id.toUpperCase()` the page used for everything else is left exactly as it was. */
const displayCoin = (c: string): string => (coinKind(c) ? coinLabel(c) : c.toUpperCase());
const COIN_CATEGORIES = ['all', 'majors', 'alts', 'defi', 'meme', 'stocks', 'etfs', 'commodities'] as const;
type CoinCategory = (typeof COIN_CATEGORIES)[number];
const CAT_LABEL_KEYS: Record<CoinCategory, LabelKey> = {
  all: 'ARENA_CAT_ALL', majors: 'ARENA_CAT_MAJORS', alts: 'ARENA_CAT_ALTS', defi: 'ARENA_CAT_DEFI', meme: 'ARENA_CAT_MEME',
  stocks: 'ARENA_CAT_STOCKS', etfs: 'ARENA_CAT_ETFS', commodities: 'ARENA_CAT_COMMODITIES',
};

const CAT_FILTER_COINS: Record<CoinCategory, readonly CoinId[]> = {
  /* Every instrument both venues trade, not the rendered 50 - this is the one surface the
     owner asked to cover the whole market, and the search box and category tabs it already
     has are what make 463 entries navigable without a new control. */
  all:    UNIVERSE_COINS,
  majors: ['btc', 'eth', 'sol', 'xrp', 'bnb', 'ltc', 'bch', 'ada'],
  alts:   ['near', 'sui', 'avax', 'link', 'dot', 'atom', 'arb', 'op', 'apt', 'sei', 'inj', 'tia', 'trx', 'xlm', 'etc', 'fil', 'stx'],
  defi:   ['hype', 'aave', 'uni', 'ldo', 'rune', 'gmx', 'crv', 'jup', 'wld', 'render', 'tao', 'fet', 'ondo', 'pyth', 'ena', 'dydx', 'xau', 'spx'],
  meme:   ['doge', 'pepe', 'wif', 'bonk', 'gmt', 'sand', 'mana'],
  /* TradFi, from the generated rows' own kind - nothing to keep in step by hand. */
  stocks: TRADFI_CATEGORY_COINS.stocks,
  etfs: TRADFI_CATEGORY_COINS.etfs,
  commodities: TRADFI_CATEGORY_COINS.commodities,
};

/* The category filter lives INSIDE the coin picker (owner, 2026-11-13, #1263): one place to type and narrow. Sets, so the live
   count on each chip is a lookup per coin rather than an array scan per coin per chip. */
const CAT_SETS: Record<CoinCategory, ReadonlySet<CoinId>> = Object.fromEntries(
  COIN_CATEGORIES.map(k => [k, new Set<CoinId>(CAT_FILTER_COINS[k])]),
) as unknown as Record<CoinCategory, ReadonlySet<CoinId>>;
/* Per-viewer convenience only: the chosen category survives closing and reopening the list. Every access is wrapped; blocked storage means All. */
const SCANNER_CAT_KEY = 'lhq_arena_scanner_cat';



/* ── Result cache ── */
// #985 gap 3: selectionAtAnalysis is optional because entries persisted to
// localStorage before this shipped won't have it. #1347 item 9: such an entry is
// "unknown", NOT "computed with no selection" - it never claims the trader changed it.
/* `locale` is the language the read was WRITTEN in (the AI writes in the user's language). Part of the cache key: an entry in another
   language is not this user's read and is treated as absent, so an English read is never served to a Russian reader. An entry from
   before this field was written in English, so a missing value reads as 'en'. */
/* `strategyAtAnalysis`: the picked strategy the read was made with (owner order 2026-11-19, the read names it). Absent on an older entry, which
   reads as "unknown", never as a change. */
interface CacheEntry { result: CombinedResult; priceAtAnalysis: number; mode: 'quick' | 'deep'; selectionAtAnalysis?: readonly string[]; paramsAtAnalysis?: string; locale?: string; strategyAtAnalysis?: string | null }
/** ROW 378: the indicators and their settings of a kept read differ from the ones asked for now: its sorted selection, or its settings signature. One
 *  answer for the "Settings changed since this read" line (selectionChanged) and for whether the kept read may be served again (readMarket). An entry
 *  that recorded no selection (older than #985) is not called changed: it recorded nothing to compare. */
function readIndicatorsChanged(entry: Pick<CacheEntry, 'selectionAtAnalysis' | 'paramsAtAnalysis'>, selection: readonly string[], settingsSig: string): boolean {
  if (entry.selectionAtAnalysis === undefined) return false;
  if ([...entry.selectionAtAnalysis].sort().join(' ') !== [...selection].sort().join(' ')) return true;
  return entry.paramsAtAnalysis !== undefined && entry.paramsAtAnalysis !== settingsSig;
}
const entryLocale = (e: CacheEntry | undefined | null): string => e?.locale ?? 'en';
const PRICE_MOVE_PCT    = 0.5;             // re-analyze when price moves >0.5%
/** An old read says so on its card once the price has moved this far from where it was when the read was asked for (#1651 AI read hunt, PM 2026-12-10). */
const PRICE_MOVED_NOTICE_PCT = 1;
const ARENA_RESULTS_KEY = ARENA_RESULTS_NAME;
const CACHE_MAX_AGE_MS  = 4 * 60 * 60 * 1000; // 4 hours - older results are discarded

/* LEGACY SIGNAL VOCABULARY (#260).
 *
 * Results and history are persisted in the browser, so a user who ran an
 * analysis before the rename still has LONG / LEAN LONG / SHORT / LEAN SHORT
 * sitting in sessionStorage and localStorage. Every comparison in this file now
 * tests the new words, and each of those chains ends in a fallback - so an
 * un-migrated row does not error, it renders as FLAT and goes grey. A bullish
 * call the user made an hour ago silently becomes "no opinion", which is worse
 * than a crash because nothing anywhere says it happened.
 *
 * Normalising on READ rather than migrating the stored blob is deliberate: the
 * blob is rewritten on the next change anyway, and a read-side map keeps working
 * for anyone whose tab has been open across the deploy. */
const LEGACY_SIGNALS: Record<string, string> = {
  'LONG': 'BULLISH',
  'LEAN LONG': 'LEAN BULLISH',
  'SHORT': 'BEARISH',
  'LEAN SHORT': 'LEAN BEARISH',
};
function normalizeSignal<T extends string>(signal: T): T {
  return (LEGACY_SIGNALS[signal] ?? signal) as T;
}
/** Dynamic TTL: tighter during NY/pre-NY session (volatile), relaxed off-hours */
function getCacheTTL(): number {
  const utcHour = new Date().getUTCHours();
  return (utcHour >= 12 && utcHour < 20) ? 2 * 60_000 : 15 * 60_000;
}

interface HistItem {
  signal: string;
  confidence: number;
  coin: string;
  time: string;
  entry?: string;
  reasoning?: string;
  session?: string;
  /** 142de: which read it was. Absent on lines saved before this. */
  tf?: string;
  mode?: 'quick' | 'deep';
}

const ARENA_HIST_KEY = ARENA_HISTORY_NAME;
/* 142m: a tab running old code is refused before the read costs anything. The app reloads itself once to the new version and runs the read again.
   STALE_RERUN_KEY holds what to run; STALE_RELOADED_KEY says a reload just happened, so a second refusal inside two minutes shows the line instead of reloading in a loop. */
const STALE_RERUN_KEY = 'lhq_arena_stale_rerun_v1';
const STALE_RELOADED_KEY = 'lhq_arena_stale_reloaded_v1';
const STALE_RELOAD_WINDOW_MS = 120_000;
/** How long after the page loads a coin or timeframe that differs from the refused one may still be the page arriving (settings seeding), not a change. */
const STALE_SETTLE_MS = 8000;
/* THE RE-RUN WAITS FOR THE PAGE'S OWN FIRST READS (QA's console on #2978, run 48447584211): a read started the instant the page mounts competes with the chart's eight or more candle requests, and in that
   window the read's own candle answer came back with its headers and its body never finished (30 s, no error). Started a moment later, the same read finishes in milliseconds (QA's control run). */
const STALE_RERUN_MIN_AGE_MS = 3000;

// Fast timeframes are Pro-only (rule lives in lib/limits.ts so Settings and
// onboarding enforce the same list). Free users are clamped to 30m and up;
// tapping a gated timeframe opens the upgrade modal instead of switching.
const GATED_TFS: readonly ChartTf[] = LIMIT_GATED_TFS as readonly ChartTf[];
const FREE_FALLBACK_TF = LIMIT_FREE_FALLBACK_TF as ChartTf;
/* The AI read, the EMA signal and Draw Structure cover up to the 1D chart (#1263). On a weekly or
   monthly chart their buttons are disabled with this tooltip rather than silently doing nothing. */
// The tooltip text is the ARENA_ANALYSIS_CEILING_TITLE label (t() in the component, so it can be translated).
/* A READ CUT BEFORE IT ARRIVED BLAMES THE READER'S CONNECTION ONLY WHEN THE BROWSER SAYS IT IS OFFLINE (PM, item O): otherwise the cut can be ours (a restart, a
   proxy), so the line says the connection was cut and to try again, and nothing about whether the read was counted, which this page cannot know. */
const droppedReadKey = (): LabelKey => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'ARENA_READ_DROPPED' : 'ARENA_READ_CUT_OFF');

const TF_FEATURE_LABEL_KEYS: Record<string, LabelKey> = {
  '1m': 'ARENA_TF_LABEL_1M', '5m': 'ARENA_TF_LABEL_5M', '15m': 'ARENA_TF_LABEL_15M',
};

function ArenaContent() {
  const { t, locale } = useLabels();
  // Clock for the analysis-freshness display and the cache-age gate below.
  // Both used to call Date.now() mid-render, which meant the "just now" label
  // and the expiry check only moved when something else re-rendered the page -
  // a stale result could keep claiming to be fresh indefinitely. 30s is half
  // the smallest bucket the freshness text distinguishes.
  const nowMs = useNow(30_000);
  const { store } = useMarket();
  const { latestNews, econEvents, whaleAlerts, eventsLoaded, alertsLoaded, econStale } = useNews();
  /* the crypto stories of the last 7 days, for the read's "about this coin" headlines only (row 242); the News feed itself is unchanged */
  const cryptoWeek = useCryptoWeek();
  const { user, loading: authLoading, entitlementStatus, entitlementsLoading, retryEntitlements, isPro, isTrial } = useAuth();
  /* A trial account holds Pro and is still locked on most coins: its line says the trial covers three coins, never "Free includes" (PM, next batch A). */
  const coinLockKey = isTrial ? 'ARENA_COIN_LOCK_LINE_TRIAL' : 'ARENA_COIN_LOCK_LINE';
  const { settings, settingsLoadStatus, update, refresh: refreshSettings } = useSettings();
  const searchParams = useSearchParams();
  /* THE WHOLE UNIVERSE IS VALID IN THE URL, not just the rendered 50 (#1263).

     This validated against `COINS`, so `/arena?coin=cyber` silently landed on BTC - and so did a
     RELOAD on a non-core coin, because the URL-sync effect below writes the selected coin into the
     URL. The reader saw BTC's chart under no explanation at all. Since #2127, #2129 and #2133 a
     non-core coin charts, scores and shows open interest, and the selector has offered all 463
     since the owner asked for the whole market - so the URL was the last surface that disagreed.

     NO UNKNOWN-YET CASE TO DESIGN FOR, which PM asked about: `UNIVERSE_COINS` is a module-level
     array derived from the generated coin file (`lib/coins.ts:39`), not something fetched, so it is
     complete on the first render - the same render this initialiser runs in. Holding an
     unrecognised id pending would be machinery for a state that cannot occur.

     AN ID WE DO NOT RECOGNISE STILL FALLS BACK TO BTC, because a URL is user input and there is no
     honest way to show a coin that does not exist. That is a different case from the one this fixes:
     `cyber` was always a real coin we simply refused to accept.

     `COIN_DEC` and `coinLabel()` already cover the universe - the first is built from the generated
     rows, the second falls back to the uppercased id and its comment names "a URL parameter" as a
     call site - so nothing downstream needs widening with this. What a non-core coin still lacks is
     the AI READ, the liquidation feed, the perp-vs-spot reading and the snapshot-derived
     figures. The read is named first because it is the one a deep link most likely disappoints
     (QA on #2150): `/api/grok` refuses any coin outside `COINS` before it looks at a plan, and
     `READABLE_COINS` (`:147`) is built from that same list, so the refusal holds FOR EVERY
     TIER - a Pro subscriber opening `/arena?coin=cyber` now gets the chart and every panel the
     other #1263 fixes widened, and still no read. That is COVERAGE, not entitlement, which is
     why no plan upgrade changes it; the comment on the two sets above says the same thing from
     the other end. Each of these absences is stated on screen after #2125 and #2131 rather
     than showing a wrong number. */
  const [selectedCoin, setSelectedCoin] = useState<CoinId>(() => {
    const c = searchParams.get('coin')?.toLowerCase() ?? '';
    return (UNIVERSE_COINS as string[]).includes(c) ? c as CoinId : 'btc';
  });
  const [readTf, setReadTf] = useState<ChartTf>(() => {
    const tf = searchParams.get('tf') ?? '';
    /* `valid` IS `CHART_TFS`, aliased (#1263). This used to be a hand-typed copy of the eight
       timeframes, so `?tf=1w` landed silently on 15m once the chart gained weekly - the same shape
       as the coin parameter validating against the editorial 50. One list now, from lib/limits.ts,
       asserted equal to ChartTf there. Kept as a named `valid` local rather than inlined because
       __tests__/arenaTfClampWaitsForPlan.test.mts A6 reads this exact expression from source to
       prove the Arena still starts on a gated timeframe; its regex keys on `valid.includes(...)`. */
    const valid: readonly ChartTf[] = CHART_TFS;
    return valid.includes(tf as ChartTf) ? tf as ChartTf : '15m';
  });
  /* THE CHART OPENS ONCE, ON ITS FINAL TIMEFRAME (item U, lib/arenaOpeningTf.ts). Until the timeframe is decided the chart holds (its empty frame, no candles
     read) and nothing reads candles for the placeholder above. A link's timeframe that every plan may see is final at once. */
  const [linkTf] = useState<ChartTf | null>(() => { const tf = searchParams.get('tf') ?? ''; return (CHART_TFS as readonly string[]).includes(tf) ? tf as ChartTf : null; });
  const [tfReady, setTfReady] = useState<boolean>(() => linkTf != null && !(LIMIT_GATED_TFS as readonly string[]).includes(linkTf));
  /* "Lost VWAP" (the distribution score's price-below-VWAP input) keeps its last live value while this coin's price is stale, none if it never was live (PM, #2783): an hour-old price must not move a verdict. */
  const selCoinData = store.coins[selectedCoin];
  const belowVwapLive = selCoinData?.vwap != null && selCoinData.price ? selCoinData.price < selCoinData.vwap : null;
  const belowVwapHeld = useHeldWhileStale<boolean | null>(selectedCoin, belowVwapLive, null);
  // #1263: whether the page was actually navigated to with a coin/tf param,
  // captured ONCE on first render like the lazy state above - never re-read
  // later. The URL-sync effect below (`Sync coin + tf to URL`) calls
  // `history.replaceState` on every mount, which Next's router observes and
  // reflects into `searchParams` - so a later `searchParams.has('coin')` (or
  // even a raw `window.location.search` read) sees the app's OWN just-written
  // default and can no longer tell a real deep link apart from it.
  const [hadCoinParamAtMount] = useState(() => searchParams.has('coin'));
  const [hadTfParamAtMount]   = useState(() => searchParams.has('tf'));
  /* A coin the link names that Arena does not offer (#1263, owner: it must say so, not swap to BTC silently). Captured ONCE at mount like the flags above, because the URL-sync
     effect rewrites the address bar to the coin that actually opened. Sanitised and capped for display; React escapes it either way. */
  const [arenaHintOpen, setArenaHintOpen] = useState(false);   // the "How this page works" box (components/PageHint.tsx PageHintBox), closed on arrival
  const [unknownCoinParam, setUnknownCoinParam] = useState<string | null>(() => {
    const raw = searchParams.get('coin');
    if (!raw) return null;
    if ((UNIVERSE_COINS as string[]).includes(raw.toLowerCase())) return null;
    return raw.replace(/[^\w.\-]/g, '').slice(0, 16) || null;
  });
  // Which Pro feature the user just tried to open (null = modal closed)
  const [upgradeGate, setUpgradeGate] = useState<string | null>(null);
  const [gateDetail, setGateDetail] = useState<string | null>(null);   // the coin lock's own line in the opened card (trial or Free)
  /* THE TIMEFRAME THEY CLICKED (PM, item M): a signed-out visitor sent to sign up from the 1m/5m/15m lock comes back on that timeframe, which the trial opens; every
     other lock on this page brings them back on the timeframe they were on. Cleared when the sheet closes. */
  const [gateTf, setGateTf] = useState<string | null>(null);
  /* THE WAY BACK AFTER SIGN-UP (item U): the clicked lock's timeframe, else the decided one; while the timeframe is not decided yet, the coin only (the page
     then opens by its own rules after sign-up, never on the placeholder). */
  const signUpBackHref = (tf: string | null) => {
    const back = tf ?? (tfReady ? readTf : null);
    return back ? `/arena?coin=${selectedCoin}&tf=${back}` : `/arena?coin=${selectedCoin}`;
  };
  /* "Checking your plan…": shown for a few seconds when a gated timeframe is clicked while the plan has not been read yet (the plan arrives 2-5 s after load), instead of an Upgrade modal that would pitch Pro to someone who may already have it. */
  const [planChecking, setPlanChecking] = useState(false);
  const planCheckingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arenaInitRef  = useRef(false);
  // #1263: set by the real user-facing coin/tf change handlers ONLY (the
  // scanner's coin pick, the toolbar's TF click) - not by the seed effect's
  // own setSelectedCoin/setReadTf calls. Lets the seed effect below tell "the
  // user already chose something while settings were still loading" apart
  // from "nothing has touched this yet", so a slow settings read can't
  // clobber a real in-flight choice once it finally resolves.
  const coinTouchedRef = useRef(false);
  const tfTouchedRef   = useRef(false);
  /* STAMPED WITH THE COIN IT DESCRIBES (#1651, QA). Clearing on change was not enough:
     `useOI1h` flips to loading INSIDE an effect, so for one render after a coin change this
     consumer still sees the old snapshot - loading false, the previous coin's pct - and writes it
     to the ref before the clear runs. Carrying the coin makes staleness impossible rather than
     brief, and independent of effect order, the same way `chartAlertsCoinRef` does it. */
  const oi1hDataRef   = useRef<{ coin: CoinId | null; pct: number | null; signal: string }>({ coin: null, pct: null, signal: '-' });
  const msDataRef     = useRef<{ coin: CoinId; d: MSData } | null>(null);   // stamped with the coin the panel computed it for (PM's review, 2026-12-25)
  // State, not a ref: the Confluence Score re-renders on it. Sourced from the
  // chart rather than recomputed here so the score votes on the same break the
  // chart marks, on whichever timeframe is being viewed.
  const [chartStructure, setChartStructure] = useState<PASignal | null>(null);
  /* Realized liquidation clusters, lifted out of the LiqFeed card below the
     chart so the chart overlay can draw them (#766). Every coin's buckets
     arrive in this one array - LiqFeed does not apply its own coinFilter to
     what it emits - so it is stored raw here and narrowed at the point of use. */
  const [liqClusters, setLiqClusters] = useState<Bucket[]>([]);
  /* Throttled, and this is not a micro-optimisation. LiqFeed calls onClusters
     from `rebuild()`, which runs on EVERY liquidation event - not on a timer -
     and each call is a fresh array. Committing all of them would clear and
     recreate eight chart overlays several times a second during a cascade,
     which is exactly when the user is looking at the chart. LiqFeed throttles
     its other consumer callback for the same reason (EVENTS_EMIT_MS, 15s), and
     the underlying window is a 24-hour accumulation - being up to 15 seconds
     behind it is not observable. /liq is unaffected: it keeps every emission.

     The first emission that carries anything bypasses the window, and that is
     not a nicety - LiqFeed's mount order emits an EMPTY array before it emits
     the seeded one, so a plain throttle commits the empty and drops the real
     batch. See acceptClusterEmission in lib/liqClusters.ts for the mechanism;
     it cost a "the feature does not work on staging" report to find. */
  const liqEmitRef = useRef(0);
  const liqFilledRef = useRef(false);
  const [liqHistOnly, setLiqHistOnly] = useState<'BN' | 'BB' | null>(null);
  const [liqHistPartial, setLiqHistPartial] = useState(false);
  const handleLiqClusters = useCallback((c: Bucket[]) => {
    const now = Date.now();
    if (!acceptClusterEmission({
      hasFilled: liqFilledRef.current,
      incoming: c.length,
      now,
      lastCommitAt: liqEmitRef.current,
      minGapMs: LIQ_CLUSTER_REFRESH_MS,
    })) return;
    if (c.length > 0) liqFilledRef.current = true;
    liqEmitRef.current = now;
    setLiqClusters(c);
  }, []);
  /* Narrowed to the displayed coin here, memoised so the chart's draw effect
     re-runs when the clusters actually change rather than on every Arena
     re-render - and this page re-renders on every market tick. */
  /* THE CLUSTERS IN THE ARENA'S PRICE UNIT (#1651, PM 2026-11-20): the liquidation feed is per-token (lib/liqUnits.ts); the chart, the strategies and the AI read draw and quote a 1000x coin in the chart's unit, so the selected coin's clusters are converted once here (arenaPriceUnit, lib/coins.ts). */
  const arenaLiqClusters = useMemo(() => {
    const u = arenaPriceUnit(selectedCoin);
    return u === 1 ? liqClusters : liqClusters.map(b => (b.coin.toLowerCase() === selectedCoin ? { ...b, price: b.price * u } : b));
  }, [liqClusters, selectedCoin]);
  const chartLiqClusters = useMemo(
    () => topClustersForCoin(arenaLiqClusters, selectedCoin),
    [arenaLiqClusters, selectedCoin],
  );
  /* THE LIQUIDATION LAYER FOLLOWS THE TIMEFRAME (owner bug, 2026-12-10): a longer look-back and a wider price range on the higher timeframes, realized levels from the
     stored feed plus the estimated ones the Liq map page computes (lib/liqLayers.ts). While the longer read is loading the live 24 h clusters stand in, never an empty
     layer. The AI read and the strategies keep reading the 24 h clusters above. */
  const liqProf = useMemo(() => liqProfile(tfReady ? readTf : ''), [readTf, tfReady]);   // item U: no multi-day read for the placeholder
  const liqWin = useLiqWindow(selectedCoin, liqProf.days);
  const selLiqCoin = store.coins[selectedCoin];
  const liqHistStatus: 'loading' | 'unavailable' | null = liqProf.days > 1 && !liqWin.buckets ? (liqWin.failed ? 'unavailable' : 'loading') : null;
  const liqLevels = useMemo(() => {
    const u = arenaPriceUnit(selectedCoin);
    /* A LONGER LOOK-BACK THAT HAS NOT ARRIVED DRAWS NO REALIZED LEVELS (data-integrity hunt): the 24 h live clusters used to stand in under the same "Realized" labels on the 2h to 1M charts, which ask for 3 to 7 days, and the
       lines jumped when the real read landed. The chart's Liq button says "loading" or "n/a" instead (liqHistStatus below). The 1m to 1h charts ask for 24 h and keep the live clusters. */
    const realized = liqWin.buckets ? (u === 1 ? liqWin.buckets : liqWin.buckets.map(b => ({ ...b, price: b.price * u }))) : (liqProf.days > 1 ? [] : arenaLiqClusters);
    const market = selLiqCoin?.price && selLiqCoin?.oi
      ? { price: selLiqCoin.price * u, oi: selLiqCoin.oi, longRatio: selLiqCoin.longRatio ?? null, shortRatio: selLiqCoin.shortRatio ?? null }
      : null;
    return buildLiqLevels(realized, selectedCoin, market, liqProf);
  }, [liqWin.buckets, arenaLiqClusters, selectedCoin, selLiqCoin?.price, selLiqCoin?.oi, selLiqCoin?.longRatio, selLiqCoin?.shortRatio, liqProf]);
  /* THE SETUP CARD CLEARS THE RAIL AT ITS REAL WIDTH (PM, 2026-11-20, QA: between 981 and 1099 px the rail is ~486 px wide, not 320, so a fixed offset left the card on it): the page measures the rail and publishes the distance from its left edge to the right edge of the viewport as --arena-rail-clear on <html>;
     app/globals.css positions the Setup pill and card with it (and falls back to its own calc() until the first measurement). Only from 981 px up (below that the rail is a full-width section); removed when the page unmounts. */
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const rail = document.querySelector('.arena-ws-rail') as HTMLElement | null;
      const r = rail?.getBoundingClientRect();
      if (r && r.width > 0 && window.innerWidth >= 981) root.style.setProperty('--arena-rail-clear', `${Math.max(0, Math.round(root.clientWidth - r.left + 14))}px`);
      else root.style.removeProperty('--arena-rail-clear');
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(document.body);
    window.addEventListener('resize', apply);
    return () => { ro?.disconnect(); window.removeEventListener('resize', apply); root.style.removeProperty('--arena-rail-clear'); };
  }, []);
  const absDataRef    = useRef<{ coin: CoinId; d: AbsorptionData } | null>(null);
  const emaSignalRef  = useRef<StrategySignal>(STRATEGY_LOADING);
  /* The strategy selection lives here rather than inside StrategyPanel
     because five things need it and four of them are outside that component:
     the chart's overlays, the QUICK / DEEP / ASK AI prompts, and - #985 gap 1
     - useEMAStrategy just below. That last one is why this moved above the
     EMA signal block rather than staying with the other page state further
     down: a hook call reading it has to come after its declaration. */
  /* The chart's S/R and Liq layers (owner, 2026-10-07). Owned HERE so the chart toolbar and the Strategy panel's chips are one
     switch, and kept per browser so a reload keeps what was left on or off. Both default on, as the chart always did. */
  const [showSR, setShowSRState]   = useState(true);
  const [showLiq, setShowLiqState] = useState(true);
  /* The EMA ribbon and the RSI pane (owner, 2026-11-17): the same kind of switch, default on, kept per browser. Display only - the AI read and the strategies still use EMA/RSI data. */
  const [showEma, setShowEmaState] = useState(true);
  const [showRsi, setShowRsiState] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('lhq_arena_show_sr') === '0') setShowSRState(false);
      if (localStorage.getItem('lhq_arena_show_liq') === '0') setShowLiqState(false);
      if (localStorage.getItem('lhq_arena_show_ema') === '0') setShowEmaState(false);
      if (localStorage.getItem('lhq_arena_show_rsi') === '0') setShowRsiState(false);
    } catch { /* storage blocked: the defaults stand */ }
  }, []);
  const setShowSR  = useCallback((v: boolean) => { setShowSRState(v);  try { localStorage.setItem('lhq_arena_show_sr',  v ? '1' : '0'); } catch { /* not persisted */ } }, []);
  const setShowLiq = useCallback((v: boolean) => { setShowLiqState(v); try { localStorage.setItem('lhq_arena_show_liq', v ? '1' : '0'); } catch { /* not persisted */ } }, []);
  const setShowEma = useCallback((v: boolean) => { setShowEmaState(v); try { localStorage.setItem('lhq_arena_show_ema', v ? '1' : '0'); } catch { /* not persisted */ } }, []);
  const setShowRsi = useCallback((v: boolean) => { setShowRsiState(v); try { localStorage.setItem('lhq_arena_show_rsi', v ? '1' : '0'); } catch { /* not persisted */ } }, []);
  const [savedStrategySelection, setStrategySelection] = useState<readonly string[]>([]);
  /* #1347 item 9: `strategySelection` is `[]` until the seed effect below has read the account's saved
     selection, so anything comparing it to a restored result's `selectionAtAnalysis` on a cold load
     briefly read as "you changed your selection". This flips in the SAME commit as the seed's
     setStrategySelection (batched), so the comparison has one honest state to read: not yet known. A
     failed settings read never seeds, so it stays false and the banner never claims a change. */
  const [selectionSeeded, setSelectionSeeded] = useState(false);
  /* THE PHONE ROW KEEPS THE WAIT WORDS' ROOM FROM THE FIRST PAINT (PM, 2 Jan 2027, QA run 53278654328: +16 px at 390 on a warm load when the pick arrived):
     the same visitors as the header (components/ArenaHeadFit.tsx waitHeld), read once before the strategy panel edits the hints, and kept for the visit. */
  /* ONLY IN ENGLISH (PM, 3 Jan 2027, cls-arena-gate IN-RU / SAVED-RU at 360 on the qa site, 0.109 to 0.202): the room the row has at the first paint is for its words
     only (the first-paint script and globals.css), and the wait phrase's hidden copy exists only after this effect. In another language the words arrive a second or two
     later, the fit then measures them WITH the wait phrase, and the row grew by a line under a painted page (+29 px at 360 in Russian). So the room is held only for an
     English page: the server drew English (html lang) and no other language is stored in this browser (loadLocalLocale, as the labels read it); elsewhere the row is as
     before this rule: sized for its words, and for the wait phrase once a strategy is picked. */
  const [verdictWaitHeld, setVerdictWaitHeld] = useState(false);
  useLayoutEffect(() => { const h = document.documentElement; if (h.getAttribute('data-sess') === '1' && !h.hasAttribute('data-strat-none') && (h.lang || 'en').startsWith('en') && loadLocalLocale() === 'en') setVerdictWaitHeld(true); }, []);
  /* Per-indicator edited parameter values (#1008) - lives here for the same
     reason strategySelection does: the chart needs it and lives outside
     StrategyPanel. Keyed by indicator id then param key; an indicator with
     no entry yet uses strategyRegistry's defaultParams. */
  const [strategyParams, setStrategyParams] = useState<Record<string, Record<string, string | number | boolean>>>({});
  const [paramsReset, setParamsReset] = useState(false);   // a saved indicator number was outside its range and went back to its default on load (said once, in the panel)
  /* #1020: persist on the user's own action, not via an effect watching
     strategySelection/strategyParams - an effect would also fire on the
     seed effect's OWN setStrategySelection/setStrategyParams calls above,
     echoing the just-read value straight back to the server on every load.
     Passed to StrategyPanel below in place of the raw setters. */
  /* ARENA STRATEGY (owner decision 2026-11-14, option A: ONE strategy menu). The saved strategy id lives here next to the chips: the Strategy set menu writes BOTH in one save, and touching a chip by hand
     leaves the strategy (the menu then shows Custom). Persisted on the user's own action only, never echoed by the seed. */
  const [arenaStrategy, setArenaStrategyState] = useState<string | null>(null);
  /* "CUSTOM" PICKED WITH NO CHIP ON YET has nothing saved to derive it from, so the page keeps it, ONE answer for the strategy row, the
     Strategy panel and the top row (each kept its own before, so a tap on the row changed the row only). Cleared by "Let the read choose" or a strategy. */
  const [customPicked, setCustomPicked] = useState(false);
  /* Row 243: the chips the picked strategy switched on (and on Free the chip it replaced), so a strategy change or Custom takes exactly those back (lib/strategyChips.ts). */
  const [strategyChips, setStrategyChips] = useState<StrategyChips | null>(null);
  /* THE PLAN IS STILL BEING READ (signed in, auth or entitlements loading). Until it is known (loading, or unknown after a failed read), chip taps and strategy picks are NO-OPS: they used to run the FREE branch (swap to one chip, or one chip added) and then SAVE the result, so a paying Pro user who tapped before the plan arrived (2.4-5 s after load, longer on a phone) had a saved multi-indicator selection cut to one. Nothing computed under an unknown plan is applied or persisted. The panel shows the same state (chips disabled, 'Checking your plan…'). */
  /* 'unknown' (every retry of the plan read failed) counts as unsettled too: it is not a confirmed Free account, so no destructive op and no save; the panel already shows its unknown-plan card with Retry in that state. Only a CONFIRMED 'not_entitled' runs the Free swap. */
  const planUnsettled = !!user && (authLoading || entitlementsLoading || entitlementStatus === 'unknown');
  /* THE SELECTION THE PLAN MAY USE (a Free account that still carries a saved multi-indicator list from a past trial/Pro): once the plan is KNOWN Free only the first saved indicator is used by the chips, the chart filter,
     the read and the chat context. The saved list is left as it is, so an upgrade restores it; unknown/loading plan keeps the saved list (#2406's hold). */
  const planKnownFree = !authLoading && !entitlementsLoading && entitlementStatus === 'not_entitled';
  const strategySelection = useMemo(() => selectionForPlan(savedStrategySelection, planKnownFree), [savedStrategySelection, planKnownFree]);
  const handleStrategySelectionChange = useCallback((next: readonly string[]) => {
    if (planUnsettled) return;
    // #1246/#1347: belt-and-suspenders alongside StrategyPanel's own gate -
    // this is the only path that writes strategy_selection, and it must not
    // run against the pre-load [] regardless of what calls it. Gating on
    // `!== 'ready'` (not just truthiness) means a failed read - which used
    // to report the same 'ready'-equivalent as a real one - no longer opens
    // this guard and lets a chip click persist an empty selection over the
    // user's actual saved one (#1347 item 2, the data-loss finding).
    if (settingsLoadStatus !== 'ready') return;
    setStrategySelection(next);
    /* Row 243: a chip touched while a strategy is picked becomes the customer's; saved in the same write. */
    const rec = arenaStrategy !== null ? touchChips(strategyChips, strategySelection, next) : strategyChips;
    if (rec !== strategyChips) { setStrategyChips(rec); update({ strategy_selection: next as string[], strategy_chips: rec }); }
    else update({ strategy_selection: next as string[] });
  }, [update, settingsLoadStatus, planUnsettled, arenaStrategy, strategyChips, strategySelection]);
  /* The Strategy set menu (PM rules, #2358): picking a strategy never removes the user's chips: a strategy with no drawable chip leaves the chip row as it was, one that reads a chip ADDS it to the
     existing chips (no-op if already on; a Free account, limited to one chip, swaps it in as a tap would). 'Let the read choose' and 'Custom' clear the saved strategy (the call box goes) and leave
     the chips alone. Touching a chip while a strategy is picked keeps the strategy. One request per change. */
  const handleStrategyMenuPick = useCallback((id: string) => {
    if (settingsLoadStatus !== 'ready' || planUnsettled) return;
    setCustomPicked(id === CUSTOM_SET_ID);
    /* 'Let the read choose' clears the strategy AND the chips (the AI picks), in one save: with chips left on the menu derived 'Custom' and snapped back. 'Custom' clears only the strategy and keeps the chips. */
    if (id === AUTO_SET_ID) {
      if (arenaStrategy === null && strategySelection.length === 0 && strategyChips === null) return;
      setArenaStrategyState(null);
      setStrategySelection([]);
      setStrategyChips(null);
      update({ arena_strategy: null, strategy_selection: [], strategy_chips: null });
      return;
    }
    /* ROW 243 (PM 2026-12-28): the chips the previous strategy switched on go off, and a Free customer's own chip it replaced comes back, before anything else. */
    const own = ownChips(strategySelection, strategyChips);
    const sameChips = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((c, i) => c === b[i]);
    if (id === CUSTOM_SET_ID) {
      if (arenaStrategy === null && strategyChips === null) return;
      setArenaStrategyState(null);
      setStrategyChips(null);
      if (!sameChips(own, strategySelection)) setStrategySelection(own);
      update({ arena_strategy: null, strategy_chips: null, ...(sameChips(own, strategySelection) ? {} : { strategy_selection: own }) });
      return;
    }
    const def = findStrategy(id);
    if (!def) return;
    /* A strategy that reads a chip ADDS it (a Free account, limited to one chip, swaps it in as a tap would); the record says which, for the next change. */
    const { selection, rec } = pickStrategyChips(own, selectableIds(def.chips), entitlementStatus !== 'entitled');
    setArenaStrategyState(def.id);
    setStrategyChips(rec);
    if (!sameChips(selection, strategySelection)) setStrategySelection(selection);
    update({ arena_strategy: def.id, strategy_chips: rec, ...(sameChips(selection, strategySelection) ? {} : { strategy_selection: selection }) });
  }, [update, settingsLoadStatus, arenaStrategy, strategySelection, strategyChips, entitlementStatus, planUnsettled]);
  const handleStrategyParamsChange = useCallback((next: Record<string, Record<string, string | number | boolean>>) => {
    setStrategyParams(next);
    setParamsReset(false);
    update({ strategy_params: next });
  }, [update]);
  const strategyLiqLevels = useMemo(() => (chartLiqClusters ?? []).map(c => c.price), [chartLiqClusters]);
  /* ROW 388: the stricter-signals switch rules the EMA strategy too (it reads the ribbon's strict rule); a press reads it again at once */
  const rawStrategyState = useStrategySignal(selectedCoin, tfReady ? readTf : '', arenaStrategy, strategyLiqLevels, store.coins[selectedCoin]?.fundingRate ?? null, settings.anti_chop_enabled === true);
  const oi1h          = useOI1h(selectedCoin);
  // Default OFF: a 3-year majors/1h backtest showed raw signals (this filter off) beat
  // the stricter persistence-based filter on every metric - see STRICT_FILTER_PARAMS
  // in lib/strategyCore.ts for the numbers. Server-synced (settings.anti_chop_enabled,
  // not local-only state) so Telegram/push EMA signal alerts apply the same anti-chop
  // rule this chart does - see checkEMASignal in app/api/telegram/alert/route.ts.
  //
  // #985 gap 1: that is now the ONLY thing alerts still share with this chart's
  // signal, and it is stated that narrowly on purpose. strategySelection below is
  // NOT sent to the alert route - the owner's ruling was client-side only, alerts
  // keep firing on the standard EMA-ribbon rule regardless of what a trader has
  // selected here. So the chart and an alert for the same coin can now disagree,
  // deliberately: the chart's read is personal, the alert's is the shared baseline,
  // and neither is wrong. See the two labels below and StrategyPanel for how that
  // difference is surfaced rather than left implicit.
  const antiChopEnabled = settings.anti_chop_enabled;
  const filterParams = antiChopEnabled ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS;
  /* The signal coin gate (lib/signalCoinGate.ts): applied ONCE here, so the chart markers, the strategy panel, the latest signal,
     the Grok line, the confluence score and the higher-timeframe badge all read the same gated value. */
  const signalPlan = signalPlanFor({ signedIn: !!user, entitlementStatus, authLoading, isPro, entitlementsLoading });
  /* #1596: a viewer who is KNOWN not to have paid (Free or free trial) on a coin outside BTC/ETH/SOL. Drives the one line above the chart and
     locks Quick and Deep. False while the plan is loading or unknown: nothing is locked on a guess, and the server enforces the same rule. */
  const coinLocked = coinLockedForUnpaid(signalPlan, selectedCoin);
  /* ROW 370: THE COIN RULE COVERS THE PICKED STRATEGY, from the same signalsAllowedFor as the ribbon, once: the chart's marks and trade box, the call box,
     the top row, the sound and the AI read all read this gated state (lib/signalCoinGate.ts gateStrategyState). */
  const strategyState = useMemo(() => gateStrategyState(rawStrategyState, signalPlan, selectedCoin), [rawStrategyState, signalPlan, selectedCoin]);
  /* #1613: a value that has not arrived yet must read as LOADING, never as a final word. The AI-read card can render from a cached result before the
     market feed has delivered this coin's funding rate; that used to read "n/a" and then "neutral" a moment later. Funding is `loading…` for a short
     grace period after the page (or the coin) is opened, and `unavailable` after it if it still has not come.
     #1651 moved this above the useEMAStrategy call below - the same reason `strategySelection` moved up: a hook call reading it has to come after its
     declaration. The hook takes the flag rather than running its own 15s timer, so the Funding Rate row and the market-snapshot row can never disagree
     about whether the feed has landed. */
  const [feedGraceOver, setFeedGraceOver] = useState(false);
  useEffect(() => {
    setFeedGraceOver(false);
    const id = window.setTimeout(() => setFeedGraceOver(true), 15_000);
    return () => window.clearTimeout(id);
  }, [selectedCoin]);
  /* THE CHART GOES ABOVE 1D; THE ANALYSIS DOES NOT (#1263, owner: signals/read/Draw Structure stay
     on <= 1d). `readTf` is one state - it is the chart's timeframe AND the analysis timeframe - so
     weekly and monthly would otherwise drag the EMA signal, the AI read and the panels up with the
     chart. `aboveAnalysisCeiling` is the one place that split is decided; everything that must stay
     <= 1d reads it.

     The hook is fed a clamped '1d' rather than the raw `readTf`, for two reasons: it must not fetch
     and compute a weekly signal nobody is allowed to act on, and a signal computed from 1d candles
     must not be drawn as markers onto a weekly chart (klinecharts keys overlays by timestamp, so
     daily markers would scatter between weekly bars). The clamped signal is suppressed from both the
     chart and the panel below when the ceiling is crossed - it exists only so the hook has a valid
     timeframe. */
  const aboveAnalysisCeiling = !(ARENA_TFS as readonly string[]).includes(readTf);
  /* A chip tap flips the chip at once (StrategyPanel); the EMA filter and the markers it drives read this DEFERRED copy, so their recompute never sits inside the tap's own render. */
  const deferredStrategySelection = useDeferredValue(strategySelection);
  const rawEmaSignal = useEMAStrategy(
    selectedCoin,
    !tfReady ? '' : readTf,   // '' = no candles read until the timeframe is decided (item U); row 368: the ribbon runs on 1W and 1M too, on that chart's own candles
    store.coins[selectedCoin]?.fundingRate ?? null,
    oi1h.coin === selectedCoin ? oi1h.pct : null,
    filterParams,
    deferredStrategySelection,
    feedGraceOver,
    strategyParams,
  );
  const gatedEmaSignal = useMemo(() => gateSignal(rawEmaSignal, signalPlan, selectedCoin), [rawEmaSignal, signalPlan, selectedCoin]);
  /* ROW 368 (owner: signals on every timeframe): the EMA ribbon's marks, its card and its status field work on 1W and 1M as on the others, read from
     that chart's own candles. Quick and Deep Research, the Confluence Score and the alerts stay at 1D and below (aboveAnalysisCeiling). */
  const emaSignal = gatedEmaSignal;
  /* THE SIGNAL THE ARENA ANSWERS TO (owner sweep, 2026-12-10): when a strategy is picked its verdict is the call on screen, so the sound ping and the higher-timeframe badge follow IT; with none picked they follow the EMA
     ribbon signal as before. Before this the ping ignored the picked strategy. */
  const signalStrategyId = findStrategy(arenaStrategy)?.id ?? null;
  const activeSignal = useMemo(() => (signalStrategyId
    ? { loading: strategyState.loading, error: strategyState.error, signalTimestamp: strategyState.result?.signalTimestamp ?? null, signalDir: strategyState.result?.signalDir ?? null }
    : emaSignal), [signalStrategyId, strategyState, emaSignal]);
  /* ARENA SOUND ALERTS (owner, 2026-11-14): on only after the visitor said yes (settings.arena_sound === true, saved with the account). The hook pings a NEW buy or sell from the strategy panel's own signal (`emaSignal`) and, once per candle, a big move with big volume from the chart's live bars. */
  const soundPrefs = useMemo(() => normaliseSoundPrefs(settings.arena_sound_prefs), [settings.arena_sound_prefs]);
  const { onLiveBars } = useArenaSounds({ enabled: settingsLoadStatus === 'ready' && settings.arena_sound === true && !aboveAnalysisCeiling,   // row 368: no alerts on 1W and 1M
    coin: selectedCoin, tf: readTf, signal: activeSignal, strategyId: signalStrategyId, strict: settings.anti_chop_enabled === true, prefs: soundPrefs });
  /* #1613's feedGraceOver moved above the useEMAStrategy call (#1651) - a hook call reading it has to come after its declaration. */
  const [readLoading, setReadLoading] = useState(false);
  // #1309 item 24: state, not a ref, updates asynchronously - two clicks
  // landing within the same tick (measured live: ~200ms apart, well within
  // one React batch on a cold Grok call) both read the same stale `false`
  // before either one's setReadLoading(true) commits, so a state-only guard
  // at the top of readMarket did not stop a second paid AI call in practice.
  // The ref is set synchronously as the very first thing readMarket does, so
  // the second call always sees the first one's write.
  const readInFlightRef = useRef(false);
  const [readStep, setReadStep]       = useState('');
  const [readErrorRaw, setReadError] = useState('');
  /** The coin the read error (and its Upgrade link and Try again) belongs to: a read started on one coin can fail after the trader has moved to another (race hunt #1263 D). */
  const [readErrorCoin, setReadErrorCoin] = useState<CoinId | null>(null);
  /** The error as THIS coin sees it: empty when the stored one is another coin's, so its line, Upgrade link and Try again show only where they apply. */
  const readError = readErrorCoin === selectedCoin ? readErrorRaw : '';
  /* Only a failure that running again could fix gets a retry: a lock or an untracked coin would just fail the same way (#2875 item 11). */
  const [readCanRetry, setReadCanRetry] = useState(false);
  /* 142ha: the page is older than the server, and it already reloaded once a moment ago. The line says a newer version is ready and Update now reloads and runs the read again. */
  const readStale = readError !== '' && readError === t('ARENA_READ_STALE_CLIENT2');
  /* QA CAN FORCE THIS LINE FOR A PICTURE (test builds only): set window.__LHQ_QA_FORCE_ARENA_STALE__ = true before the page loads. NEXT_PUBLIC_APP_ENV is inlined at build, so on a
     production build the condition is false and the effect body is removed. */
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') return;
    if ((window as unknown as { __LHQ_QA_FORCE_ARENA_STALE__?: unknown }).__LHQ_QA_FORCE_ARENA_STALE__ === true) setReadError(t('ARENA_READ_STALE_CLIENT2'));
  }, [t]);
  const updateNow = () => {
    try {
      sessionStorage.setItem(STALE_RERUN_KEY, JSON.stringify({ kind: readMode, coin: selectedCoin, tf: readTf, at: Date.now() }));
      sessionStorage.setItem(STALE_RELOADED_KEY, String(Date.now()));
    } catch { /* storage blocked: the page still reloads, the read is run by hand */ }
    window.location.reload();
  };
  // The read was refused as Pro-only (#1263): the error banner adds an Upgrade link.
  const [readProLocked, setReadProLocked] = useState(false);
  /* A DAILY LIMIT IS NOT A FAILURE: the verdict row keeps the word it had (Not run yet, or the last read), it does not say Unavailable. */
  const [readLimitHit, setReadLimitHit] = useState(false);
  const [readMode,  setReadMode]      = useState<'quick' | 'deep'>('deep');
  const [resultsCache, setResultsCache] = useState<Partial<Record<CoinId, CacheEntry>>>({});
  // Per-coin "the AI Read card is hidden" - a UI-only hide, not a data delete.
  // Set either by the user dismissing the card OR by starting a read (the old
  // card closes for the duration), and cleared when that read finishes,
  // whatever the outcome.
  //
  // This comment used to say "cleared the next time this coin gets a fresh
  // read", which described the intent correctly and the code incorrectly: the
  // clear ran when the read STARTED, so a dismiss during the load survived into
  // the result and suppressed it. The user spent a Grok call and saw nothing
  // (#278). Clearing on finish is what makes the sentence true.
  const [dismissedResults, setDismissedResults] = useState<Set<CoinId>>(new Set());
  const [history, setHistory]         = useState<HistItem[]>([]);
  /* PHONE OPTION A (owner, 2026-12-21; below 641 px only): which block the tabs under the strategy line show, and whether the Strategy panel (the Layers button's content) is open. Local to the page, not saved. */
  const [ptab, setPtabState] = useState<ArenaTabId>('ai-read');
  /* THE OPEN PHONE TAB IS REMEMBERED (approved phone layout, 2026-12-22): read after the first paint (so the server and the browser agree on the first render) and saved on every change. */
  const setPtab = useCallback((id: ArenaTabId) => {
    setPtabState(id); try { localStorage.setItem('lhq_arena_ptab', id); } catch { /* private mode */ }
    /* WHEN A TAB OR A VERDICT IS TAPPED ITS CONTENT MUST BE ON THE SCREEN (PM, 2026-12-23), up to 980 px: the tab strip is brought under the app bar when it is out of sight or when its content would be under the bottom bar; nothing moves when the content is already in view.
       The check runs after the new tab has been laid out and again once things have settled (QA: on a Free account at 430 the first pass was computed before the page changed height, and the content was left 38 px above the screen). The scroll is a plain jump to a position worked out from the strip's current place, so two passes cannot add up. */
    if (typeof window === 'undefined') return;
    const pass = () => {
      if (!window.matchMedia('(max-width: 980px)').matches) return;
      const strip = document.querySelector('.arena-tabs-row') as HTMLElement | null; if (!strip) return;
      const bar = document.querySelector('.tnav-tabs') as HTMLElement | null; const head = document.querySelector('.tnav-mhead') as HTMLElement | null;
      /* a bar that is not drawn (a tablet has no bottom bar) is not a limit */
      const limit = bar && bar.offsetHeight > 0 ? bar.getBoundingClientRect().top : window.innerHeight; const cs = getComputedStyle(document.documentElement); const stack = ['--appbar-h', '--strip-h', '--banner-h'].reduce((a, k) => a + (parseFloat(cs.getPropertyValue(k)) || 0), 0) + (parseFloat(getComputedStyle(document.body).getPropertyValue('--ticker-h')) || 0);
      const top = Math.max(stack, head && head.offsetHeight > 0 ? head.getBoundingClientRect().bottom : 0);   /* the fixed bars at the top: the app bar (38 px on a phone, 44 on a tablet) plus any strip or banner */
      const r = strip.getBoundingClientRect();
      const hidden = r.top < top + 2;                       /* the strip itself is above the visible area */
      const tooLow = r.bottom + 72 > limit;                 /* the strip plus about three lines of the tab would be under the bottom bar */
      if (!hidden && !tooLow) return;
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top - top - 8), behavior: 'auto' });
    };
    requestAnimationFrame(() => requestAnimationFrame(pass));
    window.setTimeout(pass, 450);
  }, []);
  useEffect(() => { if (settingsLoadStatus === 'error') setPtabState('strategy'); }, [settingsLoadStatus]);
  useEffect(() => { try { const v = localStorage.getItem('lhq_arena_ptab'); if (v && ARENA_TABS.some(x => x.id === v)) setPtabState(v as ArenaTabId); } catch { /* private mode */ } }, []);
  const [layersOpen, setLayersOpen] = useState(false);
  /* The phone header's price line takes the largest step that leaves 6 px before the first tap box (components/ArenaPriceFit.tsx); decided per coin, first price and width, never per tick. */
  useArenaPriceFit(selectedCoin, !!store.coins[selectedCoin]?.price);
  /* A FREE OR SIGNED-OUT VISITOR SEES THE "WITH PRO" CARD OPEN where the Confluence score would be (PM, 2026-12-22); "Not now" closes it and its room. */
  const [proCardOpen, setProCardOpen] = useState(true);
  /* THE LAST KNOWN PLAN, KEPT IN THIS BROWSER (key lhq_plan_hint, 'free' or 'pro'): read before the first paint (RootDocument's session-hint sets html[data-plan]) for the height the Confluence box reserves, and for nothing else. It never decides access; the server's plan read still does. Written when the plan is read, cleared when the visitor is known to be signed out; a wrong hint (just upgraded, trial ended) settles once and is corrected here. */
  useEffect(() => {
    if (authLoading) return;
    try {
      if (!user) { localStorage.removeItem('lhq_plan_hint'); return; }
      if (entitlementsLoading) return;
      if (entitlementStatus === 'entitled') localStorage.setItem('lhq_plan_hint', 'pro');
      else if (entitlementStatus === 'not_entitled') localStorage.setItem('lhq_plan_hint', 'free');
    } catch { /* private mode */ }
  }, [user, authLoading, entitlementsLoading, entitlementStatus]);
  /* A FAILED SETTINGS READ OPENS THE STRATEGY PANEL BY ITSELF (QA 2026-12-21, arena-failed-settings-read): "Couldn't load your saved indicators" and its Retry live inside the panel, which is closed until Layers is pressed, so after a failed read the user saw nothing and a failed read looked like an empty selection. The `data-layers` attribute below is `layersOpen` OR the read having failed; the Layers button itself still shows only what the user chose. */
  /* DESKTOP B (owner, 2026-12-21; 981 px and up): the tabs under the chart. AI read is the right column there, so the desktop tabs are Signals, Market and History; kept apart from the phone's tab so a resize never leaves a tab empty. */
  // V5: the desktop tab picked stays when the visitor comes back (lib/useKeptChoice.ts).
  const [dtab, setDtab] = useKeptChoice<ArenaWideTabId>('arena-dtab', 'signals', ['signals', 'market', 'history']);
  const undo = useUndoDelete();
  const [detailIdx, setDetailIdx]     = useState<number | null>(null);
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [ctxOpen, setCtxOpen]         = useState(false);
  const { usage: grokUsage, setUsage: setGrokUsage } = useGrokUsage();
  // Track last Quick signal per coin so Deep can compare and show an override notice
  const [quickSignals, setQuickSignals] = useState<Partial<Record<CoinId, string>>>({});
  const [scannerOpen, setScannerOpen]   = useState(false);
  // V6: Back closes only the coin picker; the Arena stays (lib/useBackCloses.ts).
  useBackCloses(scannerOpen, () => setScannerOpen(false), 'coin-picker');
  const [scannerSearch, setScannerSearch] = useState('');
  const scannerSearchRef = useRef<HTMLInputElement>(null);
  const [coinCat, setCoinCat]           = useState<CoinCategory>('all');
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(SCANNER_CAT_KEY);
      if (v && (COIN_CATEGORIES as readonly string[]).includes(v)) setCoinCat(v as CoinCategory);
    } catch { /* blocked storage: the list opens on All */ }
  }, []);
  const chooseCat = (c: CoinCategory) => {
    setCoinCat(c);
    try { window.localStorage.setItem(SCANNER_CAT_KEY, c); } catch { /* not remembered; still applied */ }
  };
  const [copiedKey, setCopiedKey]           = useState<string | null>(null);
  const [jpyUsd, setJpyUsd]                 = useState<number | null>(null);
  /* Perps vs spot (#340) - the same reading the dashboard card shows, from the
     shared hook so the card and the AI cannot disagree about it. */
  const perpSpot = usePerpSpot(selectedCoin);
  /* Mirrored into a ref because the prompt payload is built inside a callback
     that reads refs rather than closing over state - same pattern as
     emaSignalRef and absDataRef beside it. Closing over `perpSpot` directly
     would freeze it at whatever it was when the callback was created. */
  const perpSpotRef = useRef(perpSpot);
  useEffect(() => { perpSpotRef.current = perpSpot; }, [perpSpot]);
  /* #985 gap 2: GrokChat is mounted globally (AppShell), not inside this
     page's tree, so a prop can't reach it - this is the same event channel
     that already opens it, extended to fire on every change rather than
     only at open. Fires on mount too (the effect always runs once with
     whatever the initial value is, [] included), which is a harmless no-op
     for a chat that isn't open yet and correct for one that is. */
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('strategy-selection-changed', { detail: { selection: strategySelection } }));
  }, [strategySelection]);
  /* #1631 E: tells the chat which coin this page shows; GrokChat follows it when it opens with no conversation (it used to start on BTC
     on the XRP page). Cleared on leaving Arena, so other pages fall back to the shared selected coin. */
  useEffect(() => { announcePageCoin(selectedCoin); }, [selectedCoin]);
  useEffect(() => () => { announcePageCoin(null); }, []);
  const scannerRef      = useRef<HTMLDivElement>(null);
  const hoverOpenTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* Whether the scanner was opened by hover rather than by a click. Only a
     hover-opened panel closes again on mouse-out - closing a click-opened one
     the moment the pointer drifts off would make it unusable. */
  const openedByHover   = useRef(false);

  /* ── Price alert mini-form ── */
  const [alertFormOpen, setAlertFormOpen] = useState(false);
  /* Kept in this browser until sent, per account and per coin (lib/userDraft.ts, #2875 item 12). */
  const alertPriceDraft = useUserDraft(`alert-price-${selectedCoin}`, user?.id);
  const alertPrice = alertPriceDraft.value;
  // T6: in the chart's price (the per-token feed x arenaPriceUnit), the unit the chart, the alert lines and the trader's typing are in.
  const alertNowPrice = (store.coins[selectedCoin]?.price ?? 0) * arenaPriceUnit(selectedCoin) || undefined;
  const alertNowText = alertNowPrice ? (alertNowPrice >= 1000 ? alertNowPrice.toLocaleString(dateLocale(locale), { maximumFractionDigits: 0 }) : String(Number(alertNowPrice.toPrecision(6)))) : null;
  const [alertDir,      setAlertDir]      = useState<'above' | 'below'>('above');
  const alertLabelDraft = useUserDraft('alert-note', user?.id);
  const alertLabel = alertLabelDraft.value;
  const [alertSaving,   setAlertSaving]   = useState(false);
  const [alertSuccess,  setAlertSuccess]  = useState(false);
  const [alertError,    setAlertError]    = useState('');
  /* AA2: as on the Alerts page, Set alert without a price puts the cursor in the price field and marks it missing; typing clears the mark. */
  const [alertMissing,  setAlertMissing]  = useState(false);
  const alertPriceRef = useRef<HTMLInputElement>(null);
  // 142ca: while the alert could not be delivered, the form stays open with the warning instead of closing on "Alert set".
  const alertUnreachable = useRef(false);
  const noteAlertReach = useCallback((has: boolean) => { alertUnreachable.current = has; }, []);
  const [chartAlerts,   setChartAlerts]   = useState<ChartAlert[]>([]);
  /* #1347 item 11 (`if (!res.ok || cancelled) return;`): which coin the alert lines above belong to. A
     ChartAlert carries no coin, so when the coin changed and the fetch for the new one failed, the previous
     coin's lines stayed drawn on the new coin's chart at the old coin's prices. */
  const chartAlertsCoinRef = useRef<string | null>(null);
  /* The coin on screen NOW, for an answer that arrives after a coin change (code review, PM 2 Jan 2027): a price alert saved for one coin was added to the lines of the
     coin picked while the save was on its way, and drawn on that chart at the first coin's price. */
  const shownCoinRef = useRef(selectedCoin);
  shownCoinRef.current = selectedCoin;

  /* PRICE ALERTS COVER THE CURATED COINS ONLY: the alert cron prices nothing else, so an alert on any other coin is
     accepted and never fires. The server refuses it too (app/api/price-alerts/route.ts); this keeps the button from
     offering what would be refused. */
  const alertCoinCovered = (COINS as string[]).includes(selectedCoin);

  function openAlertForm() {
    /* A CONFIRMED FREE PLAN MEETS THE UPGRADE PROMPT HERE, NOT AFTER FILLING THE FORM IN (#1263): price alerts are Pro, and the server
       refused the save. A plan still loading or unreadable opens the form; the server decides. */
    if (!authLoading && !entitlementsLoading && entitlementStatus === 'not_entitled') {
      setUpgradeGate(t('ALERTS_PRICE_ALERTS_LABEL'));
      return;
    }
    /* THE BOX STARTS EMPTY (PM, 2026-12-10, rehearsal decision 2): a live price filled in as the value could be added unchanged and fire at once. Only the visitor's own unsent price comes back;
       the current price is the placeholder and a helper line below (alertNowText). */
    alertPriceDraft.set(alertPriceDraft.stored());
    setAlertDir('above');
    alertLabelDraft.set(alertLabelDraft.stored());
    setAlertSuccess(false);
    setAlertFormOpen(true);
  }

  async function saveArenaAlert() {
    if (!alertPrice || isNaN(parseFloat(alertPrice)) || !user || !alertCoinCovered) return;
    setAlertSaving(true);
    setAlertError('');
    try {
      // getAuthToken(), not a raw getSession() - #1168. Also fixes a real
      // bug this had regardless of the timeout: the success UI (and the
      // 1.5s auto-close) fired unconditionally, even on a failed save - a
      // 401/500/PRO_REQUIRED response told the user "Alert set" and closed
      // the form on a request that never reached the database. Same
      // defect family as #1107/#1166: a non-OK response falling into the
      // generic (here, the ONLY) path instead of its own.
      const token = await getAuthToken();
      if (!token) { setAlertError(t('ALERTS_NETWORK_ERROR')); return; }
      const sentPrice = parseFloat(alertPrice) / arenaPriceUnit(selectedCoin);
      const knownIds = new Set(chartAlerts.map(a => String(a.id)));
      let alert: { id: string };
      try {
        const res = await fetch('/api/price-alerts', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          // T6: typed in the chart's price, stored per token (the alert job compares it with the per-token feed).
          body:    JSON.stringify({ coin: selectedCoin, target_price: sentPrice, direction: alertDir, label: alertLabel }),
          signal:  deadlineSignal(15_000),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({} as { error?: string; message?: string }));
          setAlertError(alertErrorText(t, res.status, d.error, 'ALERTS_ADD_ALERT_FAILED'));
          return;
        }
        ({ alert } = await res.json() as { alert: { id: string } });
      } catch (e) {
        /* ROW 310: a time-out may still have been saved: the server's list is read before anything is said, so the alert is never added twice. */
        if (!isTimeout(e)) throw e;
        const found = findAdded(await readPriceAlerts(token), { coin: selectedCoin, target_price: sentPrice, direction: alertDir }, knownIds);
        if (!found) throw e;
        alert = { id: String(found.id) };
      }
      /* only onto the chart of the coin it was saved for; another coin's lines are read from the server when that coin is shown (the load below) */
      if (shownCoinRef.current === selectedCoin) {
        chartAlertsCoinRef.current = selectedCoin;
        setChartAlerts(prev => [...prev, { id: alert.id, target_price: parseFloat(alertPrice), direction: alertDir, label: alertLabel }]);
      }
      window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'priceAlert' }));
      track.alertCreated(selectedCoin, alertDir);
      setAlertSuccess(true);
      alertPriceDraft.clear();
      alertLabelDraft.clear();
      setTimeout(() => { if (alertUnreachable.current) return; setAlertFormOpen(false); setAlertSuccess(false); }, 1500);
    } catch {
      // #1309 item 21: a fetch that REJECTS (offline, DNS, a dropped connection) skipped every branch above
      // and left the form looking as if nothing had happened. Same message the token/non-OK paths use.
      setAlertError(t('ALERTS_NETWORK_ERROR'));
    } finally {
      setAlertSaving(false);
    }
  }

  /* ── Scroll to the usage meter when linked via #usage-meter (nav's "view
     usage" link). Next's client-side Link navigation updates the URL hash
     but doesn't trigger the browser's native anchor-scroll, and clicking it
     while already on /arena doesn't remount this page at all - so `hashchange`
     is the one signal that reliably fires for both the same-page and
     cross-page cases. ── */
  useEffect(() => {
    const scrollToUsage = () => {
      if (window.location.hash === '#usage-meter') {
        document.getElementById('usage-meter')?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    };
    scrollToUsage();
    window.addEventListener('hashchange', scrollToUsage);
    return () => window.removeEventListener('hashchange', scrollToUsage);
  }, []);

  /* ── Sync coin + tf to URL so the page is shareable ──
     #1263, COLD LOAD: NOT WHILE THE ACCOUNT'S SETTINGS ARE STILL BEING READ. On a cold signed-in load
     OnboardingGate unmounts the page (it renders the onboarding LOADING screen while the profile
     read is in flight) and mounts it again when that read lands. If this effect had already written
     `?coin=btc&tf=15m` - the initialisers' defaults - on the first mount, the second mount read
     those two params as a deep link, `hadCoinParamAtMount`/`hadTfParamAtMount` came out true, and
     the seed effect below skipped both: the account's saved coin and timeframe were ignored on every
     cold load, and only a warm client-side navigation (where the page mounts once) honoured them.
     Waiting for the settings read means a page that is about to be unmounted never writes at all, so
     the remount sees the URL the visitor really arrived with. A real deep link is untouched: its
     params are already in the URL and are read by the initialisers either way. A failed read
     ('error') still syncs, as it always did. */
  /* THE CHART'S OWN HISTORY STEPS (lib/useBackCloses.ts, PM's review 2026-12-25): the entry may be a step a chart list or the full-size view added; its mark is kept, or that overlay
     cannot find its step again and leaves a dead Back behind. And when such a step is taken away, the entry under it still holds the address from before (an older timeframe), so the
     address is written again then; only on /arena, and only when it differs. */
  useEffect(() => {
    if (settingsLoadStatus === 'loading' || !tfReady) return;   // item U: the placeholder timeframe is never written to the address
    const write = (onlyIfDifferent: boolean) => {
      const url = new URL(window.location.href);
      if (onlyIfDifferent && (url.pathname !== '/arena' || (url.searchParams.get('coin') === selectedCoin && url.searchParams.get('tf') === readTf))) return;
      url.searchParams.set('coin', selectedCoin);
      url.searchParams.set('tf', readTf);
      const mark = currentBackMark();
      window.history.replaceState(mark ? { __lhqBack: mark } : null, '', url.toString());
    };
    write(false);
    const onStepGone = () => write(true);
    window.addEventListener(BACK_STEP_GONE, onStepGone);
    return () => window.removeEventListener(BACK_STEP_GONE, onStepGone);
  }, [selectedCoin, readTf, settingsLoadStatus, tfReady]);

  /* ── Fetch alerts for selected coin (chart overlay lines) ── */
  useEffect(() => {
    // #1107: `!user` alone fires on the transient pre-resolve null for a
    // signed-in user too, briefly hiding the overlay lines on a cold load
    // for no reason - authLoading distinguishes "not yet known" from
    // "confirmed signed out", same fix already applied elsewhere.
    if (authLoading || !user) return;
    let cancelled = false;
    // Lines held for a DIFFERENT coin are wrong on this chart whatever the fetch does next, so drop them now.
    // The same coin keeps its last known lines through a failed refetch (no flicker on a token refresh).
    if (chartAlertsCoinRef.current !== selectedCoin) { chartAlertsCoinRef.current = null; setChartAlerts([]); }
    async function load() {
      // getAuthToken(), not a raw getSession() - #1168.
      const token = await getAuthToken();
      if (!token || cancelled) return;
      /* ROW 310: a slow answer ends after 15 s like a failed one (the last known lines stay, below). */
      const res = await fetch('/api/price-alerts', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) }).catch((e: unknown) => { console.error(`[arena] chart alerts refresh failed: ${isTimeout(e) ? 'timed out' : 'no answer'}`); return null; });
      if (!res) return;
      /* #1347 item 11 / #1263: these were one condition, and they mean opposite things.
         `cancelled` is the effect being torn down - the coin changed or the page unmounted - and
         returning in silence is exactly right, because writing state afterwards would put another
         coin's lines on this chart.
         `!res.ok` is the request FAILING. Keeping the last known lines is deliberate and stays
         (the comment above says why: no flicker on a token refresh, and a different coin's lines
         were already cleared before the fetch). What was wrong is that it left NO TRACE - a chart
         showing alert lines that silently stopped refreshing looks identical to one that is up to
         date, and a user acts on the stale line. So the failure is now recorded; the behaviour the
         user sees is unchanged.
         Checked in this order because `cancelled` is not a failure and must not be logged as one. */
      if (cancelled) return;
      if (!res.ok) {
        console.error(`[arena] chart alerts refresh failed: HTTP ${res.status} for ${selectedCoin} - showing the last known lines, which may now be stale`);
        return;
      }
      const { alerts } = await res.json() as { alerts: Array<{ id: string; coin: string; target_price: number; direction: 'above' | 'below'; label?: string }> };
      // T6: stored per token; the chart draws and drags them in its own price. Stored alerts stay as they are.
      if (!cancelled) { chartAlertsCoinRef.current = selectedCoin; setChartAlerts(alerts.filter(a => a.coin === selectedCoin).map(a => ({ ...a, target_price: a.target_price * arenaPriceUnit(selectedCoin) }))); }
    }
    load();
    return () => { cancelled = true; };
  }, [selectedCoin, user, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Update alert price when user drags a line ──
     getAuthToken(), not a raw getSession() - #1168. Also fixes a real
     desync this had regardless of the timeout: the drag update is
     optimistic (the line moves on screen immediately), but nothing ever
     rolled it back on failure - a missing token or a failed PATCH left
     the chart showing a price the server never saved, with no
     indication and no way to tell without reloading. */
  async function handleAlertMove(id: string, newPrice: number) {
    const prevPrice = chartAlerts.find(a => a.id === id)?.target_price;
    const revert = () => {
      if (prevPrice == null) return;
      setChartAlerts(prev => prev.map(a => a.id === id ? { ...a, target_price: prevPrice, ...(prevDir ? { direction: prevDir } : {}) } : a));
    };
    /* T11: a drag across the price also sends the matching direction (a line above the price is an "above" alert). T6: newPrice is the chart's price; the
       server stores per token. */
    const prevDir = chartAlerts.find(a => a.id === id)?.direction;
    const unit = arenaPriceUnit(selectedCoin);
    const nowPerToken = store.coins[selectedCoin]?.price;
    const dir = nowPerToken && nowPerToken > 0 ? (newPrice / unit >= nowPerToken ? 'above' : 'below') : prevDir;
    setChartAlerts(prev => prev.map(a => a.id === id ? { ...a, target_price: newPrice, ...(dir ? { direction: dir } : {}) } : a));
    const token = await getAuthToken();
    if (!token) { revert(); return; }
    try {
      const res = await fetch(`/api/price-alerts?id=${id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ target_price: newPrice / unit, ...(dir && dir !== prevDir ? { direction: dir } : {}) }),
        signal:  deadlineSignal(15_000),
      });
      if (!res.ok) revert();
    } catch (e) {
      /* ROW 310: after a time-out the line shows what the server holds: the new price when the edit took, the server's own value when it did not. */
      if (!isTimeout(e)) { revert(); return; }
      const { row, took } = editTook(await readPriceAlerts(token), id, { target_price: newPrice / unit, ...(dir && dir !== prevDir ? { direction: dir } : {}) });
      if (took) return;
      if (row) setChartAlerts(prev => prev.map(a => a.id === id ? { ...a, target_price: Number(row.target_price) * unit, direction: row.direction === 'below' ? 'below' : 'above' } : a));
      else revert();
    }
  }

  /* Hover over the trigger auto-opens the scanner after 800ms.
   *
   * That behaviour is deliberate and is kept. What was missing is everything
   * WCAG 2.1 SC 1.4.13 (Content on Hover or Focus, AA) requires of content
   * triggered by pointer hover. Measured before this change: Escape did nothing
   * and moving the pointer away left the panel open indefinitely, so a user who
   * merely passed over the bar on the way somewhere else was left with a panel
   * covering the page and no way to dismiss it without clicking. QA filed it as
   * issue #31 after we established it predates PR #29.
   *
   * The three requirements, and where each is now met:
   *   Dismissable - Escape closes it, without moving the pointer. See the
   *                 keydown effect below.
   *   Hoverable   - the mouseleave lives on the wrapper that contains BOTH the
   *                 bar and the flyout, so moving the pointer from one into the
   *                 other never fires it. The panel survives being hovered.
   *   Persistent  - it stays until the pointer leaves the whole widget, Escape,
   *                 or a click outside. Nothing times it out from under you.
   *
   * A click-opened panel is deliberately NOT closed by mouse-out; only a
   * hover-opened one is, which is what openedByHover tracks. */
  /* ONLY A REAL HOVER OPENS IT (PM, 25 Dec 2026, V6 at 390): the picker opened again about a second after Back had closed it. Back closed it; the page under
     a resting pointer moved, the browser sent a mouse enter for that, and this timer opened the list again (and with it a new history step). So the timer
     starts only on a device that can hover (not a touch screen, whose tap also sends a mouse enter) and only when the mouse itself moves inside: an enter
     the page made by moving under a still pointer has no movement and opens nothing. */
  const hoverArmed = useRef(false);
  const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true;
  const startHoverOpen = () => {
    if (scannerOpen || hoverOpenTimer.current) return;
    hoverOpenTimer.current = setTimeout(() => {
      hoverOpenTimer.current = null;
      openedByHover.current = true;
      setScannerOpen(true);
    }, 800);
  };
  const handleScannerHoverEnter = () => {
    if (scannerOpen || !canHover()) return;
    hoverArmed.current = true;
  };
  const handleScannerHoverMove = (e: { movementX: number; movementY: number }) => {
    if (!hoverArmed.current || (e.movementX === 0 && e.movementY === 0)) return;
    hoverArmed.current = false;
    startHoverOpen();
  };
  const handleScannerHoverLeave = () => {
    hoverArmed.current = false;
    if (hoverOpenTimer.current) { clearTimeout(hoverOpenTimer.current); hoverOpenTimer.current = null; }
    if (openedByHover.current) {
      openedByHover.current = false;
      setScannerOpen(false);
    }
  };

  // SC 1.4.13 "Dismissable": Escape must close it without moving the pointer.
  useEffect(() => {
    if (!scannerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        openedByHover.current = false;
        const wasInside = !!scannerRef.current && scannerRef.current.contains(document.activeElement);
        setScannerOpen(false);
        if (wasInside) scannerRef.current?.querySelector<HTMLElement>('button[aria-expanded]')?.focus(); // the real trigger button; data-testid=scanner-trigger is on the (unfocusable) wrapper
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [scannerOpen]);

  // Close scanner when clicking anywhere outside the scanner widget
  useEffect(() => {
    if (!scannerOpen) return;
    const handler = (e: MouseEvent) => {
      if (scannerRef.current && !scannerRef.current.contains(e.target as Node)) {
        setScannerOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [scannerOpen]);

  /* USD/JPY from the tab's one shared read (lib/jpyRate.ts: every 5 min while visible, at once on return) */
  useEffect(() => subscribeJpy(q => setJpyUsd(q.jpy)), []);

  // Derived - current coin's cached result (persists across coin switches)
  /* Keyed by coin AND language: a read written in another language is not shown (see CacheEntry). */
  const cachedForCoin = resultsCache[selectedCoin];
  const cacheEntry = cachedForCoin && entryLocale(cachedForCoin) === locale ? cachedForCoin : null;
  const result     = cacheEntry?.result ?? null;
  /* WHAT THE CHART DRAWS FROM A READ AND FROM THE PICKED STRATEGY (owner 2026-12-21, option B). The read draws only what it carries (lib/readOnChart.ts); the strategy's live call draws as a position box anchored on its own signal candle. "Clear from chart" hides what is
     drawn now; a new read or a new call draws again, because the cleared marker names the read or the call it cleared. */
  const [clearedDraw, setClearedDraw] = useState<{ read: string; call: string }>({ read: '', call: '' });
  const readDrawKey = result ? `${selectedCoin}:${result.analyzedAt}` : '';
  const readDrawing = useMemo(
    /* a read worked out on another timeframe draws nothing on this one (row 238, PM 2026-12-28: a 5m read's Watch and Cancels lines stood on the 15m chart) */
    () => (result && readDrawKey !== clearedDraw.read && !(result.tf && result.tf !== readTf) ? readDrawingFrom(result, cacheEntry?.priceAtAnalysis ?? 0) : null),
    [result, readDrawKey, clearedDraw.read, cacheEntry?.priceAtAnalysis, readTf],
  );
  /* #985 gap 3 / #1347 item 4: lifted here from inside the signal card's own
     render (it used to be computed twice - once there, once nowhere - for
     the reasoning/chart-analysis/patterns block and the ASK AI prompt,
     which both need the SAME answer, not a second copy of the comparison
     that could drift from the first). This read was built from the
     selection at request time and nothing else watches strategySelection to
     invalidate it, so a trader who changes indicators keeps reading a
     recommendation computed from the set they no longer have selected, with
     nothing on screen saying so - unless every place that shows `result`
     checks this, not just the banner. Order-independent: re-selecting the
     same indicators in a different click order is not a change. */
  /* The Strategy panel's settings that shape a read (the EMA ribbon and RSI lengths, the stricter-signals switch): recorded with each read and compared here, so changing one marks the read stale like changing the indicator selection does. */
  const settingsSig = JSON.stringify([strategyParams, antiChopEnabled]);
  /* The picked strategy as the read request sends it: a saved id the registry no longer knows is none, as everywhere else on the page. */
  const pickedStrategyId = findStrategy(arenaStrategy)?.id ?? null;
  /* THE PICKED STRATEGY'S LIVE CALL FOR THE CHART'S POSITION BOX: `key` names the call (coin, strategy, signal candle, side) and is empty on a wait or while loading; `name` is the strategy's name for "From strategy", null when there is no call or "Clear from chart" cleared this one. */
  const strategyBox = (() => {
    const sr = pickedStrategyId ? strategyState.result : null;
    const sdef = findStrategy(pickedStrategyId);
    const key = sr && sdef && sr.verdict !== 'wait' && !strategyState.loading ? `${selectedCoin}:${sdef.id}:${sr.signalTimestamp}:${sr.signalDir}` : '';
    return { key, name: key && key !== clearedDraw.call && sdef ? t(strategyForTf(sdef, readTf).nameKey) : null };   // row 296: the name of the timeframe open
  })();
  const selectionChanged = (() => {
    /* A READ FOR ANOTHER TIMEFRAME IS A CHANGED READ (row 238, PM 2026-12-28): after a timeframe switch the read stayed, with its lines, and nothing
       said it was worked out on the old timeframe, while a strategy or indicator change says so. The read records its timeframe (`result.tf`, the
       chart's at the time), so this is a real comparison, not a guess. */
    if (result?.tf && result.tf !== readTf) return true;
    /* #1347 item 9: two "we cannot tell" cases must read as NOT changed, not as changed. (1) the selection
       has not been seeded yet (cold load), (2) the entry predates `selectionAtAnalysis` - it was NOT computed
       with "no selection", it recorded nothing. Only a real comparison may say the trader changed it. */
    if (!selectionSeeded || cacheEntry?.selectionAtAnalysis === undefined) return false;
    if (readIndicatorsChanged(cacheEntry, strategySelection, settingsSig)) return true;   // row 378: the same answer readMarket serves by
    /* A different picked strategy is a different read too: the read names the strategy it was given. */
    return cacheEntry.strategyAtAnalysis !== undefined && cacheEntry.strategyAtAnalysis !== pickedStrategyId;
  })();
  /* THE CHAT KNOWS WHAT THIS PAGE SHOWS (owner chart <-> chat sweep, 2026-12-10): the timeframe, the latest AI read for THIS coin and timeframe (dropped when the strategy, indicators or settings changed since), the picked strategy's own
     call as the panel words it, and the latest Buy/Sell marker. Republished on every change; the chat reads it when a message is sent (lib/arenaChatState.ts). */
  useEffect(() => {
    if (!tfReady) return;   // item U: the chat never hears the placeholder timeframe
    const def = findStrategy(pickedStrategyId);
    const sr = pickedStrategyId ? strategyState.result : null;
    const marker = pickedStrategyId
      ? (sr && sr.signalTimestamp != null && sr.signalDir ? { dir: sr.signalDir, ts: sr.signalTimestamp, source: 'strategy' as const } : null)
      : (!emaSignal.loading && emaSignal.signalTimestamp != null && emaSignal.signalDir ? { dir: emaSignal.signalDir, ts: emaSignal.signalTimestamp, source: 'ema' as const } : null);
    publishArenaChatState({
      coin: selectedCoin, tf: readTf, strategyId: pickedStrategyId,
      read: result && !selectionChanged && result.tf === readTf
        ? { signal: result.signal, confidence: result.confidence, reasoning: result.reasoning, analyzedAt: result.analyzedAt, tf: result.tf } : null,
      strategyCall: def && sr && !strategyState.loading && !strategyState.error ? { verdict: sr.verdict, reason: strategyReasonText(def, sr, t, currencyPrefix(selectedCoin))
        /* row 388 (e): the chat hears that the last signal is over, in the words the box shows */
        + (sr.verdict === 'wait' && strategyState.lastSignal?.turned && strategyState.lastSignal.ts != null ? ' ' + t(strategyState.lastSignal.dir === 'long' ? 'SIGNAL_OVER_BUY' : 'SIGNAL_OVER_SELL', { time: new Date(strategyState.lastSignal.ts).toISOString().slice(0, 16).replace('T', ' ') + ' UTC', time2: new Date(strategyState.lastSignal.turned.ts).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' }) : '') } : null,
      marker,
    });
  }, [selectedCoin, readTf, pickedStrategyId, result, selectionChanged, strategyState, emaSignal, t, tfReady]);
  useEffect(() => () => publishArenaChatState(null), []);
  const notifCooldown = useRef<Set<string>>(new Set());

  /* ── Seed coin + TF from settings once settings are loaded ── */
  // #1263: this used to guard ONLY on arenaInitRef, flipped true the first
  // time this effect ran AT ALL - which on mount is BEFORE settingsLoadStatus
  // can ever be 'ready' (settings starts as loadLocalSettings()'s
  // DEFAULT_SETTINGS, synchronous, seeded before the real DB read has even
  // started). On anything slower than an instant network, that first run
  // seeded from the default coin/TF/strategy, latched arenaInitRef, and the
  // real saved values arriving moments later were silently ignored - the
  // guard this effect exists for was firing on the WRONG read. Gating on
  // settingsLoadStatus === 'ready' first means the effect keeps returning
  // early (arenaInitRef never latches) until the authoritative read actually
  // lands, then seeds once from the real values. #1347: a failed read
  // ('error') must not seed from DEFAULT_SETTINGS either - same defect as
  // item 2's, one more instance - so this now also waits that out rather
  // than treating error as good enough to seed from; a later successful
  // retry re-runs this effect and seeds correctly then. coinTouchedRef/
  // tfTouchedRef cover the one case that still needs care: a user who acts
  // on coin/TF WHILE settings are still loading must not have that choice
  // overwritten once the slow read finally resolves.
  useEffect(() => {
    if (settingsLoadStatus !== 'ready') return;
    if (arenaInitRef.current) return;
    arenaInitRef.current = true;
    // URL params take priority - only apply settings defaults when no URL params
    // were present at the ORIGINAL navigation (`hadCoinParamAtMount`/
    // `hadTfParamAtMount`, captured once above). Neither a live
    // `window.location.search` parse nor `searchParams.has(...)` works here:
    // the URL-sync effect below (`Sync coin + tf to URL`) calls
    // `history.replaceState` on every mount to make the page shareable, which
    // writes today's `selectedCoin`/`readTf` defaults into the URL - and Next's
    // router observes that same `replaceState` call and updates `searchParams`
    // to match - well before this effect's settingsLoadStatus gate ever opens.
    // Any live re-check at that point sees the app's OWN just-written `coin`
    // param and wrongly treats it as a real deep link, permanently refusing
    // to seed.
    if (!hadCoinParamAtMount && !coinTouchedRef.current && COINS.includes(settings.default_coin as CoinId)) {
      setSelectedCoin(settings.default_coin as CoinId);
    }
    /* The timeframe is not set here: the opening decision below sets it once (item U). */
    /* Row 203: within one visit, the last coin and timeframe come back instead of the defaults (lib/arenaVisit.ts says when they do not). A link
       that names them still wins, and so does a choice made while the settings were loading. */
    const visit = arenaVisitChoice(readArenaVisit(), user?.id ?? null, arenaDefaultsStamp(settings.default_coin, settings.default_tf), UNIVERSE_COINS as string[], CHART_TFS);
    if (visit.coin && !hadCoinParamAtMount && !coinTouchedRef.current) setSelectedCoin(visit.coin as CoinId);
    // #1020: seed the Strategy Panel selection from the account, once, the
    // same way coin/tf are seeded above. Uses the raw setters, not the
    // update()-wrapped handlers below - this is a read, not a user edit,
    // and must not immediately echo the just-read value back to the server.
    // No touched-ref needed here: handleStrategySelectionChange already
    // refuses to run before settingsLoadStatus is 'ready' (see above), so
    // there is no path for the user to have touched strategy selection
    // before this effect's own check passes.
    // #1263: a saved set from before the panel redesign can still carry `RSI` (now an always-on
    // chart layer, not a selectable indicator) or a since-removed id. Filter the loaded selection to
    // what the panel can actually offer, so a stale id neither counts in the panel, labels the read,
    // nor pushes `selection` into buildArenaPrompt's non-empty weighting branch.
    if (settings.strategy_selection) setStrategySelection(selectableIds(settings.strategy_selection));
    if (settings.strategy_params) {
      /* A number saved before the range was kept (SMA length 0, a Bollinger std dev of 51) goes back to its default, is saved that way, and the panel says so once. The only write this seeding does. */
      const fixed = resetOutOfRangeParams(settings.strategy_params);
      setStrategyParams(fixed.params);
      if (fixed.reset.length > 0) { setParamsReset(true); update({ strategy_params: fixed.params }); }
    }
    if (findStrategy(settings.arena_strategy)) setArenaStrategyState(settings.arena_strategy);
    setStrategyChips(findStrategy(settings.arena_strategy) ? settings.strategy_chips : null);   // row 243: the record only means something beside its strategy
    setSelectionSeeded(true); // an account with no saved selection is seeded too: empty is then the real answer
  }, [settingsLoadStatus, settings.default_coin, settings.default_tf, settings.strategy_selection, settings.strategy_params]); // eslint-disable-line react-hooks/exhaustive-deps

  /* THE ONE OPENING DECISION (item U). One clock from the page's opening: within OPENING_PLAN_WAIT_MS it waits for sign-in, the settings and, only when the
     wanted timeframe is a fast one, the plan (or a remembered PAID plan; a remembered Free plan is never trusted for that, a reader who has just paid must not be
     kept on 30m). Signed out needs no plan read. When the clock runs out it decides with what it has (an unknown plan, as Free for the fast timeframes) and
     that stays. Then one setReadTf. A click on a timeframe before that (tfTouchedRef) wins. */
  const [openWaitOver, setOpenWaitOver] = useState(false);
  useEffect(() => {
    if (tfReady) return;
    const id = setTimeout(() => setOpenWaitOver(true), OPENING_PLAN_WAIT_MS);
    return () => clearTimeout(id);
  }, [tfReady]);
  useEffect(() => {
    if (tfReady) return;
    if (authLoading && !openWaitOver) return;
    if (settingsLoadStatus === 'loading' && !openWaitOver) return;
    const signedOut = !authLoading && !user;
    const saved = settingsLoadStatus === 'ready' && (ARENA_TFS as readonly string[]).includes(settings.default_tf) ? settings.default_tf as ChartTf : null;
    const visit = settingsLoadStatus === 'ready'
      ? arenaVisitChoice(readArenaVisit(), user?.id ?? null, arenaDefaultsStamp(settings.default_coin, settings.default_tf), UNIVERSE_COINS as string[], CHART_TFS)
      : null;
    const wanted = { handTf: tfTouchedRef.current ? readTf : null, linkTf, visitTf: visit?.tf ? visit.tf as ChartTf : null, savedTf: saved };
    const needsPlan = (LIMIT_GATED_TFS as readonly string[]).includes(decideOpeningTf<ChartTf>({ ...wanted, plan: 'entitled' }));
    let plan: OpeningPlan;
    if (signedOut) plan = 'not_entitled';
    else if (user && !entitlementsLoading && entitlementStatus !== 'unknown') plan = entitlementStatus;
    else if (!needsPlan) plan = 'unknown';   // a timeframe every plan may see: the plan changes nothing
    else if (user && readPlanMemo(user.id) === 'entitled') plan = 'entitled';
    else if (openWaitOver) plan = 'unknown';
    else return;
    setReadTf(decideOpeningTf<ChartTf>({ ...wanted, plan }));
    setTfReady(true);
  }, [tfReady, authLoading, openWaitOver, settingsLoadStatus, user, entitlementsLoading, entitlementStatus, settings.default_tf, settings.default_coin, linkTf, readTf]);
  /* The plan this browser saw for the account, for the next opening (lib/arenaOpeningTf.ts readPlanMemo). */
  useEffect(() => {
    if (!user || authLoading || entitlementsLoading || entitlementStatus === 'unknown') return;
    writePlanMemo(user.id, entitlementStatus);
  }, [user, authLoading, entitlementsLoading, entitlementStatus]);

  /* Row 203: this visit's coin and timeframe, kept once the page has seeded from the account (before that the state holds placeholders).
     While the plan is not known yet (loading, or a read that failed), a coin outside the Free list is kept as locked, so it is not brought back:
     if the person leaves before the plan arrives, the next opening falls back to the saved default coin. Once the plan is known the entry is
     written again with the real answer. */
  const visitCoinLocked = coinLocked || ((signalPlan === 'pending' || signalPlan === null) && !(FREE_SIGNAL_COINS as readonly string[]).includes(selectedCoin));
  useEffect(() => {
    if (settingsLoadStatus !== 'ready' || !arenaInitRef.current || !tfReady) return;
    writeArenaVisit({ coin: selectedCoin, tf: readTf, stamp: arenaDefaultsStamp(settings.default_coin, settings.default_tf), uid: user?.id ?? null, coinLocked: visitCoinLocked });
  }, [selectedCoin, readTf, settingsLoadStatus, settings.default_coin, settings.default_tf, user?.id, visitCoinLocked, tfReady]);

  /* ── Pro gate: fast timeframes ──
     Intercepts every timeframe switch (chart toolbar buttons come through
     here via onTfChange). Free users tapping 1m/5m/15m get the upgrade modal
     instead of a switch. */
  const handleTfChange = (tf: ChartTf) => {
    // #1119: 'unknown' is blocked here too, same as a confirmed not_entitled
    // - this is a click asking for NEW access, not a downgrade of something
    // already granted, so declining an unconfirmed request isn't the false
    // assertion the owner's ruling forbids (the modal pitches Pro, it never
    // claims the user IS on the free plan).
    if (entitlementStatus !== 'entitled' && GATED_TFS.includes(tf)) {
      /* A signed-in visitor whose plan is still being read (or whose read has not answered) is NOT told to upgrade: the gate stays shut (nothing opens), and a neutral line says the plan is being checked. A confirmed free account, and a signed-out visitor, still get the Upgrade modal. */
      if (user && (authLoading || entitlementsLoading || entitlementStatus === 'unknown')) {
        setPlanChecking(true);
        if (planCheckingTimer.current) clearTimeout(planCheckingTimer.current);
        planCheckingTimer.current = setTimeout(() => setPlanChecking(false), 4000);
        return;
      }
      setGateTf(tf);
      setUpgradeGate(t(TF_FEATURE_LABEL_KEYS[tf] ?? 'ARENA_TF_LABEL_FALLBACK'));
      return;
    }
    tfTouchedRef.current = true;
    setReadTf(tf);
    setTfReady(true);   // the reader's own pick is final (item U)
  };

  /* Clamp: a free user can still land on a gated timeframe without clicking -
     URL ?tf= param, a saved default from Settings, or a session that was Pro
     when the timeframe was chosen. Once the role is known, bump them to the
     free fallback rather than serving gated signals.

     #1119: fires on a CONFIRMED not_entitled only, never on 'unknown' - this
     is exactly the "hold rather than downgrade" case the owner's ruling
     called out by name. A Pro user already looking at a fast timeframe must
     not be silently bumped off it because one retry cycle came back unknown;
     the entitlements effect keeps retrying on its own, and this clamp simply
     waits for a real answer instead of acting on a guess.

     #1263: "CONFIRMED" was not what the guard checked. `entitlementStatus`
     also reads 'not_entitled' for the whole time the plan is still being
     LOADED (AuthProvider: role defaults to free until the read settles), and
     this effect only waited for `authLoading`, which ends earlier. So a Pro or
     trial account was clamped off a fast timeframe during that gap, and
     nothing put it back once the plan arrived - the seed effect above runs
     once. Which timeframe the page ended on depended on which of two reads
     finished first, the settings read or the plan read: the same account, the
     same saved default, different result from one load to the next. Waiting
     for `entitlementsLoading` makes the clamp act on the answer, not on the
     placeholder. A free account is still clamped, a moment later, when its
     plan is known. components/GlobalMacroContext.tsx guards the same way. */
  useEffect(() => {
    if (!tfReady || authLoading || entitlementsLoading || entitlementStatus !== 'not_entitled') return;   // item U: before the decision, the decision applies the plan
    if (GATED_TFS.includes(readTf)) setReadTf(FREE_FALLBACK_TF);
  }, [tfReady, authLoading, entitlementsLoading, entitlementStatus, readTf]);

  /* ── Sync OI 1h hook data → ref (used by Grok context builder) ── */
  useEffect(() => {
    /* CLEARED, NOT LEFT ALONE, when there is no usable value (#1651). This used to `return` early,
       and `selectedCoin` is in the deps - so switching to a coin with no OI history left the ref
       holding the PREVIOUS coin's number, and the context builder below then sent it to the model
       as this coin's 1h open-interest change. A wrong number attributed to the wrong coin is worse
       than no number, and the model has no way to notice.

       The clear covers `loading` too, deliberately: `useOI1h` flips to loading the moment the coin
       changes, so this is the earliest point the stale value can be dropped. A read fired during
       that window is told '-' rather than the old coin's move. */
    if (oi1h.loading || oi1h.pct == null) { oi1hDataRef.current = { coin: oi1h.coin, pct: null, signal: '-' }; return; }
    // #1613: the AI read is told the 1h OI change with a trend text from the SAME hour (not the store's oiTrend, another window).
    const { txt } = oi1hSignal(oi1h.pct, oiTrend1h(oi1h.pct, oi1h.pricePct));
    oi1hDataRef.current = { coin: oi1h.coin, pct: oi1h.pct, signal: txt };
    /* `selectedCoin` IS GONE FROM THE DEPS ON PURPOSE, and legitimately: this effect no longer
       reads it. The stamp comes from `oi1h.coin`, which the hook sets from the coin it fetched, so
       the ref can only ever describe the snapshot it was written from (#1651, QA). Stamping the
       component's current coin was the bug this replaces - on an ETH to BTC switch that wrote
       { coin: BTC, pct: ETH's } and the guard let it through. */
  }, [oi1h.coin, oi1h.pct, oi1h.pricePct, oi1h.loading]);

  /* ── Sync EMA strategy → ref (used by Grok context builder) ── */
  useEffect(() => {
    if (!emaSignal.loading) emaSignalRef.current = emaSignal;
  }, [emaSignal]);
  /* A COIN SWITCH EMPTIES IT (PM's review, 2026-12-25): declared after the sync above, so on the switch's own render the previous coin's signal is written and then cleared; the next signal
     the hook delivers is the new coin's. The AI read never sends one coin's ribbon under another coin's name. */
  useEffect(() => { emaSignalRef.current = STRATEGY_LOADING; }, [selectedCoin]);

  /* ── Market Structure data callback - keeps ref in sync without re-renders ── */
  /* stamped with the coin the panel is showing now: its own run guard drops a previous coin's late answer, so a report that arrives is for this coin */
  const handleMsData = useCallback((d: MSData | null) => {
    msDataRef.current = d ? { coin: selectedCoin, d } : null;
  }, [selectedCoin]);

  /* ── Absorption Detector data callback ── */
  const handleAbsData = useCallback((d: AbsorptionData | null) => {
    absDataRef.current = d ? { coin: selectedCoin, d } : null;
  }, [selectedCoin]);


  /* ── Persist history in sessionStorage (survives nav away + back), under the account that made the reads ── */
  const historyOwner = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading) return;
    historyOwner.current = user?.id ?? null;
    try {
      const saved = readTabItem(ARENA_HIST_KEY, user?.id);
      // Rows stored before the #260 rename carry LONG/SHORT and would render as
      // FLAT-and-grey, turning a directional call the user made into "no view".
      // Kept as { at, rows } so a day-old history is not brought back; a copy saved as a bare list (the tab-only version) is taken as it is.
      const kept = saved ? JSON.parse(saved) as HistItem[] | { at: number; rows: HistItem[] } : null;
      const rows = Array.isArray(kept) ? kept : kept && Date.now() - kept.at < 24 * 3_600_000 ? kept.rows : [];
      setHistory(rows.map(h => ({ ...h, signal: normalizeSignal(h.signal) })));
    } catch { /* ignore */ }
  }, [user?.id, authLoading]);
  useEffect(() => {
    // An empty list is never written here: it is also what the page holds before the saved one is read. Clearing removes the copy itself.
    if (!user?.id || historyOwner.current !== user.id || history.length === 0) return;
    writeTabItem(ARENA_HIST_KEY, user.id, JSON.stringify({ at: Date.now(), rows: history }));
  }, [history]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Persist results cache in localStorage - purge entries older than 4h on load ── */
  const resultsOwner = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading) return;
    resultsOwner.current = user?.id ?? null;
    try {
      const saved = user?.id ? readAccountItem(ARENA_RESULTS_KEY, user.id) : localStorage.getItem(ARENA_RESULTS_KEY);
      if (!saved) setResultsCache({});
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Record<CoinId, CacheEntry>>;
        const now = Date.now();
        const fresh: Partial<Record<CoinId, CacheEntry>> = {};
        Object.entries(parsed).forEach(([k, v]) => {
          // Same #260 migration as the history above, and it matters more here:
          // this is the main result card, so a pre-rename cached result would
          // show the wrong verdict word and the wrong colour on the page's most
          // prominent element.
          if (v && now - v.result.analyzedAt < CACHE_MAX_AGE_MS) {
            fresh[k as CoinId] = { ...v, result: { ...v.result, signal: normalizeSignal(v.result.signal) } };
          }
        });
        setResultsCache(fresh);
      }
    } catch { /* ignore */ }
  }, [user?.id, authLoading]);
  useEffect(() => {
    if (!user?.id || resultsOwner.current !== user.id) return;
    writeAccountItem(ARENA_RESULTS_KEY, user.id, JSON.stringify(resultsCache));
  }, [resultsCache]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Cross-exchange funding data ── */
  type FundingRow = { coin: string; binance: number|null; bybit: number|null };
  const [fundingData, setFundingData] = useState<Record<string, FundingRow>>({});
  /* When the rates were last good, set only while the route answers with its last good table (`x-data-stale`, #1651). */
  const [fundingStaleAt, setFundingStaleAt] = useState<number | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const res  = await fetch('/api/funding');
        const json = await res.json();
        if (json.data) {
          const map: Record<string, FundingRow> = {};
          (json.data as FundingRow[]).forEach(r => { map[r.coin] = r; });
          setFundingData(map);
          setFundingStaleAt(staleAtFromHeaders(res.headers.get('x-data-stale'), res.headers.get('x-data-age-ms'), Date.now()));
        }
      } catch { /* silent */ }
    };
    load();
    let iv = setInterval(load, 60_000);
    const onVisibility = () => {
      if (document.hidden) {
        clearInterval(iv);
      } else {
        load();
        iv = setInterval(load, 60_000);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);

  /* ── Push notifications ──
     notifEnabled starts false (SSR-safe - Notification isn't available on the
     server, so reading it in a useState initializer would mismatch during
     hydration). This effect syncs it to the browser's actual, already-decided
     permission right after mount, so a returning user whose permission is
     already 'granted' sees the bell lit immediately instead of "off" and
     clickable again - which is what made it feel like it was asking twice. */
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'granted') setNotifEnabled(true);
  }, []);

  const notice = useNoticeToast();
  const enableNotifications = async () => {
    // #1042: an anti-fingerprinting extension's Notification stub passes
    // 'Notification' in window but has no requestPermission method - feature-
    // detect the method too, not just the object, same as app/settings/page.tsx.
    if (!('Notification' in window) || typeof Notification.requestPermission !== 'function') {
      notice.show(t('ARENA_ALERT_NOTIFS_UNSUPPORTED')); return;
    }
    if (Notification.permission === 'granted') { setNotifEnabled(true); return; }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') setNotifEnabled(true);
    else notice.show(t(notificationBlockedKey()));
  };

  const fireNotif = useCallback(async (title: string, body: string) => {
    if (!notifEnabled) return;
    /* lib/showNotice.ts: the unawaited showNotification could reject past this try, and `ready` never settles without a service worker. */
    await showNotice(title, { body, url: `/arena?coin=${selectedCoin}` });
  }, [notifEnabled, selectedCoin]);

  useEffect(() => {
    if (!notifEnabled) return;
    const coin = store.coins[selectedCoin];
    const sym  = selectedCoin.toUpperCase();
    const b30  = Math.floor(Date.now() / (30 * 60 * 1000));  // 30-min bucket
    const b1h  = Math.floor(Date.now() / (60 * 60 * 1000));  // 1-hour bucket
    const b2h  = Math.floor(Date.now() / (2  * 60 * 60 * 1000));
    const b4h  = Math.floor(Date.now() / (4  * 60 * 60 * 1000));

    const fire = (key: string, title: string, body: string) => {
      if (notifCooldown.current.has(key)) return;
      notifCooldown.current.add(key);
      fireNotif(title, body);
    };

    /* 1 - Extreme funding rate (30 min cooldown) */
    if (coin?.fundingRate != null) {
      const fr = coin.fundingRate * 100;
      if (Math.abs(fr) >= settings.fr_threshold)
        fire(`fund-${selectedCoin}-${b30}`,
          t('ARENA_NOTIF_FUNDING_TITLE', { coin: sym }),
          t('ARENA_NOTIF_FUNDING_BODY', {
            pct: `${fr >= 0 ? '+' : ''}${fr.toFixed(4)}`,
            suffix: fr > 0 ? t('ARENA_NOTIF_FUNDING_SUFFIX_LONG_RISK') : t('ARENA_NOTIF_FUNDING_SUFFIX_SHORT_SQUEEZE'),
          }));
    }

    /* 2 - Fear & Greed extreme (4 hour cooldown) */
    if (store.fng != null && (store.fng <= settings.fng_fear || store.fng >= settings.fng_greed))
      fire(`fng-${store.fng <= settings.fng_fear ? 'fear' : 'greed'}-${b4h}`,
        store.fng <= settings.fng_fear ? t('ARENA_NOTIF_FNG_TITLE_FEAR') : t('ARENA_NOTIF_FNG_TITLE_GREED'),
        /* AN EMPTY LABEL LEAVES NO STRAY "()" (off-site failing-text sweep, PM 2026-11-20): the label text puts {label} inside parentheses, so an empty value is dropped with its parentheses (works in every locale, no new label). */
        t('ARENA_NOTIF_FNG_BODY', {
          fng: store.fng, label: store.fngLabel,
          suffix: store.fng <= settings.fng_fear ? t('ARENA_NOTIF_FNG_SUFFIX_BOTTOM') : t('ARENA_NOTIF_FNG_SUFFIX_OVEREXTENDED'),
        }).replace(/\s*[(（]\s*[)）]/g, ''));

    /* 3 - CVD Divergence (1 hour cooldown) */
    if (coin?.cvdDivergence)
      fire(`cvd-${selectedCoin}-${coin.cvdDivergence}-${b1h}`,
        coin.cvdDivergence === 'bullish'
          ? t('ARENA_NOTIF_CVD_TITLE_BULL', { coin: sym })
          : t('ARENA_NOTIF_CVD_TITLE_BEAR', { coin: sym }),
        coin.cvdDivergence === 'bullish'
          ? t('ARENA_NOTIF_CVD_BODY_BULL')
          : t('ARENA_NOTIF_CVD_BODY_BEAR'));

    /* 4 - RSI 1h extreme (2 hour cooldown) */
    if (coin?.rsi1h != null) {
      if (coin.rsi1h >= settings.rsi_ob)
        fire(`rsi-ob-${selectedCoin}-${b2h}`,
          t('ARENA_NOTIF_RSI_OB_TITLE', { coin: sym }),
          t('ARENA_NOTIF_RSI_OB_BODY', { rsi: formatRsi(coin.rsi1h) }));
      else if (coin.rsi1h <= settings.rsi_os)
        fire(`rsi-os-${selectedCoin}-${b2h}`,
          t('ARENA_NOTIF_RSI_OS_TITLE', { coin: sym }),
          t('ARENA_NOTIF_RSI_OS_BODY', { rsi: formatRsi(coin.rsi1h) }));
    }

    /* 5 - Chart pattern detected (30 min cooldown) */
    if (coin?.chartPattern) {
      /* ONE NAME DECIDES BOTH THE TITLE AND THE TEXT (row 360): the first, which the text names, judged by lib/patterns.ts's table. */
      const shown = firstPattern(coin.chartPattern);
      const side = patternSide(shown);
      if (side === 'bull')
        fire(`pat-bull-${selectedCoin}-${b30}`,
          t('ARENA_NOTIF_PATTERN_BULL_TITLE', { coin: sym }),
          t('ARENA_NOTIF_PATTERN_BULL_BODY', { pattern: shown }));
      else if (side === 'bear')
        fire(`pat-bear-${selectedCoin}-${b30}`,
          t('ARENA_NOTIF_PATTERN_BEAR_TITLE', { coin: sym }),
          t('ARENA_NOTIF_PATTERN_BEAR_BODY', { pattern: shown }));
    }

    /* 6 - OI trend signal (1 hour cooldown) */
    if (coin?.oiTrend === 'strong_up')
      fire(`oi-sup-${selectedCoin}-${b1h}`,
        t('ARENA_NOTIF_OI_UP_TITLE', { coin: sym }),
        t('ARENA_NOTIF_OI_UP_BODY'));
    else if (coin?.oiTrend === 'strong_down')
      fire(`oi-sdn-${selectedCoin}-${b1h}`,
        t('ARENA_NOTIF_OI_DOWN_TITLE', { coin: sym }),
        t('ARENA_NOTIF_OI_DOWN_BODY'));

    /* 7 - Sentiment Extremes: F&G + FR + L/S all aligned (#20) */
    if (store.fng != null && coin?.fundingRate != null && coin?.longRatio != null) {
      const fng      = store.fng;
      const fr       = coin.fundingRate * 100;
      const longRat  = coin.longRatio * 100;  // e.g. 62.1
      const shortRat = 100 - longRat;
      // Bearish: all 3 screaming "longs overcrowded"
      if (fng >= 75 && fr >= 0.04 && longRat >= 60)
        fire(`sent-bear-${b4h}`,
          t('ARENA_NOTIF_SENTIMENT_BEAR_TITLE'),
          t('ARENA_NOTIF_SENTIMENT_BEAR_BODY', { fng, fr: fr.toFixed(3), longPct: longRat.toFixed(0) }));
      // Contrarian bullish: all 3 screaming "shorts overcrowded"
      if (fng <= 25 && fr <= -0.02 && longRat <= 40)
        fire(`sent-bull-${b4h}`,
          t('ARENA_NOTIF_SENTIMENT_BULL_TITLE'),
          t('ARENA_NOTIF_SENTIMENT_BULL_BODY', { fng, fr: fr.toFixed(3), shortPct: shortRat.toFixed(0) }));
    }

  }, [store, selectedCoin, notifEnabled, fireNotif, settings]);

  const gatherContext = (emaLoading: boolean): GrokContext => {
    const coin = store.coins[selectedCoin];
    const session = plainSessionName(getSessionName(new Date()));

    /* 15m technicals */
    /* THE THIRTEEN FIELDS THE SERVER ALSO SOURCES, formatted by the shared function so the two
       callers cannot drift (#1631 item 5). They were inline here; the expressions moved to
       lib/arenaContextFields.ts unchanged, and this page's output is identical.

       Shared rather than duplicated on purpose: each one is a sentence with interpretive text in
       it, and a server-side copy differing by a space or a threshold would change the prompt - and
       so the answer - with nothing failing. */
    const priceUnit = arenaPriceUnit(selectedCoin);   // the scale the Arena shows prices in (1000x contracts: the chart's unit); every price text below is in it
    const numberFields = arenaNumberFields(coin, priceUnit);


    /* CVD: the last closed hour (lib/cvdRule.ts). A coin with no Binance candles cannot have one, and the AI is told so rather than "-". */
    const cvdPossible = cvdSourceExists(selectedCoin);
    const cvd = !cvdPossible ? 'unavailable for this coin' : coin?.cvd != null
      ? cvdUsdText(coin.cvd) + (coin.cvd > 0 ? ' (net buying)' : ' (net selling)')
      : '-';
    const cvdDivergence = !cvdPossible ? 'unavailable for this coin' : cvdDivergenceText(coin?.cvdDivergence, coin?.cvd != null);

    /* Basis */
    /* No basis without a perpetual of its own (item W): a perpetual price equal to the price is the same quote twice, not a basis of 0. */
    const basis = coin?.perpPrice != null && coin?.price && coin.perpPrice !== coin.price
      ? (() => {
          const b = ((coin.perpPrice - coin.price) / coin.price) * 100;
          return b.toFixed(4) + '%' + (b > 0.05 ? ' (perp premium - bullish)' : b < -0.05 ? ' (perp discount - bearish)' : ' (neutral)');
        })()
      : '-';

    /* Fibonacci nearest */
    const fibNearest = coin?.high && coin?.low && coin.high > coin.low && coin?.price
      ? (() => {
          const fibs = computeFibLevels(coin.high, coin.low, coin.price);
          if (!fibs.length) return '-';
          const nearest = fibs.reduce((acc, f) => Math.abs(coin.price - f.price) < Math.abs(coin.price - acc.price) ? f : acc);
          return nearest.label + ' @ ' + priceText(nearest.price * priceUnit) + ' (' + nearest.dist + ')';
        })()
      : '-';

    /* Order book walls */
    const orderWalls = coin?.orderBidWalls && coin?.orderAskWalls
      /* #1631 B: decimals by size - maximumFractionDigits 0 printed every XRP wall as "$2". */
      ? 'Bid walls: ' + coin.orderBidWalls.map(w => priceText(w.price * priceUnit)).join(', ')
        + ' | Ask walls: ' + coin.orderAskWalls.map(w => priceText(w.price * priceUnit)).join(', ')
      : '-';

    /* Squeeze score */
    const sq = computeSqueezeScore(coin);
    /* AN UNKNOWN SCORE IS NOT 0 (data integrity): fewer than two inputs sends the word, never "0/100". */
    const squeezeScore = sq.enough ? sq.score + '/100 - ' + sq.label : 'unavailable';

    /* Options */
    const pcRatio = store.btcPcRatio != null
      ? store.btcPcRatio.toFixed(2) + (store.btcPcRatio > 1.2 ? ' (bearish - more puts)' : store.btcPcRatio < 0.7 ? ' (bullish - more calls)' : ' (neutral)')
      : '-';
    const maxPain = store.btcMaxPain != null
      ? '$' + store.btcMaxPain.toLocaleString() + (maxPainExpiryText(store.btcMaxPainExpiry) ? ` (expiry ${maxPainExpiryText(store.btcMaxPainExpiry)})` : '')
      : '-';

    /* Exchange net flow */
    const exchangeNetFlow = store.btcExchangeNetFlow != null
      ? signedUsd(store.btcExchangeNetFlow, 'M', 1)
        + (store.btcExchangeNetFlow > 50 ? ' (net flow into exchanges)' : store.btcExchangeNetFlow < -50 ? ' (net flow out of exchanges)' : ' (near zero)')
      /* Same dead fallback as liqLevels below, and beyond #637's literal
         scope - fixed anyway because leaving one of two identical instances
         in the same function is how the anti-chop toggle ended up with its
         background converted and its own boxShadow not. */
      : 'Not available';

    /* Stablecoin flow */
    /* #1631 C: the 7- and 30-day changes (DefiLlama), not the last poll, and a shrinking supply is never presented as dry powder. */
    const stablecoinFlow = store.stablecoinSupply != null
      ? '$' + store.stablecoinSupply.toFixed(1) + 'B'
        + (store.stablecoinChg7d != null ? ' | 7d ' + signedUsd(store.stablecoinChg7d, 'B', 1) : '')
        + (store.stablecoinChg30d != null ? ' | 30d ' + signedUsd(store.stablecoinChg30d, 'B', 1) : '')
        + (store.stablecoinChg30d == null ? ' (trend unknown - do not assume dry powder)'
          : store.stablecoinChg30d >= 0.5 ? ' (growing - fresh liquidity, dry powder)'
          : store.stablecoinChg30d <= -0.5 ? ' (SHRINKING - capital leaving, not dry powder)'
          : ' (flat - no new dry powder)')
      : '-';

    /* Liquidation levels */
    /* "Not available" rather than 'AI will search' (#637). The fallback was a
       standing instruction to go and look, and Quick mode has no tools to
       look with - so it spent tokens telling the model to do something it
       cannot do, and in Deep mode invited a web-searched number to stand in
       for our own missing data. That is the same reasoning that deleted the
       retail-sentiment block on 2026-07-31; its removal comment sits eight
       lines above the LIQUIDATION CLUSTERS header in lib/grok.ts and the
       pattern survived directly beneath it. */
    /* Sourced from LiqFeed since #814, not from store.btcLiqLevels. That array
       is permanently empty - Coinglass retired the v2 endpoints this called and
       the v4 migration is deferred until revenue (MarketProvider.tsx:927-946,
       pendings/PENDING.md:18) - so this line resolved to 'Not available' on
       EVERY Quick and Deep run, for every coin, since the API went away. The
       prompt has been carrying a section header with nothing under it.

       Two things this changes beyond filling it in: the clusters are the
       ANALYSED coin's rather than BTC's, which is what let the #637 caveat come
       out of the header in lib/grok.ts, and they are REALIZED rather than the
       predicted levels the old vendor sold.

       'Not available' still has to be reachable and it is - a fresh session has
       watched no liquidations, so it has no 24h window, and a stated absence is
       the honest answer rather than a bug to design away. */
    const liqClustersText = formatClustersForPrompt(arenaLiqClusters, selectedCoin);
    const liqLevels = liqHistPartial && liqClustersText !== 'Not available' ? `${liqClustersText} (24h history incomplete)` : liqClustersText;

    /* BTC dom trend */
    const btcDomTrend = store.btcDomHistory && store.btcDomHistory.length >= 3
      ? (() => {
          const h = store.btcDomHistory;
          const trend = h[h.length - 1] - h[0];
          return (store.btcDom?.toFixed(2) ?? '') + '%'
            + (trend > 0.3 ? ' rising' : trend < -0.3 ? ' falling' : ' flat')
            + (store.btcDomAt != null ? `, read ${ageText(Date.now() - store.btcDomAt)} ago` : '');
        })()
      : (store.btcDom != null ? store.btcDom.toFixed(2) + '%' + (store.btcDomAt != null ? `, read ${ageText(Date.now() - store.btcDomAt)} ago` : '') : '-');

    /* Sector rotation - BTC vs the alt complex */
    const sectorRotation = computeSectorRotation(store, selectedCoin).line;

    /* Volume Profile POC */


    /* Coinbase Premium */
    const cbPremium = store.cbPremium != null && store.cbPremiumPct != null
      ? signedUsd(store.cbPremium, '', 1)
        + ' (' + (store.cbPremiumPct >= 0 ? '+' : '') + store.cbPremiumPct.toFixed(3) + '%)'
        + (store.cbPremiumPct > 0.05  ? ' - Coinbase above Binance'
        :  store.cbPremiumPct < -0.05 ? ' - Coinbase below Binance'
        :                               ' - near zero')
      : '-';


    /* OI Trend vs Price */
    const OI_TREND_LABELS: Record<string, string> = {
      strong_up:   'strong_up: open interest rising while price rises',
      strong_down: 'strong_down: open interest rising while price falls',
      weak_up:     'weak_up: open interest falling while price rises',
      weak_down:   'weak_down: open interest falling while price falls',
    };
    const oiTrend = coin?.oiTrend ? OI_TREND_LABELS[coin.oiTrend] : '-';

    /* GEX (Gamma Exposure) */
    const btcGex = (() => {
      const net = store.btcNetGex;
      const flip = store.btcGexFlip;
      if (net == null) return 'Calculating…';
      const absN = Math.abs(net);
      const netStr = (net >= 0 ? '+' : '−') + '$' + (absN >= 1e9 ? (absN / 1e9).toFixed(2) + 'B' : (absN / 1e6).toFixed(0) + 'M');
      const regime = net >= 0
        ? 'Dealers net LONG gamma'
        : 'Dealers net SHORT gamma';
      const flipStr = flip ? ` | Flip level: $${flip.toLocaleString()}` : '';
      const topStrike = store.btcGexLevels.length > 0
        ? store.btcGexLevels.reduce((a, b) => Math.abs(a.gex) > Math.abs(b.gex) ? a : b)
        : null;
      const pinStr = topStrike ? ` | Pin strike: $${topStrike.strike.toLocaleString()}` : '';
      return `${netStr} - ${regime}${flipStr}${pinStr}`;
    })();

    /* Macro */
    // #1631 A: the oil move, not only the level - check 2's oil shock was a CHANGE the prompt never showed.
    const oilPrice  = store.oilPrice  != null ? '$' + store.oilPrice.toFixed(2)  + '/bbl' + (store.oilChg != null ? ` (${store.oilChg >= 0 ? '+' : ''}${store.oilChg.toFixed(2)}% 1d)` : '') : '-';
    /* #1631 A: spot ETF net flows by US trading day, newest first, each with its date - a +$526.7M day was missed or cited undated. */
    const etfDaysText = (days: Array<{ date: string; flowM: number }> | null) =>
      days && days.length > 0 ? days.map(d => `${d.date} ${signedUsd(d.flowM, 'M', 1)}`).join(' | ') : 'unavailable';
    /* #1631 C: both 10-year yields, each labelled. store.bonds10y was never filled, so this line always read "-"; it is now the nominal
       10Y (Yahoo ^TNX, what a trader means by "the 10Y"), and the real yield (FRED DFII10, #311) is its own line. A missing one says so. */
    const bonds10y  = store.bonds10y != null
      ? store.bonds10y.toFixed(2) + '%' + (store.bonds10yChgBp != null ? ` (${store.bonds10yChgBp >= 0 ? '+' : ''}${store.bonds10yChgBp}bp 1d)` : '')
      : 'unavailable';
    const real10y   = store.real10y ? store.real10y.note : 'unavailable';
    const dxyLine   = store.dxy       != null ? store.dxy.toFixed(2) + (store.dxyChg != null ? ' (' + (store.dxyChg >= 0 ? '+' : '') + store.dxyChg.toFixed(2) + '%)' : '') + (store.dxyChg != null && store.dxyChg > 0.2 ? ' → BTC headwind' : store.dxyChg != null && store.dxyChg < -0.2 ? ' → BTC tailwind' : '') : '-';
    const spxLine   = store.spx       != null ? store.spx.toLocaleString(undefined, { maximumFractionDigits: 0 }) + (store.spxChg != null ? ' (' + (store.spxChg >= 0 ? '+' : '') + store.spxChg.toFixed(2) + '%)' : '') + (store.spxChg != null && store.spxChg > 0.3 ? ' → risk-on' : store.spxChg != null && store.spxChg < -0.5 ? ' → risk-off' : '') : '-';
    const goldLine  = store.gold      != null ? '$' + store.gold.toLocaleString(undefined, { maximumFractionDigits: 0 }) + (store.goldChg != null ? ' (' + (store.goldChg >= 0 ? '+' : '') + store.goldChg.toFixed(2) + '%)' : '') : '-';

    /* Upcoming events + recently released */
    const now = Date.now();
    const recentlyReleased = econEvents
      // PM's audit of #1668: NewsProvider keeps released events for 24 h, so the window says 24 h (it claimed 72 h it never had).
      .filter(e => { const lh = (e.dt.getTime() - now) / 3600000; return lh >= -24 && lh < 0; })
      .sort((a, b) => b.dt.getTime() - a.dt.getTime())
      .slice(0, 6)
      .map(e => {
        const hoursAgo = Math.round((now - e.dt.getTime()) / 3600000);
        const timeLabel = hoursAgo < 2 ? `${Math.round((now - e.dt.getTime()) / 60000)}m ago` : `${hoursAgo}h ago`;
        const actualStr = e.actual ? ` → ACTUAL: ${e.actual}` : ' → result pending/not yet in feed';
        const estStr = e.estimate ? ` | Est: ${e.estimate}` : '';
        const prevStr = e.previous ? ` | Prev: ${e.previous}` : '';
        // #1631 A: the UTC time beside the age, so a catalyst built on it can be dated.
        return `✅ RELEASED (${utcStamp(e.dt.getTime())}, ${timeLabel}): ${e.name}${actualStr}${estStr}${prevStr}`;
      })
      .join('\n');
    const upcomingList = econEvents
      .filter(e => { const lh = (e.dt.getTime() - now) / 3600000; return lh > 0 && lh < 48; }).slice(0, 6)
      .map(e => `UPCOMING: ${e.name} (${utcStamp(e.dt.getTime())}, impact: ${e.impact})${e.estimate ? ' | Est: ' + e.estimate : ''}`)
      .join('\n')
      /* PM's audit of #1668: "none" only from a calendar that loaded and is fresh. Unloaded or stale is unavailable - never an empty week. */
      || (!eventsLoaded ? 'Calendar unavailable (not loaded) - do not assume there are no events'
        : econStale ? 'Calendar unavailable (stale) - do not assume there are no events'
        : 'None in next 48h');
    const upcoming = [recentlyReleased, upcomingList].filter(Boolean).join('\n');

    /* Liquidation cascade size (#30) */
    const ca = store.cascadeAlert;
    const cascadeLine = ca && (Date.now() - ca.ts < 4 * 60 * 60 * 1000)
      ? `${ca.side} cascade on ${ca.coin} - $${(ca.totalUsd / 1e6).toFixed(1)}M liquidated (${Math.floor((Date.now() - ca.ts) / 60000)}m ago)`
      : noCascadeLine(store.liqWatchSince, Date.now());

    /* Whale net flow - last 1h for selected coin (#29) */
    const nowSec = Math.floor(Date.now() / 1000);
    const coinSym = selectedCoin.toUpperCase();
    const recentWhales = whaleAlerts.filter(w => w.symbol === coinSym && nowSec - w.ts < 3600);
    const whaleFlow = (() => {
      /* THE WHALE FEED COVERS EVERY COIN BINANCE LISTS PLUS HYPE (path 19: this said BTC/ETH only, while the Whale Tracker and the alerts watch 47 coins). */
      if (!(BINANCE_SYMS as Record<string, string | undefined>)[selectedCoin] && selectedCoin !== 'hype') return 'Whale trades are not collected for this coin';
      if (recentWhales.length === 0) return `No whale trades (>$${WHALE_USD_THRESHOLD / 1000}K) seen in the last 1h`;
      let buyUsd = 0, sellUsd = 0, buyCount = 0, sellCount = 0;
      recentWhales.forEach(w => {
        if (w.side === 'BUY')  { buyUsd  += w.usdValue; buyCount++;  }
        else                   { sellUsd += w.usdValue; sellCount++; }
      });
      const net = buyUsd - sellUsd;
      const f = (v: number) => v >= 1e6 ? `$${(v/1e6).toFixed(1)}M` : `$${(v/1e3).toFixed(0)}K`;
      return `Net ${net >= 0 ? 'BUY' : 'SELL'} ${f(Math.abs(net))} - ${buyCount} buys (${f(buyUsd)}) vs ${sellCount} sells (${f(sellUsd)}) · ${recentWhales.length} whale trades >$${WHALE_USD_THRESHOLD / 1000}K in last 1h`;
    })();

    /* Cross-exchange funding */
    const cf = fundingData[selectedCoin];
    const crossExchangeFunding = cf
      ? (() => {
          const fmt = (v: number | null) => v !== null ? (v >= 0 ? '+' : '') + (v * 100).toFixed(4) + '%' : '-';
          const vals = [cf.binance, cf.bybit].filter((v): v is number => v !== null);
          const avg  = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
          const divergent = avg !== null && [cf.binance, cf.bybit]
            .some(v => v !== null && Math.abs(v - avg) * 100 >= 0.02);
          /* THE APP'S OWN BANDS (lib/fundingBands.ts), the same words as the Funding page: it called +0.01% (the exchanges' default rate) "mild crowding" and waited for -0.05% before "extreme" short crowding (path 19). */
          const band = avg === null ? null : fundingBandOf(avg);
          const sentiment = band === null ? '' : band === 'heavyPos' ? ' - longs paying heavily'
            : band === 'mildPos' ? ' - longs paying'
            : band === 'heavyNeg' ? ' - shorts paying heavily'
            : band === 'mildNeg' ? ' - shorts paying'
            : ' - neutral';
          const aged = fundingStaleAt != null ? ` (rates last read ${Math.max(1, Math.round((Date.now() - fundingStaleAt) / 60_000))} min ago)` : '';
          return `Binance ${fmt(cf.binance)} | Bybit ${fmt(cf.bybit)} | Avg ${fmt(avg)}${sentiment}${divergent ? ' · DIVERGENCE: exchanges differ - flow imbalance' : ''}${aged}`;
        })()
      : '-';

    return {
      coin: selectedCoin.toUpperCase() + '/USDT',
      // #1631 B: toLocaleString() keeps at most 3 decimals, so a PEPE-sized price read "$0".
      /* The thirteen server-sourced fields. Spread FIRST so a later key in this object would
         visibly override one rather than doing it silently - see SERVER_SOURCED_FIELDS. */
      ...numberFields,
      fundingRate: coin?.fundingRate != null ? classifyFunding(coin.fundingRate).label : '-',
      openInterest: coin?.oi != null ? '$' + (coin.oi / 1e9).toFixed(2) + 'B' : '-',
      fearGreed: store.fng != null ? store.fng + ' (' + store.fngLabel + ')' + (store.fngAsOf != null ? `, read ${ageText(now - store.fngAsOf)} ago` : '') : '-',
      btcDominance: btcDomTrend,
      session, clusters: '-',
      // #1631 A: each headline with its UTC time, age and source, newest first - a catalyst taken from it can be dated and attributed.
      /* THE PICKED COIN'S HEADLINES FIRST, THEN THE MARKET'S NEWEST, 15 IN ALL (row 242; lib/coinNews.ts says what counts as "about" a coin). No headline
         about the coin is said plainly, so the read cannot make one up. */
      news: latestNews.length > 0
        ? coinNewsText(selectedCoin, latestNews, now, 15, cryptoWeek)
        : alertsLoaded ? 'No recent alerts' : 'News feed unavailable (not loaded) - do not assume there is no news',
      oilPrice, bonds10y, real10y, upcomingEvents: upcoming,
      etfFlows: etfDaysText(store.etfFlowDays), ethEtfFlows: etfDaysText(store.ethEtfFlowDays),
      cvd, cvdDivergence, basis, fibNearest, orderWalls, squeezeScore,
      pcRatio, maxPain, btcGex,
      exchangeNetFlow, stablecoinFlow, liqLevels, btcDomTrend, sectorRotation,
      // Placeholder: needs candles, which this synchronous builder has no
      // access to. Overridden at the call site once they are fetched, the same
      // way rsiDaily is - see the gatherContext() spread below.
      structureBreak: '-',
      dxyLine, spxLine, goldLine,
      cbPremium, oiTrend, crossExchangeFunding,
      cascadeLine, whaleFlow,
      distribution: (() => {
        if (!coin?.price) return '-';
        const res = computeDistributionScore(distInputsFromCoin(coin, belowVwapHeld));
        if (!res) return 'Not applicable - no 24h run-up (profit-taking needs prior strength)';
        /* #661: a partial score says so here too. This string is read as a
           conclusion - "62/100 - Distribution" - and 55 of those 100 points sit
           behind `!= null` guards, so a gap can turn a genuine Distribution
           into Quiet. Appended only when incomplete, and the score is a floor:
           every branch is `score += N`, so the missing inputs could only have
           raised it. */
        const gap = res.inputsPresent < res.inputsTotal
          ? ` (from ${res.inputsPresent} of ${res.inputsTotal} inputs)` : '';
        return `${res.score}/100 - ${res.label}${gap}${res.reasons.length ? ' · ' + res.reasons.join(', ') : ''}`;
      })(),
      setupScan: (() => {
        const sq = computeSqueezeScore(coin);
        const oiChip  = coin?.oiTrend   ? { strong_up: 'Open Int ↑↑', weak_up: 'Open Int ↑', weak_down: 'Open Int ↓', strong_down: 'Open Int ↓↓' }[coin.oiTrend] ?? 'Open Int -' : 'Open Int -';
        const cvdChip = !cvdSourceExists(selectedCoin) ? 'CVD unavailable' : coin?.cvdDivergence === 'bullish' ? 'CVD ↑' : coin?.cvdDivergence === 'bearish' ? 'CVD ↓' : 'CVD -';
        const tkr     = coin?.takerBuyRatio != null ? 'Tkr ' + (coin.takerBuyRatio * 100).toFixed(0) + '%' : 'Tkr -';
        const rsi     = coin?.rsi14 != null ? 'RSI ' + Math.round(coin.rsi14) : 'RSI -';
        return `${sq.enough ? `Score ${sq.score}/100 · ${sq.label}` : 'Score unavailable'} · ${oiChip}, ${cvdChip}, ${tkr}, ${rsi}`;
      })(),
      oi1hChange: (() => {
        const { coin: stampedCoin, pct, signal } = oi1hDataRef.current;
        /* A FIGURE FOR ANOTHER COIN IS NOT A FIGURE FOR THIS ONE. The model cannot tell, and the
           read it writes looks exactly as confident either way. */
        if (stampedCoin !== selectedCoin) return '-';
        if (pct == null) return '-';
        return (pct >= 0 ? '+' : '') + pct.toFixed(2) + '% · ' + signal;
      })(),
      marketStructure: (() => {
        const ms = msDataRef.current?.coin === selectedCoin ? msDataRef.current.d : null;
        if (!ms) return '-';
        let s = ms.bias;
        if (ms.lastEvent) {
          const le = ms.lastEvent;
          s += ` · Last: ${le.type} ${le.dir} @ ${currencyPrefix(selectedCoin)}${fmtPrice(le.price)} (${le.candlesAgo === 0 ? 'current' : le.candlesAgo + 'c ago'})`;
          if (le.type === 'CHoCH') s += ' - STRUCTURE FLIP';
        }
        if (ms.lastSwingHigh != null) s += ` · SH ${currencyPrefix(selectedCoin)}${fmtPrice(ms.lastSwingHigh)}`;
        if (ms.lastSwingLow  != null) s += ` · SL ${currencyPrefix(selectedCoin)}${fmtPrice(ms.lastSwingLow)}`;
        return s;
      })(),
      absorptionScore: (() => {
        const ab = absDataRef.current?.coin === selectedCoin ? absDataRef.current.d : null;
        if (!ab || ab.label === 'None') return 'None';
        let s = `${ab.label} ${ab.type === 'accumulation' ? 'ACCUMULATION' : ab.type === 'distribution' ? 'DISTRIBUTION' : ''} (${ab.score}/100)`;
        if (ab.duration > 0) {
          const m = ab.durationMin;
          s += ` · ${ab.duration} candles (~${m < 60 ? m + 'm' : Math.floor(m/60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '')})`;
        }
        if (ab.nearLevel) s += ` · ${ab.nearLevel}`;
        if (ab.mtfConfirmed) s += ' · 1H CONFIRMED';
        return s;
      })(),
      yenWatch: jpyUsd == null ? '-'
        : jpyUsd >= 160
          ? `${jpyUsd.toFixed(2)} - at or above 160.`
          : jpyUsd >= 158
            ? `${jpyUsd.toFixed(2)} - between 158 and 160`
            : `${jpyUsd.toFixed(2)} - below 158`,
      /* The card's own sentence, verbatim. Rewording it for the prompt would
         give the model a second vocabulary for one fact, and a user reading the
         dashboard and the AI answer would see two claims instead of one. */
      perpSpot: perpSpotRef.current?.explanation ?? 'Perps vs spot could not be measured for this coin.',
      /* #1347 item 5: emaSignalRef (below) freezes at the last resolved
         value while emaSignal.loading is true (:704-705) - correct on its
         own, so a coin/TF switch doesn't flash "no data" for one render.
         But nothing downstream checked emaSignal.loading before reading the
         ref, so on a coin or TF change the prompt asserted the PREVIOUS
         coin/TF's EMA technicals as present-tense fact for the one now
         selected, with no caveat. One label at the top of the bundle, not
         four (emaStrategy/emaATR/ema50Slope/waveTrend all derive from the
         same frozen ref for the same reason) - repeating it per field would
         be noise for one root cause.

         `emaLoading` is an ARGUMENT, not `emaSignal.loading` read here.
         This function is only ever called from inside `readMarket`, a
         useCallback whose dependency array does not list `emaSignal`, and
         the hook flips to loading in an effect - one render AFTER the
         coin/TF change that recreates that callback. Reading it from the
         closure therefore captured `false` and only turned true if an
         unrelated `store` tick happened to recreate the callback first
         (observed on the built app: caveat present in 1 of 8 reads made
         while EMA was provably loading; 3 of 3 once ticks had intervened).
         That is #1347 item 1's shape - a memoised callback's freshness
         riding on websocket traffic - so it is passed in from the click
         handler, whose closure is fresh at click time, exactly as
         `selection` is. */
      emaStrategy: (emaLoading
        ? '[Still loading EMA technicals for the current coin/timeframe - the line below is the PREVIOUS selection\'s, not this one\'s] '
        : '') + strategyToGrokLine(emaSignalRef.current, readTf),
      // #1631 B: decimals by size - toFixed(2) printed a small coin's 35% buffer as "$0.00".
      emaATR: emaSignalRef.current.atrLast != null
        ? `ATR(14) = ${priceText(emaSignalRef.current.atrLast)} · 35% buf = ${priceText(emaSignalRef.current.atrLast * 0.35)} min clearance above/below EMA50`
        : '-',
      ema50Slope: (() => {
        const s = emaSignalRef.current.ema50Slope;
        if (s == null) return '-';
        const pct = (s * 100).toFixed(3);
        const label = s > 0.001 ? 'RISING - bullish slope confirmed' : s < -0.001 ? 'FALLING - bearish slope confirmed' : 'FLAT - ranging market, slope filter fails';
        return `${pct}% over 5 bars - ${label}`;
      })(),
      waveTrend: (() => {
        const c = emaSignalRef.current.conditions.find(x => x.label === 'WaveTrend Confirming');
        if (!c) return '-';
        return `${c.pass === true ? 'CONFIRMING' : c.pass === false ? 'NOT CONFIRMING' : 'N/A'} - ${c.detail}`;
      })(),
    };
  };

  // `mode`, `force` and `emaLoading` carry no defaults on purpose: the one
  // caller (runStrategy) passes all of them, and a default `emaLoading` of
  // false would make a future caller that forgets it indistinguishable from
  // one that checked and found EMA resolved - the same "dropped argument
  // reads as a deliberate empty one" shape as #1347 item 11.
  const readMarket = useCallback(async (selection: readonly string[], mode: 'quick' | 'deep', force: boolean, emaLoading: boolean, strategy: string | null) => {
    // #1309 item 24: the toolbar's own Quick/Deep buttons are `disabled`
    // while a read is running, but StrategyPanel's copies of the same three
    // buttons (wired through runStrategy below) were not - a click there
    // while one call was already in flight started a second paid AI call.
    // Guarding here, not just on a button's `disabled` prop, protects every
    // caller of readMarket, not only the ones a reviewer remembers to check.
    if (readInFlightRef.current) { console.info('[arena] read skipped: another read is in flight'); return; }
    readInFlightRef.current = true;
    const binanceSym = BINANCE_SYMS[selectedCoin] as string | undefined;
      /* BYBIT FROM THE UNIVERSE, BINANCE LEFT ON THE EDITORIAL MAP, and the asymmetry is the point
         (#1263). Bybit is the primary here and `venueSymbols` covers all 462, so a non-core coin now
         gets data. The Binance call below is `source=binance` - SPOT - and the universe has no
         spot-verified column: `venueSymbols().binance` is a FUTURES symbol, which the spot allowlist
         refuses by design (#2127). Passing it would manufacture a request that can never succeed and
         call it a fallback, which is the `SPXUSDT` defect the klines route documents. So a non-core
         coin is served by Bybit and simply has no spot fallback, exactly as `fet` has none today. */
    const bybitSym   = venueSymbols(selectedCoin).bybit as string | undefined;
    if (!binanceSym && !bybitSym) {
      setReadError(t('ARENA_ERROR_NO_DATA_SOURCE', { coin: selectedCoin.toUpperCase() })); setReadErrorCoin(selectedCoin); setReadProLocked(false); setReadCanRetry(false);
      readInFlightRef.current = false;
      return;
    }

    /* UN-HIDE FIRST, BEFORE THE CACHE CHECK (#278).
     *
     * Dismiss means "hide this one now", not "stop showing me results", so ANY
     * new analysis brings the card back - including one served from cache.
     *
     * The position is the entire fix. This clear used to live below the cache
     * check and below the early return, which broke it twice over:
     *
     *   - a CACHE HIT returned before ever reaching it, so asking for a fresh
     *     read on a dismissed coin appeared to do nothing at all;
     *   - a dismiss landing AFTER this point was never undone, so a result the
     *     user was waiting for arrived and rendered nothing. They spent a Grok
     *     call and saw no output.
     *
     * The early return above it is correct and stays - serving a fresh cached
     * result without a Grok call is the right behaviour. The bug was reading
     * "serve cache silently" as "change nothing", when exactly one thing had to
     * change. */
    setDismissedResults(prev => {
      if (!prev.has(selectedCoin)) return prev;
      const next = new Set(prev);
      next.delete(selectedCoin);
      return next;
    });

    // ── Cache check - skip API call if result is fresh and price hasn't moved >0.5% ──
    // Quick accepts any cached result (Quick or Deep).
    // Deep only accepts a cached Deep result - clicking Deep always re-fetches if last was Quick.
    if (!force) {
      const currentPrice = store.coins[selectedCoin]?.price ?? 0;
      const entry = resultsCache[selectedCoin];
      /* A read made with another picked strategy is not served for this one (the read names the strategy it was given). */
      if (entry && entry.mode === mode && entryLocale(entry) === locale && (entry.strategyAtAnalysis ?? null) === strategy) {
        const ageSecs  = (Date.now() - entry.result.analyzedAt) / 1000;
        const pricePct = currentPrice > 0
          ? Math.abs(currentPrice - entry.priceAtAnalysis) / currentPrice * 100
          : 0;
        /* ROW 378: nor a read made with other indicators or settings than the ones asked for (readIndicatorsChanged, the "Settings changed" line's own answer) */
        if (ageSecs < getCacheTTL() / 1000 && pricePct < PRICE_MOVE_PCT && entry.result.tf === readTf && !readIndicatorsChanged(entry, selection, settingsSig)) {
          readInFlightRef.current = false;
          console.info('[arena] read served from the cached one (fresh, price within 0.5%)');
          return; // serve cache silently - no banner, no state change
        }
      }
    }

    console.info(`[arena] read: started (${mode})`);
    /* THE PRICE THE READ WAS ASKED AT, not where it ended: a Deep read takes up to 200 s, and counting its own move as zero hid exactly the move the card should report (#1651 AI read hunt). */
    const priceAtStart = store.coins[selectedCoin]?.price ?? 0;
    setReadMode(mode); setReadErrorCoin(selectedCoin);
    setReadLoading(true); setReadError(''); setReadProLocked(false); setReadCanRetry(false); setReadLimitHit(false);

    /* EVERY ERROR THE CUSTOMER SEES REACHES US (lib/shownErrors.ts): the read catches its own failures and only draws them, so GlitchTip heard nothing when production showed "Bybit data unavailable". The key is the label of the line drawn. A limit or a plan lock is the customer's own situation, not a failure, and is not reported. */
    const shown = (key: string, source?: string) => reportShownError('arena-read', key, { coin: selectedCoin, tf: readTf, source });
    try {
      // Step 1 - fetch candles (Binance preferred; fall back to Bybit for HYPE etc.)
      setReadStep(t('ARENA_STEP_READING_CHART'));
      let raw: (string|number)[][];
      /* Bybit klines: interval uses numbers (1, 5, 15, 30, 60, 240) or 'D'; response is newest-first. #1080: the retry is shared with every other Bybit-klines caller (lib/bybitKlines.ts); exhaustion throws into this function's catch. */
      const fromBybit = async (): Promise<(string|number)[][]> => {
        const bybitInterval = readTf === '1m' ? '1' : readTf === '5m' ? '5' : readTf === '30m' ? '30' : readTf === '15m' ? '15' : readTf === '1h' ? '60' : readTf === '2h' ? '120' : readTf === '4h' ? '240' : 'D';
        if (!bybitSym) throw new Error(t('ARENA_ERROR_NO_DATA_SOURCE', { coin: selectedCoin.toUpperCase() }));
        const d = await fetchBybitKlinesRetry(bybitSym, bybitInterval, 300, { attemptTimeoutMs: 20_000 });
        if (d === null) throw Object.assign(new Error(t('ARENA_ERROR_BYBIT_API')), { shownKey: 'ARENA_ERROR_BYBIT_API', shownSource: 'bybit' });
        return [...(d.result?.list ?? [])].reverse(); // oldest-first to match Binance
      };
      if (binanceSym) {
        /* A BAD BINANCE ANSWER TRIES BYBIT BEFORE GIVING UP (audit A4, owner's feature-freeze order): the chart and the EMA card already fall back across venues; the read used to throw "Binance data unavailable" with a working Bybit symbol on hand. */
        try {
          /* ROW 366: the coin's one market, the perpetual (lib/candleMarket.ts), the candles the chart, its marks and the alerts read. */
          const r = await fetch(`/api/market/klines?source=binance-futures&symbol=${binanceSym}&interval=${readTf}&limit=300`, { signal: deadlineSignal(20_000) });
          if (!r.ok) throw Object.assign(new Error(t('ARENA_ERROR_BINANCE_API')), { shownKey: 'ARENA_ERROR_BINANCE_API', shownSource: 'binance-futures' });
          let bodyTimer; // plain JavaScript on purpose: readBybitFallback2679 runs this block as it is written
          try {
            raw = await Promise.race([r.json(), new Promise((_, reject) => { bodyTimer = setTimeout(() => reject(Object.assign(new Error(t('ARENA_ERROR_BINANCE_API')), { shownKey: 'ARENA_ERROR_BINANCE_API', shownSource: 'binance-futures' })), 12_000); })]);
          } finally { clearTimeout(bodyTimer); }
        } catch (e) {
          if (!bybitSym) throw e;
          raw = await fromBybit();
        }
      } else {
        raw = await fromBybit();
      }
      // k[0]=time k[1]=open k[2]=high k[3]=low k[4]=close k[5]=vol - same index for both
      const candles = raw.map(k => ({ t: Number(k[0]), o: Number(k[1]), h: Number(k[2]), l: Number(k[3]), c: Number(k[4]), v: Number(k[5]) }));
      const closes  = candles.map(c => c.c);
      const vis     = candles.slice(-80);
      const ema9    = calcEMA(closes, 9).at(-1) ?? null;
      const sma200  = calcSMA(closes, 200).at(-1) ?? null;
      // #1626 C: CLOSED candles only (the newest chart candle is still forming).
      const rsi     = calcRSI(closes.slice(0, -1), 14).at(-1) ?? null;
      // Include volume so AI can detect drying-up volume (exhaustion signal)
      // #1631 B (PM audit): decimals by size - a fixed 4 printed every PEPE candle as O:0.0000 H:0.0000 L:0.0000 C:0.0000.
      const recent20 = vis.slice(-15).map(c => `O:${priceDigits(c.o)} H:${priceDigits(c.h)} L:${priceDigits(c.l)} C:${priceDigits(c.c)} V:${c.v >= 1e6 ? (c.v/1e6).toFixed(2)+'M' : c.v >= 1e3 ? (c.v/1e3).toFixed(1)+'K' : c.v.toFixed(0)}`).join(' | ');
      const detectedPatterns = detectPatterns(vis);
      // Structure read from the same candles already in hand - no extra fetch.
      // Deliberately independent of the EMA ribbon: the prompt is told to
      // surface a disagreement between the two rather than quietly pick one.
      /* CLOSED CANDLES ONLY (PM's review, 2026-12-25): a break on the forming candle can undo itself before it closes. */
      const structureBreak = describeStructureSignal(latestStructureSignal(
        dropFormingBy(candles, c => c.t, TF_MS[readTf], Date.now() - CLOSE_SKEW_MS).map(c => ({ timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v })),
      ), currencyPrefix(selectedCoin));
      const chartData: ChartData = {
        tf: readTf, ema9, sma200, rsi, recent20,
        hi: Math.max(...vis.map(c => c.h)),
        lo: Math.min(...vis.map(c => c.l)),
        lastClose: vis[vis.length - 1].c,
        detectedPatterns: detectedPatterns || undefined,
      };

      console.info(`[arena] read: chart candles in (${candles.length})`);
      // Step 1.5 - fetch daily RSI (parallel, silent fail)
      let rsiDailyStr = '-';
      try {
        if (binanceSym) {
          // #1626 C: 120 daily candles (Wilder needs the history), CLOSED ones only (Binance rows carry their close time at index 6).
          const dr = await fetch(`/api/market/klines?source=binance-futures&symbol=${binanceSym}&interval=1d&limit=120`, { signal: deadlineSignal(20_000) });
          const dd = await dr.json() as (string|number)[][];
          const nowMs = Date.now();
          const dc = dd.filter(k => Number(k[6]) < nowMs).map(k => Number(k[4]));
          const dv = calcRSI(dc, 14).at(-1);
          if (dv != null) rsiDailyStr = dv.toFixed(1) + (dv >= 70 ? ' (Overbought)' : dv <= 30 ? ' (Oversold)' : ' (Neutral)');
        } else if (bybitSym) {
          // #1080: retry shared with every other Bybit-klines caller (see
          // lib/bybitKlines.ts). Exhaustion throws into this block's own
          // immediately-enclosing catch below - stays "silent fail" exactly
          // as before, rsiDailyStr just stays '-'. NOT a plain `return` -
          // this block sits inside the same function as the outer try at
          // the top of this handler, so `return` here would exit the whole
          // read early instead of just skipping the daily-RSI line.
          const d = await fetchBybitKlinesRetry(bybitSym, 'D', 121, { attemptTimeoutMs: 20_000 });
          if (d === null) throw new Error('Bybit daily RSI klines failed after retry');
          // Newest-first, and the first row is today's forming candle: drop it.
          const dc = [...(d.result?.list ?? [])].slice(1).reverse().map(k => parseFloat(k[4]));
          const dv = calcRSI(dc, 14).at(-1);
          if (dv != null) rsiDailyStr = dv.toFixed(1) + (dv >= 70 ? ' (Overbought)' : dv <= 30 ? ' (Oversold)' : ' (Neutral)');
        }
      } catch { /* silent */ }

      console.info('[arena] read: daily RSI step done');
      // Step 2 - gather 34 market signals
      setReadStep(t('ARENA_STEP_READING_MARKET'));
      const ctx = { ...gatherContext(emaLoading), rsiDaily: rsiDailyStr, structureBreak };

      // Step 3 - ask Grok via server proxy (key hidden, rate-limited)
      setReadStep(mode === 'quick' ? t('ARENA_STEP_QUICK_ANALYSIS') : t('ARENA_STEP_SEARCHING_LIVE'));
      /* THE SELECTION REACHES THE READ (#930), now as IDENTIFIERS rather than as
         a sentence. This used to assemble the whole prompt here and post the
         text; #1631 item 5 moved that to the server, because a prompt built in
         the browser is one the route's coin and timeframe gates cannot check -
         they could only read the labels sent beside it. The sentences telling
         the model to weigh these indicators are instructions, not data, so they
         moved with the rest of the prompt (lib/grok.ts buildArenaPrompt).

         An empty selection still adds no sentence at all - that is the default
         "let the read choose" behaviour, not an omission. It is decided by
         describeSelection on the server now, for the same reason.

         #1347 item 1: `selection` is a PARAMETER, not the `strategySelection`
         closure. This callback's own dependency array (below) doesn't list
         `strategySelection` - it never needed to accidentally stay fresh via
         `store`'s constant tick-driven churn, because runStrategy already
         had the live value at click time (same reasoning its own comment
         gives for taking `selection` as an argument) and now forwards it
         here instead of letting this callback close over a value that could
         be one click behind a change. */
      /* #1631 item 5: the prompt is no longer built here. The page sends the DATA and the server assembles
         it, so the coin and timeframe its gates check are read out of the same objects the prompt is built
         from. The indicator selection goes as identifiers; the sentences that tell the model to weigh them
         are instructions and live on the server with the rest of the prompt. */
      /* The picked strategy goes as its id only; the server computes its call from its own candles (owner order 2026-11-19). */
      console.info(`[arena] read: asking /api/grok (${mode})`);
      const { result: res, usage } = await callGrokViaProxy(ctx, chartData, mode, selection, locale, strategy);
      if (usage) setGrokUsage(usage);
      track.arenaAnalysis(mode, selectedCoin);

      // Cache result per coin (with price snapshot for stale-check)
      const priceNow = store.coins[selectedCoin]?.price ?? 0;
      setResultsCache(prev => ({ ...prev, [selectedCoin]: { result: res, priceAtAnalysis: priceAtStart > 0 ? priceAtStart : priceNow, mode, selectionAtAnalysis: selection, paramsAtAnalysis: settingsSig, locale, strategyAtAnalysis: strategy } }));
      // Track Quick signals separately so Deep can show an override notice when they disagree
      if (mode === 'quick') setQuickSignals(prev => ({ ...prev, [selectedCoin]: res.signal }));
      setDetailIdx(null);
      setHistory(h => [{
        signal: res.signal, confidence: res.confidence,
        coin: ctx.coin, time: new Date().toLocaleTimeString(dateLocale(locale)),
        reasoning: res.reasoning, session: ctx.session, tf: readTf, mode: mode === 'deep' ? ('deep' as const) : ('quick' as const),
      }, ...h].slice(0, 10));
    } catch (e: unknown) {
      /* #1263: the server refuses a fast-timeframe read for a free account (403 PRO_REQUIRED) -
         reachable when the plan read here came back 'unknown' and the clamp above held the
         timeframe. A locked feature, not a failure: a labelled line plus an Upgrade link
         (PM-approved copy), instead of the raw code. /api/grok sends PRO_REQUIRED for fast
         timeframes only, which is why the line names them. */
      console.info('[arena] read ended with', (e as { code?: string }).code ?? (e instanceof Error ? e.message.slice(0, 80) : 'error'));
      if ((e as { code?: string }).code === 'PRO_REQUIRED') {
        setReadError(t('ARENA_READ_FAST_TF_PRO_REQUIRED'));
        setReadProLocked(true);
        return;
      }
      /* #1631 item 5: this tab is running JS from before the route stopped taking a browser-built prompt, so the request was refused
         before it cost anything. Not a failure and not a lock - the page is simply out of date, and a reload fixes it. It gets its own
         line because the alternative is a paying user pressing Deep research and being shown an unexplained error. No Upgrade link:
         nothing here is about the plan. */
      if ((e as { code?: string }).code === 'STALE_CLIENT') {
        // 142m: reload to the new version ourselves, once, and run this read again after it. A second refusal soon after falls back to the line.
        try {
          const last = Number(sessionStorage.getItem(STALE_RELOADED_KEY) ?? 0);
          if (!(Date.now() - last < STALE_RELOAD_WINDOW_MS)) {
            sessionStorage.setItem(STALE_RERUN_KEY, JSON.stringify({ kind: mode, coin: selectedCoin, tf: readTf, at: Date.now() }));
            sessionStorage.setItem(STALE_RELOADED_KEY, String(Date.now()));
            window.location.reload();
            return;
          }
        } catch { /* storage blocked: fall through to the line */ }
        setReadError(t('ARENA_READ_STALE_CLIENT2'));
        return;
      }
      /* #1596: the server refuses Quick/Deep on a coin outside BTC/ETH/SOL for an account that has not paid (403 COIN_LOCKED). Reachable
         when the plan was unknown to the page at click time. Same labelled line and Upgrade link as the lock above the chart. */
      /* #1263: the selector offers every instrument both venues trade and the AI read covers the
         tracked list only. The server's own sentence is "Invalid request.", in English, which blames
         the user for picking a row WE rendered - so this gets a translated line naming what is
         readable. The `n/a` marks in the selector are the same fact, said before they click. */
      if ((e as { code?: string }).code === 'COIN_NOT_TRACKED') {
        setReadError(t('ARENA_READ_COIN_NOT_TRACKED', { coin: selectedCoin.toUpperCase() }));
        setReadProLocked(false);
        return;
      }
      if ((e as { code?: string }).code === 'COIN_LOCKED') {
        setReadError(t(coinLockKey, { coin: selectedCoin.toUpperCase() }));
        setReadProLocked(true);
        return;
      }
      /* #1263: the read reached the model, was paid for, and came back with no verdict we can read -
         `/api/grok` answers 502 BAD_ANSWER for an empty answer, an unreadable verdict after one
         retry, and a strict-read refusal. Until now this fell through to the generic branch and the
         customer got the SERVER'S ENGLISH SENTENCE: untranslated, and silent on the one fact that
         matters to someone who just spent a Deep read. So it gets its own labelled line.

         THE USAGE MUST BE APPLIED HERE, and this branch is the only early return where that is true.
         The refusals above (PRO_REQUIRED, STALE_CLIENT, COIN_NOT_TRACKED, COIN_LOCKED) are all
         refused BEFORE anything is spent, so the counter has not moved and the generic branch's
         `setGrokUsage` below is not needed. BAD_ANSWER is the opposite: the route reserved the read,
         failed, and REFUNDED it (`refundUsageColumn`), returning the corrected usage in the error
         body. Returning early without applying it would leave the chip showing the read as spent
         while this line says it was not counted - the copy and the number contradicting each other
         on the same screen, which is worse than either alone.

         WHICH SENTENCE WE SHOW IS KEYED ON THE SERVER'S ANSWER, NOT ON THE DEPLOYMENT WE EXPECT.
         An earlier version of this branch showed "this read was not counted" unconditionally, and
         justified it here by measuring that `refund_ai_usage` exists on production - which it does.
         That was the wrong thing to measure. QA's review of #2065 found that `refundUsageColumn`
         (lib/aiUsage.ts) returns null from its `catch` and from ANY non-PGRST202 error, not only
         from the missing-function case: a timeout, a connection drop or a constraint failure all
         land there. So the copy was conditional on the refund SUCCEEDING while the evidence behind
         it only established the refund being POSSIBLE, and the gap between those two is a sentence
         about a customer's money that we would have shipped knowing it can be false.

         So the route now sends `refunded` with the 502 and this reads it. ABSENT means counted,
         deliberately: the only other BAD_ANSWER thrower is lib/grok.ts's own malformed-200 guard,
         where no refund was ever attempted, and a dropped field should understate what we gave back
         rather than promise a refund that did not happen. */
      /* A READ THAT WAS CUT OFF, OR WHOSE EVERY SENTENCE CONTRADICTED THE MARKET DATA, IS NOT SHOWN (#1651 AI read hunt): a labelled line, the use handed back (the sentence follows what the server says it did), and Try again. */
      /* One place for every coded failure the customer is shown below (kept apart from the branches so each keeps its own shape): the line drawn and where it came from. The daily limit, the plan lock and a missing coin are not failures, so they are not here. */
      {
        const c = (e as { code?: string }).code;
        const drawn = c === 'CUT_SHORT' ? 'ARENA_READ_CUT_SHORT' : c === 'READ_MISMATCH' ? 'ARENA_READ_MISMATCH' : c === 'READ_TIMEOUT' ? 'ARENA_READ_TIMEOUT' : c === 'PLAN_UNKNOWN' || c === 'UNAVAILABLE' ? 'ARENA_READ_PLAN_UNKNOWN' : c === 'MARKET_UNAVAILABLE' ? 'ARENA_READ_MARKET_UNAVAILABLE' : c === 'READ_DROPPED' ? droppedReadKey() : c === 'BAD_ANSWER' ? 'ARENA_READ_BAD_ANSWER' : '';
        if (drawn) shown(drawn, c === 'READ_TIMEOUT' ? 'timeout' : c === 'READ_DROPPED' ? 'network' : 'server');
      }
      if ((e as { code?: string }).code === 'CUT_SHORT' || (e as { code?: string }).code === 'READ_MISMATCH') {
        const cut = (e as { code?: string }).code === 'CUT_SHORT';
        const back = (e as { refunded?: boolean }).refunded === true;
        /* ROW 215: "we are giving this read back" only when the server QUEUED the refund; a refused one (the daily refund cap) gets the plain line,
           with no promise. A missing refundState (an older server) keeps today's sentence. */
        const refused = !back && (e as { refundState?: string }).refundState === 'refused';
        setReadCanRetry(true);
        setReadError(t(refused ? 'ARENA_READ_FAILED' : cut ? (back ? 'ARENA_READ_CUT_SHORT' : 'ARENA_READ_CUT_SHORT_COUNTED') : (back ? 'ARENA_READ_MISMATCH' : 'ARENA_READ_MISMATCH_COUNTED')));
        setReadProLocked(false);
        const corrected = (e as { usage?: GrokUsageInfo }).usage;
        if (corrected) setGrokUsage(corrected);
        return;
      }
      /* The upstream call failed or hit the server deadline: the route handed the use back where it could and sends the corrected counter.
         ROW 214: the line says "this read was not counted" when, and only when, the server says the use came back (`refunded: true`), the same rule as
         the cut-short read. False or missing (a refund that failed, or a browser that lost the connection) keeps the plain line, never a promise. */
      if ((e as { code?: string }).code === 'READ_FAILED') {
        const back = (e as { refunded?: boolean }).refunded === true;
        shown(back ? 'ARENA_READ_FAILED_NOT_COUNTED' : 'ARENA_READ_FAILED', 'server');
        setReadCanRetry(true);
        setReadError(t(back ? 'ARENA_READ_FAILED_NOT_COUNTED' : 'ARENA_READ_FAILED'));
        setReadProLocked(false);
        const corrected = (e as { usage?: GrokUsageInfo }).usage;
        if (corrected) setGrokUsage(corrected);
        return;
      }
      if ((e as { code?: string }).code === 'READ_TIMEOUT') {
        setReadCanRetry(true);
        setReadError(t('ARENA_READ_TIMEOUT'));
        setReadProLocked(false);
        return;
      }
      {
        const code = (e as { code?: string }).code;
        /* UNAVAILABLE refused before any use was taken (the server says charged: false) is our own state, not the plan: the plain "AI is unavailable right now. Nothing was charged." (next batch I) */
        const sentence = code === 'UNAVAILABLE' && (e as { charged?: boolean }).charged === false ? 'AI_ERR_UNAVAILABLE' : code === 'PLAN_UNKNOWN' || code === 'UNAVAILABLE' ? 'ARENA_READ_PLAN_UNKNOWN' : code === 'MARKET_UNAVAILABLE' ? 'ARENA_READ_MARKET_UNAVAILABLE' : code === 'COIN_REQUIRED' ? 'ARENA_READ_COIN_REQUIRED' : null;
        if (sentence) {
          setReadCanRetry(true);
          setReadError(t(sentence));
          setReadProLocked(false);
          return;
        }
      }
      if ((e as { code?: string }).code === 'READ_DROPPED') {
        setReadCanRetry(true);
        setReadError(t(droppedReadKey()));
        setReadProLocked(false);
        return;
      }
      if ((e as { code?: string }).code === 'BAD_ANSWER') {
        setReadCanRetry(true);
        setReadError(t((e as { refunded?: boolean }).refunded === true
          ? 'ARENA_READ_BAD_ANSWER'
          : (e as { refundState?: string }).refundState === 'refused' ? 'ARENA_READ_FAILED'   // row 215: a refused refund promises nothing
          : 'ARENA_READ_BAD_ANSWER_COUNTED'));
        setReadProLocked(false);
        const corrected = (e as { usage?: GrokUsageInfo }).usage;
        if (corrected) setGrokUsage(corrected);
        return;
      }
      /* THE DAILY LIMIT IS A LIMIT, NOT A FAILURE (PM-B65): a plain sentence in the customer's language and clock (the same one every other AI surface shows), no Try again (trying again cannot help), and an Upgrade link when the account is not Pro. */
      if ((e as { code?: string }).code === 'RATE_LIMIT') {
        const reason = (e as { reason?: string }).reason ?? '';
        setReadError(aiErrorText(t, { status: 429, headers: { get: () => reason } }, {}, 'ARENA_ERROR_UNKNOWN', locale));
        setReadCanRetry(false);
        setReadLimitHit(true);
        setReadProLocked(!isPro);
        const limitUsage = (e as { usage?: GrokUsageInfo }).usage;
        if (limitUsage) setGrokUsage(limitUsage);
        return;
      }
      const msg = e instanceof Error ? e.message : t('ARENA_ERROR_UNKNOWN');
      shown((e as { shownKey?: string }).shownKey ?? 'ARENA_ERROR_UNKNOWN', (e as { shownSource?: string }).shownSource ?? 'network');
      setReadError(msg);
      setReadCanRetry(true);
      // If rate limit error, update usage display so the chip reflects the limit
      const usageFromErr = (e as { usage?: GrokUsageInfo }).usage;
      if (usageFromErr) setGrokUsage(usageFromErr);
    } finally {
      readInFlightRef.current = false;
      setReadLoading(false); setReadStep('');

      /* REVEAL, on every exit path (#278).
       *
       * `finally`, not the success branch, and that is deliberate. On success
       * there is a new result to show. On FAILURE there is not - and leaving the
       * coin dismissed would hide the previous card too, so a failed read would
       * silently cost the user the result they already had, on top of the one
       * that did not arrive. Restoring it puts them back where they started with
       * an error banner explaining why, which is the honest outcome.
       *
       * `selectedCoin` is the closure value from when the read began, so a user
       * who switches coins mid-read un-dismisses the coin they actually ran -
       * not whichever one they are looking at now. */
      setDismissedResults(prev => {
        if (!prev.has(selectedCoin)) return prev;
        const next = new Set(prev);
        next.delete(selectedCoin);
        return next;
      });
    }
    /* liqClusters is a real dependency, not a lint appeasement (#814). Without
       it this callback closes over the empty array it had at mount and every
       Quick and Deep run sends "Not available" - which is precisely the bug
       #814 exists to fix, reproduced silently and indistinguishable from a
       browser that has genuinely watched no liquidations. It changes at most
       once per LIQ_CLUSTER_REFRESH_MS, so the identity churn is bounded. */
  }, [selectedCoin, readTf, store, latestNews, cryptoWeek, econEvents, eventsLoaded, alertsLoaded, econStale, fundingData, fundingStaleAt, resultsCache, arenaLiqClusters, liqHistPartial, locale, emaSignal, settingsSig]);

  /* #996: the one place QUICK/DEEP/ASK AI run from, so the toolbar buttons
     below and StrategyPanel's own copies of the same three buttons cannot
     drift into two different behaviours for what reads as one action. Was
     inline per-button before this - StrategyPanel's buttons called
     onRun?.(...) with nothing ever passed for onRun, a well-formed no-op
     (#996, filed as three dead buttons: no error, no console warning,
     nothing). Takes `selection` as an argument rather than closing over
     strategySelection so it matches exactly what the caller had at click
     time.

     #1347 item 1: this is no longer just belt-and-suspenders. `readMarket`
     used to read `strategySelection` from its own closure, and that
     callback's dependency array never listed it - so QUICK/DEEP's freshness
     rode entirely on `store` (a dependency for an unrelated reason)
     recreating the closure on every market tick, an accident of websocket
     traffic rather than a guarantee. `selection` is now forwarded into
     `readMarket` below exactly as received here, so a click is correct at
     the instant it happens regardless of tick timing. */
  const runStrategy = (kind: RunKind, selection: readonly string[]) => {
    /* THE READ COVERS <= 1D, so above the ceiling every run path is refused here - the buttons are
       disabled too (below), but ASK dispatches through an event channel and a future caller could
       reach this directly. The server's own `isArenaTf` guard (lib/arenaContext.ts) would refuse a
       weekly `chart.tf` anyway; this turns that server refusal into a no-op instead of a spent click
       and an error banner. */
    if (aboveAnalysisCeiling) { console.info('[arena] run stopped: the timeframe is above the analysis ceiling'); return; }
    if (kind === 'ask') {
      window.dispatchEvent(new CustomEvent('grok-chat', {
        detail: {
          coin: selectedCoin,
          selection,
          // Owner, 2026-10-21 (#1631): fill the question in and wait for Send - a click spends no AI use.
          prefillOnly: true,
          /* #1347 item 4, the "worst case" the audit named: citing a stale
             result's signal/confidence/reasoning as fact while appending
             the CURRENT selection below was one message asserting two
             different states as one. `result && !selectionChanged` means a
             result computed from a selection the trader has since changed
             is treated the same as having no result at all here - honest,
             and it costs nothing: Quick/Deep are one click away for a
             fresh read against the current selection. */
          prompt: (result && !selectionChanged
            ? t('ARENA_CHAT_PROMPT_WITH_RESULT', {
                coin: selectedCoin.toUpperCase(), signal: result.signal, confidence: result.confidence,
                entryZone: '-',  // #260: no levels; ARENA_CHAT_PROMPT_WITH_RESULT still names one - needs a DB row edit
                reasoning: result.reasoning,
              })
            : t('ARENA_CHAT_PROMPT_NO_RESULT2', { coin: selectedCoin.toUpperCase() }))
            /* the trader's indicators, in the reader's language too (row 255): the names are the chips' own, which every language shows as they are */
            + (describeSelection(selection)
                ? ['', '', t('ARENA_CHAT_PROMPT_INDICATORS', { list: describeSelection(selection)! })].join('\n')
                : ''),
        },
      }));
      return;
    }
    if (!user) { console.info('[arena] run stopped: no signed-in user'); window.location.href = signInWallHref(`/arena?coin=${selectedCoin}&tf=${readTf}`, '/arena'); return; }
    if (coinLocked) { console.info('[arena] run stopped: the coin is locked for this plan'); return; } // #1596: Quick and Deep do not run on a locked coin (the server refuses it too)
    const entry = resultsCache[selectedCoin];
    const force = !!(entry && entryLocale(entry) === locale && entry.mode === kind && entry.result.tf === readTf && Date.now() - entry.result.analyzedAt > 30_000);
    console.info(`[arena] run: calling the read (${kind}, force ${force})`);
    readMarket(selection, kind, force, emaSignal.loading, pickedStrategyId);
    window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'grok' }));
  };

  /* CHART LAYERS GATING (owner, 2026-11-17): S/R and Liq clusters are free only on BTC, ETH and SOL; on every other coin they are Pro. The EMA ribbon and RSI chips stay free. Locked = a confirmed Free (or signed-out) visitor on another coin; while the plan is still being read nothing is locked, so a Pro account never sees a lock flash. A locked layer is not drawn, whatever was saved, and tapping its chip (or the chart's toolbar button) opens the upgrade prompt. */
  const layersLocked = planKnownFree && !(FREE_SIGNAL_COINS as readonly string[]).includes(selectedCoin);
  const showSRDrawn = showSR && !layersLocked;
  const showLiqDrawn = showLiq && !layersLocked;
  const openLayersGate = () => setUpgradeGate(t('ARENA_LAYERS_GATE_FEATURE_LABEL'));

  /* ONE GATING STATE for the run buttons, read by BOTH the top Quick/Deep/Ask buttons and the Strategy panel's run row (owner-reported 2026-11-17: on a locked coin the top buttons showed the lock while the panel's QUICK was filled and clickable). Locked = signed out or a coin not on the plan's list; disabled adds the ceiling, a read in flight, auth/plan still being read and the daily allowance used up. */
  /* A LOCKED CONTROL IS NOT INERT (owner rule, PM 2026-11-17: lock icon, tap opens the shared upgrade sheet). It keeps its locked look and aria-disabled, but a click or Enter opens the sheet ("Quick Research on HYPE is part of Pro."); a signed-out visitor is sent to sign in as before. Only the states that are really unavailable (plan being read, a read running, the daily allowance used up, above the analysis ceiling) stay disabled. */
  const lockedClick = (feature: string) => {
    if (!user) { window.location.href = signInWallHref(`/arena?coin=${selectedCoin}&tf=${readTf}`, '/arena'); return; }
    setGateDetail(coinLocked ? t(coinLockKey, { coin: selectedCoin.toUpperCase() }) : null);
    setUpgradeGate(t('ARENA_GATE_FEATURE_ON_COIN', { feature, coin: selectedCoin.toUpperCase() }));
  };
  const usedUpText = useUsedUpText();
  const runGate = {
    quick: {
      locked: (!user && !authLoading) || coinLocked,
      disabled: aboveAnalysisCeiling || readLoading || authLoading || planUnsettled,
      /* USED UP IS NOT "DISABLED" (PM, 2026-12-23): the button stays tappable (aria-disabled), makes no request, and opens the Read tab where the counts line says why. */
      usedUp: !!(user && grokUsage && grokUsage.quick_used >= grokUsage.quick_limit),
      onLocked: () => lockedClick(t('ARENA_QUICK_RESEARCH_BUTTON')),
      title: aboveAnalysisCeiling ? t('ARENA_ANALYSIS_CEILING_TITLE') : coinLocked ? t(coinLockKey, { coin: selectedCoin.toUpperCase() }) : !user && !authLoading ? t('ARENA_QUICK_SIGNIN_TITLE') : t('ARENA_QUICK_LOCAL_ONLY_TITLE'),
    },
    deep: {
      locked: (!user && !authLoading) || coinLocked,
      disabled: aboveAnalysisCeiling || readLoading || authLoading || planUnsettled,
      usedUp: !!(user && grokUsage && grokUsage.deep_used >= grokUsage.deep_limit),
      onLocked: () => lockedClick(t('ARENA_DEEP_RESEARCH_BUTTON')),
      title: aboveAnalysisCeiling ? t('ARENA_ANALYSIS_CEILING_TITLE') : coinLocked ? t(coinLockKey, { coin: selectedCoin.toUpperCase() }) : !user && !authLoading ? t('ARENA_DEEP_SIGNIN_TITLE') : t('ARENA_DEEP_WEB_SEARCH_TITLE'),
    },
    ask: {
      locked: false,
      usedUp: false,
      disabled: aboveAnalysisCeiling,
      title: aboveAnalysisCeiling ? t('ARENA_ANALYSIS_CEILING_TITLE') : undefined,
    },
  };

  /* 142m, the second half: after the reload above, run the read that was refused, once, as soon as the page can (signed in, plan known, not busy). Skipped
     when the coin or timeframe is no longer the one that was asked, or the note is older than two minutes. */
  const staleRerunDone = useRef(false);
  const staleMountedAt = useRef(Date.now());
  const [, setStaleKick] = useState(0); // a re-render trigger for the effect below, nothing reads it
  useEffect(() => {
    if (staleRerunDone.current || !user || planUnsettled || !tfReady) return;   // item U: never compared with the placeholder timeframe
    let pending: { kind?: string; coin?: string; tf?: string; at?: number } | null = null;
    try { pending = JSON.parse(sessionStorage.getItem(STALE_RERUN_KEY) ?? 'null'); } catch { pending = null; }
    if (!pending) return;
    /* ONLY A PAGE LOADED AFTER THE NOTE WAS WRITTEN RUNS IT (QA's console on #2978, run 48453221975: the re-run started on the OLD page 40 ms after the refusal, the reload then tore it down, and the reloaded page found the
       note already used). A note written after this page mounted was written by THIS page, which is about to reload itself: it leaves the note for the page that comes next. */
    if (typeof pending.at === 'number' && pending.at >= staleMountedAt.current) return;
    const kind = pending.kind === 'quick' || pending.kind === 'deep' ? pending.kind : null;
    if (!kind || Date.now() - (pending.at ?? 0) > STALE_RELOAD_WINDOW_MS) {
      try { sessionStorage.removeItem(STALE_RERUN_KEY); } catch { /* nothing kept */ }
      staleRerunDone.current = true;
      return;
    }
    /* THE NOTE WAITS FOR THE PAGE TO SETTLE (QA diagnostic on #2978: the note was gone half a second after the reload and no second request was sent). On a fresh load the coin and timeframe start as the page's defaults
       and are set from the saved settings a moment later, so a mismatch in the first seconds is the page still arriving, not the trader changing something: the note is kept and checked again on every render. Only a
       mismatch that is still there after the page has settled (a different coin or timeframe chosen) drops it. */
    if (pending.coin !== selectedCoin || pending.tf !== readTf) {
      if (Date.now() - staleMountedAt.current > STALE_SETTLE_MS) {
        try { sessionStorage.removeItem(STALE_RERUN_KEY); } catch { /* nothing kept */ }
        staleRerunDone.current = true;
      }
      return;
    }
    if (runGate[kind].locked || runGate[kind].disabled) return; // try again on the next render
    if (runGate[kind].usedUp) return; // a used-up read is not re-run by itself either
    const age = Date.now() - staleMountedAt.current;
    if (age < STALE_RERUN_MIN_AGE_MS) {
      const kick = setTimeout(() => setStaleKick(n => n + 1), STALE_RERUN_MIN_AGE_MS - age + 50);
      return () => clearTimeout(kick);
    }
    staleRerunDone.current = true;
    try { sessionStorage.removeItem(STALE_RERUN_KEY); } catch { /* nothing kept */ }
    console.info(`[arena] stale re-run: running ${kind}`);
    runStrategy(kind, strategySelection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  /* ── Squeeze scanner data - sorted by 24h volume descending (BTC → ETH → ...) ── */
  const btcChange = store.coins['btc']?.change ?? null;
  /* A MISSING QUOTE SAYS WHICH KIND OF MISSING (#1263, owner: a bare dash could mean loading or an error). The read that prices this row is still in flight: an
     ellipsis. It answered and this row has no quote, or it failed: the word, with a hover/assistive title naming which. Never a bare dash. */
  /* ONE WORD PER ROW (PM, 2026-11-13): when the price AND the 24h change are both gone, the price cell says so once and the 24h and vs-BTC cells stay empty; when only the change is
     missing, those cells say the narrow wording ("No data", plain words that wrap on their space). No abbreviation anywhere (owner). */
  const quoteGap = (c: CoinId, mode: 'price' | 'narrow') => {
    const feed = coinRow(c)?.bybit ? store.scannerFeed.universe : store.scannerFeed.binanceOnly;
    if (feed === 'pending') return <span role="img" aria-label={t('ARENA_SCANNER_LOADING_TITLE')} title={t('ARENA_SCANNER_LOADING_TITLE')}>{'\u2026'}</span>;
    const why = feed === 'failed' ? t('ARENA_SCANNER_UNAVAILABLE_FAILED_TITLE') : t('ARENA_SCANNER_UNAVAILABLE_NONE_TITLE');
    /* THE PRICE CELL CARRIES BOTH WORDS and CSS picks one: at 480 px and below the price column is 65 px, and the full word ("Недоступно", 10 letters, in Russian) is wider than its box.
       The narrow wording is plain words that wrap on their space ("Нет данных"), never an abbreviation (owner: no shorthand in trader labels); the title says why in full either way. */
    if (mode === 'price') {
      return (
        <span title={why} style={{ fontSize: 'var(--fs-micro)', fontWeight: 500 }}>
          <span className="scanner-gap-long">{t('ARENA_SCANNER_UNAVAILABLE')}</span>
          <span className="scanner-gap-short">{t('ARENA_SCANNER_UNAVAILABLE_NARROW')}</span>
        </span>
      );
    }
    return (
      <span title={why} style={{ fontSize: 'var(--fs-micro)', fontWeight: 500 }}>
        {t('ARENA_SCANNER_UNAVAILABLE_NARROW')}
      </span>
    );
  };
  const scannerRows = UNIVERSE_COINS
    .filter(c => coinCat === 'all' || (CAT_FILTER_COINS[coinCat] as readonly CoinId[]).includes(c))
    .map(c => {
      const coin   = store.coins[c];
      const change = coin?.change ?? null;
      const vsBtc  = change != null && btcChange != null && c !== 'btc' ? change - btcChange : null;
      const rsi    = coin?.rsi14 ?? null;
      const fr     = coin?.fundingRate ?? null;
      const badges: Array<{ key: LabelKey; tone: 'good' | 'bad' }> = [];
      if (rsi != null && rsi >= 70)      badges.push({ key: 'ARENA_SCANNER_BADGE_OVERBOUGHT', tone: 'bad' });
      if (rsi != null && rsi <= 30)      badges.push({ key: 'ARENA_SCANNER_BADGE_OVERSOLD', tone: 'good' });
      if (fr  != null && fr  < -0.0001) badges.push({ key: 'ARENA_SCANNER_BADGE_NEG_FUNDING', tone: 'bad' });
      if (vsBtc != null && vsBtc >= 2)  badges.push({ key: 'ARENA_SCANNER_BADGE_BEATS_BTC', tone: 'good' });
      if (vsBtc != null && vsBtc <= -2) badges.push({ key: 'ARENA_SCANNER_BADGE_LAGS_BTC', tone: 'bad' });
      return {
        /* Carried per row rather than checked at render, so one place decides and the cells
           cannot disagree. Two flags, not one - see the comment on the two sets. */
        hasSignals: SIGNAL_COINS.has(c),
        canRead: READABLE_COINS.has(c),
        c, badges, vsBtc,
        sq:     computeSqueezeScore(coin),
        price:  coin?.price  ?? null,
        change,
        vol24:  coin?.vol24  ?? 0,
      };
    }).sort((a, b) => (b.vol24 ?? 0) - (a.vol24 ?? 0));
  // T2 (PM's review, 2026-12-25): the readout is the SELECTED coin's squeeze or flush (enough data, its direction, score 30 or more), not a count over every scanner row.
  const sqzCount   = ((q) => (q.enough && q.dir === 'SHORT_SQ' && q.score >= 30 ? 1 : 0))(computeSqueezeScore(store.coins[selectedCoin]));
  const flushCount = ((q) => (q.enough && q.dir === 'LONG_LIQ' && q.score >= 30 ? 1 : 0))(computeSqueezeScore(store.coins[selectedCoin]));
  /* SEARCH AND CATEGORY COMBINE. `scannerRows` is already narrowed to the active category; the search narrows it further. Typing never touches the
     category and choosing a category never touches the search. The name a trader sees (NVDA) is matched as well as the id. */
  const scannerQ = scannerSearch.trim().toLowerCase();
  const scannerMatches = (c: CoinId) => !scannerQ || coinMatches(c, scannerQ) || displayCoin(c).toLowerCase().includes(scannerQ);
  const visibleScannerRows = scannerQ ? scannerRows.filter(r => scannerMatches(r.c)) : scannerRows;
  /* Live count per chip for the CURRENT search, so the trader sees where the matches are. Only while the list is open. */
  const catCounts: Record<CoinCategory, number> | null = scannerOpen
    ? (Object.fromEntries(COIN_CATEGORIES.map(k => [k, UNIVERSE_COINS.reduce((n, c) => n + (CAT_SETS[k].has(c) && scannerMatches(c) ? 1 : 0), 0)])) as Record<CoinCategory, number>)
    : null;
  /* Chip row keyboard: one tab stop (the active chip), arrows move between chips, and a typed character goes to the search box so the trader can keep typing. */
  const onCatKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const chips = Array.from(e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[data-cat]') ?? []);
    const i = chips.indexOf(e.currentTarget);
    const go = (j: number) => { const b = chips[(j + chips.length) % chips.length]; if (b) { b.focus(); try { b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch { /* old browser */ } } };
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(chips.length - 1); }
    else if (e.key === 'Backspace') { e.preventDefault(); setScannerSearch(v => v.slice(0, -1)); scannerSearchRef.current?.focus(); }
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); const ch = e.key; setScannerSearch(v => v + ch); scannerSearchRef.current?.focus(); }
  };
  /* Arrow keys between the search box and the rows. */
  const focusRow = (from: HTMLElement | null, delta: number) => {
    const rows = Array.from(scannerRef.current?.querySelectorAll<HTMLElement>('[data-testid^="scanner-row-"]') ?? []);
    if (!rows.length) return;
    const i = from ? rows.indexOf(from) : -1;
    const j = i + delta;
    if (j < 0) { scannerSearchRef.current?.focus(); return; }
    const next = rows[Math.min(j, rows.length - 1)];
    next.focus(); try { next.scrollIntoView({ block: 'nearest' }); } catch { /* old browser */ }
  };

  /* The history list's read word ("Lean bearish"), shared by the row's old layout and the desktop table (approved Arena layout, 2026-12-22). */
  const histSignalWord = (sig: string) => histBadgeText(sig === 'BULLISH' ? t('ARENA_HIST_BADGE_LONG') : sig === 'LEAN BULLISH' ? t('ARENA_HIST_BADGE_LEAN_LONG') : sig === 'BEARISH' ? t('ARENA_HIST_BADGE_SHORT') : sig === 'LEAN BEARISH' ? t('ARENA_HIST_BADGE_LEAN_SHORT') : t('ARENA_HIST_BADGE_FLAT'));
  /* THE STRICTER-SIGNALS SWITCH, drawn in two places by CSS (approved Arena layout, 2026-12-22): under the chart below 981 px (the row `ema-strict`, as before), and in the EMA ribbon card's header from 981 px (`ema-strict-card`). Only one is ever on screen. */
  /* ROW 388: the picked strategy when it is one the switch does not rule (anything but the EMA strategy): the line beside the switch names it */
  const strictSwitchIdleFor = (() => { const d = findStrategy(arenaStrategy); return d && !d.followsStrictSwitch ? d : null; })();
  const strictSwitch = (
    <>
          <button
            type="button"
            role="switch"
            aria-checked={antiChopEnabled}
            onClick={() => update({ anti_chop_enabled: !antiChopEnabled })}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 28, padding: 0, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--txt2)', fontSize: 'var(--fs-caption)', fontFamily: 'inherit' }}
          >
            <span style={{ width: 28, height: 16, borderRadius: 8, position: 'relative', flexShrink: 0, background: antiChopEnabled ? 'var(--accent)' : 'var(--bdr2)', transition: 'background 0.2s' }}>
              <span style={{ position: 'absolute', top: 2, left: antiChopEnabled ? 14 : 2, width: 12, height: 12, borderRadius: '50%', background: 'var(--on-accent)' }} />
            </span>
            <span>{t('ARENA_STRICT_SWITCH_LABEL')}</span>
          </button>
          {/* The scope sentence always shows; only the backtest sentence follows the performance-stats flag (owner, 2026-10-16, #1574; PM 2026-11-17). */}
          <Tip width={260} text={SHOW_PERFORMANCE_STATS ? `${t('ARENA_STRICT_SWITCH_TIP')} ${t('ARENA_ANTICHOP_TIP_BACKTEST')}` : t('ARENA_STRICT_SWITCH_TIP')} />
          {/* ROW 388: with another strategy picked the chart shows that strategy, so the switch changes nothing on it: one plain line says so */}
          {strictSwitchIdleFor && <span data-testid="strict-switch-other" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('ARENA_STRICT_SWITCH_OTHER_STRATEGY', { strategy: t(strictSwitchIdleFor.nameKey) })}</span>}
    </>
  );

  /* THE PULLBACK WARNING, ONE LINE FOR THE EMA RIBBON PANEL (PM, 2026-12-22): the Market tab keeps the full card; when a warning is active it is also said here, in the counter-trend line's place. */
  const pullbackRes = store.coins[selectedCoin]?.price ? computeDistributionScore(distInputsFromCoin(store.coins[selectedCoin], belowVwapHeld)) : null;
  const pullbackLine = pullbackRes && pullbackRes.score >= 45 ? `${pullbackRes.score >= 70 ? t('ARENA_DIST_WARN_PULLBACK') : t('ARENA_DIST_WARN_EARLY_WEAKNESS')} (${pullbackRes.score}/100)` : null;
  /* THE CONFLUENCE SLOT IS THE WITH-PRO CARD for a Free or signed-out visitor; its verdict cell opens it (reopens it after Not now). */
  const confluenceLocked = !authLoading && entitlementStatus !== 'entitled' && !(!!user && entitlementsLoading) && entitlementStatus !== 'unknown';

  return (
    <div className="arena-term-wrap" data-ptab={ptab} data-dtab={dtab} data-layers={layersOpen || settingsLoadStatus === 'error' ? '1' : undefined}>

      {/* ── PAGE HEADER ── */}
      {/* ONE ROW (owner, PM spec 2026-11-18): the title and the help link only. The "LIVE · web + X" badge (jargon, and true only for Deep reads) and the subtitle
          (it repeated what the four buttons say) are gone; the hint box below still explains Quick vs Deep. Measured 37 px at 390, 40 px at 768 and 1280, en and ru (was ~75 at 1280). */}
      {/* THE HEADER STRIP (approved layout, 2026-12-22): from 981 px the title, the coin picker with its price and the verdict row are ONE sticky row; below that this wrapper is `display: contents` and the page is exactly what it was. */}
      {/* data-coin and data-tf: the header's fit decides afresh when the person picks another coin or timeframe (lib/arenaHeadFit.ts, data-hfit-k) */}
      <div className="arena-head" data-coin={selectedCoin} data-tf={readTf} suppressHydrationWarning>
      <div data-arena-part="title-howto" style={{ padding: '0.375rem 0 0.25rem' }}>
        {/* ONE ROW, NEVER TWO, SO THE FREE UPGRADE PILL ARRIVING MOVES NOTHING (CLS gate, QA run 43686322083: +0.316 at 1280 and +0.041 at 390, Free accounts only). The pill used to be 44 px tall in a row of about
            30 px, and on a phone it wrapped onto a row of its own when the plan resolved. Now the row does not wrap, the pill is 28 px (its 44 px touch target is the link around it, UpgradePillLink `tap`), and the live badge
            gives way (ellipsis) instead of the row growing. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <div style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', letterSpacing: '-0.3px', whiteSpace: 'nowrap', flexShrink: 0 }}>{t('ARENA_PAGE_TITLE')}</div>
          {/* The "How this page works" link sits at the right of the header. The Upgrade pill that used to share this row is gone (#2514: one "With Pro" line per page instead of repeated upgrade prompts). */}
          <span style={{ marginLeft: 'auto', display: 'inline-flex' }}><PageHintLink pageKey="arena" open={arenaHintOpen} onClick={() => setArenaHintOpen(v => !v)} /></span>
        </div>
      </div>

      {arenaHintOpen && <div data-arena-part="first-visit-hint"><PageHintBox title={t('ARENA_HINT_TITLE')} body={t('ARENA_HINT_BODY')} onClose={() => setArenaHintOpen(false)} /></div>}

      {unknownCoinParam && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px', padding: '2px 4px 2px 12px', border: '0.5px solid var(--bdr)', background: 'var(--bg2)', fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
          <span style={{ flex: 1 }}>{t('ARENA_UNKNOWN_COIN_NOTE', { coin: unknownCoinParam.toUpperCase() })}</span>
          <button type="button" aria-label={t('SETTINGS_SAVE_DISMISS_ARIA')} onClick={() => setUnknownCoinParam(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--txt3)', minWidth: 44, minHeight: 44, fontSize: '1rem' }}>{'\u00D7'}</button>
        </div>
      )}

      {/* ── SQUEEZE SCANNER - hover flyout (Bybit-style watchlist) ── */}
      <div
        ref={scannerRef}
        /* #1775: a stable handle for the hover, because document order is not one. The scanner opens on an
           800ms mouseenter on THIS div, and until now a test had to find it by hovering the first
           `span[aria-hidden]` containing a caret. About nine components on /arena render that caret, this
           wrapper is unclassed, the trigger button has no aria-label or aria-controls, and its
           `aria-expanded` is shared with TerminalNav, MarketRead, HypothesisTracker and KLineProChart -
           several of them earlier in the document. So the selector was correct only by DOM order, and a
           missed hover surfaced as a failed label override two layers away (QA filed it on #1775). */
        data-testid="scanner-trigger"
        style={{ position: 'relative', marginBottom: 12 }}
        onMouseEnter={handleScannerHoverEnter}
        onMouseMove={handleScannerHoverMove}
        onMouseLeave={handleScannerHoverLeave}
      >
        {/* ── Compact trigger bar ──
            The bar itself is a plain <div>, not a <button>. It used to be a
            button, which made the notification bell further down a control
            nested inside a control - axe's nested-interactive rule, and the
            reason the bell was already a div[role=button] rather than a
            <button>. That earlier change only dodged the invalid-HTML half of
            the problem; the accessibility tree still saw a control inside a
            control, so screen readers announce one thing and expose two.

            This div carries the onClick so clicking anywhere on the bar still
            toggles, but deliberately has NO role and NO tabIndex: axe only
            treats focusable or role-bearing ancestors as interactive, so a bare
            div is not one. Keyboard access comes from the real <button> inside,
            whose Enter/Space fires a click that bubbles up to this handler -
            which is why that button needs no onClick of its own. */}
        <div
          onClick={() => {
            /* A deliberate click takes ownership of the panel: clear the
               hover flag so drifting the pointer away no longer closes it,
               and cancel any pending hover-open so it cannot reopen behind
               a click that just closed it. */
            openedByHover.current = false;
            hoverArmed.current = false;
            if (hoverOpenTimer.current) { clearTimeout(hoverOpenTimer.current); hoverOpenTimer.current = null; }
            setScannerOpen(v => { if (v) setScannerSearch(''); return !v; });
            if (!scannerOpen) setTimeout(() => scannerSearchRef.current?.focus(), 60);
          }}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 8,
            padding: '7px 12px', borderRadius: 8,
            background: scannerOpen ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.03)',
            border: `0.5px solid ${scannerOpen ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.07)'}`,
            cursor: 'pointer', textAlign: 'left', transition: 'background 0.15s, border-color 0.15s',
          }}
        >
          {/* The actual control: carries the accessible name and aria-expanded,
              and fills the bar so the click target is unchanged. */}
          <button
            data-arena-part="coin-picker"
            aria-expanded={scannerOpen}
            style={{
              flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8,
              background: 'none', border: 'none', padding: 0, margin: 0,
              color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer',
            }}
          >
          {/* Dot indicator */}
          <span style={{
            width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
            background: sqzCount > 0 ? '#34d399' : flushCount > 0 ? '#f87171' : '#333',
            boxShadow: sqzCount > 0 ? '0 0 6px #34d39966' : flushCount > 0 ? '0 0 6px #f8717166' : 'none',
          }} />
          {/* Selected coin chip - left side */}
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--accent-2)',
            background: 'color-mix(in srgb, var(--accent-2) 10%, transparent)', padding: '2px 9px 2px 5px',
            borderRadius: 20, border: '0.5px solid color-mix(in srgb, var(--accent-2) 20%, transparent)',
            flexShrink: 0,
          }}>
            <CoinIcon coin={selectedCoin} size={16} color="#5aa3ff" bg="color-mix(in srgb, var(--accent-2) 15%, transparent)" />
            {/* THE NAME AND ITS ARROW ARE ONE LINE ON A PHONE (picture 12, 2026-12-25): the arrow belongs to the name; the name is shortened with an ellipsis before the price is ever cut. The arrow here is shown only up to 980 px; from 981 px the bar's own arrow stays. */}
            <span className="arena-head-name"><span className="arena-head-sym">{displayCoin(selectedCoin)}</span><span className="arena-head-caret" aria-hidden="true">{scannerOpen ? '▴' : '▾'}</span></span>
          </span>
          {/* The price and the 24 h change, in the header strip from 981 px (approved layout, 2026-12-22); hidden below it. */}
          {(() => {
            const d0 = store.coins[selectedCoin];
            /* AN EMPTY BOX OF THE SAME WIDTH UNTIL THE PRICE ARRIVES (CLS at 981 px: the verdict row, the health grade and the bell moved right by the price's width when it came). */
            if (!d0?.price) return <span className="arena-head-px" aria-hidden="true" />;
            return (
              <span className="arena-head-px">
                {/* A PRICE IN HONG KONG DOLLARS SAYS SO (PM, 2026-12-23): HK0700 and the other Hong Kong listings are quoted in HK$, and a bare number reads as US dollars. Every other coin stays as in the approved picture, with no sign. */}
                <span className="arena-head-price">{currencyPrefix(selectedCoin) === '$' ? '' : currencyPrefix(selectedCoin)}<ChartHeadPrice coin={selectedCoin} price={d0.price} locale={dateLocale(locale)} /></span>
                <span className="arena-head-chg" data-dir={d0.change >= 0 ? 'up' : 'down'}>{`${d0.change >= 0 ? '+' : ''}${d0.change.toFixed(1)}%`}</span>
              </span>
            );
          })()}
          {/* Spacer */}
          <span style={{ flex: 1 }} />
          {/* Coin Health grade badge */}
          {(() => {
            const h = computeCoinHealth(store.coins[selectedCoin], selectedCoin);
            /* `title` stays for the mouse tooltip; it is NOT the accessible
               name here. title only names an element as a last-resort fallback
               and is skipped by several screen readers, so #874's fix does not
               lean on it - aria-label wins the precedence and is what gets
               announced. */
            return (
              <><span className="arena-head-health">{t('ARENA_HEAD_HEALTH')}</span><span data-arena-part="coin-grade" title={healthGradeName(h.grade, h.labelKey, t)} {...healthGradeA11y(h.grade, h.labelKey, t)} style={{
                fontSize: 'var(--fs-caption)', fontWeight: 800, lineHeight: 1,
                padding: '2px 6px', borderRadius: 6, flexShrink: 0,
                color: h.color, background: withAlpha(h.color, '22'),
                border: `0.5px solid ${withAlpha(h.color, '55')}`,
              }}>
                {h.partial ? '-' : h.grade}
              </span></>
            );
          })()}
          </button>

          {notice.node}
          {/* Notification bell - now a SIBLING of the trigger button, not a
              child of it. Kept as div[role=button] rather than reverted to a
              real <button> only because the surrounding markup has not changed
              otherwise; either is valid here now that it is not nested.
              stopPropagation matters more than before: this sits inside the
              bar's onClick, so without it enabling notifications would also
              toggle the scanner panel. */}
          <div
            data-arena-part="coin-alert-bell"
            role="button"
            tabIndex={0}
            onClick={e => { e.stopPropagation(); enableNotifications(); }}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); enableNotifications(); } }}
            title={notifEnabled ? t('ARENA_ALERTS_ON_TITLE') : t('ARENA_ALERTS_ENABLE_TITLE')}
            style={{
              /* 28x20 before - WCAG 2.2 SC 2.5.8 wants 24 in both axes, and a
                 notification toggle is a standalone control so the inline
                 exception does not apply. Grown via minHeight and centring so
                 the bell glyph and the pill border look unchanged. */
              minWidth: 24, minHeight: 24,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              padding: '3px 7px', borderRadius: 7, border: '0.5px solid',
              background: notifEnabled ? '#152b1e' : 'transparent',
              borderColor: notifEnabled ? '#266038' : 'rgba(255,255,255,0.08)',
              color: notifEnabled ? 'var(--green-soft)' : 'var(--txt-dim)',
              fontSize: 'var(--fs-caption)', cursor: 'pointer', flexShrink: 0, lineHeight: 1,
            }}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              {!notifEnabled && <line x1="2" y1="2" x2="22" y2="22" />}
            </svg>
          </div>
          {/* Decorative: aria-expanded on the trigger button already conveys
              this state, so announcing an arrow glyph on top of it is noise. */}
          <span aria-hidden="true" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)', flexShrink: 0 }}>{scannerOpen ? '▲' : '▼'}</span>
        </div>

        {/* ── Flyout panel (appears on hover / click) ── */}
        {scannerOpen && (
          <div
            className="scanner-flyout"
            style={{
              position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50,
            }}
          >
          <div style={{
            background: 'var(--bg2)', border: '0.5px solid var(--bdr)',
            borderRadius: 10, overflow: 'hidden',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
          }}>
            {/* Search bar */}
            <div style={{ borderBottom: '0.5px solid var(--bdr)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, opacity: 0.3 }}>
                <circle cx="5" cy="5" r="3.5" stroke="currentColor" strokeWidth="1.3"/>
                <line x1="8" y1="8" x2="11" y2="11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              <input
                ref={scannerSearchRef}
                type="text"
                className="clipped-row-search"
                placeholder={t('ARENA_SCANNER_SEARCH_PLACEHOLDER')}
                value={scannerSearch}
                onChange={e => setScannerSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(null, 1); } }}
                style={{ flex: 1, background: 'transparent', border: 'none', padding: '7px 0', fontSize: 'var(--fs-caption)', color: 'var(--txt)' }}
              />
              {scannerSearch && (
                <button onClick={() => setScannerSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--txt3)', fontSize: '0.8125rem', lineHeight: 1 }} aria-label={t('ARENA_SCANNER_CLEAR_SEARCH_ARIA')}>×</button>
              )}
            </div>

            {/* Category chips, INSIDE the list under the search box (owner, 2026-11-13). The search bar and this row sit above the scrolling rows, so they
                stay in view while the rows scroll. The active chip says so with a check and a heavier weight as well as colour (aria-pressed for assistive tech). */}
            <div className="scanner-cat-row" role="group" aria-label={t('ARENA_SCANNER_CAT_GROUP_ARIA')} style={{ borderBottom: '0.5px solid var(--bdr)' }}>
              {COIN_CATEGORIES.map(k => {
                const n = catCounts ? catCounts[k] : 0;
                const on = coinCat === k;
                return (
                  <button
                    key={k}
                    type="button"
                    data-cat={k}
                    aria-pressed={on}
                    aria-label={t('ARENA_SCANNER_CAT_COUNT_ARIA', { category: t(CAT_LABEL_KEYS[k]), n })}
                    tabIndex={on ? 0 : -1}
                    className={`gsc-tf-btn scanner-cat-chip${on ? ' on' : ''}`}
                    style={{ fontWeight: on ? 700 : 500 }}
                    data-empty={n === 0 && !on ? 'true' : undefined}
                    onClick={e => { chooseCat(k); try { e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch { /* old browser */ } }}
                    onKeyDown={onCatKey}
                  >
                    {on && <span aria-hidden="true">{'\u2713 '}</span>}{t(CAT_LABEL_KEYS[k])}<span aria-hidden="true" className="scanner-cat-n">{n}</span>
                  </button>
                );
              })}
            </div>

            {/* Column header */}
            <div className="scanner-flyout-grid" style={{
              display: 'grid', gridTemplateColumns: '1fr 78px 44px 44px 72px 32px',
              padding: '6px 12px',
              borderBottom: '0.5px solid var(--bdr)',
              background: 'var(--bg1)',
            }}>
              {([
                { id: 'name', key: 'ARENA_SCANNER_COL_NAME', align: 'left' },
                { id: 'price', key: 'ARENA_SCANNER_COL_PRICE', align: 'right' },
                { id: '24h', key: 'ARENA_SCANNER_COL_24H', align: 'right' },
                { id: 'vsbtc', key: 'ARENA_SCANNER_COL_VS_BTC', align: 'right' },
                { id: 'status', key: 'ARENA_SCANNER_COL_STATUS', align: 'right' },
                { id: 'score', key: 'ARENA_SCANNER_COL_SCORE', align: 'right' },
              ] as const).map(col => (
                <span key={col.id} className={col.id === 'vsbtc' ? 'scanner-flyout-vsbtc' : undefined} style={{ fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--txt3)', textAlign: col.align }}>{t(col.key)}</span>
              ))}
            </div>

            {/* Coin rows */}
            <div className="scanner-flyout-rows">
            {visibleScannerRows.length === 0 ? (
              <div style={{ padding: '12px', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                {(() => {
                  /* The matches exist, just not in this category: offer the category that holds most of them (All if none of the others does), keeping the search text. */
                  const others = COIN_CATEGORIES.filter(k => k !== coinCat && k !== 'all' && (catCounts?.[k] ?? 0) > 0).sort((x, y) => (catCounts?.[y] ?? 0) - (catCounts?.[x] ?? 0));
                  const target: CoinCategory = others[0] ?? 'all';
                  const found = catCounts?.[target] ?? 0;
                  if (scannerQ && coinCat !== 'all' && found > 0) {
                    return (<>
                      <span>{t('ARENA_SCANNER_EMPTY_IN_CAT', { category: t(CAT_LABEL_KEYS[coinCat]), n: found, other: t(CAT_LABEL_KEYS[target]) })}</span>
                      <button type="button" className="gsc-tf-btn on scanner-cat-chip" onClick={() => chooseCat(target)}>{t('ARENA_SCANNER_EMPTY_SWITCH', { other: t(CAT_LABEL_KEYS[target]) })}</button>
                    </>);
                  }
                  return (<>
                    <span>{t('ARENA_SCANNER_NO_MATCH', { search: scannerSearch })}</span>
                    {scannerSearch && <button type="button" className="gsc-tf-btn scanner-cat-chip" onClick={() => { setScannerSearch(''); scannerSearchRef.current?.focus(); }}>{t('ARENA_SCANNER_CLEAR_SEARCH_ARIA')}</button>}
                  </>);
                })()}
              </div>
            ) : visibleScannerRows.map(({ c, sq: rowSq, price, change, vsBtc, badges, hasSignals, canRead }) => {
              const isSelected  = c === selectedCoin;
              /* A row with no funding and no OI can never be active - and must not read as a
                 calm market either. `isActive` stays false and the two signal cells below print
                 an explicit unknown instead of 0 and a neutral dot. */
              const isActive    = hasSignals && rowSq.dir !== 'NEUTRAL' && rowSq.score >= 30;
              const icon        = rowSq.dir === 'SHORT_SQ' ? '↑' : rowSq.dir === 'LONG_LIQ' ? '↓' : '';
              const statusLabel = rowSq.dir === 'SHORT_SQ' ? t('ARENA_SCANNER_STATUS_SQUEEZE') : rowSq.dir === 'LONG_LIQ' ? t('ARENA_SCANNER_STATUS_FLUSH') : t('ARENA_SCANNER_STATUS_NEUTRAL');
              const vsBtcColor  = vsBtc == null ? 'var(--txt3)' : vsBtc >= 2 ? 'var(--green-2)' : vsBtc <= -2 ? 'var(--red)' : 'var(--txt3)';
              return (
                <button
                  key={c}
                  /* A STABLE HANDLE PER ROW, the companion to `scanner-trigger` on the wrapper
                     above (#1775). The trigger got one because its `aria-expanded` is shared with
                     four other components and its accessible name contains the SELECTED coin; the
                     rows have the matching problem for the opposite reason - their accessible name
                     is the concatenation of all six grid cells (label, score, change, RSI, funding,
                     caret), so `getByRole("button", /^BTC/)` matches by luck and breaks when a cell
                     changes. Keyed by the coin ID, which is what the search box filters on. */
                  data-testid={`scanner-row-${c}`}
                  className="scanner-flyout-grid"
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(e.currentTarget, 1); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(e.currentTarget, -1); }
                  }}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => {
                    coinTouchedRef.current = true;
                    if (c !== selectedCoin) track.coinSwitched(c);
                    setSelectedCoin(c); setScannerOpen(false); setScannerSearch(''); window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'coins' }));
                  }}
                  style={{
                    width: '100%', display: 'grid',
                    gridTemplateColumns: '1fr 78px 44px 44px 72px 32px',
                    alignItems: 'center', padding: '7px 12px 7px 9px',
                    background: isSelected ? 'color-mix(in srgb, var(--accent-2) 8%, transparent)' : 'transparent',
                    border: 'none',
                    /* THE SELECTED ROW IS NOT SHOWN BY COLOUR ALONE (#1263, QA run: aria-current plus a 3 px start bar). Transparent when not selected, so no row shifts. */
                    borderInlineStart: '3px solid ' + (isSelected ? 'var(--accent-2)' : 'transparent'),
                    borderBottom: '0.5px solid var(--bdr)',
                    cursor: 'pointer', textAlign: 'left', transition: 'background 0.12s',
                  }}
                  onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg3)'; }}
                  onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                >
                  {/* Coin icon + name + tech badges */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CoinIcon
                      coin={c}
                      size={22}
                      color={isActive ? rowSq.color : undefined}
                      bg={isActive ? withAlpha(rowSq.color, '1a') : undefined}
                    />
                    <div>
                      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: isSelected ? 'var(--accent-2)' : isActive ? 'var(--txt)' : 'var(--txt3)', lineHeight: 1.2 }}>
                        {displayCoin(c)}
                      </div>
                      {badges.length > 0 ? (
                        <div style={{ display: 'flex', gap: 3, marginTop: 2, flexWrap: 'wrap' }}>
                          {badges.map(b => {
                            const col = b.tone === 'good' ? 'var(--green-2)' : 'var(--red)';
                            return (
                              <span key={b.key} style={{
                                fontSize: 'var(--fs-caption)', fontWeight: 700,
                                padding: '1px 4px', borderRadius: 3,
                                color: col, background: withAlpha(col, '18'), border: `0.5px solid ${withAlpha(col, '33')}`,
                              }}>{t(b.key)}</span>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1 }}>
                          {/* Said before the click, not after. A row with no AI read is still worth
                              selecting - the chart and the price work - so this is a note, not a
                              disabled control. */}
                          {canRead ? t('ARENA_SCANNER_USDT_PERP') : coinKind(c) ? t('ARENA_SCANNER_KIND_NO_AI_READ', { kind: t(KIND_LABEL_KEYS[coinKind(c) as CoinKind]) }) : t('ARENA_SCANNER_NO_AI_READ')}
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Price */}
                  <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: isActive ? 'var(--txt)' : 'var(--txt3)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                    {price ? currencyPrefix(c) + fmtPrice(price, dateLocale(locale)) : quoteGap(c, 'price')}
                    {price ? <StalePriceAge coin={c} /> : null}
                  </span>
                  {/* 24h % */}
                  <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'right', color: change == null ? 'var(--txt3)' : change >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
                    {change != null ? (change >= 0 ? '+' : '') + change.toFixed(1) + '%' : price ? quoteGap(c, 'narrow') : null}
                  </span>
                  {/* vs BTC */}
                  <span className="scanner-flyout-vsbtc" style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'right', color: vsBtcColor }}>
                    {vsBtc != null ? (vsBtc >= 0 ? '+' : '') + vsBtc.toFixed(1) + '%' : c === 'btc' ? '-' : price ? quoteGap(c, 'narrow') : null}
                  </span>
                  {/* Status */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                    {isActive ? (
                      <span style={{
                        fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '1px 6px',
                        borderRadius: 4, background: withAlpha(rowSq.color, '18'),
                        border: `0.5px solid ${withAlpha(rowSq.color, '44')}`,
                        color: rowSq.color,
                      }}>
                        {icon} {statusLabel}
                      </span>
                    ) : (
                      <span
                        style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}
                        title={hasSignals ? undefined : t('ARENA_SCANNER_NO_SIGNALS_TITLE')}
                      >
                        {hasSignals ? t('ARENA_SCANNER_NEUTRAL_DOT') : t('ARENA_SCANNER_NO_SIGNALS')}
                      </span>
                    )}
                  </div>
                  {/* Score */}
                  <span
                    style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: isActive ? rowSq.color : 'var(--txt3)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}
                    title={hasSignals ? undefined : t('ARENA_SCANNER_NO_SIGNALS_TITLE')}
                  >
                    {hasSignals ? rowSq.score : '\u2013'}
                  </span>
                </button>
              );
            })}
            </div>

            {/* Footer */}
            <div style={{ padding: '5px 12px', background: 'var(--bg1)', borderTop: '0.5px solid var(--bdr)' }}>
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('ARENA_SCANNER_FOOTER_EXPLAINER')}</span>
            </div>
          </div>
          </div>
        )}
      </div>
      <ArenaVerdictRow
        coin={selectedCoin}
        label={t('ARENA_VERDICT_ROW_LABEL')}
        onOpenTab={setDtab}
        fit={findStrategy(arenaStrategy) || verdictWaitHeld ? { key: `${selectedCoin}|${readTf}|${verdictWaitHeld ? 'held' : arenaStrategy}|${locale}`, time: longestVerdictTime(dateLocale(locale)) } : undefined}
        onOpenCell={id => { if (id === 'confluence' && confluenceLocked) setProCardOpen(true); setPtab(id === 'ai' ? 'ai-read' : id === 'confluence' ? 'signals' : id === 'ema' ? 'ribbon' : id === 'timeframes' ? 'times' : 'strategy'); }}
        inputs={{
          t,
          signedIn: !!user,
          authLoading,
          planLoading: !!user && entitlementsLoading,
          entitled: entitlementStatus === 'entitled',
          planUnknown: entitlementStatus === 'unknown',
          ai: (() => {
            const fresh = !!result && !dismissedResults.has(selectedCoin) && nowMs - result.analyzedAt < CACHE_MAX_AGE_MS;
            const sig = result?.signal;
            const word = sig === 'BULLISH' ? t('ARENA_VERDICT_LONG') : sig === 'LEAN BULLISH' ? t('ARENA_VERDICT_LEAN_LONG') : sig === 'BEARISH' ? t('ARENA_VERDICT_SHORT') : sig === 'LEAN BEARISH' ? t('ARENA_VERDICT_LEAN_SHORT') : t('ARENA_VERDICT_WAIT');
            return {
              loading: readLoading,
              error: !!readError && !readLimitHit,
              text: fresh && result ? `${word} ${result.confidence}%` : null,
              short: fresh && result && (sig === 'LEAN BULLISH' || sig === 'LEAN BEARISH') ? `${t(sig === 'LEAN BULLISH' ? 'ARENA_VSHORT_LEAN_LONG' : 'ARENA_VSHORT_LEAN_SHORT')} ${result.confidence}%` : null,
              tone: sig && sig.includes('BULLISH') ? 'bull' as const : sig && sig.includes('BEARISH') ? 'bear' as const : 'neutral' as const,
            };
          })(),
          ema: (() => {
            const w = emaVerdictWords(emaSignal.verdict, t);
            return { loading: emaSignal.loading || emaSignal.verdict === 'LOADING', error: !!emaSignal.error, locked: !!emaSignal.signalLock, aboveCeiling: false, text: w.text, tone: w.tone };   // row 368: the ribbon runs on 1W and 1M
          })(),
          strategy: { picked: !!findStrategy(arenaStrategy), custom: !findStrategy(arenaStrategy) && (strategySelection.length > 0 || customPicked), locked: !!strategyState.coinLock, loading: strategyState.loading, unavailable: !!(strategyState.unavailable || strategyState.error || strategyState.unsupportedTf), failed: !!strategyState.error, side: sideOfStrategy(strategyState), last: strategyState.lastSignal?.turned ? null /* row 388 (e): an over signal is no longer named here; the wait word stays */ : strategyState.lastSignal ?? null, timeText: (ms: number) => signalTimeText(ms, dateLocale(locale), readTf) },
        }}
      />
      <ArenaHeadFit strategyPicked={!!findStrategy(arenaStrategy)} pickKnown={selectionSeeded || settingsLoadStatus === 'error' || (!authLoading && !user)} />
      </div>

      {/* ── TRADFI NOTE: what this instrument is, and the one fact that is easy to get wrong ──
          A tokenized stock, ETF or commodity contract trades around the clock; the market behind it does
          not. A pre-IPO reference is not a listed share at all. Shown only when the selected coin is one. */}
      {coinKind(selectedCoin) && (
        <p data-testid="tradfi-note" style={{ margin: '0 0 10px', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.45 }}>
          <span style={{ color: 'var(--txt2)', fontWeight: 600 }}>{t(KIND_LABEL_KEYS[coinKind(selectedCoin) as CoinKind])}</span>
          {', '}
          {coinKind(selectedCoin) === 'preipo' ? t('ARENA_TRADFI_NOTE_PREIPO') : t('ARENA_TRADFI_NOTE')}
        </p>
      )}
      {/* THE WARNING, under the kind line (owner, 2026-11-13). 'hkd': the price is in Hong Kong dollars and every
          figure is printed with "HK$". 'disputed': two exchanges quote different definitions of this price. */}
      {coinCaveat(selectedCoin) && (
        <p data-testid="tradfi-caveat" role="note" style={{ margin: '0 0 10px', fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--amber)', lineHeight: 1.45 }}>
          {t(coinCaveat(selectedCoin) === 'hkd' ? 'ARENA_CAVEAT_HKD' : 'ARENA_CAVEAT_DISPUTED')}
        </p>
      )}

      {/* ── Workspace: chart (left) + evidence rail (right) ── */}
      <div className="arena-ws">
        <div className="arena-ws-chart">
        <div className="arena-ws-a">
      {/* VWAP, open interest and funding rate as one line above the chart, from 981 px (approved layout, 2026-12-22); the Market tab's cards carry them below that. */}
      <div className="arena-mkt-strip" data-arena-part="market-strip"><CoinMarketSnapshot coin={selectedCoin} tf={tfReady ? readTf : ''} variant="strip" extra={(() => {
        /* THE PHONE'S ONE SMALL LINE ENDS WITH THE HEALTH GRADE (approved phone layout, 2026-12-22): the picker's own grade chip is not drawn there. */
        const hs = computeCoinHealth(store.coins[selectedCoin], selectedCoin);
        return <><span className="cms-strip-label">{t('ARENA_HEAD_HEALTH')}</span><b className="cms-strip-val" data-arena-part="coin-grade-line" title={healthGradeName(hs.grade, hs.labelKey, t)} {...healthGradeA11y(hs.grade, hs.labelKey, t)} style={{ color: hs.color }}>{hs.partial ? '-' : hs.grade}</b></>;
      })()} /></div>
      {/* #1596: a coin outside BTC/ETH/SOL for an account that has not paid (Free or free trial): a clean chart, and this one line. No
          markers and no locked circles are drawn (lib/signalCoinGate.ts gateSignal). */}
      {planChecking && (
        <div role="status" aria-live="polite" data-testid="arena-plan-checking" style={{ margin: '0 0 8px', fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>{t('ARENA_PLAN_CHECKING')}</div>
      )}
      {/* ── CHART - KLineChart with auto Entry/SL/TP overlays ── */}
      <div data-arena-part="chart" data-strategy={arenaStrategy ?? ''}>
      <KLineProChart ribbonOnlyLengths={arenaStrategy === 'ema_stack' ? emaStackRibbonLengths(readTf) : null} hold={!tfReady} onLiveBars={onLiveBars} coin={selectedCoin} tf={readTf} onTfChange={handleTfChange} result={result} emaSignal={emaSignal} ribbonMarks={!signalStrategyId} strictNoteWithStrategy={!!findStrategy(arenaStrategy)?.followsStrictSwitch} chartAlerts={chartAlerts} onAlertMove={handleAlertMove} gexLevels={selectedCoin === 'btc' ? { flip: store.btcGexFlip, maxPain: store.btcMaxPain } : null} liqClusters={chartLiqClusters} liqLevels={liqLevels} liqHistOnly={liqHistOnly} liqHistPartial={liqHistPartial || liqWin.partial} liqHistStatus={liqHistStatus} liqHistDays={liqProf.days} liqHistReadAt={liqWin.at} onStructure={setChartStructure} indicators={strategySelection} indicatorParams={strategyParams} strategyOverlay={arenaStrategy ? strategyState.result?.overlay ?? null : null} readDrawing={readDrawing} strategyBoxName={strategyBox.name} strategyNoSetup={!!arenaStrategy && strategyState.result?.verdict === 'wait' && !(strategyState.result.overlay && (strategyState.result.overlay.levels.length || strategyState.result.overlay.zones.length || strategyState.result.overlay.lines.length))} showSR={showSRDrawn} onShowSRChange={v => (layersLocked ? openLayersGate() : setShowSR(v))} showLiq={showLiqDrawn} onShowLiqChange={v => (layersLocked ? openLayersGate() : setShowLiq(v))} showEma={showEma} showRsi={showRsi || pickedStrategyId === 'rsi_divergence'} onShowEmaChange={setShowEma} onShowRsiChange={setShowRsi} onUnlock={() => setUpgradeGate(t('ARENA_DRAW_STRUCTURE_GATE_FEATURE_LABEL'))} onOpenLayers={() => setPtab('strategy')} layersLocked={layersLocked} rsiByStrategy={pickedStrategyId === 'rsi_divergence' && !showRsi ? t(findStrategy(pickedStrategyId)!.nameKey) : null} />
      </div>
      {/* THE "DRAWN FROM" LINE IS BELOW THE CHART (QA regression on qa 854b4cd19, the owner's phone rule: the chart stays put while strategies are switched). Above the chart it appeared only when the picked strategy had a live call and pushed the chart down 48 px, then back up on the next strategy. Here it can only move what is under the chart. */}
      {(() => {
        const boxName = strategyBox.name;
        const readSource = readDrawing && cacheEntry ? t(cacheEntry.mode === 'deep' ? 'READ_DRAW_DEEP' : 'READ_DRAW_QUICK') : null;
        if (!readSource && !boxName) return null;
        return (
          <div className="arena-drawn" data-arena-part="drawn-from" role="status">
            <span className="arena-drawn-src">
              {readSource ? t('READ_DRAW_DRAWN_FROM', { source: readSource }) : null}
              {readSource && boxName ? ' ' : null}
              {boxName ? t('READ_DRAW_FROM_STRATEGY', { name: boxName }) : null}
            </span>
            <button type="button" className="arena-drawn-clear" data-testid="clear-from-chart" onClick={() => setClearedDraw({ read: readDrawKey, call: strategyBox.key })}>{t('READ_DRAW_CLEAR')}</button>
          </div>
        );
      })()}
      {/* ── Auth / upgrade notice ── BELOW THE CHART (arena layout shift, #1263). It exists only for a signed-out visitor and appears when auth resolves, about half a
          second after first paint. Above the chart it pushed the whole chart workspace down 54 px (QA's element measurement: CLS 0.041 on a CI build, 0.196 on the real network). Down here it can
          only push what is under the chart. */}
      {/* THE NOTICE'S ROOM FROM THE FIRST PAINT: a hidden copy of the notice, same words, so a signed-out visitor's page does not move 48 px when the session is read (globals.css `.arena-auth-ghost`: drawn only when no session is stored, never shown, no link). The real notice replaces it in the same place. */}
      {authLoading && (
        <div className="usage-auth-notice arena-auth-ghost" aria-hidden="true" data-ptp="ai-read">{t('ARENA_AUTH_NOTICE')}{' '}<span className="usage-auth-link">{t('ARENA_AUTH_SIGN_IN_LINK2')}</span></div>
      )}
      {!user && !authLoading && (
        <div className="usage-auth-notice" data-arena-part="signin-notice" data-ptp="ai-read">
          {t('ARENA_AUTH_NOTICE')}{' '}
          <Link href={signInWallHref(`/arena?coin=${selectedCoin}&tf=${readTf}`, '/arena')} className="usage-auth-link">{t('ARENA_AUTH_SIGN_IN_LINK2')}</Link>
        </div>
      )}
      {/* THE EMA RIBBON'S STRICTER-SIGNALS SWITCH (owner, 2026-11-17): one compact line directly under the chart (so before the Strategy panel on a phone and before the EMA ribbon card on a desktop), no longer a card with a description line. It only
          changes the EMA ribbon signal (useEMAStrategy's filter params); no other strategy reads it. The setting key (anti_chop_enabled) and its default (off) are unchanged. The Tip sits OUTSIDE the button (Tip is focusable; nesting it would be a control inside a control). */}
      <div className="arena-antichop-row" data-arena-part="ema-strict" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 0 8px' }}>
        {strictSwitch}
      </div>
        </div>
        <div className="arena-strat-wrap" data-arena-part="strategy-picker">
          {settingsLoadStatus === 'error' && <ArenaSettingsError onRetry={refreshSettings} />}
          <ArenaStrategyRow coin={selectedCoin} tf={readTf} strategy={arenaStrategy} customPicked={customPicked} selectedCount={strategySelection.length} disabled={planUnsettled || settingsLoadStatus !== 'ready'} layersOpen={layersOpen} onPick={handleStrategyMenuPick} onLayers={() => setLayersOpen(v => !v)} />
        </div>
        <div className="arena-tabs-row">
          <ArenaTabs variant="narrow" tab={ptab} onTab={setPtab} />
          <ArenaAskEntry coin={selectedCoin} variant="dock" />
        </div>
        <div className="arena-ws-main">
        <ArenaTabs variant="wide" tab={dtab} onTab={setDtab} />
        <div className="arena-ws-body">
      {/* ── Strategy (#930) ── First in the rail, per the owner-approved layout.

          It owns the selection and nothing else yet: `onRun` is the seam where
          the four consumers - chart overlays, QUICK, DEEP and ASK AI - get
          wired, and that is deliberately a separate change. One selection
          driving a chart plus three AI actions is the part that goes wrong
          quietly, and it should not land inside a layout diff. */}
      {/* #1335: `running` also covers authLoading, not just readLoading. Without
          it, a click that lands before auth resolves reaches runStrategy()
          while `user` is still null, which redirects to /login and returns
          before readLoading is ever set - so the button never visibly
          disables at all for that click, on a signed-in account, during the
          one window this matters. */}
      <div className="arena-ws-strat" id="arena-panel-strategy" data-ptp="strategy" role="tabpanel" aria-labelledby="arena-tab-strategy">
      <StrategyPanel lastReadTf={result?.tf ?? null} customPicked={customPicked} overlays={overlayStates({ showSR: showSRDrawn, showLiq: showLiqDrawn, showEma, showRsi, hasLiq: liqLevels.length > 0, hasGex: selectedCoin === 'btc' && ((store.btcGexFlip != null && isFinite(store.btcGexFlip)) || (store.btcMaxPain != null && isFinite(store.btcMaxPain))) })} trendNode={findStrategy(arenaStrategy) ? <ArenaStrategyLine def={findStrategy(arenaStrategy)} state={strategyState} trend={higherTrend(store.coins[selectedCoin], readTf)} part="trend" /> : null} rsiByStrategy={pickedStrategyId === 'rsi_divergence' && !showRsi ? t(findStrategy(pickedStrategyId)!.nameKey) : null} paramsReset={paramsReset} layersLocked={layersLocked} onOverlayToggle={id => ((id === 'SR' || id === 'LIQ_CLUSTERS') && layersLocked ? openLayersGate() : id === 'SR' ? setShowSR(!showSR) : id === 'EMA_RIBBON' ? setShowEma(!showEma) : id === 'RSI' ? setShowRsi(!showRsi) : setShowLiq(!showLiq))} status={settingsLoadStatus} onRetry={refreshSettings} selected={strategySelection} onSelectedChange={handleStrategySelectionChange} params={strategyParams} onParamsChange={handleStrategyParamsChange} onRun={runStrategy} runGate={runGate} strategy={arenaStrategy} onStrategyPick={handleStrategyMenuPick} coin={selectedCoin} tf={readTf} strategyState={strategyState} planChecking={planUnsettled} onCoinLockOpen={() => lockedClick(t('ARENA_VERDICT_STRATEGY'))} />
      </div>
      {/* Directly under the chart, on the owner's request (#370). The read
          refers to what the chart shows - "price below EMAs", "closing below
          the swing low", "lower wick at Fib support" - so anything between
          them makes the reader hold the chart in their head while scrolling.

          This pushes the EMA Ribbon card down one slot. The comment there
          says it "sits directly under the chart"; that was true and is no
          longer, and the owner asked for this order explicitly. */}

      {/* EMA Ribbon Strategy card - sits directly under the chart so it reads as
          the explanation of the chart's own Buy/Sell markers, not a stray card
          four sections down. */}
      <div className="arena-pane" data-pane="signals" data-ptp="ribbon" data-seq="1" role="tabpanel" aria-labelledby="arena-tab-ribbon">
      <div data-arena-part="ema-ribbon" id="arena-panel-ema">
      <EMASignal signal={emaSignal} tf={tfReady ? readTf : ''} coin={selectedCoin} pullbackWarning={pullbackLine} headerAction={<span className="arena-antichop-card" data-arena-part="ema-strict-card">{strictSwitch}</span>} />
      </div>
      </div>
      {/* ── Market snapshot - VWAP / Open Interest / Funding for the selected coin ── */}
      <div className="av-rail-panel" data-arena-part="market-snapshot" data-pane="market" data-ptp="market" data-seq="1" role="tabpanel" aria-labelledby="arena-tab-market">
        <div className="av-rail-panel-h">{t('ARENA_MARKET_SNAPSHOT_HEADER')}</div>
        <CoinMarketSnapshot coin={selectedCoin} tf={tfReady ? readTf : ''} />
        {/* SQUEEZE AND FLUSH, IN WORDS, NEXT TO THE FUNDING CARD (PM, 2026-12-23): the coin bar's colour-only dot is gone; when the scanner finds a squeeze building or a flush risk it is said here with the read card's own words. Nothing is drawn when it is quiet or unknown. */}
        {scannerRows.some(x => x.sq.enough) && (sqzCount > 0 || flushCount > 0) && (
          <p className="av-squeeze-note" data-testid="market-squeeze-note">
            <span>{t('ARENA_FCHIP_SQUEEZE')}</span>{' '}
            {sqzCount > 0 && <b style={{ color: 'var(--green-fg, var(--green))' }}>{t('ARENA_FCHIP_V_BUILDING')}</b>}
            {sqzCount > 0 && flushCount > 0 && ', '}
            {flushCount > 0 && <b style={{ color: 'var(--red)' }}>{t('ARENA_FCHIP_V_FLUSH_RISK')}</b>}
          </p>
        )}
      </div>
      {/* The source of the chart's realized-cluster lines above (#766), running
          headless since #811 — mounted and streaming, rendering nothing.

          The owner looked at the deployed page and did not want the card: it
          was 844px whose HOT PRICE LEVELS bars are the same eight clusters the
          chart draws as lines directly above them. That reads as duplication
          only once both are on screen together, which is one deploy after the
          feature landed — not something the diff showed.

          It cannot simply be unmounted. This component owns the Binance and
          Bybit sockets and the 24h accumulation, and the chart's lines come
          from its onClusters. Removing it removes the feature the owner asked
          for.

          REPLACES the BTC Liquidation Heatmap that stood here. That card was
          unreachable code, not a working feature: it rendered only when
          `store.btcLiqLevels.length > 0`, and that array is permanently empty -
          Coinglass retired the v2 endpoints, v4 answers 401 on this tier, and
          pendings/PENDING.md:18 defers the upgrade until revenue. It had drawn
          zero times, for every coin, in every theme. `LiqHeatmap.tsx` and its
          labels are left in the repo untouched, so restoring it is one import
          if the Coinglass tier is ever bought.

          What replaces it is not the same claim. The heatmap showed PREDICTED
          liquidation levels bought from a vendor; this shows REALIZED ones
          streamed from Binance and Bybit - keyless, free, and not BTC-only. */}
      <div className="arena-pane" data-pane="market" data-ptp="market" data-seq="3" data-arena-part="liq-feed">
      <LiqFeed onClusters={handleLiqClusters} onHistoryVenues={setLiqHistOnly} onHistoryPartial={setLiqHistPartial} coinFilter={selectedCoin.toUpperCase()} headless />
      </div>
      {/* GEX / Options Market Pressure table removed here 2026-07-25
          (signal-overload pass): biggest single block on the page (~456px),
          BTC-only, and max-pain/net-gamma is background context rather than a
          trade decision - it still feeds the AI read above, which is where it
          now surfaces. Full table remains on the Liquidation Map page for
          anyone who wants the raw numbers. */}
      {/* ── Pullback warning - reuses the Distribution score for the selected coin.
          "This pump is getting weaker" made explicit as text, not just a header chip. ── */}
      <div className="arena-pane" data-pane="market" data-ptp="market" data-seq="2" data-arena-part="pullback-warning">
      {(() => {
        const d = store.coins[selectedCoin];
        const res = d?.price ? computeDistributionScore(distInputsFromCoin(d, belowVwapHeld)) : null;
        if (!res || res.score < 45) {
          /* NOTHING TO WARN OF IS SAID, NOT LEFT BLANK (approved Arena layout, 2026-12-22): from 981 px the Market tab would be an empty panel; this line says what it is for. Hidden below 981 px, where the tab has not changed. No price yet: the panel says it is waiting, never "none". */
          return <div className="arena-pullback-none" data-testid="pullback-none"><span className="arena-pullback-h">{t('ARENA_PULLBACK_TITLE')}</span><b>{d?.price ? t('ARENA_PULLBACK_NONE') : store.pricesFailed ? t('ARENA_PULLBACK_FEED_DOWN') : t('ARENA_VERDICT_LOADING')}</b>{d?.price ? <span className="arena-pullback-hint">{t('ARENA_PULLBACK_NONE_HINT')}</span> : store.pricesFailed ? <span className="arena-pullback-hint">{t('ARENA_PULLBACK_FEED_RETRY')}</span> : null}</div>;
        }
        const col = distributionColor(res.score);
        return (
          <div style={{
            marginBottom: 10, padding: '10px 12px', borderRadius: 10,
            background: withAlpha(col, '0f'), border: `0.5px solid ${withAlpha(col, '44')}`,
            display: 'flex', alignItems: 'flex-start', gap: 8,
          }}>
            <span style={{ color: col, lineHeight: 0, flexShrink: 0, marginTop: 1 }}><Warn size={14} /></span>
            <div>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: col, marginBottom: 2 }}>
                {res.score >= 70 ? t('ARENA_DIST_WARN_PULLBACK') : t('ARENA_DIST_WARN_EARLY_WEAKNESS')}
                <span style={{ fontWeight: 400, color: 'var(--txt3)', marginLeft: 6 }}>({res.score}/100)</span>
                {/* #661: same disclosure as the tracker cards. Absent when the
                    score used every input, so the note means something when it
                    does appear. */}
                {res.inputsPresent < res.inputsTotal && (
                  <span style={{ fontWeight: 400, color: 'var(--txt3)', marginLeft: 6, fontFamily: 'var(--font-mono), monospace' }}>
                    {t('SCORE_INPUTS_PARTIAL', { present: String(res.inputsPresent), total: String(res.inputsTotal) })}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.4 }}>
                {res.reasons.join(', ')}
              </div>
            </div>
          </div>
        );
      })()}
      </div>
      {/* ── Full breakdown - always visible (was collapsible, user asked for it
          up front rather than an extra click to drill in). Granular technical
          cards (higher-timeframe context, stop zone) plus the AI's long-form
          reasoning/patterns. Multi-timeframe alignment moved up into the
          .arena-ws-chart column above - see the comment there. ── */}
      {/* StopLossZone ("Order Flow Setup" card) stays removed - its stop + R:R
          duplicated the AI read card's own STOP and R:R cells. Component kept in
          the codebase, just not mounted here. */}
      {/* ── SESSION HISTORY ── */}
      {/* The Undo toast and the phone Undo row are mounted OUTSIDE the history gate (QA, 142h): Clear empties the list, and a host inside the gate left with it, so nothing offered Undo while the clear still went through after 6 s. */}
      {undo.node}
      <div className="arena-pane" data-pane="history" data-ptp="history" data-seq="1" data-arena-part="session-history" role="tabpanel" aria-labelledby="arena-tab-history">
      {history.length === 0 && <div style={{ marginTop: 20 }}>{undo.inlineFor('history')}<p className="arena-hist-empty" data-testid="arena-history-empty">{t('ARENA_HIST_EMPTY')}</p></div>}
      {history.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--txt-dim)' }}>{t('ARENA_SESSION_HISTORY_HEADER')}</div>
            <button
              onClick={() => {
                const before = history;
                setHistory([]); setDetailIdx(null);
                // Off the screen now; removed from storage when the Undo time runs out.
                undo.start(() => writeTabItem(ARENA_HIST_KEY, user?.id, null), () => setHistory(before), 'history');
              }}
              style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}
            >{t('ARENA_SESSION_HISTORY_CLEAR_BUTTON')}</button>
          </div>
          {undo.inlineFor('history')}

          {/* From 981 px the history is one table: the same columns and the same height for every row (approved Arena layout, 2026-12-22). The head row is drawn only there. */}
          <div className="arena-hist-head">
            <span>{t('ARENA_HIST_COL_READ')}</span><span>{t('ARENA_HIST_COL_COIN')}</span><span>{t('ARENA_HIST_COL_TF')}</span><span>{t('ARENA_HIST_COL_TYPE')}</span><span className="arena-hist-c-num">{t('ARENA_HIST_COL_CONF')}</span><span className="arena-hist-c-time">{t('ARENA_HIST_COL_TIME')}</span>
          </div>
          {history.map((h, i) => (
            <div key={i}>
              {/* A <button>, not a <div onClick> (#968). Same defect and same
                  fix as HypothesisTracker's card header in #942, one screen
                  over - unreachable by keyboard rather than badly announced.

                  Inner containers are <span> with an explicit display: a
                  button's content model is phrasing content, so block children
                  are invalid markup even where browsers tolerate them. */}
              <button
                type="button"
                className={`arena-hist-item${detailIdx === i ? ' arena-hist-open' : ''}`}
                onClick={() => setDetailIdx(detailIdx === i ? null : i)}
                aria-expanded={detailIdx === i}
                style={{ cursor: 'pointer' }}
              >
                <span className="arena-hist-cols">
                  <span className="arena-hist-c arena-hist-c-read" data-tone={h.signal.includes('BULLISH') ? 'bull' : h.signal.includes('BEARISH') ? 'bear' : 'neutral'}>{histSignalWord(h.signal)}</span>
                  <span className="arena-hist-c">{h.coin}</span>
                  <span className="arena-hist-c">{h.tf || ''}</span>
                  <span className="arena-hist-c">{h.mode ? t(h.mode === 'deep' ? 'USAGE_METER_DEEP_LABEL' : 'USAGE_METER_QUICK_LABEL') : ''}</span>
                  <span className="arena-hist-c arena-hist-c-num">{h.confidence}%</span>
                  <span className="arena-hist-c arena-hist-c-time">{h.time}{h.session ? `, ${h.session}` : ''}</span>
                </span>
                <span className="arena-hist-left" style={{ display: 'flex' }}>
                  <span className={`arena-hist-badge tag ${h.signal === 'BULLISH' || h.signal === 'LEAN BULLISH' ? 'tg' : h.signal === 'BEARISH' || h.signal === 'LEAN BEARISH' ? 'tr' : 'tp'}`}>
                    {histBadgeText(h.signal === 'BULLISH' ? t('ARENA_HIST_BADGE_LONG') : h.signal === 'LEAN BULLISH' ? t('ARENA_HIST_BADGE_LEAN_LONG') : h.signal === 'BEARISH' ? t('ARENA_HIST_BADGE_SHORT') : h.signal === 'LEAN BEARISH' ? t('ARENA_HIST_BADGE_LEAN_SHORT') : t('ARENA_HIST_BADGE_FLAT'))}
                  </span>
                  <span style={{ display: 'block' }}>
                    <span className="arena-hist-pair" style={{ display: 'block' }}>{h.coin}</span>
                    <span className="arena-hist-time" style={{ display: 'block' }}>{h.time}{h.session ? `, ${h.session}` : ''}{h.tf ? `, ${h.tf}` : ''}{h.mode ? `, ${t(h.mode === 'deep' ? 'USAGE_METER_DEEP_LABEL' : 'USAGE_METER_QUICK_LABEL')}` : ''}</span>
                  </span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="arena-hist-conf" style={{ display: 'block' }}>{h.confidence}%</span>
                  {/* aria-hidden: aria-expanded on the button already says open
                      or closed, so the glyph would only add "▼" to the name. */}
                  <span aria-hidden="true" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)' }}>{detailIdx === i ? '▲' : '▼'}</span>
                </span>
              </button>

              {detailIdx === i && (
                <div className={`arena-hist-detail sig-${h.signal.toLowerCase().replace(' ', '-')}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span className={`arena-sig-badge badge-${h.signal.toLowerCase().replace(' ', '-')}`} style={{ fontSize: 'var(--fs-caption)' }}>
                      {histBadgeText(h.signal === 'BULLISH' ? t('ARENA_HIST_BADGE_LONG') : h.signal === 'LEAN BULLISH' ? t('ARENA_HIST_BADGE_LEAN_LONG') : h.signal === 'BEARISH' ? t('ARENA_HIST_BADGE_SHORT') : h.signal === 'LEAN BEARISH' ? t('ARENA_HIST_BADGE_LEAN_SHORT') : t('ARENA_HIST_BADGE_FLAT'))}
                    </span>
                    <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--accent-2)' }}><Tip width={220} text={t('ARENA_CONFIDENCE_TIP')}>{t('ARENA_HIST_CONFIDENCE_PCT', { pct: h.confidence })}</Tip></div>
                  </div>
                  {h.entry && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                      <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600 }}>{t('ARENA_HIST_ENTRY_ZONE_LABEL')}</span>
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt)', fontFamily: 'monospace' }}>{h.entry}</span>
                    </div>
                  )}
                  <div className="arena-conf-bar" style={{ marginBottom: 10 }}>
                    <div className="arena-conf-fill" style={{
                      width: h.confidence + '%',
                      background: h.signal === 'BULLISH' ? '#7de0a4' : h.signal === 'LEAN BULLISH' ? '#86efac' : h.signal === 'BEARISH' ? '#ff9a92' : h.signal === 'LEAN BEARISH' ? '#fca5a5' : '#606060',
                    }} />
                  </div>
                  {h.reasoning && (
                    <div className="arena-reasoning">
                      <div className="arena-reasoning-title">{t('ARENA_REASONING_TITLE')}</div>
                      <div className="arena-reasoning-text"><ReasoningText text={h.reasoning} /></div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      </div>
        </div>
        </div>
      {/* THE TIMEFRAMES PANEL (multi-timeframe alignment) is its own block: from 981 px it is the narrow panel beside the Signals blocks and stays while the tabs change (approved Arena layout, 2026-12-22); on a phone it is still a Signals block, right after the EMA ribbon, as before. */}
      <div className="arena-pane arena-ws-tf" data-pane="signals" data-ptp="times" data-seq="1" data-arena-part="timeframes" role="tabpanel" aria-labelledby="arena-tab-times">
      <MultiTFAlignment coin={selectedCoin} candleRsi={emaSignal.rsiByTf} candleRsiLoading={emaSignal.loading} />
      </div>
      {/* Data collectors - run hooks for Grok context, render nothing.
          AbsorptionDetector is Pro-only: for free users it is not mounted at
          all, so its data never reaches the AI context either. */}
      <div style={{ display: 'none' }}>
        <MarketStructure coin={selectedCoin} onData={handleMsData} />
        {entitlementStatus === 'entitled' && <AbsorptionDetector coin={selectedCoin} onData={handleAbsData} />}
      </div>
        </div>
        <aside className="arena-ws-rail">
        <div className="arena-line-wrap" data-arena-part="strategy-vs-market">
          <ArenaStrategyLine def={strategyForTf(findStrategy(arenaStrategy), readTf)} state={strategyState} trend={higherTrend(store.coins[selectedCoin], tfReady ? readTf : '')} />
        </div>
      {/* Confluence Score - EMA Ribbon + Order Flow + Multi-TF RSI combined, plus a
          separate macro/event risk overlay (econ calendar + JPY carry-trade risk).
          Pro-only: free users get an in-place locked card so the layout holds. */}
      {/* Locked ONLY once we know the user is not entitled (#376).
          entitlementStatus starts 'not_entitled' while auth resolves, so
          gating on it alone renders the paywall to a paying account for as
          long as that takes - which reads as a broken subscription and costs
          a support message or a chargeback, not a pixel.
          Same guard as MultiTFAlignment:120, written for #310 and not carried
          here at the time.
          #1119: this card is #1119's own worked example of what a failed
          entitlements read used to cost a Pro user (the issue body names it
          by name), so it gets the full 3-way treatment - 'unknown' shows the
          "couldn't verify" card, never LockedFeatureCard's confirmed-free
          copy. */}
      <div className="arena-pane" data-pane="signals" data-ptp="signals" data-seq="2" data-arena-part="confluence" data-pro-closed={proCardOpen ? undefined : '1'} role="tabpanel" aria-labelledby="arena-tab-signals">
      {/* THE PLAN CARD'S ROOM FROM THE FIRST PAINT (layout shift): while the plan is not known, a hidden copy of the card sits in the same grid cell as what the box shows now, so the box is as tall as the card whatever the language or font (globals.css `.arena-plan-ghost`; it counts only for a signed-out visitor, and for a signed-in one whose last known plan, kept in this browser, was Free). Never shown, never focusable, no id. */}
      {(authLoading || (!!user && entitlementsLoading)) && proCardOpen && (
        <div className="arena-plan-ghost" aria-hidden="true"><ProInlineCard ghost feature={t('ARENA_CONFLUENCE_GATE_FEATURE_LABEL')} onClose={() => {}} /></div>
      )}
      {authLoading || entitlementStatus === 'entitled' ? (
        <ConfluenceScore coin={selectedCoin} emaSignal={emaSignal} jpyUsd={jpyUsd} structure={chartStructure} aboveCeiling={aboveAnalysisCeiling} />
      ) : !!user && entitlementsLoading ? (
        /* The plan read is still running (signed in, auth done): entitlementStatus says 'not_entitled' until it lands, which put the page's "With Pro" row on screen for about 0.8 s for a paying account (QA, #1651). A skeleton holds the slot; the locked row mounts only once the plan is known Free. Same guard as DryPowder and OnChainScore. */
        <SkeletonCard label={t('ARENA_CONFLUENCE_GATE_TITLE')} />
      ) : entitlementStatus === 'unknown' ? (
        <EntitlementUnknownCard title={t('ARENA_CONFLUENCE_GATE_TITLE')} onRetry={retryEntitlements} />
      ) : proCardOpen ? (
        <ProInlineCard feature={t('ARENA_CONFLUENCE_GATE_FEATURE_LABEL')} onClose={() => setProCardOpen(false)} signUpBack={signUpBackHref(null)} />
      ) : (
        <LockedFeatureCard
          title={t('ARENA_CONFLUENCE_GATE_TITLE')}
          description={t('ARENA_CONFLUENCE_GATE_DESC')}
          onUnlock={() => setUpgradeGate(t('ARENA_CONFLUENCE_GATE_FEATURE_LABEL'))}
          signUpBack={signUpBackHref(null)}
        />
      )}
      </div>
      {/* THE FIRST-VISIT SOUND QUESTION is the LAST thing in the rail. It appears only after settings load: above the chart it pushed the whole chart down (CLS 0.164, release run 43595134120), and directly under
          the Strategy card it still pushed Market snapshot and the panels beneath it while they were on screen (QA gate on qa 5b9d1ad, FREE 1280). At the end of the rail there is nothing beneath it in the rail. */}
      <div className="arena-pane" data-pane="ai-read" data-ptp="ai-read" data-seq="1" role="tabpanel" aria-labelledby="arena-tab-ai-read">
      <ArenaSoundPrompt />
      <ArenaSoundLockChip enabled={settingsLoadStatus === 'ready' && settings.arena_sound === true} />
      {/* THE PHONE'S HOME FOR THE BROWSER-ALERTS SWITCH: the picker's bell is not drawn there (no room beside the four icons). Same handler, same state. Not drawn from 981 px. */}
      <button type="button" className="arena-phone-bell" data-arena-part="coin-alert-bell-phone" aria-pressed={notifEnabled} onClick={() => (document.querySelector('[data-arena-part="coin-alert-bell"]') as HTMLElement | null)?.click()}>{notifEnabled ? t('ARENA_PHONE_ALERTS_ON') : t('ARENA_PHONE_ALERTS_OFF')}</button>
      </div>
      {/* ── AI READ · answer-first hero (the right column from 981 px) ── */}
      <div className="arena-below-chart" data-pane="ai-read" data-seq="2">
      <div className="arena-run-row" id="arena-panel-ai-read" data-arena-part="read-buttons" style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {/* Quick button - requires sign-in.
            #1347 item 11: #1338 fixed `disabled` to also check `authLoading`
            (a click before sign-in resolves must not bounce a signed-in
            user to /login) but left the lock icon, title and CSS class
            keyed on `!user` alone - so while auth was still resolving, a
            signed-in user saw the "sign in to use this" lock icon and
            tooltip on a button that was correctly disabled for a different
            reason. `!user && !authLoading` is the confirmed-signed-out
            state; unknown-yet renders as neither locked nor unlocked,
            matching the same "don't claim a fact we haven't confirmed"
            pattern as this file's other #1347 fixes. */}
        <button
          className={`arena-fire-btn arena-quick-btn${runGate.quick.locked ? ' arena-deep-locked' : ''}${runGate.quick.usedUp ? ' arena-used-up' : ''}`}
          disabled={runGate.quick.disabled}
          aria-disabled={runGate.quick.locked || runGate.quick.usedUp || undefined}
          onClick={() => { setPtab('ai-read'); if (runGate.quick.locked) runGate.quick.onLocked(); else if (!runGate.quick.usedUp) runStrategy('quick', strategySelection); }}
          style={{ width: 'auto', marginBottom: 0 }}
          title={runGate.quick.usedUp && !runGate.quick.locked && usedUpText ? usedUpText : runGate.quick.title}
          aria-busy={(readLoading && readMode === 'quick') || undefined}
        >
          <RunIcon kind="quick" />
          {(runGate.quick.locked || (!user && !authLoading) || coinLocked) && <span className="arena-ico-lock" aria-hidden="true"><RunLock /></span>}
          {readLoading && readMode === 'quick' ? <span className="arena-btn-txt">{readStep || t('ARENA_WORKING')}</span> : (
            <span className="arena-btn-txt" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {((!user && !authLoading) || coinLocked) && (
                <Lock size={12} />
              )}
              {t('ARENA_QUICK_RESEARCH_BUTTON')}
            </span>
          )}
        </button>

        {/* Deep button - requires sign-in. Same fix as Quick above. */}
        <button
          className={`arena-fire-btn${runGate.deep.locked ? ' arena-deep-locked' : ''}${runGate.deep.usedUp ? ' arena-used-up' : ''}`}
          disabled={runGate.deep.disabled}
          aria-disabled={runGate.deep.locked || runGate.deep.usedUp || undefined}
          onClick={() => { setPtab('ai-read'); if (runGate.deep.locked) runGate.deep.onLocked(); else if (!runGate.deep.usedUp) runStrategy('deep', strategySelection); }}
          style={{ width: 'auto', marginBottom: 0 }}
          title={runGate.deep.usedUp && !runGate.deep.locked && usedUpText ? usedUpText : runGate.deep.title}
          aria-busy={(readLoading && readMode === 'deep') || undefined}
        >
          <RunIcon kind="deep" />
          {(runGate.deep.locked || (!user && !authLoading) || coinLocked) && <span className="arena-ico-lock" aria-hidden="true"><RunLock /></span>}
          {readLoading && readMode === 'deep' ? <span className="arena-btn-txt">{readStep || t('ARENA_WORKING')}</span> : (
            <span className="arena-btn-txt" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {((!user && !authLoading) || coinLocked) && (
                <Lock size={12} />
              )}
              {t('ARENA_DEEP_RESEARCH_BUTTON')}
            </span>
          )}
        </button>

        <button
          className="arena-ask-grok-btn"
          style={{ width: 'auto', marginBottom: 0 }}
          disabled={runGate.ask.disabled}
          title={runGate.ask.title}
          onClick={() => { setPtab('ai-read'); runStrategy('ask', strategySelection); }}
        >
          <RunIcon kind="ask" />
          <span className="arena-btn-txt">{t('ARENA_ASK_LIQUIDITYAI_BUTTON')}</span>
        </button>
        {/* SET ALERT AND ITS NOTE COME AFTER THE ASK BUTTON, NOT BEFORE IT (CLS gate, QA probe run 43687645312): they render only once the session resolves, and while they stood to the left of the
            Ask button their arrival moved it 91 px right on every signed-in load. To its right, they arrive at the end of the row and nothing already on screen moves. */}
        {/* HELD IN PLACE WHILE THE SESSION RESOLVES (CLS gate on qa fe67c601, QA run 43693801753: at 360 px in Russian the row of buttons WRAPPED when this button arrived, 145 -> 230 px, pushing the workspace 141 px).
            For a visitor with a stored session (<html data-sess="1">, set before paint) a disabled placeholder takes the button's place from the first paint (CSS below shows it only then); for everyone else it
            is not drawn until the user is known. */}
        {(user || authLoading) && (
          <button
            className={`arena-ask-grok-btn${user ? '' : ' arena-set-alert-pending'}`}
            style={{ width: 'auto', marginBottom: 0, background: alertFormOpen && alertCoinCovered ? 'rgba(26,122,255,0.15)' : undefined }}
            onClick={() => { setPtab('ai-read'); if (alertFormOpen) setAlertFormOpen(false); else openAlertForm(); }}
            disabled={!user || !alertCoinCovered}
            title={alertCoinCovered ? t('ARENA_SET_ALERT_TITLE') : t('ARENA_ALERT_MAIN_COINS_ONLY')}
          >
            <RunIcon kind="alert" />
            <span className="arena-btn-txt">{t('ARENA_SET_ALERT_BUTTON')}</span>
          </button>
        )}
        {/* THE PHONE'S FOURTH ICON FOR A SIGNED-OUT VISITOR: the same bell, locked, so the four icons never change places when the session arrives. It signs the visitor in (the Quick button's own locked path). Not drawn from 981 px. */}
        {!user && !authLoading && (
          <button className="arena-ask-grok-btn arena-set-alert-phone-out arena-deep-locked" style={{ width: 'auto', marginBottom: 0 }} aria-disabled="true" onClick={() => runGate.quick.onLocked()} title={t('ARENA_SET_ALERT_TITLE')}>
            <RunIcon kind="alert" />
            <span className="arena-ico-lock" aria-hidden="true"><RunLock /></span>
            <span className="arena-btn-txt">{t('ARENA_SET_ALERT_BUTTON')}</span>
          </button>
        )}
        {/* The daily counts, on this row at 1024 px and wider (hidden below; the usage bar under the row is hidden above). */}
        <UsageInline />
        <span className="arena-run-note" data-ptp="ai-read"><ArenaSoundLink /></span>
        {/* 142db: why Quick and Deep are greyed, in sight: a phone has no hover to show the button's own hint. */}
        {aboveAnalysisCeiling && (
          <span data-testid="analysis-ceiling-note" data-ptp="ai-read" role="note" style={{ alignSelf: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
            {t('ARENA_ANALYSIS_CEILING_TITLE')}
          </span>
        )}
        {/* The reason, in plain sight: a disabled control with its explanation only in a tooltip is a silent no. */}
        {user && !alertCoinCovered && (
          <span data-testid="alert-main-coins-only" data-ptp="ai-read" role="note" style={{ alignSelf: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
            {t('ARENA_ALERT_MAIN_COINS_ONLY')}
          </span>
        )}
      </div>

      {/* Live daily-usage meter - remaining Quick/Deep + reset countdown. Visible
          scarcity (freemium plan move #3) instead of a silently-disabled button.
          id + scroll-margin-top: the nav's "view usage" link points at
          #usage-meter so it scrolls straight here instead of dumping the user
          at the top of the whole Arena page - scroll-margin-top clears the
          sticky ticker+nav bar so the meter doesn't land hidden under them. */}
 {/* up to 980 px: the reason the dimmed buttons are dimmed, at the top of the Read tab (components/UsageMeter.tsx) */}
      <UsageUsedUpLine />
      <div id="usage-meter" data-arena-part="read-counts" className="usage-meter-host" style={{ scrollMarginTop: 90 }}>
        <UsageMeter />
      </div>

      {/* ── Price alert inline form - buy/sell-panel styling ── */}
      {alertFormOpen && user && alertCoinCovered && (
        <div data-arena-part="price-alert-form" style={{
          margin: '8px 0', padding: 16, borderRadius: 14,
          border: '0.5px solid var(--bdr)', background: 'var(--bg2)',
          display: 'flex', flexDirection: 'column', gap: 12,
        }}>
          <PriceAlertReachNote onProblem={noteAlertReach} />
          {alertSuccess ? (
            <div style={{ fontSize: 'var(--fs-label)', fontWeight: 600, textAlign: 'center', padding: '4px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <span style={{ color: 'var(--accent-2)' }}>{t('ARENA_ALERT_SET_SUCCESS', { coin: selectedCoin.toUpperCase() })}</span>
              <Link href="/alerts" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'underline' }}>{t('ARENA_VIEW_ALL_ALERTS_LINK2')}</Link>
            </div>
          ) : (
            <>
              {/* Above / Below tab switcher */}
              <div style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', background: 'var(--bg1)', padding: 3, gap: 3 }}>
                {(['above', 'below'] as const).map(d => (
                  <button
                    key={d}
                    onClick={() => setAlertDir(d)}
                    style={{
                      flex: 1, padding: '7px 12px', fontSize: 'var(--fs-caption)', fontWeight: 700,
                      border: 'none', borderRadius: 8, cursor: 'pointer', transition: 'background .15s, color .15s',
                      background: alertDir === d ? (d === 'above' ? 'var(--green-bg)' : 'var(--red-bg)') : 'transparent',
                      color: alertDir === d ? (d === 'above' ? 'var(--green)' : 'var(--red)') : 'var(--txt3)',
                    }}
                  >
                    {d === 'above' ? t('ARENA_ALERT_DIR_ABOVE') : t('ARENA_ALERT_DIR_BELOW')}
                  </button>
                ))}
              </div>

              {/* Target price - input box with coin suffix chip */}
              <div>
                <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 6 }}>
                  {t('ARENA_ALERT_TARGET_PRICE_LABEL')}
                </div>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  background: 'var(--bg1)', border: `0.5px solid ${alertMissing ? 'var(--red)' : 'var(--bdr)'}`, borderRadius: 10,
                  padding: '4px 6px 4px 12px',
                }}>
                  <span style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)', flexShrink: 0 }}>$</span>
                  <input
                    type="number"
                    ref={alertPriceRef}
                    value={alertPrice}
                    onChange={e => { alertPriceDraft.type(e.target.value); if (alertMissing) { setAlertMissing(false); setAlertError(''); } }}
                    placeholder={t('ARENA_ALERT_PRICE_PLACEHOLDER')}
                    aria-describedby={alertNowText ? 'arena-alert-price-now' : undefined}
                    aria-invalid={alertMissing || undefined}
                    style={{ flex: 1, minWidth: 0, padding: '7px 0', fontSize: 'var(--fs-body)', fontFamily: 'var(--font-mono), monospace', border: 'none', background: 'transparent', color: 'var(--txt)' }}
                  />
                  <span style={{
                    flexShrink: 0, fontSize: 'var(--fs-caption)', fontWeight: 700,
                    color: 'var(--accent-2)', background: 'var(--accent-bg)', border: '0.5px solid var(--accent-bdr)',
                    borderRadius: 7, padding: '4px 9px',
                  }}>
                    {displayCoin(selectedCoin)}
                  </span>
                </div>
                {alertNowText && <div id="arena-alert-price-now" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 6 }}>{t('ALERTS_PRICE_NOW', { coin: displayCoin(selectedCoin), price: alertNowText })}</div>}
              </div>

              {/* Optional label */}
              <div>
                <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 6 }}>
                  {t('ARENA_ALERT_LABEL_FIELD')} <span style={{ textTransform: 'none', fontWeight: 400, color: 'var(--txt3)' }}>{t('ARENA_ALERT_LABEL_OPTIONAL_HINT')}</span>
                </div>
                <input
                  type="text"
                  value={alertLabel}
                  onChange={e => alertLabelDraft.type(e.target.value)}
                  placeholder={t('ARENA_ALERT_LABEL_PLACEHOLDER')}
                  style={{ width: '100%', padding: '9px 12px', fontSize: 'var(--fs-label)', borderRadius: 10, border: '0.5px solid var(--bdr)', background: 'var(--bg1)', color: 'var(--txt)' }}
                />
              </div>

              {alertError && (
                <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)' }}>{alertError}</div>
              )}

              {/* CTA */}
              <button
                onClick={() => { if (!alertPrice) { setAlertMissing(true); setAlertError(t('ALERTS_PA_PRICE_ABOVE_ZERO')); alertPriceRef.current?.focus(); return; } void saveArenaAlert(); }}
                disabled={alertSaving}
                style={{
                  width: '100%', fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--on-accent)',
                  background: 'var(--accent-solid)', border: 'none', borderRadius: 10, padding: '12px 18px',
                  cursor: alertSaving ? 'default' : 'pointer',
                  opacity: alertSaving ? 0.5 : 1, transition: 'opacity .15s',
                }}
              >
                {alertSaving ? t('ARENA_ALERT_SAVING') : t('ARENA_ALERT_SET_CTA', { coin: selectedCoin.toUpperCase() })}
              </button>
              <button
                onClick={() => setAlertFormOpen(false)}
                style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0' }}
              >
                {t('ARENA_ALERT_CANCEL_BUTTON')}
              </button>
            </>
          )}
        </div>
      )}

      {/* Free-tier usage now shown live by the UsageMeter under the buttons
          (remaining Quick/Deep + reset + Upgrade), so the old static "7 Quick +
          5 Deep / day" notice was a redundant second Upgrade prompt - removed. */}

      {readLoading && (
        <div className="arena-loading">
          <div className="arena-loading-dots">···</div>
          <div className="arena-loading-text">{readStep}</div>
        </div>
      )}

      {readError && (
        <div className="arena-err">
          {readError}
          {readProLocked && (
            <>{' '}<Link href="/upgrade" style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}>{entitlementStatus === 'entitled' ? t('TRIAL_BANNER_CTA') : t('TNAV_UPGRADE_LABEL')}</Link></>
          )}
          {readStale && (
            <>{' '}<button type="button" data-testid="arena-update-now" onClick={updateNow} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 12px', background: 'var(--bg3)', border: 'none', borderRadius: 6, color: 'var(--txt)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('ARENA_UPDATE_NOW')}</button></>
          )}
          {readCanRetry && !readStale && (
            <>{' '}<button type="button" data-testid="arena-read-retry" onClick={() => (runGate[readMode].locked ? runGate[readMode].onLocked() : runStrategy(readMode, strategySelection))} disabled={runGate[readMode].disabled || runGate[readMode].usedUp} style={{ minHeight: 28, padding: '0 10px', background: 'none', border: '1px solid currentColor', borderRadius: 6, color: 'inherit', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('COMMON_TRY_AGAIN')}</button></>
          )}
        </div>
      )}

      {/* `!readLoading`: the card closes the moment Quick or Deep is clicked and
          the loading indicator above takes its place (#278). Leaving the old
          verdict on screen while its replacement computes shows a call that is
          about to change, under an "Updated just now" label that is already
          wrong - and it is why a user reaches for the dismiss button mid-read in
          the first place.
          This is deliberately the LOADING flag and not `dismissedResults`.
          Hiding via the dismiss set would conflate "the user hid this" with "a
          read is running", and the two have opposite endings: one persists, the
          other must not. */}
      {result && !readLoading && !dismissedResults.has(selectedCoin) && nowMs - result.analyzedAt < CACHE_MAX_AGE_MS && (<div data-arena-part="read-result">{(() => {
        const sigCol = result.signal === 'BULLISH' ? 'var(--green-2)' : result.signal === 'LEAN BULLISH' ? 'var(--green-soft)' : result.signal === 'BEARISH' ? 'var(--red)' : result.signal === 'LEAN BEARISH' ? 'var(--red-soft)' : 'var(--txt3)';
        const verdictWord = result.signal === 'BULLISH' ? t('ARENA_VERDICT_LONG') : result.signal === 'LEAN BULLISH' ? t('ARENA_VERDICT_LEAN_LONG') : result.signal === 'BEARISH' ? t('ARENA_VERDICT_SHORT') : result.signal === 'LEAN BEARISH' ? t('ARENA_VERDICT_LEAN_SHORT') : t('ARENA_VERDICT_WAIT');
        const sigGrad = result.signal.includes('BULLISH') ? 'linear-gradient(160deg,#5ff0b0,#34d399)'
          : result.signal.includes('BEARISH') ? 'linear-gradient(160deg,#ff9d9d,#f87171)'
          : 'linear-gradient(160deg,#d8dee9,#9ca3af)';
        const whyLine = (result.reasoning || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
        const coinD = store.coins[selectedCoin];
        const frPct = coinD?.fundingRate != null ? coinD.fundingRate * 100 : null;
        const GC = 'var(--green-2)', RC = 'var(--red)', NC = 'var(--txt3)';
        // Multi-TF: RSI bias across 15m/1h/4h (same math as the MultiTFAlignment card)
        const tfBias = (r: number | null | undefined) => r == null ? 0 : r > 57 ? 1 : r < 43 ? -1 : 0;
        const tfArr = [coinD?.rsi14, coinD?.rsi1h, coinD?.rsi4h].map(tfBias);
        const tfBull = tfArr.filter(x => x > 0).length, tfBear = tfArr.filter(x => x < 0).length;
        /* A CHIP SPEAKS ONLY WHEN ITS INPUT ARRIVED (data integrity): without it Squeeze said "Quiet", Multi-TF "Mixed" and Whale CVD "Flat" for what was only missing. Loading mark, then the chip is left out, as the funding chip already does. */
        const sqzKnown = computeSqueezeScore(coinD).enough;   // T2: known when the selected coin has the data
        const tfKnown  = [coinD?.rsi14, coinD?.rsi1h, coinD?.rsi4h].some(r => r != null);
        const cvdKnown = coinD?.cvd != null;
        const cvdPossibleHere = cvdSourceExists(selectedCoin);   // a coin with no Binance candles says "unavailable", always (lib/cvdRule.ts)
        // Ribbon chip reads relative to the verdict (agrees/opposes/neutral), not as its
        // own absolute up/down claim - "Trend down" next to a LONG verdict read like the
        // page was contradicting itself, when really it's one input the AI weighed against
        // the others and still called LONG anyway.
        const verdictDir = result.signal.includes('BULLISH') ? 'long' : result.signal.includes('BEARISH') ? 'short' : null;
        /* AN OLD SIGNAL IS NOT AGREEMENT (PM, 2026-11-11, once #2122 gave the signal its age).
           A cross from 50+ bars back is history, not a second opinion on today's read, so it reads
           'neutral' here rather than 'agrees' or 'opposes' - dropped from the comparison the same
           way a neutral directional factor is dropped from the Confluence denominator (#2119), and
           for the same reason: a vote nobody cast today should not look like one.

           Under the threshold nothing changes, and this row is DISPLAY ONLY - `factors` is built
           here and consumed only by the render below, so no score or confidence moves. */
        const ribbonStale = emaSignal.signalBarsAgo != null && emaSignal.signalBarsAgo >= SIGNAL_OLD_BARS;
        /* FOUR STATES, NOT THREE, and this is QA's design point rather than a flourish. My first
           version collapsed a stale signal into 'neutral' - the same token as "there is no signal
           at all" - which is precisely the unknown-drawn-as-neutral conflation removed from the
           multi-timeframe badge earlier today (#2119). "We dropped an old vote" and "there was
           never a vote" are different facts and the row has to say which.

           So 'stale' is its own state, reported as "no recent signal" rather than a neutral tick.
           It carries the same neutral colour, because the point is that it adds nothing to today's
           read, and the same `•` arrow, because it points nowhere. */
        const ribbonRel: 'agrees' | 'opposes' | 'stale' | 'neutral' =
            !verdictDir || !emaSignal.signalDir ? 'neutral'
          : ribbonStale ? 'stale'
          : emaSignal.signalDir === verdictDir ? 'agrees' : 'opposes';
        const factors = [
          /* 'stale' prints its own words. Falling through to 'neutral' here was the bug in the first
             cut of this change: the state existed in the type and died at the render, so a dropped
             old vote looked exactly like a coin with no signal at all. */
          /* Chip names and value words are labels (PM ru sign-off 2026-11-18: these were English in every locale). `id` is the React key, so it does not change with the language. */
          { id: 'ribbon',  k: t('ARENA_FCHIP_RIBBON'),    v: ribbonRel === 'agrees' ? t('ARENA_FCHIP_V_AGREES') : ribbonRel === 'opposes' ? t('ARENA_FCHIP_V_OPPOSES') : ribbonRel === 'stale' ? t('ARENA_FCHIP_V_NO_RECENT') : t('ARENA_FCHIP_V_NEUTRAL'), c: ribbonRel === 'agrees' ? GC : ribbonRel === 'opposes' ? RC : NC, a: ribbonRel === 'agrees' ? '✓' : ribbonRel === 'opposes' ? '✗' : '•' /* agreement with the READ, not a market direction: a green up arrow on a BEARISH read was wrong (PM audit 2026-11-17) */ },
          ...(!sqzKnown && feedGraceOver ? [] : [{ ...({ id: 'squeeze', k: t('ARENA_FCHIP_SQUEEZE'),   v: !sqzKnown ? t('ARENA_FCHIP_V_LOADING') : sqzCount > 0 ? t('ARENA_FCHIP_V_BUILDING') : flushCount > 0 ? t('ARENA_FCHIP_V_FLUSH_RISK') : t('ARENA_FCHIP_V_QUIET'), c: sqzCount > 0 ? GC : flushCount > 0 ? RC : NC, a: sqzCount > 0 ? '↑' : flushCount > 0 ? '↓' : '•' }), ...(!sqzKnown ? { c: NC, a: '•' } : {}) }]),
          /* No funding reading once the grace period is over: the chip is not drawn at all (owner's no-"unavailable" order, PM 2026-11-18). */
          ...(frPct == null && feedGraceOver ? [] : [{ id: 'funding', k: t('ARENA_FCHIP_FUNDING'),   v: frPct == null ? t('ARENA_FCHIP_V_LOADING') : frPct >= 0.03 ? t('ARENA_FCHIP_V_LONG_HEAVY') : frPct <= -0.02 ? t('ARENA_FCHIP_V_SHORT_HEAVY') : t('ARENA_FCHIP_V_NEUTRAL'), c: frPct == null ? NC : frPct >= 0.03 ? RC : frPct <= -0.02 ? GC : NC, a: '•' }]),
          ...(!tfKnown && feedGraceOver ? [] : [{ ...({ id: 'multitf', k: t('ARENA_FCHIP_MULTI_TF'),  v: !tfKnown ? t('ARENA_FCHIP_V_LOADING') : tfBull >= 2 ? t('ARENA_FCHIP_V_TF_UP', { n: tfBull }) : tfBear >= 2 ? t('ARENA_FCHIP_V_TF_DOWN', { n: tfBear }) : (tfBull > 0 && tfBear > 0) ? t('ARENA_FCHIP_V_CONFLICTING') : t('ARENA_FCHIP_V_MIXED'), c: tfBull >= 2 ? GC : tfBear >= 2 ? RC : NC, a: tfBull >= 2 ? '↑' : tfBear >= 2 ? '↓' : '•' }), ...(!tfKnown ? { c: NC, a: '•' } : {}) }]),
          ...(cvdPossibleHere && !cvdKnown && feedGraceOver ? [] : [{ ...({ id: 'cvd',     k: t('ARENA_FCHIP_WHALE_CVD'), v: !cvdPossibleHere ? t('CVD_UNAVAILABLE') : !cvdKnown ? t('ARENA_FCHIP_V_LOADING') : coinD?.cvdDivergence === 'bullish' ? t('ARENA_FCHIP_V_BULLISH') : coinD?.cvdDivergence === 'bearish' ? t('ARENA_FCHIP_V_BEARISH') : t('ARENA_FCHIP_V_FLAT'), c: coinD?.cvdDivergence === 'bullish' ? GC : coinD?.cvdDivergence === 'bearish' ? RC : NC, a: coinD?.cvdDivergence === 'bullish' ? '↑' : coinD?.cvdDivergence === 'bearish' ? '↓' : '•' }), ...(!cvdKnown ? { c: NC, a: '•' } : {}) }]),
        ];
        const prevQuickSignal = quickSignals[selectedCoin];
        const showOverride = !!(
          cacheEntry?.mode === 'deep' &&
          prevQuickSignal &&
          prevQuickSignal !== result.signal
        );
        /* `selectionChanged` is the one lifted above (#1347 items 4 and 9): a second copy here shadowed it and
           lacked the not-yet-seeded guard. Marked stale rather than re-run - a re-run spends a Grok call the
           trader did not ask for, and they already have Quick/Deep to ask for a fresh one once they see it. */
        const secsDiff = Math.floor((nowMs - result.analyzedAt) / 1000);
        const freshness = secsDiff < 60 ? t('ARENA_FRESHNESS_JUST_NOW') : secsDiff < 3600 ? t('ARENA_FRESHNESS_MINUTES_AGO', { n: Math.floor(secsDiff/60) }) : t('ARENA_FRESHNESS_HOURS_AGO', { n: Math.floor(secsDiff/3600) });
        // Live invalidation/target-hit check - the entry/stop/target grid used to be a
        // static snapshot from whenever the analysis ran: price could blow straight
        // through the stop or reach the target and the card would look identical,
        // still showing the old trade as if it were live. store.coins[selectedCoin].price
        // ticks in real time, so this recomputes on every render, not just on a fresh
        // AI call - "stopped"/"target" wins on the FIRST render where it's already true,
        // not only the render where the cross happens.
        // Checked in this priority order (stop first) so a candle that gaps past both
        // levels in one move is reported as invalidated, not as a win.
        const currentPrice = store.coins[selectedCoin]?.price ?? null;
        const isLongDir  = result.signal === 'BULLISH' || result.signal === 'LEAN BULLISH';
        const isShortDir = result.signal === 'BEARISH' || result.signal === 'LEAN BEARISH';
        return (
          <div className={`arena-signal-card sig-${result.signal.toLowerCase().replace(' ', '-')}`}>
            <button
              type="button"
              className="av-dismiss"
              aria-label={t('ARENA_DISMISS_RESULT_ARIA')}
              title={t('ARENA_DISMISS_RESULT_ARIA')}
              onClick={() => setDismissedResults(prev => new Set(prev).add(selectedCoin))}
            >
              ✕
            </button>
            {/* Answer-first header: big verdict word + confidence */}
            <div className="av-head">
              <div className="av-head-eyebrow">
                {t('ARENA_AI_READ_EYEBROW', { coin: selectedCoin.toUpperCase(), tf: result.tf })}
                <span className="av-updated">{t('ARENA_UPDATED_FRESHNESS', { freshness }).replace(/^▲ */, '')}</span>
              </div>
              <div className="av-head-row">
                <div className="av-verdict">
                  <span className="av-verdict-word" style={{ backgroundImage: sigGrad }}>{verdictWord}</span>
                  <small>{result.signal === 'FLAT' && result.bias && result.bias !== 'NEUTRAL'
                    ? (result.bias === 'BEARISH' ? t('ARENA_LEANING_BEARISH') : t('ARENA_LEANING_BULLISH'))
                    : t('ARENA_DIRECTIONAL_READ')}</small>
                </div>
                <div className="av-conf">
                  <div className="av-conf-num">{result.confidence}<span>%</span></div>
                  <div className="av-conf-lbl"><Tip width={220} text={t('ARENA_CONFIDENCE_TIP')}>{t('ARENA_CONFIDENCE_LABEL')}</Tip></div>
                  <div className="av-conf-bar"><div style={{ width: result.confidence + '%', background: sigCol }} /></div>
                </div>
              </div>
            </div>

            {/* AN OLD READ SAYS SO (#1651 AI read hunt, PM 2026-12-10): once the price is 1% or more from where it was when the read was asked for, the card says by how much, so a stale verdict is not read as current. */}
            {(() => {
              const p0 = cacheEntry?.priceAtAnalysis ?? 0;
              const move = p0 > 0 && currentPrice != null && currentPrice > 0 ? (Math.abs(currentPrice - p0) / p0) * 100 : 0;
              return move >= PRICE_MOVED_NOTICE_PCT
                ? <div className="arena-override-notice" role="status" data-testid="read-price-moved">{t('ARENA_READ_PRICE_MOVED', { pct: move.toFixed(1) })}</div>
                : null;
            })()}

            {/* Deep override notice */}
            {showOverride && (
              <div className="arena-override-notice">
                {t('ARENA_OVERRIDE_NOTICE_PRE')}{' '}
                <strong>{prevQuickSignal}</strong> {t('ARENA_OVERRIDE_NOTICE_TO')} <strong>{result.signal}</strong>{t('ARENA_OVERRIDE_NOTICE_POST')}
              </div>
            )}

            {/* #985 gap 3: selection changed since this read was computed */}
            {selectionChanged && (
              <div className="arena-override-notice">{t('ARENA_STALE_SETTINGS_NOTICE')} <button type="button" data-testid="arena-stale-run-again" onClick={() => (runGate[readMode].locked ? runGate[readMode].onLocked() : runStrategy(readMode, strategySelection))} disabled={runGate[readMode].disabled || runGate[readMode].usedUp} style={{ minHeight: 44, padding: '0 10px', background: 'none', border: '1px solid currentColor', borderRadius: 6, color: 'inherit', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('ARENA_STALE_RUN_AGAIN')}</button></div>
            )}

            {/* THE WHY LINES GO THROUGH ReasoningText, never a bare string (#1263): both the WHY bullets (`result.why`) and their
                fallback `whyLine` (the first sentences of `result.reasoning`), rendered further down this block. The model writes
                markdown, so a bare render showed `[label](url)` as literal text while the reasoning card under the chart
                (`arena-reasoning-text`) rendered the same prose with real, scheme-checked links. Same renderer: bold and links resolve,
                and an unsafe URL still falls back to plain label text (isSafeHttpUrl), so this cannot become a clickable
                `javascript:` link either. */}
            {/* THE READ AT A GLANCE (owner rule 22): ONE plain summary line, then at most three short reasons (Deep: five). The chart read, the patterns and the long reasoning are behind "More details" under the chart. A read with no WHY lines (an older one, or the model gave none) falls back to the first sentences of its reasoning. */}
            {(() => {
              const ps = plainSummary(result.signal, result.levels, result.fixedLevels);
              if (!ps) return null;
              /* The headline above this card already states the direction, so the summary starts at the level to watch and does not restate it (PM 2026-11-18); with no level to watch it falls back to the verdict, the only thing it has to say. */
              const w = ps.watch ? t(ps.watch.key, { price: ps.watch.price }) : null;
              const cx = ps.cancel ? t(ps.cancel.key, { price: ps.cancel.price }) : null;
              /* A VERDICT WITH ONLY A CANCEL LEVEL STILL NAMES IT (QA screenshots of full Bearish reads on BTC 1h, PM 2026-11-20): when price has already broken the level that would confirm the call (no support left below a Bearish, no resistance above a Bullish), the read keeps only the level whose recovery cancels it, and the headline used to print the bare verdict. It now reads "Bearish; a move back above $62,615 cancels it." from the same labels. */
              const bare = t(ps.verdictKey).replace(/[.。]\s*$/, '');
              return <p className="av-summary" data-testid="arena-plain-summary">{w ? `${w}${cx ? `; ${cx}` : ''}.` : cx ? `${bare}; ${cx}.` : t(ps.verdictKey)}</p>;
            })()}
            {(result.why?.length ?? 0) > 0
              ? <ul className="av-why-list" data-testid="arena-why-list">{result.why!.slice(0, 3).map((w, i) => <li key={i}><ReasoningText text={w} /></li>)}</ul>
              : whyLine && <p className="av-why"><ReasoningText text={whyLine} /></p>}

            {/* Factor chips - live signals behind the read */}
            <div className="av-factors">
              {factors.map(f => (
                <span key={f.id} className="av-fchip"><span style={{ color: f.c }}>{f.a}</span> {f.k} <b style={{ color: f.c }}>{f.v}</b></span>
              ))}
            </div>



            {/* Wait-for - single inline row matching the mockup's .waitfor style */}
            {result.waitFor && (
              <div className="av-waitfor">
                <div>
                  <b>{result.signal === 'LEAN BEARISH' ? t('ARENA_CONFIRMS_TO_SHORT') : result.signal === 'LEAN BULLISH' ? t('ARENA_CONFIRMS_TO_LONG') : t('ARENA_WAIT_FOR')}</b>{' '}
                  {result.waitFor}
                  {result.signal === 'FLAT' && result.bias && result.bias !== 'NEUTRAL' && (
                    <span style={{
                      marginLeft: 6, fontSize: 'var(--fs-micro)', fontWeight: 800,
                      color: result.bias === 'BEARISH' ? 'var(--red)' : 'var(--green-2)',
                    }}>
                      {result.bias === 'BEARISH' ? t('ARENA_LEANING_BEARISH') : t('ARENA_LEANING_BULLISH')}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* ── Liquidity Raid Setup ── */}
            {result.raidSetup && (
              <div className="arena-raid-block" style={{
                marginTop: 8,
                borderRadius: 10,
                border: `0.5px solid ${result.raidSetup === 'SHORT SQUEEZE' ? 'color-mix(in srgb, var(--green-2) 30%, transparent)' : 'color-mix(in srgb, var(--red) 30%, transparent)'}`,
                background: result.raidSetup === 'SHORT SQUEEZE' ? 'color-mix(in srgb, var(--green-2) 6%, transparent)' : 'color-mix(in srgb, var(--red) 6%, transparent)',
                overflow: 'hidden',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 12px 6px', borderBottom: '0.5px solid rgba(255,255,255,0.06)' }}>
                  <span style={{
                    fontSize: 'var(--fs-caption)', fontWeight: 800,
                    color: result.raidSetup === 'SHORT SQUEEZE' ? 'var(--green-2)' : 'var(--red)',
                  }}>
                    {t('ARENA_RAID_HEADER', { setup: result.raidSetup })}
                  </span>
                </div>
                <div style={{ padding: '7px 12px 8px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {result.raidTarget && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--txt3)', minWidth: 52, flexShrink: 0 }}>{t('ARENA_RAID_TARGET_LABEL')}</span>
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt)', fontVariantNumeric: 'tabular-nums' }}>{result.raidTarget}</span>
                    </div>
                  )}
                  {result.raidTrigger && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--txt3)', minWidth: 52, flexShrink: 0 }}>{t('ARENA_RAID_TRIGGER_LABEL')}</span>
                      <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.5 }}>{result.raidTrigger}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* A DEEP read that gave levels but no catalysts says so (#1631, QA 2026-11-08: `catalysts: []` beside 3 levels): never an empty box, and never a silence a trader could read as a miss. */}
            {cacheEntry?.mode === 'deep' && (!result.catalysts || result.catalysts.length === 0) && (result.levels?.length ?? 0) > 0 && (
              <div style={{ marginTop: 8, borderTop: '0.5px solid rgba(255,255,255,0.05)', paddingTop: 8, fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.5 }}>
                {t('ARENA_NO_CATALYSTS_CITED')}
              </div>
            )}

            {/* Catalysts - top 3 bullets only */}
            {result.catalysts && result.catalysts.length > 0 && (
              <div style={{ marginTop: 8, borderTop: '0.5px solid rgba(255,255,255,0.05)', paddingTop: 8 }}>
                <ul style={{ margin: 0, padding: '0 0 0 14px', listStyle: 'disc' }}>
                  {result.catalysts.slice(0, 3).map((c, i) => (
                    <li key={i} style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.5 }}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

          </div>
        );
      })()}</div>)}
      {/* THE AI READ PANEL BEFORE A READ (approved Arena layout, 2026-12-22): from 981 px the right column is not left empty; one line says what the panel will show and what starts it. Hidden by CSS the moment a read, a loading line or an error is there. */}
      {!readLoading && !readError && <div className="arena-read-empty" data-arena-part="read-empty">{t('ARENA_READ_EMPTY_PANEL')}</div>}
      </div>

      {/* AI long-form reasoning / chart read / patterns - only when a read has run */}
      <div className="arena-pane" data-pane="ai-read" data-ptp="ai-read" data-seq="3">
      {result && (
        <>
          {/* THE PLAIN SUMMARY LINE moved to the top of the read card (above the reasons); this block is its detail: the chart read, the patterns and the reasoning, closed behind "More details" (owner rule 22). */}
          <details className="arena-more-details" data-testid="arena-more-details">
            <summary>{t('ARENA_MORE_DETAILS')}</summary>
          {/* #1347 item 4, kept: the long text below is the same stale result as the signal card, so it carries the same marker, at its top. Inside the
              details since AA1: with the text closed, the card's own line is the only one (on a phone they stood one under the other); opened, the text
              has its mark. Same labels, same condition. */}
          {selectionChanged && (
            <div className="arena-override-notice" style={{ margin: '10px 0' }}>{t('ARENA_STALE_SETTINGS_NOTICE')} <button type="button" onClick={() => (runGate[readMode].locked ? runGate[readMode].onLocked() : runStrategy(readMode, strategySelection))} disabled={runGate[readMode].disabled || runGate[readMode].usedUp} style={{ minHeight: 44, padding: '0 10px', background: 'none', border: '1px solid currentColor', borderRadius: 6, color: 'inherit', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('ARENA_STALE_RUN_AGAIN')}</button></div>
          )}
          {result.chartAnalysis && (
            <div className="arena-reasoning" style={{ margin: '10px 0' }}>
              <div className="arena-reasoning-title">{t('ARENA_REASONING_CHART_TITLE')}</div>
              <div className="arena-reasoning-text"><ReasoningText text={result.chartAnalysis} /></div>
            </div>
          )}
          {result.patterns && result.patterns.length > 0 && (
            <div style={{ margin: '10px 0' }}>
              <div className="arena-reasoning-title" style={{ marginBottom: 8 }}>{t('ARENA_REASONING_PATTERNS_TITLE')}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {result.patterns.map((p, i) => {
                  /* COLOUR FROM THE PARSED ENUM, never from the name (QA review of #2569): the name is in the reader's language, so matching
                     English words in it coloured every ko/zh/ru/ar pill wrong. The model tags each pattern BULLISH / BEARISH / NEUTRAL and the
                     parser reads that. Only an untagged pattern in an ENGLISH read (one from before the tag) falls back to the old word match;
                     an untagged pattern in any other language is neutral blue. */
                  const tag = result.patternBias?.[i] ?? null;
                  const englishRead = entryLocale(cacheEntry) === 'en';
                  /* Each pill is ONE name; a name in lib/patterns.ts's table takes its side from there (so "Hanging man" is bearish, not blue). */
                  const known = tag ? null : englishRead ? patternSide(p) : null;
                  const isBull = tag ? tag === 'BULLISH' : known ? known === 'bull' : englishRead && /bull|higher high|engulf.*bull|hammer|morning/i.test(p);
                  const isBear = tag ? tag === 'BEARISH' : known ? known === 'bear' : englishRead && /bear|lower high|engulf.*bear|shooting|hanging|evening|head.*shoulder|double top/i.test(p);
                  const col = isBull ? 'var(--green-2)' : isBear ? 'var(--red)' : '#1a7aff';
                  const bg  = isBull ? 'color-mix(in srgb, var(--green-2) 8%, transparent)' : isBear ? 'color-mix(in srgb, var(--red) 8%, transparent)' : 'rgba(26,122,255,0.08)';
                  const bdr = isBull ? 'color-mix(in srgb, var(--green-2) 25%, transparent)' : isBear ? 'color-mix(in srgb, var(--red) 25%, transparent)' : 'rgba(26,122,255,0.25)';
                  return (
                    <span key={i} style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, padding: '3px 10px', borderRadius: 6, background: bg, color: col, border: `0.5px solid ${bdr}` }}>{p}</span>
                  );
                })}
              </div>
            </div>
          )}
          <div className="arena-reasoning">
            <div className="arena-reasoning-title">{t('ARENA_REASONING_TITLE')}</div>
            <div className="arena-reasoning-text"><ReasoningText text={result.reasoning} /></div>
          </div>
          </details>
          {/* #1631: last thing under the read, so the signal, the confidence and the reasoning are all above it. */}
          <AiDisclaimer />
        </>
      )}
      </div>
      {/* Informational only (not a filter - see component header for why): flags when
          the 4h has already moved a lot, so a same-direction lower-TF signal doesn't
          look more trustworthy than it is. Only shows on 1m/5m/15m/30m. */}
      <div className="arena-pane" data-pane="ai-read" data-ptp="ai-read" data-seq="4"><HigherTfMoveBadge coin={selectedCoin} tf={tfReady ? readTf : ''} signalDir={activeSignal.signalDir} /></div>
        <ArenaAskEntry coin={selectedCoin} variant="rail" />
        </aside>
      </div>

      {/* Pro upgrade modal - opened by the timeframe gate and locked cards */}
      <UpgradeGateModal
        open={upgradeGate !== null}
        onClose={() => { setUpgradeGate(null); setGateTf(null); setGateDetail(null); }}
        feature={upgradeGate ?? undefined}
        detail={gateDetail ?? undefined}
        /* Every lock this sheet opens for a SIGNED-OUT visitor is one the trial opens (the timeframes, the layers, a price alert from the chart, the
           Confluence Score; a locked coin's run buttons send them to sign in instead): table in the PR. Signed in, the sheet ignores this. */
        signUpBack={signUpBackHref(gateTf)}
      />
    </div>
  );
}

export default function Arena() {
  return (
    <Suspense>
      <ArenaContent />
    </Suspense>
  );
}
