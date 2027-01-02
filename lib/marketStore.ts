'use client';
import { fundingBandOf } from './fundingBands.ts';
import { squeezeEngine } from './squeezeEngine.ts';
import { createContext, useContext } from 'react';
import type { CoinId } from './coins.ts';
import type { RealYield } from './realYield.ts';
import { healthLabelKey } from './healthGradeA11y.ts';
import type { HealthLabelKey } from './healthGradeA11y.ts';
import { fmtUsdCompactBody } from './fmtUsdCompact.ts';
import { cvdSourceExists } from './cvdRule.ts';
export type { CoinId } from './coins.ts';
export { COINS, UNIVERSE_COINS, UNIVERSE_SYM_TO_COIN, BINANCE_SYMS, BYBIT_SYMS, COIN_DEC, COIN_LABELS, coinLabel, venueSymbols } from './coins.ts';

export interface GexLevel {
  strike: number;
  gex: number;     // net GEX at this strike (positive = long gamma = stabilising, negative = short gamma = amplifying)
}

export interface LiqWall {
  price: number;
  size: number;
}

export interface LiqLevel {
  price: number;
  amount: number;
  side: 'long' | 'short';
}

export interface CoinData {
  price: number;
  change: number;
  high: number;
  low: number;
  fundingRate: number | null;
  /** Row 245: the funding rate of a coin OUTSIDE the 50, from the bulk ticker, per 8 hours, for DISPLAY ONLY (the Arena's Funding figure). Kept
   *  out of `fundingRate` on purpose: the Markets verdict, the confluence score, the AI read's coin facts and the strategies read that field, and
   *  with funding alone some of them would make a verdict of one number. */
  fundingRateShown?: number | null;
  oi: number | null;
  vol24: number | null;
  volRatio: number | null;
  longRatio: number | null;    // Bybit account ratio - long side (1h)
  shortRatio: number | null;   // Bybit account ratio - short side (1h)
  bnLongRatio: number | null;       // Binance global account ratio - long side (1h)
  bnShortRatio: number | null;      // Binance global account ratio - short side (5m)
  bnWhaleLongRatio: number | null;  // Binance top trader POSITION ratio - long (dollar-weighted)
  bnWhaleShortRatio: number | null; // Binance top trader POSITION ratio - short (dollar-weighted)
  rsi14: number | null;
  ma20: number | null;
  perpPrice: number | null;
  /* multi-timeframe RSI */
  rsi5m: number | null;
  rsi1h: number | null;
  rsi4h: number | null;
  rsiDaily: number | null;   // 1D RSI - long-term bias signal
  rsiWeekly: number | null;  // 1W RSI - long-term bias signal
  rsiMonthly: number | null; // 1M RSI - long-term bias signal
  /* CVD (row 225, lib/cvdRule.ts): the last closed hour's net taker volume in quote currency, from the snapshot's 15-minute candles; null = unknown */
  cvd: number | null;
  /* the hourly divergence of that hour: price moved 1.5% or more against the net taker flow */
  cvdDivergence: 'bullish' | 'bearish' | null;
  /* sellers into strength over the last closed 12 hours (price up 1% or more, takers net selling); the distribution score's input. null = unknown */
  sellers12h?: boolean | null;
  /* volume profile */
  poc: number | null;   // Point of Control - price with most volume
  vah: number | null;   // Value Area High (top of 70% vol range)
  val: number | null;   // Value Area Low  (bottom of 70% vol range)
  /* order book walls (BTC/ETH only) */
  orderBidWalls: LiqWall[] | null;
  orderAskWalls: LiqWall[] | null;
  /* VWAP - volume-weighted average price from 100 candles */
  vwap: number | null;
  /* OI Trend vs Price divergence signal */
  oiTrend: 'strong_up' | 'weak_up' | 'strong_down' | 'weak_down' | null;
  /** TRUE once the 60-minute trend has been MEASURED (a baseline existed), so a null `oiTrend` then means no strong move and not "not measured yet" (path 13 hunt). */
  oiTrendAnswered?: boolean;
  /* Taker Buy/Sell ratio - who's being aggressive (buy vol / total vol, 0.0–1.0). The WINDOW depends on the coin (S11): Binance-listed coins read the last 8 x 15m candles' taker-buy volume (about 2 hours, takerBasis 'candles');
     Bybit-only coins (PEPE, BONK, XAU, SPX, HYPE ...) have no taker split in their klines, so it comes from the last 500 trades (seconds to minutes, takerBasis 'trades'). */
  takerBuyRatio: number | null;  // 0.0–1.0 (buy vol / total vol)
  takerBasis?: 'candles' | 'trades';
  /* Detected chart patterns from 15m klines (e.g. "Bull flag", "Bearish engulfing") */
  chartPattern: string | null;
  /* Next funding rate prediction (mark–index premium spread) */
  nextFrEstimate: number | null;   // predicted next 8h FR (decimal, e.g. 0.0001)
  nextFundingTime: number | null;  // unix ms of next settlement
  /* Liquidation delta - net long vs short liquidation $ over a rolling 15min window
     (Binance futures forceOrder stream, majors only - BTC/ETH/SOL/XRP/BNB/NEAR/SUI) */
  liqDelta:    number | null;  // liqLongUsd - liqShortUsd (signed net)
  liqLongUsd:  number | null;  // long positions force-liquidated
  liqShortUsd: number | null;  // short positions force-liquidated
}


