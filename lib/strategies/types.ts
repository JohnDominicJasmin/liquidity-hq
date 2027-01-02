import type { LiveBar, FormingSignal } from '../formingMarker.ts';
import type { OHLCV } from '../strategyCore.ts';
import type { LabelKey } from '../labelKeys.ts';

/* THE ARENA STRATEGY CONTRACT (owner-requested, 2026-11-14). A strategy is a PURE function: closed candles in, a deterministic verdict out. No React, no network, no
 * clock, so the SAME function runs in the browser (the panel card and the sound ping) and on the server (the fire log that grades it), and a test can hand it fixture
 * candles. Honest framing everywhere: these are signals, not predictions; no strategy carries a win rate until its logged fires have one. */

export type Verdict = 'buy' | 'sell' | 'wait';

/** ROW 388: the id a strategy's remembered answers are kept under: its own id, with `:strict` when it follows the switch and the switch is on, so a press
 *  never reads the other mode's marks. */
export function strategyModeKey(def: { id: string; followsStrictSwitch?: boolean }, strict: boolean | undefined): string {
  return def.followsStrictSwitch && strict ? `${def.id}:strict` : def.id;
}

export interface StrategyContext {
  coin: string;
  /** ROW 388: the reader's stricter-signals switch (Settings `anti_chop_enabled`). Only a strategy with `followsStrictSwitch` reads it: the EMA strategy then
   *  uses the ribbon's strict rule (lib/strategyCore.ts emaStrictSignalAt) instead of its fast one, so the switch means the same on the ribbon and on it. */
  strict?: boolean;
  tf: string;
  tfMs: number;
  /** Optional liquidation-cluster prices for the coin (client only). A detector may use them to strengthen the reason, never to create a signal. */
  liqLevels?: readonly number[];
  /** Closed BTC candles on the same timeframe, supplied only to a strategy with needsBtc and only for a coin other than BTC. */
  btcCandles?: readonly OHLCV[];
  /* LIVE DERIVATIVES INPUTS (phase-2 strategies, owner decision 2026-11-17). They are live values, not part of the candles, so the CALLER supplies them and a strategy that needs them says so with `needsLive` / `needsTaker`. Absent means NOT KNOWN, never 'no signal'.
     fundingClass: "paying heavily" judged against THE COIN'S OWN last 90 days (liveInputs.ts fundingClassRelative: longs_heavy = a positive rate above 95% of its settlements, shorts_heavy = a negative rate below 95% of them), absent when that history is not available; fundingPct: the rate in percent; oiChange6Pct: open interest change over the last 6 candles of this timeframe, in percent;
     taker: per-candle taker buy / sell volume by candle open time, Binance klines only (absent for a coin without the split). */
  fundingClass?: 'longs_heavy' | 'shorts_heavy' | 'none';
  /** A cache for ONE run over the same candles (recentSignals reads the past marks by running a detector at many cut-off candles of one series). A detector may keep
   *  results that depend only on a prefix of the candles here, so each prefix is worked out once. Never shared between two series; absent on the live call. */
  prefixMemo?: Map<string, unknown>;
  fundingPct?: number;
  /** The rate equals the coin's own extreme value and too many settlements share it for the relative rule to ever hold (liveInputs.ts fundingClassRelative): the squeeze says so instead of a bare "not extreme". */
  fundingPinned?: boolean;
  oiChange6Pct?: number | null;
  /** Open interest's change over the last 6 candles is in the TOP 20% of that coin's own changes on this timeframe (liveInputs.ts oiRelative): true / false, null = no reading (too little history). */
  oiExtreme?: boolean | null;
  taker?: ReadonlyMap<number, { buy: number; sell: number }>;
  /** THE READER SAYS WHEN THERE IS NO OLDER HISTORY (VWAP reclaim at 1m, found 2026-12-24): true when the venue returned FEWER closed candles than were asked for, below its own maximum, so the first candle held is the first the coin has (a coin listed today). Absent or false means more history may exist and the window may simply have been cut: a strategy that needs the start of a period says WAIT then, never a guess. Set by every reader (the call box, the server read, the fire log) with historyEnds(). */
  historyComplete?: boolean;
}