export function fmtPrice(p: number, dec: number): string {
  return p.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
/* THE SIGN IS THE DATA. Keep it here rather than in a ▲/▼ glyph beside the
   number (#939).

   Seven render sites paired `{up ? '▲' : '▼'}` with `Math.abs(chg).toFixed(2)`,
   which puts direction ONLY in the glyph. A screen reader then reads a
   magnitude with no direction - "2.34 percent" for a coin that is down 2.34% -
   which is not a badly worded announcement, it is a different number.
   `CoinMarketSnapshot.tsx:73` kept the sign the whole time; the other seven did
   not, and nothing made them disagree loudly.
   Alignment, which is the objection worth pre-empting, stated precisely rather
   than reassuringly: under Math.abs BOTH directions rendered without a sign and
   now both render with one, so up and down stay the same width AS EACH OTHER -
   which is what a column of numerals needs. The column itself is one character
   WIDER than before. That is a real change and not a free one; it is the price
   of the number carrying its own direction.
   The glyph stays - it is faster to scan than a character - but it is
   `aria-hidden` at every call site, because it now duplicates the sign rather
   than carrying it. */
export function fmtChg(c: number | null | undefined): string {
  if (c == null) return '--%';
  return (c >= 0 ? '+' : '') + c.toFixed(2) + '%';
}
/* Both go through lib/fmtUsdCompact.ts, so a figure that rounds up to the next unit is written in that unit ("$1.0M", never "$1000.0K"). */
export function fmtOI(val: number): string {
  return '$' + (val < 0 ? '-' : '') + fmtUsdCompactBody(Math.abs(val), { b: 2, m: 1, k: null });
}
export function fmtVol(v: number): string {
  return '$' + (v < 0 ? '-' : '') + fmtUsdCompactBody(Math.abs(v), { b: 2, m: 1, k: 1 });
}

export type FundingBand = 'heavyPos' | 'mildPos' | 'neutral' | 'mildNeg' | 'heavyNeg';

export interface FundingClass {
  label: string;
  cls: string;
  rpm: 'pos' | 'neg' | 'neu';
  note: string;
  /* Which of the five bands this rate fell into (#244).
     `note` already held the right sentence for each band and was computed and
     then never shown: both tooltips rendered ONE static string describing the
     strongly-positive case, so a negative funding rate was explained as "too
     many people are leveraged long - whales often dump". That is the inverse of
     what negative funding means and the inverse of the action this function
     would have given (Go LONG, not Go SHORT).
     `band` exists rather than wiring `note` straight in because `note` is a
     hardcoded English string and the tooltips go through t() - using it would
     take that surface out of the label system and out of i18n. */
  band: FundingBand;
}

export function classifyFunding(rate: number): FundingClass {
  /* THE ONE BAND SET (lib/fundingBands.ts): mildly positive starts at +0.02% (it was +0.01%, the exchanges' default rate), mildly negative below -0.005%. */
  const b = fundingBandOf(rate);
  if (b === 'heavyPos') return { label: 'Heavily positive', cls: 'fund-pos', rpm: 'pos', band: 'heavyPos', note: 'Longs are paying shorts at a high rate.' };
  if (b === 'mildPos') return { label: 'Mildly positive', cls: 'fund-pos', rpm: 'pos', band: 'mildPos', note: 'Longs are paying shorts.' };
  if (b === 'heavyNeg') return { label: 'Heavily negative', cls: 'fund-neg', rpm: 'neg', band: 'heavyNeg', note: 'Shorts are paying longs at a high rate.' };
  if (b === 'mildNeg') return { label: 'Mildly negative', cls: 'fund-neg', rpm: 'neg', band: 'mildNeg', note: 'Shorts are paying longs.' };
  return { label: 'Neutral', cls: 'fund-neu', rpm: 'neu', band: 'neutral', note: 'Funding is near zero: neither side is paying a premium.' };
}

export type ScannerFeedState = 'pending' | 'ok' | 'failed';

export type MarketStore = {
  coins: Partial<Record<CoinId, CoinData>>;
  selectedCoin: CoinId;
  fng: number | null;
  fngLabel: string;
  fngPrev: number | null;
  btcDom: number | null;
  /** BTC dominance change over 24 hours in percentage points, from CoinMarketCap; null until read or when the field is absent (#1185). */
  btcDomChg24h: number | null;
  btcDomHistory: number[];
  ethDom: number | null;            // ETH market dominance % (from CMC)
  altSeasonScore: number | null;    // 0–100: % of top-50 alts outperforming BTC (90d)
  /** The state of the two CoinMarketCap reads behind the dashboard's BTC.D and ALT cells (#1651): 'pending' until the first answer, 'ok', or 'failed'; 'ok' is kept through a later blip. */
  btcDomStatus: ScannerFeedState;
  altSeasonStatus: ScannerFeedState;
  /** When each pulse reading was taken (epoch ms), so a chip can say how old it is, and the date the Fear & Greed value belongs to (epoch ms of its UTC day). */
  btcDomAt: number | null;
  altSeasonAt: number | null;
  fngAsOf: number | null;
  wsStatus: string;
  /** A PRICE READ FAILED AND NOTHING ARRIVED, which is a different fact from 'still loading'.
   *  Panels that gate on `coins[id].price != null` cannot tell those apart on their own, so they
   *  showed a loading skeleton for ever while the feed was down (#1263's class). Cleared the moment
   *  any source - the WebSocket or the REST fallback - delivers a price, so a recovery heals the
   *  display without a reload. */
  pricesFailed: boolean;
  /** Whether the multi-timeframe RSI read (/api/market/rsi) has answered yet: 'pending' until its first answer, 'answered' once one arrived,
   *  'failed' when the first read failed. A cold server fill can take longer than a fixed wait, so the timeframe card waits for this, not a clock. */
  rsiRead: 'pending' | 'answered' | 'failed';
  /** THE STATE OF THE TWO READS THAT PRICE THE SCANNER'S NON-CURATED ROWS (#1263), so a cell can say loading, failed or no-quote instead of a bare dash.
   *  universe    - the Bybit bulk ticker (every instrument Bybit lists).
   *  binanceOnly - the small Binance request for the rows Bybit does not list.
   *  'pending' until the first answer; 'ok' = it answered (a row still empty then has no quote there); 'failed' = it errored. */
  scannerFeed: { universe: ScannerFeedState; binanceOnly: ScannerFeedState };
  /** WHEN THE BINANCE-ONLY ROWS' PRICES WERE LAST GOOD, set only while the route answered with its last good body (`x-data-stale`, #2783): the moment that body was read, so a row can say how old its price is. null = the answer was live (or none has come): no mark. The read repeats every 8 minutes, so age alone says nothing; the route's flag is what marks a row. */
  binanceOnlyStaleAt: number | null;
  /** THE STATE OF THE ONE BULK SNAPSHOT READ (`/api/market/snapshot`), which is what supplies the first
   *  VWAP, RSI and long/short figures on a cold load.
   *    'loading' - no answer yet. A figure that depends on it is simply not here YET, and a surface must
   *                show that as loading (a dash, no note), never as a reading.
   *    'ok'      - the read answered. A figure still missing after this is genuinely not carried.
   *    'failed'  - the read errored and nothing has ever answered. Only now is "unavailable" true.
   *  Once 'ok' it stays 'ok': a later blip leaves the last good figures on screen, so it must not
   *  re-flag them. The landing hero read "Unavailable" for the first seconds because it could not tell
   *  'loading' from 'failed' (#1651). */
  snapshotStatus: 'loading' | 'ok' | 'failed';
  newsCache: string[];
  oilPrice: number | null;
  oilChg: number | null;         // its 1-day change in % (#1631 A)
  bonds10y: number | null;       // US 10Y Treasury yield, nominal, % (Yahoo ^TNX via /api/macro), #1631 C
  bonds10yChgBp: number | null;  // its 1-day change in basis points
  bonds10yChg: number | null;    // the same change in % of the yield, as the macro card prints it
  etfNetFlow: number | null;     // BTC spot ETF total net flow today in $M
  ethEtfNetFlow: number | null;  // ETH spot ETF total net flow today in $M
  etfFlowDays: Array<{ date: string; flowM: number }> | null;     // BTC, last 3 US trading days, newest first, $M (#1631 A)
  ethEtfFlowDays: Array<{ date: string; flowM: number }> | null;  // ETH, same
  /* Deribit options */
  btcPcRatio: number | null;
  btcMaxPain: number | null;
  /** Row 223: the expiry max pain is worked out for (ms, 08:00 UTC): the nearest holding 10%+ of the open interest, else the largest. */
  btcMaxPainExpiry?: number | null;
  /* Stablecoin supply */
  stablecoinSupply: number | null;   // $B
  stablecoinPrev: number | null;     // $B previous reading
  stablecoinChg7d: number | null;    // $B change over 7 days (DefiLlama circulatingPrevWeek), #1631 C
  stablecoinChg30d: number | null;   // $B change over 30 days (circulatingPrevMonth)
  /* Coinglass */
  btcExchangeNetFlow: number | null;
  btcLiqLevels: LiqLevel[];
  /* Google Trends */
  /* Macro correlations */
  /** The quote's OWN time (ms) per macro reading, from /api/macro; null when unknown. Lets a surface say "Fri close" for a weekend value instead of showing it as current (#1651). */
  macroAsOf: { dxy: number | null; spx: number | null; gold: number | null; oil: number | null; tnx?: number | null };
  dxy: number | null;        // US Dollar Index
  dxyChg: number | null;     // 24h % change
  jpy: number | null;        // USD/JPY spot
  jpyChg: number | null;     // 24h % change - yen carry-trade direction
  /* 10Y real yield (#311). Whole object, not a number + change pair like the
     others, because this one carries its own staleness: FRED publishes it once
     per business day and crypto trades through the weekend, so "how old is
     this" is part of the reading rather than metadata about it. */
  real10y: RealYield | null;
  spx: number | null;        // S&P 500
  spxChg: number | null;
  gold: number | null;       // Gold spot $/oz
  goldChg: number | null;
  /* Coinbase Premium Index */
  cbPremium: number | null;    // Coinbase BTC/USD − exchange BTC/USDT converted to USD (#1631 C)
  cbPremiumPct: number | null; // as % of the exchange price in USD
  /** The state of the Coinbase premium read, so a surface can say loading or unavailable instead of a bare dash (#1651). 'ok' is kept through a later blip. */
  cbPremiumStatus: ScannerFeedState;
  /* GEX - Gamma Exposure from Deribit options */
  btcNetGex: number | null;    // total net GEX in $ (positive = dealers long gamma)
  btcGexFlip: number | null;   // zero-gamma strike - cross = regime change
  btcGexLevels: GexLevel[];    // top strikes near ATM for chart
  btcGexAt: number | null;     // when the GEX figures above were read (ms); kept while later reads fail, so the panel can say how old they are (row 325)
  /* Liquidation Cascade Alert */
  cascadeAlert: {
    coin: string;              // e.g. 'BTC', 'MARKET'
    side: 'LONG' | 'SHORT' | 'MIXED';
    totalUsd: number;          // USD liquidated in the detection window
    longUsd?: number;          // of which longs (the banner shows the named side's own amount)
    shortUsd?: number;         // of which shorts
    ts: number;                // unix ms when cascade fired
  } | null;
  /** When the liquidation feed behind that alert started receiving without a break (lib/liqWatch.ts); null while no feed is open. */
  liqWatchSince: number | null;
  /** When this page began collecting liquidations for the 15-minute net line (the first socket of either venue to open); never moved on by a later reconnect. Null until then. */
  liqCollectSince: number | null;
};

export const defaultStore: MarketStore = {
  coins: {},
  selectedCoin: 'btc',
  fng: null,
  fngLabel: '',
  fngPrev: null,
  btcDom: null,
  btcDomHistory: [], btcDomChg24h: null,
  ethDom: null,
  altSeasonScore: null,
  btcDomStatus: 'pending',
  altSeasonStatus: 'pending',
  btcDomAt: null,
  altSeasonAt: null,
  fngAsOf: null,
  wsStatus: 'Connecting...',
  pricesFailed: false,
  rsiRead: 'pending',
  scannerFeed: { universe: 'pending', binanceOnly: 'pending' },
  binanceOnlyStaleAt: null,
  snapshotStatus: 'loading',
  newsCache: [],
  oilPrice: null,
  oilChg: null,
  bonds10y: null,
  bonds10yChgBp: null,
  bonds10yChg: null,
  etfNetFlow: null,
  ethEtfNetFlow: null,
  etfFlowDays: null,
  ethEtfFlowDays: null,
  btcPcRatio: null,
  btcMaxPain: null,
  btcMaxPainExpiry: null,
  stablecoinSupply: null,
  stablecoinPrev: null,
  stablecoinChg7d: null,
  stablecoinChg30d: null,
  btcExchangeNetFlow: null,
  btcLiqLevels: [],
  macroAsOf: { dxy: null, spx: null, gold: null, oil: null },
  dxy: null, dxyChg: null,
  jpy: null, jpyChg: null,
  real10y: null,
  spx: null, spxChg: null,
  gold: null, goldChg: null,
  cbPremium: null, cbPremiumPct: null, cbPremiumStatus: 'pending',
  btcNetGex: null,
  btcGexFlip: null,
  btcGexLevels: [],
  btcGexAt: null,
  cascadeAlert: null,
  liqWatchSince: null,
  liqCollectSince: null,
};

export const MarketContext = createContext<{
  store: MarketStore;
  setStore: React.Dispatch<React.SetStateAction<MarketStore>>;
  selectCoin: (c: CoinId) => void;
} | null>(null);

export function useMarket() {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket must be inside MarketProvider');
  return ctx;
}

/* ── Squeeze Score ── */
// The rules live in lib/squeezeEngine.ts, shared with the Telegram alert job so a customer's alert threshold is compared with this same number.
// Here the engine's answer gets the page's colour. Fewer than two of the three inputs (funding, long/short, taker flow) is "Not enough data", not "Balanced".
export function computeSqueezeScore(coin: CoinData | undefined): {
  score: number;
  dir: 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL';
  label: string;
  color: string;
  /* HOW MANY OF THE THREE INPUTS ARRIVED (#1651 design A), and their plain-word names (data presence, not threshold-crossing). volRatio is a bonus, not one of the three. */
  signalsPresent: number;
  present: string[];
  /** TRUE only when at least two of the three inputs arrived, the same floor the Flush / Squeeze gate uses. Below that, `dir` is NEUTRAL only as a placeholder: the coin is UNKNOWN, not balanced, and a caller counting or
   *  labelling "neutral" coins must skip it (S2). */
  enough: boolean;
} {
  if (!coin) return { score: 0, dir: 'NEUTRAL', label: 'No data', color: 'var(--txt-dim)', signalsPresent: 0, present: [], enough: false };
  const r = squeezeEngine(coin);
  const color = r.dir === 'LONG_LIQ' ? 'var(--red-soft)' : r.dir === 'SHORT_SQ' ? 'var(--green-soft)' : 'var(--txt-dim)';
  return { ...r, color };
}

/* ── Coin Health Score ─────────────────────────────────────────────────────
   Single composite grade combining squeeze mechanics + RSI + OI trend + CVD.
   Answers "how strong / clear is the setup on this coin right now?"
   A = multiple signals aligned, high-probability trade
   F = no clear signal, skip this coin
   ───────────────────────────────────────────────────────────────────────── */
export function computeCoinHealth(coin: CoinData | undefined, coinId?: CoinId): {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  color: string;
  /* Render the chip inverted - `color` becomes the GROUND and the letter is
     painted --bg0 - instead of the usual ink-on-13.3%-self-tint.

     WHY THIS EXISTS AND WHY IT IS NOT A COLOUR CHANGE (#926). C and F both
     resolve to --txt2 and were pixel-identical: measured ΔE 0.0 in both
     themes, across all ten grade pairs the only collision. It is a side
     effect of #836 - F moved off --txt3 to clear AA and landed on C's token.

     A sixth hue was the obvious fix and is the wrong one. The light column
     is tight: A 4.89, C/F 4.64, B 4.26 before this change, three of five
     within 0.4 of the AA line. And --red is unavailable for F because red is
     DIRECTION in this app; a red F reads as a short signal rather than a bad
     setup, which is colour carrying the wrong meaning rather than none.

     So F stops sharing --txt2 by not being a text colour at all. C keeps
     --txt2 unchanged. Inverted measures 6.12 dark / 6.23 light for the
     letter, and the block itself sits at 5.6 against the card in both
     themes, so it reads as a filled chip rather than a tint. This also
     satisfies the handoff's "colour is never the only carrier" - F is the
     one grade meaning "do not touch this" and should not depend on hue. */
  invert: boolean;
  label: string;
  /* A stable discriminator for the label, for #874's accessible name.
     `label` alone cannot carry it: grade F has TWO meanings - "no clear
     setup" (measured, and the answer is no) and "no data" (not measured at
     all) - and they are the same letter with different labels. Matching on
     the English string to tell them apart would break the moment the label
     is translated or reworded, which is the class of coupling this file has
     had to unpick twice. */
  labelKey: HealthLabelKey;
  /** FALSE WHEN NOTHING WAS MEASURED (no price, or a price with no input at all): the grade is not drawn and the coin sorts last. */
  hasData: boolean;
  /** TRUE WHEN THE SIGNALS THAT SCORED POINT BOTH WAYS (some bullish, some bearish): the grade is capped below A and says so. */
  mixed: boolean;
  /** TRUE WHEN AN INPUT WAS NOT READ AND ITS POINTS COULD HAVE CHANGED THE LETTER (path 12 hunt): RSI, open interest or CVD missing scored as 0, so a coin whose candles had not loaded read "No clear setup". The letter is then not a verdict: the
   *  chip draws a dash and the label says the read is partial. `missing` names what was not read. */
  partial: boolean;
  missing: Array<'rsi' | 'oi' | 'cvd'>;
} {
  /* --txt2, not the bare #475569 it was: that hex adapts to neither theme nor
     design, and it is grade F, so it has to invert like the other F. The two
     F meanings stay distinguishable where it matters - labelKey still
     separates "no clear setup" from "no data" for the accessible name. */
  const none = {
    score: 0, grade: 'F' as const, color: 'var(--txt2)', invert: true,
    label: 'No data', labelKey: healthLabelKey('F', false), hasData: false, mixed: false, partial: false, missing: [] as Array<'rsi' | 'oi' | 'cvd'>,
  };
  if (!coin?.price) return none;

  const sq = computeSqueezeScore(coin);

  /* A COIN WITH A PRICE AND NOTHING ELSE IS "NO DATA", NOT AN F (#1651 scanners hunt, PM 2026-12-10): fewer than two squeeze inputs and no RSI, OI trend or CVD read means nothing was measured, and a measured F says "no clear setup, skip it". */
  if (!sq.enough && coin.rsi14 == null && coin.oiTrend == null && !coin.cvdDivergence) return none;

  /* THE DIRECTION OF EVERY SIGNAL THAT SCORES (#1651 scanners hunt, PM 2026-12-10): an A means the signals point the SAME way. A short squeeze, oversold RSI, rising OI and bullish CVD are bullish; a long flush, overbought RSI,
     falling OI and bearish CVD are bearish. Some of each is a mixed read: capped below A, and it says so. */
  let bull = 0, bear = 0;
  if (sq.dir === 'SHORT_SQ') bull++; else if (sq.dir === 'LONG_LIQ') bear++;

  // Base: squeeze score scaled to 55 pts max
  let pts = Math.round(sq.score * 0.55);

  // RSI extremes - 0-20 pts (direction-agnostic: extreme either way = signal)
  if (coin.rsi14 != null) {
    const r = coin.rsi14;
    if (r >= 70 || r <= 30)        pts += 20;
    else if (r >= 65 || r <= 35)   pts += 12;
    else if (r >= 60 || r <= 40)   pts += 5;
    if (r >= 60) bear++; else if (r <= 40) bull++;
  }

  // OI trend - 0-13 pts
  if (coin.oiTrend === 'strong_up' || coin.oiTrend === 'strong_down') pts += 13;
  else if (coin.oiTrend === 'weak_up' || coin.oiTrend === 'weak_down') pts += 5;
  if (coin.oiTrend === 'strong_up' || coin.oiTrend === 'weak_up') bull++; else if (coin.oiTrend === 'strong_down' || coin.oiTrend === 'weak_down') bear++;

  // CVD divergence confirmed - 0-12 pts
  if (coin.cvdDivergence) { pts += 12; if (coin.cvdDivergence === 'bullish') bull++; else bear++; }

  const mixed = bull > 0 && bear > 0;
  /* Mixed directions stay below A: the score is capped at 77, one under the A line. */
  const score = mixed ? Math.min(77, Math.min(100, pts)) : Math.min(100, pts);

  const grade: 'A' | 'B' | 'C' | 'D' | 'F' =
    score >= 78 ? 'A' :
    score >= 60 ? 'B' :
    score >= 42 ? 'C' :
    score >= 25 ? 'D' : 'F';

  // --txt2, not --txt-dim (#546 C9): --txt-dim isn't in terminal's 16-token
  // palette, and this is the actual source of the grade-C badge colour
  // rendered app-wide.
  const color =
    grade === 'A' ? 'var(--amber)' :   // gold
    /* --green-fg, not --green-2 (#926). --green-2 resolves to var(--green)
       in BOTH terminal blocks, and in terminal light that is #14702c, which
       measured 4.26:1 on /markets - the badge there self-tints at 13.3% over
       --bg1, and --green on --bg2 with no tint at all caps near 4.66, so
       there was never room. /dashboard was already patched for this at
       globals.css:707 by cutting ITS green tint to 3%; /markets renders a
       different element with an inline tint and never got the patch. Same
       shape as #939: the right fix existed once and did not propagate.

       --green-fg is the existing ink token and already carries a darker
       light value (#0f5a22) for exactly this reason, so this spends no new
       colour. Measured across every ground grade B lands on:

         /markets   13.3% over --bg0   4.74 -> 6.25
         /markets   13.3% over --bg1   4.26 -> 5.63   (the failing one)
         /dashboard  3%   over --bg1   4.91 -> 6.63
         /dashboard  3%   over --bg2   4.58 -> 6.19   (selected card)

       DARK IS DELIBERATELY UNCHANGED: --green-fg resolves to --green-2 there,
       so dark B stays #3fb950 at 5.87-6.69 and has no problem to solve. If
       you are here to "tidy" this back to --green-2 for symmetry, that
       reinstates 4.26:1 on /markets light. */
    grade === 'B' ? 'var(--green-fg)' :   // green
    grade === 'C' ? 'var(--txt2)' :   // gray
    grade === 'D' ? 'var(--orange)' :   // orange
                    /* F was --txt3 and measured 4.31-4.46:1 on its own tinted
                       chip - under AA in all three places it renders (#836).

                       THE CHIP IS A SELF-TINT, so changing this token moves the
                       GROUND as well as the ink: DashboardTerminal.tsx paints
                       `color: health.color` and
                       `background: withAlpha(health.color, '22')`, the same
                       value at 13.3%. The surface therefore moves toward the
                       text rather than away, which is exactly the trap
                       globals.css:600 describes - and it means a naive
                       new-ink-on-old-ground calculation reads high. Modelled
                       properly, backing the card colour out of QA's measured
                       ground and recompositing:

                         /dashboard dark   4.30 -> 5.02
                         /dashboard light  4.44 -> 4.83
                         /arena     dark   4.34 -> 5.07

                       The before column reproduces QA's measurement on the
                       deployed build (4.31 / 4.46 / 4.33) to rounding, which is
                       what makes the after column trustworthy.

                       NOT --txt, which would be 12.9-13.9 but makes the WORST
                       grade the brightest text on the card. F is the muted
                       state and should read as muted; it just has to be
                       readable while it does.

                       This is the line globals.css:597 assumed was already
                       --txt when #614 removed the terminal override that used
                       to force it. It was not, and removing the override
                       reinstated the defect it was written to fix. The grade
                       letter is what separates C from F, not the ink - they
                       share --txt2 now and that is fine.

                       Both render paths read this one value: /dashboard's
                       span.csb2-health-badge.grade-f and /arena's bare span.
                       Whether those two should share a component is a real
                       question and a separate one. */
                    'var(--txt2)';  // muted (F)

  const label =
    grade === 'A' ? 'Strong setup' :
    grade === 'B' ? 'Clear signal' :
    grade === 'C' ? 'Mixed signals' :
    grade === 'D' ? 'Weak signal' :
                    'No clear setup';

  /* A B-or-better score with the signals pointing both ways says "Signals point both ways", not "Clear signal". */
  const showMixed = mixed && score >= 60;

  /* AN INPUT THAT WAS NOT READ IS NOT A ZERO (path 12 hunt, PM 2026-12-12). RSI, open interest and CVD each add points when they read an extreme; unread, they added nothing, so the grade fell with no sign the read was incomplete (the squeeze
     score already says "Not enough data" for the same case). "Read" means the raw reading arrived (rsi14, oi, cvd), not that it showed a signal: an oiTrend or CVD divergence of null is normal and means nothing notable was seen. The grade is
     partial only when the unread inputs' best case (20 + 13 + 12 points) would land in a different letter; a coin already as high as it can go, or too low to be lifted, keeps its letter. */
  const missing: Array<'rsi' | 'oi' | 'cvd'> = [];
  if (coin.rsi14 == null) missing.push('rsi');
  if (coin.oi == null) missing.push('oi');
  if (coin.cvd == null && (coinId === undefined || cvdSourceExists(coinId))) missing.push('cvd');   // a coin that cannot have one is not missing it (lib/cvdRule.ts)
  const headroom = (missing.includes('rsi') ? 20 : 0) + (missing.includes('oi') ? 13 : 0) + (missing.includes('cvd') ? 12 : 0);
  const gradeOf = (n: number): 'A' | 'B' | 'C' | 'D' | 'F' => n >= 78 ? 'A' : n >= 60 ? 'B' : n >= 42 ? 'C' : n >= 25 ? 'D' : 'F';
  const best = mixed ? Math.min(77, Math.min(100, pts + headroom)) : Math.min(100, pts + headroom);
  const partial = missing.length > 0 && gradeOf(best) !== grade;
  if (partial) {
    return { score, grade, color: 'var(--txt2)', invert: false, label: 'Partial read', labelKey: 'COIN_HEALTH_PARTIAL', hasData: true, mixed, partial: true, missing };
  }
  return { score, grade, color, invert: grade === 'F', label: showMixed ? 'Signals point both ways' : label, labelKey: showMixed ? 'COIN_HEALTH_MIXED' : healthLabelKey(grade, true), hasData: true, mixed, partial: false, missing };
}

/* ── Fibonacci Levels ── */
export function computeFibLevels(high: number, low: number, price: number): {
  label: string; price: number; dist: string; near: boolean;
}[] {
  const range = high - low;
  if (range <= 0) return [];
  return [
    { label: '100%', ratio: 1 },
    { label: '78.6%', ratio: 0.786 },
    { label: '61.8%', ratio: 0.618 },
    { label: '50%', ratio: 0.5 },
    { label: '38.2%', ratio: 0.382 },
    { label: '23.6%', ratio: 0.236 },
    { label: '0%', ratio: 0 },
  ].map(({ label, ratio }) => {
    const fibPrice = low + range * ratio;
    const pctDist = fibPrice > 0 ? ((price - fibPrice) / fibPrice) * 100 : 0;
    return {
      label,
      price: fibPrice,
      dist: (pctDist >= 0 ? '+' : '') + pctDist.toFixed(2) + '%',
      near: Math.abs(pctDist) < 0.5,
    };
  });
}

/* Label key for a funding rate's tooltip (#244).
 *
 * Five keys, one per band, chosen by the classification that already exists.
 * The first sentence is identical in all five - the mechanic of funding does not
 * depend on its sign - and only the interpretation changes. */
export const FUNDING_TIP_KEY: Record<FundingBand,
  'FUNDING_TIP_HEAVY_POS' | 'FUNDING_TIP_MILD_POS' | 'FUNDING_TIP_NEUTRAL'
  | 'FUNDING_TIP_MILD_NEG' | 'FUNDING_TIP_HEAVY_NEG'> = {
  heavyPos: 'FUNDING_TIP_HEAVY_POS',
  mildPos:  'FUNDING_TIP_MILD_POS',
  neutral:  'FUNDING_TIP_NEUTRAL',
  mildNeg:  'FUNDING_TIP_MILD_NEG',
  heavyNeg: 'FUNDING_TIP_HEAVY_NEG',
};