/* WHAT THE STRATEGY DRAWS ON THE CHART (owner, 2026-11-15: picking a strategy must change the chart, not only the text). PURE data from the SAME closed candles as the verdict, so a test can assert it and the
 * server never needs the chart. It is the LATEST state only: no history. A WAIT carries the levels the strategy is WATCHING; a BUY / SELL adds the signal candle's marker and the "wrong if" line. A level or zone
 * starts at `fromTs` (the candle it stood on) and runs to the right edge. Text comes from `labelKey` through t(), never from here. */
export type OverlayRole = 'watch' | 'confirm' | 'invalid' | 'ref';
export interface OverlayLevel { price: number; role: OverlayRole; fromTs: number; labelKey: LabelKey; labelParams?: Record<string, string> }
export interface OverlayZone { top: number; bottom: number; fromTs: number; toTs: number; kind: 'supply' | 'demand'; labelKey: LabelKey }
export interface OverlayLine { points: Array<{ ts: number; price: number }>; role: OverlayRole; labelKey: LabelKey; labelParams?: Record<string, string> }
export interface StrategyOverlay {
  levels: OverlayLevel[];
  zones: OverlayZone[];
  lines: OverlayLine[];
  /** The arrow on the signal candle, BUY / SELL only. */
  marker: { ts: number; dir: 'long' | 'short' } | null;
  /** Arrows on the strategy's last few PAST signals (lib/strategies/chartDrawings.ts recentSignals), newest first; the current call keeps its own `marker`. Added after the first paint, so a slow replay never delays the call. */
  history?: Array<{ ts: number; dir: 'long' | 'short' }>;
  /** The signal the live candle would fire if it closed now, for the chart's hollow marker only (lib/formingMarker.ts). */
  formingFrom?: (bars: readonly LiveBar[]) => FormingSignal[];
}
export const EMPTY_OVERLAY: StrategyOverlay = { levels: [], zones: [], lines: [], marker: null };

export interface StrategyResult {
  verdict: Verdict;
  /** Open time of the closed candle the signal formed on (null for wait). With signalDir it is the signal's IDENTITY: a different identity is a NEW signal. */
  signalTimestamp: number | null;
  signalDir: 'long' | 'short' | null;
  /** Numbers for the plain-language sentence; the card formats them and the label carries the words. */
  params: Record<string, number | boolean>;
  /** What to draw on the main price chart for this state (see StrategyOverlay). Absent when the strategy cannot say anything yet (too few candles, an unsupported timeframe). */
  overlay?: StrategyOverlay;
  /** The last closed candle's close, set by the caller (not the detector): the price the "Watching" line is read against. */
  lastClose?: number;
}

export interface StrategyDef {
  id: string;
  /** ROW 388: this strategy's signals follow the stricter-signals switch (StrategyContext.strict). Its remembered answers are kept per mode (strategyModeKey). */
  followsStrictSwitch?: boolean;
  nameKey: LabelKey;
  descKey: LabelKey;
  reasonBuyKey: LabelKey;
  reasonSellKey: LabelKey;
  reasonWaitKey: LabelKey;
  /** Optional: a different sentence for the same verdict (e.g. which of two triggers fired). Return null to use the default key. */
  /** True when the detector reads BTC candles (ctx.btcCandles). The caller fetches them; a failed fetch is an error, never a quiet wait. */
  needsBtc?: boolean;
  /** True when the detector reads the live funding / open-interest values in the context (see StrategyContext). The caller fetches them; absent means the strategy answers wait with its own 'needs live data' reason. */
  needsLive?: boolean;
  /** True when the detector reads per-candle taker volume (ctx.taker); a coin without it answers wait with 'needs taker data'. */
  needsTaker?: boolean;
  /** `lastDir`: the direction of the last signal shown (the page's "Last signal"), when the reader knows it; a reason can say what is true beside it. */
  reasonKeyFor?: (r: StrategyResult, lastDir?: 'long' | 'short' | null) => LabelKey | null;
  /** Closed candles the detector needs before it will say anything but wait. */
  minCandles: number;
  /** How many candles the caller fetches (default 300). A strategy that reads long averages needs more: the EMA 200 of a 300-candle view still carries about 5% of its first close (QA's real-data audit: 44.6% of bars changed answer between a 299 and a 300 window). */
  candleLimit?: number;
  /** Same as candleLimit, but for a strategy whose window must reach the start of the UTC day (VWAP reclaim at 1m: 1000 candles end 16 h 40 min back, so from 16:40 UTC the day's start fell outside). Takes the timeframe and the clock; a stable round number, so a cache keyed by it does not grow every minute. Read through candlesWanted(). */
  candleLimitFor?: (tfMs: number, nowMs: number) => number;
  /** The indicator chips the strategy menu switches on when this strategy is picked. ONLY chips that actually draw (SELECTABLE_INDICATOR_IDS: SMA, SAR, MACD, BOLL): the EMA ribbon, RSI,
   *  S/R and liquidity clusters are always-on chart layers, not chips, and VWAP / Divergence have no chart calculation yet, so a strategy that reads only those maps to none. */
  chips: readonly string[];
  /** The moving-average periods this strategy draws. On 1w and 1M it has no call (analysis stays on 1d and below), but these lines are still drawn for as much history as the chart holds. */
  lineOnlyPeriods?: readonly number[];
  /** Those of lineOnlyPeriods that are SIMPLE averages (drawn as MA n); the rest are EMAs. */
  lineOnlyMa?: readonly number[];
  /** Row 368: the strategy gives its call and its marks on 1w and 1M too (its rule needs no line those timeframes lack); the lines without enough
   *  history there are named under the call. Without it a strategy with lineOnlyPeriods draws its lines only on 1w and 1M. */
  callOnLongTf?: boolean;
  /** A different name, description or menu tip on one timeframe, where the strategy reads other lines there (the EMA stack on 4h, row 296). Read through
   *  strategyForTf / strategyTipKey (lib/strategies/index.ts), never directly. */
  tfKeys?: Readonly<Record<string, { nameKey?: LabelKey; descKey?: LabelKey; tipKey?: LabelKey }>>;
  /** Timeframes the server logs it on (the card works on any timeframe the Arena offers). */
  logTfs: readonly string[];
  /** `candles` are CLOSED candles, oldest first. */
  detect(candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult;
}

/** How many candles a reader asks for: the strategy's own rule when it has one, else candleLimit, else 300. */
export function candlesWanted(def: Pick<StrategyDef, 'candleLimit' | 'candleLimitFor'>, tfMs: number, nowMs: number): number {
  return def.candleLimitFor ? def.candleLimitFor(tfMs, nowMs) : def.candleLimit ?? 300;
}
/** A venue serves at most this many candles per call (Bybit: 1000, its kline docs); a longer window is a second call. */
const VENUE_PAGE = 1000;
/** The closed candles came back SHORT of what was asked, by more than the forming candle and a rounding one: there is no older history. Three less than asked is the margin (the forming candle is dropped, and a venue may round).
 *  A COUNT SITTING AT THE VENUE'S PAGE SIZE WHEN MORE WAS ASKED IS NOT THE END OF HISTORY (security review of the VWAP fix): it is what remains when the second page failed or timed out, and reading it as "no older candles" would start the day's line in the middle of the day, the very error the fix removes. It says false, so the strategy waits. */
export function historyEnds(closedCount: number, wanted: number): boolean {
  if (wanted > VENUE_PAGE && closedCount >= VENUE_PAGE - 1 && closedCount <= VENUE_PAGE) return false;
  return closedCount < wanted - 2;
}

export const WAIT: StrategyResult = { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {} };
