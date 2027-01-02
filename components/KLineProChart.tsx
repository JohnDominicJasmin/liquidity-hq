'use client';
import { useUndoDelete } from '@/components/UndoToast';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { placeEntryAndRr, BOX_GLYPH_H, BOX_LABEL_APART_PX, BOX_TEXT_PAD, BOX_TEXT_PAD_X, type BoxLabel } from '@/lib/boxLabelPlacement';
import { stepClearOfTags, stepClearOfFixed, stepClearOfMarks, slidePastNumber, polylineYAt, type PaneBox, type StackLabel } from '@/lib/lineLabelPlacement';
import { markShiftClear, boxesMeet, MARK_CLEAR_GAP } from '@/lib/markPlacement';
import { CHART_H_MIN, CHART_H_MAX, CHART_H_SERVER_MAX, chartHeightMax } from '@/lib/chartHeightLimits';
import { useEffect, useLayoutEffect, useRef, useState, useCallback, useId, useMemo } from 'react';
import type { Chart as KChart, DataLoader, OverlayCreate, Period } from 'klinecharts';
import { installQaChartSeam } from '@/lib/qaChartSeam';
import { COIN_DEC, CoinId, useMarket, computeSqueezeScore, venueSymbols } from '@/lib/marketStore';
import { liftClearOfLevels } from '@/lib/chartLabelOffsets';
import { chartDisplaySymbol, currencyPrefix } from '@/lib/coins';
import { toUnitOf } from '@/lib/candleUnit';
import { publishChartPrice } from '@/lib/chartLastPrice';

/** Row 366: how often the last-resort live feed reads the chart's market from our server (its 1m candles, folded into the forming candle). */
const SERVER_LIVE_STEP_MS = 15_000;
/** Row 379: one try of the gap read after a dropped connection; three tries fit in the backfill's 12 s (0 to 4 s, 4.5 to 8.5 s, 10 to 12 s). */
const GAP_ATTEMPT_TIMEOUT_MS = 4_000;
import { stackLabelYs } from '@/lib/lineLabelStack';
import type { CombinedResult } from '@/lib/grok';
import type { StrategySignal } from '@/lib/useEMAStrategy';
import { detectStructureSignals, type PASignal } from '@/lib/priceAction';
import { Lock, Warn } from '@/components/icons';
import { isGatedTf } from '@/lib/limits';
import { useBackCloses } from '@/lib/useBackCloses';
import { useLabels } from '@/lib/labels';
import { reportShownError, reportShownHttp } from '@/lib/shownErrors';
import type { LabelKey } from '@/lib/labelKeys';
import { useAuth } from '@/components/AuthProvider';
import { getAuthToken } from '@/lib/supabase';
import { drawStructureAvailable, DRAW_STRUCTURE_NOISY_TFS, type DrawnShape } from '@/lib/drawStructure';
import { computeSRLevels, type SRLevel } from '@/lib/srLevels';
import { psarArr, smaArr, type OHLCV } from '@/lib/strategyCore';
import type { FormingSignal } from '@/lib/formingMarker';
import Tip from '@/components/Tip';
import { barsFrom, CLOSE_SKEW_MS, TF_MS, dropFormingBy } from '@/lib/candles';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { readOnceMore, olderPageForward, OLDER_REFUSED_WAIT_MS, type PageRead } from '@/lib/olderPage';
import { placeLiqLabels, type LiqLevel } from '@/lib/liqLayers';
import { findIndicator, toCalcParams, DEFAULT_PANE_INDICATORS, type IndicatorEntry } from '@/lib/strategyRegistry';
import { isStreamStalled, STREAM_WATCH_EVERY_MS, BYBIT_PING_EVERY_MS, STREAM_SUSPECT_MS } from '@/lib/streamWatch';
import { firstFrameAction } from '@/lib/liveFirstFrame';
import { checkChartSync, historyRetryDelayMs, HISTORY_ATTEMPT_TIMEOUT_MS, BYBIT_FIRST_PAGE_BUDGET_MS, BINANCE_LIVE_FIRST_FRAME_MS, periodMs } from '@/lib/chartSync';
import { afterPartFailure, partLoaded } from '@/lib/lazyPart';
import { resumeAction } from '@/lib/chartResume';
import { reconnectDelayMs, linkState } from '@/lib/reconnectDelay';
import { emaInk, lineInk, type EmaPeriod } from '@/lib/chartInk';
import type { StrategyOverlay } from '@/lib/strategies/types';
import { strategyCallFrom, callStatus, callTooClose, type ReadDrawing } from '@/lib/readOnChart';
import { stopTooClose } from '@/lib/strategies/shared';
import { dateLocale } from '@/lib/dateLocale';
import HlBands from './HlBands';

// ── v10 Period mapping ────────────────────────────────────────────────────

/* TOTAL OVER ChartTf, NOT Record<string, Period> (#1263).
 *
 * This was keyed by `string`, so adding a timeframe to `ChartTf` and forgetting a row here was not a
 * compile error - it was `undefined` reaching klinecharts. Typed as a total Record, the type system is
 * what guarantees every chart timeframe has a period, and that in turn is what makes the two
 * converters below exhaustive: the only Periods this chart ever constructs are the values here. */
/* ONE FIGURE THAT THROWS MUST NEVER STOP THE CHART PAINTING (PM 2026-12-28). klinecharts paints every overlay of a pane in one animation frame and only
   clears its "frame pending" flag after the frame ends (Canvas._executeListener); a throw inside any figure callback leaves the flag set, and that pane's
   overlay canvas then ignores every later repaint (new overlays, removals, ticks, resizes) until the page is reloaded. So each overlay we register has its
   paint callbacks guarded: a throw draws nothing for that one figure, the rest of the frame paints, and the error is reported once per figure and page
   load (console and error tracking). Never silent. */
const reportedFigureErrors = new Set<string>();
function reportFigureError(where: string, err: unknown): void {
  if (reportedFigureErrors.has(where)) return;
  reportedFigureErrors.add(where);
  console.error(`[chart] ${where} could not be drawn`, err);
  const e = err instanceof Error ? err : new Error(`${where}: ${String(err)}`);
  import('@sentry/nextjs').then(S => S.captureException(e, { tags: { area: 'chart', figure: where } })).catch(() => { /* monitoring unavailable */ });
}
const PAINT_CALLBACKS = ['createPointFigures', 'createXAxisFigures', 'createYAxisFigures'] as const;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function guardFigures<T extends Record<string, any>>(def: T): T {
  const name = String(def.name ?? 'overlay');
  const out: Record<string, unknown> = { ...def };
  for (const k of PAINT_CALLBACKS) {
    const fn = def[k];
    if (typeof fn !== 'function') continue;
    out[k] = (...args: unknown[]) => {
      try { return fn(...args); } catch (err) { reportFigureError(`${name}.${k}`, err); return []; }
    };
  }
  return out as T;
}

const TF_TO_PERIOD: Record<ChartTf, Period> = {
  '1m':  { type: 'minute', span: 1  },
  '5m':  { type: 'minute', span: 5  },
  '15m': { type: 'minute', span: 15 },
  '30m': { type: 'minute', span: 30 },
  '1h':  { type: 'hour',   span: 1  },
  '2h':  { type: 'hour',   span: 2  },
  '4h':  { type: 'hour',   span: 4  },
  '1d':  { type: 'day',    span: 1  },
  '1w':  { type: 'week',   span: 1  },
  '1M':  { type: 'month',  span: 1  },
};

/* THE FALL-THROUGH USED TO BE A 15-MINUTE DEFAULT, AND IT WAS A FAIL-OPEN (#1263).
 *
 * `periodToBybitInterval` handled minute/hour/day and then `return '15'`; `periodToBnInterval` also
 * handled week and then `return '15m'`. So a MONTHLY period asked both venues for 15-MINUTE candles,
 * and the chart drew them under a monthly label - correct-looking candles at the wrong interval, which
 * no gate can see and which a reader cannot tell from real data. Six call sites inherited it, the
 * scroll-back pages among them.
 *
 * Exhaustive now, and the default THROWS rather than guessing. It is unreachable while TF_TO_PERIOD
 * above is a total `Record<ChartTf, Period>`, because that map is the only place this component
 * constructs a Period - so the throw is a tripwire for a future type change, not a runtime path. A
 * thrown error surfaces as a failed history load, which says something is wrong; a 15-minute candle
 * labelled 1M says nothing at all.
 *
 * `PeriodType` also has 'second' and 'year' (node_modules/klinecharts/dist/index.d.ts:479). Neither is
 * in TF_TO_PERIOD, so neither can arrive here, and neither is guessed at. */
function periodToBnInterval(p: Period): string {
  switch (p.type) {
    case 'minute': return `${p.span}m`;
    case 'hour':   return `${p.span}h`;
    case 'day':    return `${p.span}d`;
    case 'week':   return `${p.span}w`;
    case 'month':  return `${p.span}M`;
    default:       throw new Error(`periodToBnInterval: no Binance interval for ${p.type}/${p.span}`);
  }
}
function periodToBybitInterval(p: Period): string {
  switch (p.type) {
    case 'minute': return String(p.span);
    case 'hour':   return String(p.span * 60);
    case 'day':    return 'D';
    case 'week':   return 'W';
    case 'month':  return 'M';
    default:       throw new Error(`periodToBybitInterval: no Bybit interval for ${p.type}/${p.span}`);
  }
}

// ── Drawing tools ─────────────────────────────────────────────────────────

const TOOLS = [
  { id: 'horizontalStraightLine', label: '― H-Line'  },
  { id: 'straightLine',           label: '⟋ Trend'   },
  { id: 'fibonacciLine',          label: '≡ Fib'     },
  { id: 'segment',                label: '╱ Seg'     },
  { id: 'rect',                   label: '▭ Rect'    },
] as const;
/* The labels above stay as the English defaults; the toolbar shows these keys through the label table so each language gets its own. */
const TOOL_LABEL_KEYS: Record<(typeof TOOLS)[number]['id'], LabelKey> = {
  horizontalStraightLine: 'CHART_TOOL_HLINE',
  straightLine: 'CHART_TOOL_TREND',
  fibonacciLine: 'CHART_TOOL_FIB',
  segment: 'CHART_TOOL_SEG',
  rect: 'CHART_TOOL_RECT',
};

// ── Drawing persistence - user-drawn lines survive a page refresh, per coin ──
const DRAWING_GROUP = 'user_drawing';

/* DRAW STRUCTURE PROPOSALS LIVE IN THEIR OWN GROUP, and that one choice is the whole
 * lifecycle - there is no cleanup code to forget.
 *
 * `saveDrawings` persists `user_drawing` and nothing else, so a proposal the trader ignores
 * or discards CANNOT survive a reload. Accepting one does not mark it accepted; it MOVES it
 * into DRAWING_GROUP, where it becomes an ordinary user drawing - draggable, persisted per
 * coin, indistinguishable from a line drawn by hand. That is the honest end state for a
 * feature whose entire premise is that the model proposes and the trader decides: once kept,
 * the claim is theirs.
 *
 * Proposals are created LOCKED and accepted lines are not. `lock` only gates mouse-down and
 * pressed-move (see the emaRibbonLine note below), so a locked proposal can still be hovered
 * but not dragged into something the model never proposed. */
const PROPOSAL_GROUP = 'structure_proposals';
/** What one Draw Structure shape overlay ('patternShape') carries: see its registration for the order of its points. */
interface PatternShapeData {
  name: string;
  /** Row 367: a plain trend line or level (no body): its name stands beside the line, or nowhere on the chart. */
  line?: boolean;
  finished: boolean;
  nPath: number;
  segs: Array<[number, number]>;
  boxAt: number;
  levelAt: number;
  levels: Array<{ text: string; tone: 'entry' | 'stop' | 'target_long' | 'target_short' }>;
  note: string | null;
  /** Row 387: what the words are made of (the shape for its name, each level's key and price), so a language change makes them again without a new read. */
  src?: { shape: DrawnShape; levelKeys: Array<{ key: 'DRAW_STRUCTURE_LEVEL_ENTRY' | 'DRAW_STRUCTURE_LEVEL_STOP' | 'DRAW_STRUCTURE_LEVEL_TARGET'; price: string }> };
}
const drawingsKey = (coin: CoinId) => `lhq_chart_drawings_${coin}`;

interface PersistedOverlay {
  name: string;
  points: Array<{ timestamp?: number; value?: number }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  styles?: any;
  lock?: boolean;
}

/* WHAT THE STORE HOLDS AFTER A REMOVAL (math/race hunt #1263 A, PM 2026-12-10): the library calls an overlay's `onRemoved` BEFORE it takes the overlay out of its list, so a save made from
   `onRemoved` still saw the drawing that was being removed: a deleted drawing stayed in storage (and came back on reload), and Clear all left the last one behind. `exceptId` leaves it out. */
function saveDrawings(chart: KChart, coin: CoinId, exceptId?: string) {
  try {
    const overlays = chart.getOverlays({ groupId: DRAWING_GROUP }).filter(o => o.id !== exceptId);
    const persisted: PersistedOverlay[] = overlays.map(o => ({
      name: o.name,
      points: o.points.map(p => ({ timestamp: p.timestamp, value: p.value })),
      styles: o.styles,
      lock: o.lock,
    }));
    localStorage.setItem(drawingsKey(coin), JSON.stringify(persisted));
  } catch { /* storage full/unavailable - drawings just won't persist */ }
}

function loadDrawings(coin: CoinId): PersistedOverlay[] {
  try {
    const raw = localStorage.getItem(drawingsKey(coin));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/** Draw saved drawings on the chart, each keeping itself saved; returns the new overlay ids. */
/** `owner` is the coin the drawings belong to; nothing is saved while `swapping` is set (the coin change removing the old ones is not the trader editing them). */
function drawSaved(chart: KChart, list: PersistedOverlay[], owner: CoinId, swapping: { current: boolean }): string[] {
  const ids: string[] = [];
  for (const p of list) {
    const id = chart.createOverlay({
      name: p.name,
      groupId: DRAWING_GROUP,
      points: p.points,
      styles: p.styles,
      lock: p.lock ?? false,
      onDrawEnd: () => { if (!swapping.current) saveDrawings(chart, owner); },
      onRemoved: ({ overlay }: { overlay?: { id?: string } }) => { if (!swapping.current) saveDrawings(chart, owner, overlay?.id); },
      onPressedMoveEnd: () => { if (!swapping.current) saveDrawings(chart, owner); },
    } as OverlayCreate);
    if (typeof id === 'string') ids.push(id);
  }
  return ids;
}

// ── Theme configs - use setStyles after init to avoid deep-type gymnastics ──

// Mobile (arena chart legend audit item #6): klinecharts' built-in OHLC
// tooltip defaults to "always" - a permanent text block that overlaps the
// candles + price axis on a short mobile chart pane. "follow_cross" only
// shows it while the user is actively touching/dragging the crosshair,
// which is how most trading apps handle a short chart on a phone.
// #598 D1: KLineProChart is shared and correct elsewhere, but on the
// terminal Arena it kept rendering the old DARK palette's teal/red candles (that palette is gone, #1111) and the current
// design's blue/orange, because klinecharts draws to a <canvas> - CSS
// (`[data-design="terminal"] .at-chart .klc-*`) can only reach the toolbar's
// own DOM buttons, not anything painted onto the canvas itself. Every value
// below is a hex QA measured directly from Arena 1a.dc.html (frequency
// count in #598) - zero invented colours. Terminal is dark-only (arena.md
// "Out of scope: Light theme"), so this is the only terminal variant.
/** THE DEFAULT OF EVERY OVERLAY TEXT IN THIS CHART (PM 2026-12-24): klinecharts fills a text it is not told otherwise with its own blue (#1677ff) and a blue 1 px border, so every overlay that forgot a background came out blue (#598: the S/R tags; the channel box in #3539).
 *  Set once here, in both themes' style options, a text with no style of its own is transparent with no border and a new overlay can never come out blue again. The padding stays klinecharts' own (4), so nothing that already works moves.
 *  A text that needs the chart's own ground behind it (it lies over candles and lines) spreads groundTextStyle() below. */
const OVERLAY_TEXT_DEFAULT = { backgroundColor: 'transparent', borderColor: 'transparent', borderSize: 0, borderRadius: 0 };

const TERMINAL_DARK: Record<string, unknown> = {
  grid: {
    horizontal: { color: '#1f2225', size: 1 },
    vertical:   { color: '#1f2225', size: 1 },
  },
  candle: {
    bar: {
      upColor:            '#3fb950',
      downColor:          '#f0524d',
      upBorderColor:      '#3fb950',
      downBorderColor:    '#f0524d',
      noChangeBorderColor:'#7c828a',
      upWickColor:        '#3fb950',
      downWickColor:      '#f0524d',
    },
    tooltip: { showRule: 'follow_cross' },
    priceMark: {
      high: { show: true, color: '#8b8f94', textSize: 10 },
      low:  { show: true, color: '#8b8f94', textSize: 10 },
      last: {
        show: true,
        line: { show: true, color: '#3a3f45' },
        text: { show: true, color: '#e8e9ea', size: 11 },
      },
    },
  },
  xAxis: {
    tickText: { color: '#7c828a', size: 10 },
    axisLine: { color: '#1f2225' },
    tickLine: { color: '#1f2225' },
  },
  yAxis: {
    tickText: { color: '#7c828a', size: 10 },
    axisLine: { color: '#1f2225' },
    tickLine: { color: '#1f2225' },
  },
  crosshair: {
    horizontal: {
      line: { color: '#3a3f45' },
      text: { color: '#e8e9ea', background: '#16191b', size: 11 },
    },
    vertical: {
      line: { color: '#3a3f45' },
      text: { color: '#e8e9ea', background: '#16191b', size: 11 },
    },
  },
  // klinecharts' built-in drawing-tool overlays (trendline etc, from the
  // toolbar) use this as their default line colour. The custom overlays
  // below (S/R, GEX, analysis levels, structure) each set their own colour
  // per instance and are unaffected by this. --accent's terminal value
  // (#d9a626, gold) resolved to a literal hex - unlike 'var(--accent-2)' in
  // LIGHT below, a canvas fillStyle cannot resolve a CSS custom
  // property string at all.
  overlay: {
    line: { color: '#d9a626', size: 1 },
    text: OVERLAY_TEXT_DEFAULT,
  },
  indicator: {
    tooltip: { showRule: 'follow_cross' },
  },
};

const LIGHT: Record<string, unknown> = {
  grid: {
    horizontal: { color: 'rgba(0,0,0,0.06)', size: 1 },
    vertical:   { color: 'rgba(0,0,0,0.06)', size: 1 },
  },
  candle: {
    bar: {
      upColor:            '#16a34a',
      downColor:          '#dc2626',
      upBorderColor:      '#16a34a',
      downBorderColor:    '#dc2626',
      noChangeBorderColor:'#888',
      upWickColor:        '#16a34a',
      downWickColor:      '#dc2626',
    },
    tooltip: { showRule: 'follow_cross' },
    priceMark: {
      high: { show: true, color: 'rgba(0,0,0,0.35)', textSize: 10 },
      low:  { show: true, color: 'rgba(0,0,0,0.35)', textSize: 10 },
      last: {
        show: true,
        line: { show: true, color: 'rgba(0,0,0,0.12)' },
        text: { show: true, color: '#1A1916', size: 11 },
      },
    },
  },
  xAxis: {
    tickText: { color: 'rgba(0,0,0,0.4)', size: 10 },
    axisLine: { color: 'rgba(0,0,0,0.08)' },
    tickLine: { color: 'rgba(0,0,0,0.08)' },
  },
  yAxis: {
    tickText: { color: 'rgba(0,0,0,0.4)', size: 10 },
    axisLine: { color: 'rgba(0,0,0,0.08)' },
    tickLine: { color: 'rgba(0,0,0,0.08)' },
  },
  crosshair: {
    horizontal: {
      line:  { color: 'rgba(0,0,0,0.15)' },
      text:  { color: '#1A1916', background: '#E8E5DC', size: 11 },
    },
    vertical: {
      line:  { color: 'rgba(0,0,0,0.15)' },
      text:  { color: '#1A1916', background: '#E8E5DC', size: 11 },
    },
  },
  overlay: {
    line: { color: '#5b21b6', size: 1 },
    text: OVERLAY_TEXT_DEFAULT,
  },
  indicator: {
    tooltip: { showRule: 'follow_cross' },
  },
};

/* ── OVERLAY INK - the colours the custom overlays DRAW with (#752) ────────
 *
 * The three palettes above are handed to klinecharts' setStyles and cover
 * candles, axes, grid and crosshair. They do NOT cover the overlays this file
 * draws itself, and those carried raw literals outside all three:
 *
 *     price-alert line   #f59e0b   9.78 on the dark ground, 1.78 on the light
 *     entry-marker ring  #f59e0b   same
 *     chevron            #fde68a   16.86 dark, 1.03 light
 *
 * The alert line is not decoration - it is the control the user DRAGS to move
 * a price alert, and it is the only indication of where that alert sits. At
 * 1.78 against a 3:1 bar it is close to invisible on a light chart.
 *
 * The canvas is transparent, so the ground is .klc-wrap's own `var(--bg)`:
 * #000000 in both dark themes, #E8EAED in both light ones. That is why this
 * switches on THEME and not on design - unlike setStyles above.
 *
 * The centre diamond was worse than a contrast failure: it was
 * `color: 'var(--amber-2)'`, and a canvas fillStyle cannot resolve a CSS
 * custom property at all. That value has never drawn anything. The comment on
 * TERMINAL.overlay.line says exactly this about its own colour, ten lines up
 * from a call site doing the thing it warns against.
 *
 * Light values are the palette's own light amber (--amber #8F4508,
 * --amber-2 #92400E) rather than newly invented hues. */
const OVERLAY_INK = {
  dark: {
    alertLine:   '#f59e0b',   // 9.78 on #000000
    markerRing:  '#f59e0b',   // 9.78
    markerGlow:  'rgba(251,191,36,0.15)',
    markerFill:  'rgba(245,158,11,0.1)',
    markerCore:  '#fcd34d',   // --amber-2, dark
    chevron:     '#fde68a',   // 16.86
    structLabel:       '#e8e9ea',  // chip text, dark: 13.9:1 on #16191b (#1263)
    structLabelBg:     '#16191b',  // the chart's own crosshair-label ground, dark
    structLabelBorder: '#3a3f45',  // a quiet border, not klinecharts' #1677FF
    patternLine:       '#1a7aff',  // Draw Structure lines and Entry (row 359): 5.27:1 on #000000, 4.94:1 on #0a0b0c
  },
  light: {
    alertLine:   '#8F4508',   // 5.76 on #E8EAED
    markerRing:  '#8F4508',   // 5.76
    markerGlow:  'rgba(146,64,14,0.18)',
    markerFill:  'rgba(124,45,18,0.10)',
    markerCore:  '#92400E',   // --amber-2, light
    chevron:     '#7c2d12',   // 7.77
    structLabel:       '#1A1916',  // chip text, light: 13.3:1 on #E8EAED (#1263)
    structLabelBg:     '#E8EAED',  // the chart's own light ground
    structLabelBorder: '#B9BDC4',  // a quiet border, not klinecharts' #1677FF
    patternLine:       '#1D4ED8',  // Draw Structure lines and Entry (row 359): 5.56:1 on #E8EAED, 5.53:1 on #ebe9e6
  },
} as const;

/* Module scope rather than a ref, because the overlay draw functions below are
   plain callbacks registered with klinecharts and have no access to component
   state. Written by the theme-sync effect, read at draw time - so the marker
   picks up a theme change on its next frame with nothing to re-create. The
   alert line is different: its colour is baked in at createOverlay, so that
   effect re-runs on the same signal. */
let overlayInk: typeof OVERLAY_INK.dark | typeof OVERLAY_INK.light = OVERLAY_INK.dark;

/** Which palette a given theme gets. LIGHT wins over terminal dark (#758): there is
 *  no terminal-light palette, and that is the end state, not a stopgap.
 *
 *  ONE EXPRESSION, TWO CALL SITES (the init call and the theme-sync effect). It
 *  was two expressions once and they drifted - the init site never learned about
 *  terminal, so terminal dark was painted with the wrong palette and corrected
 *  later (#763). Until #1111 this also took the design mode and picked between
 *  three palettes; the current design is gone, so there are two. */
function paletteFor(dark: boolean): Record<string, unknown> {
  if (!dark) return LIGHT;
  return TERMINAL_DARK;
}

// ── Component ─────────────────────────────────────────────────────────────

/* WEEKLY AND MONTHLY ADDED 2026-11-12 (#1263, owner request). 6M and 1Y were considered and are NOT
   approved - do not add them here.

   ADDING ONE IS NOT A ONE-LINE CHANGE, and the compiler says so: `lib/limits.ts` asserts CHART_TFS and
   this type are exactly equal, TF_TO_PERIOD above is a total Record over it, and ARENA_TFS (the
   analysis timeframes, <= 1d) is asserted to be a SUBSET. The last of those is the one that carries
   the design: the chart may offer a timeframe the AI read, the EMA panel and Draw Structure do not. */
export type ChartTf = '1m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '1w' | '1M';

export interface ChartAlert {
  id:           string;
  target_price: number;
  direction:    'above' | 'below';
  label?:       string;
}

/* One realized-liquidation cluster. Structurally LiqFeed's `Bucket` minus the
   fields this chart does not draw - declared here rather than imported so the
   chart does not depend on the feed component, and so a future second source
   of clusters needs no change on this side. */
export interface LiqClusterLine {
  price: number;
  total: number;
}

interface Props {
  /** The page has not decided the timeframe yet (item U): the chart's frame and toolbar are drawn, no timeframe is marked and nothing is read until this turns false. */
  hold?: boolean;
  coin:          CoinId;
  tf:            ChartTf;
  onTfChange?:   (tf: ChartTf) => void;
  result?:       CombinedResult | null;
  emaSignal?:    StrategySignal | null;
  chartAlerts?:  ChartAlert[];
  onAlertMove?:  (id: string, newPrice: number) => void;
  // BTC options context lines (null for non-BTC or before data loads).
  gexLevels?:    { flip: number | null; maxPain: number | null } | null;
  /* Realized liquidation clusters for the coin this chart is DISPLAYING,
     heaviest first. Filtering by coin is the caller's job and is not optional -
     LiqFeed emits every coin's buckets in one array, so passing them
     unfiltered draws another coin's price levels on these candles. Use
     lib/liqClusters.ts's topClustersForCoin rather than doing it by hand. */
  liqClusters?:  LiqClusterLine[] | null;
  /** The levels the liquidation layer draws for the current timeframe: realized and estimated, already cut to the timeframe's range (lib/liqLayers.ts). */
  liqLevels?:    LiqLevel[] | null;
  // Latest market-structure break on the CURRENTLY DISPLAYED timeframe, or null
  // when there is none. Emitted rather than recomputed by the consumer so the
  // Confluence Score votes on exactly the break the user can see marked on this
  // chart - same candles, same timeframe. Fires regardless of the Structure
  // toggle: the toggle controls whether markers are drawn, not whether the
  // signal exists.
  onStructure?:  (sig: PASignal | null) => void;
  /** The chart's own live bars (oldest first, the last one still forming), handed over every few seconds with the coin and timeframe they belong to, for the Arena's sound alerts. No network: it reads what the live stream already put in the chart. */
  onLiveBars?:   (info: { coin: string; tf: string; bars: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }> }) => void;
  /* The strategy panel's selection (#930). ADDITIVE ONLY - see the effect that
     consumes it for why an empty selection must leave this chart exactly as it
     was before the panel existed. REQUIRED (#1347 item 11, same shape as #1370's
     useEMAStrategy `selection`): it used to be optional with an `?? []`, which made
     a caller that forgot to pass it indistinguishable from a trader who selected
     nothing. The one caller (app/arena/page.tsx) always passes it; an empty array
     is the honest way to say "none". */
  indicators:    readonly string[];
  /* S/R and liquidation-cluster visibility, OWNED BY THE PAGE (owner, 2026-10-07): the toolbar buttons below and the Strategy
     panel's S/R and Liq chips are one switch, so neither can say something the chart is not doing. */
  showSR:        boolean;
  onShowSRChange:  (next: boolean) => void;
  showLiq:       boolean;
  onShowLiqChange: (next: boolean) => void;
  /* The EMA ribbon and the RSI pane, owned by the page like S/R and Liq (owner, 2026-11-17). Display only; omitted = shown. */
  showEma?:      boolean;
  showRsi?:      boolean;
  /* From 981 px the EMA ribbon and RSI switches are in the chart toolbar, with S/R and Liq (approved Arena layout, 2026-12-22); the page owns the state, as for the others. Omitted = no button. */
  onShowEmaChange?: (next: boolean) => void;
  onShowRsiChange?: (next: boolean) => void;
  /** The phone toolbar's Layers button (up to 980 px): the page opens its Strategy tab, where the layer switches are. */
  onOpenLayers?: () => void;
  /** The plan lock of the S/R and Liq clusters switches (the Strategy panel's own rule), shown in the phone's Layers list. */
  layersLocked?: boolean;
  /** The strategy that draws RSI itself (its switch is then on and cannot be turned off), shown in the phone's Layers list. */
  rsiByStrategy?: string | null;
  /** The only venue in the stored 24 h liquidation history, when it is just one: the Liq button then says so instead of looking complete. */
  liqHistOnly?: 'BN' | 'BB' | null;
  /** The stored 24 h liquidation history behind the clusters is incomplete. */
  liqHistPartial?: boolean;
  /** The longer look-back (2h to 1M charts) has not arrived ('loading') or could not be read ('unavailable'): no realized levels are drawn and the button says so. `liqHistDays` is the look-back asked for. */
  liqHistStatus?: 'loading' | 'unavailable' | null;
  liqHistDays?: number;
  /** When the stored look-back was read (ms), for the tooltip; null for the 24 h live clusters. */
  liqHistReadAt?: number | null;
  /* Called when a confirmed-Free visitor taps the locked Draw Structure button. The PAGE owns the
     upsell, the same way it owns the fast-timeframe gate - this chart has no router and no opinion
     about what an upgrade prompt looks like, and `onUnlock` is already the established prop name for
     "the visitor tapped something locked" (arena/page.tsx passes one to the Confluence card). Left
     optional so every other embedder of this chart keeps compiling and simply renders nothing
     clickable there. */
  onUnlock?:     () => void;
  /* Per-indicator edited parameter values for `indicators` (#1008), keyed by
     indicator id then param key. An indicator with no entry here uses
     strategyRegistry's defaultParams - see the sync effect below and
     `toCalcParams`. */
  indicatorParams?: Record<string, Record<string, string | number | boolean>>;
  /** What the PICKED Arena strategy draws on the main price chart (lib/strategies overlay: its key levels, zone or line, and the arrow on a signal candle). Null when no strategy is picked or the read has not
   *  arrived; the latest state only, cleared and redrawn whenever it changes (a new strategy, coin or timeframe). Canvas overlays only: nothing here takes layout space. */
  strategyOverlay?: StrategyOverlay | null;
  /** CC fault 3: while set, the EMA ribbon draws only those of its lengths that are in this list (the EMA stack on 4h); null = all four. The saved lengths are not changed. */
  ribbonOnlyLengths?: readonly number[] | null;
  /** S1 (#1413): false while a strategy is picked: the chart then draws only that strategy's marks, never the EMA ribbon's Buy, Sell or forming marks or its
   *  "markers filtered" note. The padlocks of a locked coin and the RSI reversal markers stay. Default true ("Let the read choose"). */
  ribbonMarks?: boolean;
  /** ROW 388: the picked strategy follows the stricter-signals switch with the ribbon's own rules (the EMA strategy), so the row 365 line ("the stricter
   *  setting hides N marks") stays with its marks hidden. */
  strictNoteWithStrategy?: boolean;
  /** What the last Quick or Deep read carries, drawn as lines and a band (lib/readOnChart.ts). Null draws nothing. */
  readDrawing?: ReadDrawing | null;
  /** The picked strategy's name: when set, its live call is drawn as a position box ("From strategy: name"). Null or absent: no box, and its entry / stop / target stay as plain lines. */
  strategyBoxName?: string | null;
  /** The picked strategy says WAIT and has nothing at all to draw (no levels, no zone, no line, no past signal): the chart says so with a short chip instead of staying silent (owner, 2026-11-19). */
  strategyNoSetup?: boolean;
}

const TFS: ChartTf[] = ['1m','5m','15m','30m','1h','2h','4h','1d','1w','1M'];
/** Behind "More" on a phone. */
const PHONE_EXTRA_TFS: ChartTf[] = ['30m', '2h', '1w', '1M'];
const TF_LONG_KEYS: Record<string, LabelKey> = { '30m': 'CHART_TF_30M_LONG', '2h': 'CHART_TF_2H_LONG', '1w': 'CHART_TF_1W_LONG', '1M': 'CHART_TF_1MO_LONG' };

/* THE OVERLAYS BELOW ARE REGISTERED ONCE PER PAGE LOAD, NOT ONCE PER CHART (row 159). klinecharts keeps one overlay class per name, so their draw
   callbacks outlive the chart that registered them: after the user leaves the chart and comes back, the new chart is drawn by callbacks written in
   the first chart's scope. THE RULE: a registered callback never reads a component ref, prop or state. It reads the `chart` klinecharts passes in,
   the overlay's own extendData (set where the overlay is created, e.g. the currency prefix), module-level values (overlayInk), or the per-chart
   maps below, keyed by that `chart`. Reading chartRef or coinRef here drew the labels against the first, destroyed chart and priced them in the
   first visit's coin ("$" on a HK coin, "HK$" on BTC). */
/** The S/R tag prices of each chart, so the label stack (srTagCenters) reads the chart it is drawing on. Holds the chart's own ref object. */
const srTagPricesByChart = new WeakMap<object, { current: number[] }>();
/** ROW 359: where the Draw Structure levels' words were last painted, per chart, so an S/R tag that would meet one is not painted (placedSrTags). */
const patternLevelBoxesByChart = new WeakMap<object, PaneBox[]>();
/** The widest level word as the painter measures it (textFigureBox), per chart, for the room the chart keeps right of the last candle. */
const patternLevelWordWByChart = new WeakMap<object, number>();
/** HTML drawn over the chart that a shape's name must not sit under (row 359): the price-alert chips at the top left, as pane-pixel boxes; none without chips. */
const chartHtmlBlocksByChart = new WeakMap<object, PaneBox[]>();
/** A horizontal line at `y` from x0 to x1, cut where it would run through a Draw Structure level word, so the word keeps its ground (row 359). */
function lineAroundLevelWords(chart: unknown, y: number, x0: number, x1: number): Array<[number, number]> {
  const words = (chart && typeof chart === 'object' ? patternLevelBoxesByChart.get(chart) : undefined) ?? [];
  const cuts = words.filter((b) => y >= b.y && y <= b.y + b.h).map((b) => [b.x, b.x + b.w] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let from = x0;
  for (const [a, b] of cuts) { if (a > from) out.push([from, Math.min(a, x1)]); from = Math.max(from, b); }
  if (from < x1) out.push([from, x1]);
  return out;
}
/** The levels' geometry right of the last candle: gap, dash (short below 600 px of pane), gap, word; and the least distance between two words. */
const PATTERN_LEVEL_GAP = 6, PATTERN_DASH = 46, PATTERN_DASH_NARROW = 12, PATTERN_WORD_ROW = 17;
const srTagsOf = (chart: unknown): number[] => (chart && typeof chart === 'object' ? srTagPricesByChart.get(chart)?.current : undefined) ?? [];
let emaSignalOverlayRegistered = false;
let emaRibbonLineRegistered = false;
let srLevelLineRegistered = false;
/* THE CHART'S FIXED PLACES (CC fault 1, PM 31 Dec): the strategy's live mark and the trade box's words never move; every other label (the line names,
   the strategy's level labels, the S/R tags) moves up, down or left of them, or is left out (its line stays). Set once, with the strategy overlays below,
   and read by the S/R tags, which are registered in their own block. `withBoxArea` adds the box itself (the level labels keep clear of it too). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fixedPlacesOf: ((chart: any, W: number, H: number, withBoxArea: boolean) => PaneBox[]) | null = null;
let gexLevelLineRegistered = false;
let liqClusterLineRegistered = false;
let strategyOverlayRegistered = false;
let reversalOverlayRegistered = false;
let structureOverlayRegistered = false;

/* Realized-liquidation clusters get pink, and the choice is by elimination
   rather than taste: red and green are S/R and long/short on this chart, violet
   and cyan are the GEX pair, gold/blue/orange are the EMA ribbon. A cluster line
   is neither directional nor a forward level, so it must not borrow any of
   those readings.
   The ratios live in lib/chartInk.ts beside the constants, and deliberately
   only there. This comment used to restate them as 4.56 and 2.82 - values I
   worked out by hand before sweeping them properly - while chartInk.ts said
   4.60 and 2.77 for the same two pairs. Two numbers for one measurement, six
   hundred lines apart in the same repo, is the shape #736 and #663 are both
   about; QA caught it reviewing #812. Restating them here again is how it
   comes back. */

/* A canvas strokeStyle cannot resolve a CSS custom property. Passing
   'var(--amber)' neither throws nor paints amber - the context keeps whatever
   colour was set last, so the line silently inherits the previous overlay's.
   This file already suspected that (see the EMA_PERIODS note) and nothing had
   confirmed it. Adding the liquidity cluster lines confirmed it by accident:
   EMA9 and EMA200 were painting GREEN, borrowed from the S/R support line, and
   turned PINK the moment a pink overlay drew before them. A colour that
   depends on what else is on the chart is not being read from this file at all.
   Resolved per paint rather than once at overlay creation - the ribbon is not
   recreated on a theme switch, only on a coin or timeframe change - and cached
   per token + theme + design so a repaint is not four getComputedStyle calls.

   ONE LIMIT, AND IT IS THE SAME FAILURE ONE LAYER UP. getComputedStyle on the
   root element sees stylesheet and :root declarations - it does NOT see a
   custom property set inline on some other element. Every token this chart
   draws with lives in a design block, so the read is correct here. Reused
   somewhere element-scoped it would return the ROOT value: a plausible wrong
   colour rather than nothing, which is precisely the class of bug this helper
   was written to fix. #798 is the worked example - a defect filed against
   --ec-muted on the strength of a root-scope read, when the property was set
   inline per row at app/econ-calendar/page.tsx:298 and the root read was
   answering a different question. */
const cssColorCache = new Map<string, string>();
/* S2 (#1413): the word on a strategy mark is white or black, whichever reads better on its fill (WCAG luminance). The theme greens are light in dark mode
   (#4ade80: white 1.74:1, black 12.05:1) and dark in light mode (#046B4E: white 6.53:1), so one fixed ink fails one of them. */
function inkOnFill(color: string): string {
  let r = 0, g = 0, b = 0;
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color.trim());
  if (hex) { const n = parseInt(hex[1], 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else if (rgb) { r = +rgb[1]; g = +rgb[2]; b = +rgb[3]; }
  else return '#ffffff';
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#ffffff' : '#000000';
}

function resolveCssColor(color: string): string {
  const m = /^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/.exec(color.trim());
  if (!m) return color;
  const root = document.documentElement;
  const key = `${m[1]}|${root.getAttribute('data-theme') ?? ''}|${root.getAttribute('data-design') ?? ''}`;
  const hit = cssColorCache.get(key);
  if (hit !== undefined) return hit;
  const value = getComputedStyle(root).getPropertyValue(m[1]).trim();
  const out = value || color;
  cssColorCache.set(key, out);
  return out;
}

/** ONE STYLE FOR A CHART TEXT THAT STANDS ON THE CHART'S OWN GROUND (PM 2026-12-24): opaque in the colour behind the chart (the .klc-wrap background, light and dark), radius 0, no border, vertical padding BOX_TEXT_PAD, horizontal BOX_TEXT_PAD_X, so the drawn box is
 *  exactly the glyph box lib/boxLabelPlacement.ts judges. Resolved per paint (theme and design follow). Spread it first: `styles: { ...groundTextStyle(), color, size: 10, weight: '700' }`. */
function groundTextStyle() {
  return { backgroundColor: resolveCssColor('var(--bg)'), borderSize: 0, borderRadius: 0, paddingTop: BOX_TEXT_PAD, paddingBottom: BOX_TEXT_PAD, paddingLeft: BOX_TEXT_PAD_X, paddingRight: BOX_TEXT_PAD_X };
}

/* ROW 229, THE CANDLE COUNTDOWN AND THE PRICE AXIS. klinecharts puts each of its widgets (the price axis included) in a div at z-index 1
   inside .klc-canvas, so the axis is painted over the countdown, and the price tag, the S/R tags and the crosshair label stay on top of it
   (they must: the box is wider than the axis). So an axis tick whose text touches the box keeps its place but has its TEXT blanked while
   they touch: then no axis figure lies under the box and none is cut at its edges, while the tick's grid line and its short mark on the axis
   stay (klinecharts draws both from the same ticks), so no line across the chart comes and goes with the price. The text is formatted by
   klinecharts BEFORE createTicks and drawn as given, so a blank stays blank (never "0" or "NaN"). COUNTDOWN_TICK_HALF is half the 10 px tick
   text, rounded up. The box keeps the place and the paint order it had. */
const COUNTDOWN_BELOW = 11;       // the box's top, under the price tag
const COUNTDOWN_FAB_ROOM = 90;    // the box stays out of the bottom 90 px: the AI button's corner
const COUNTDOWN_BOX_H = 22;       // the box's height before it is measured (12 px x 1.5 + 3 px padding + 1 px border)
const COUNTDOWN_TICK_HALF = 6;

/** The countdown's top, in the candle pane's pixels: the place it is drawn at (the JSX below uses the same sum). */
function countdownTop(priceY: number, paneH: number): number {
  return Math.min(priceY + COUNTDOWN_BELOW, paneH - COUNTDOWN_FAB_ROOM);
}

/** The ticks whose text touches the band, as one key (their values), so a rebuild is asked for only when that set changes. */
function touchingTickKey(ticks: ReadonlyArray<{ coord: number; value: unknown }>, band: { top: number; bottom: number } | null): string {
  if (!band) return '';
  return ticks.filter(t => t.coord + COUNTDOWN_TICK_HALF >= band.top && t.coord - COUNTDOWN_TICK_HALF <= band.bottom).map(t => String(t.value)).join('|');
}

/* Same fix, applied to the styles klinecharts paints itself rather than to our
   own overlays. `var(--accent-2)` reaches the canvas twice - the default
   overlay line (the palettes above) and the RSI indicator - and both were
   measured as unresolved for #806. Walking the palette rather than patching two
   literals, because the palettes are hand-edited nested objects and the next
   `var()` someone adds should not need to be found again.
   The token values themselves are fine, which is the part worth stating: 8.12,
   5.66, 9.43 and 6.12 against their grounds across the four contexts. They were
   never the problem - never resolving was. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveStyleVars<T>(styles: T): T {
  if (typeof styles === 'string') return (styles.startsWith('var(') ? resolveCssColor(styles) : styles) as T;
  if (Array.isArray(styles)) return styles.map(resolveStyleVars) as unknown as T;
  if (styles && typeof styles === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(styles)) out[k] = resolveStyleVars(v);
    return out as T;
  }
  return styles;
}

/* One EMA period's ribbon line - drawn as a single continuous polyline overlay,
   not a klinecharts built-in indicator. The indicator system folds every
   plotted value into the pane's Y-axis regardless of the overrideYAxis range
   override further down, confirmed by removing the old EMARibbon indicator
   live and watching the axis snap from ~11x too wide to the correct tight
   range - a klinecharts 10.0.0-beta3 limitation of the indicator pipeline,
   not something fixable via indicator config (series type and value-clamping
   were both tried and neither changed the rendered axis at all). Overlays are
   proven NOT to affect the Y-axis (verified by removing every overlay on the
   chart and seeing zero change), so redrawing the ribbon as an overlay keeps
   the real, correct EMA200 value on screen without it dragging the axis on
   fast timeframes for volatile coins (PEPE/BONK 15m, where EMA200's 200-bar
   lookback still reaches a real multi-day-old price level). */
/* Only the width lives here now. Every colour moved to lib/chartInk.ts, where
   it can be imported by a test - the reason is #808: nothing painted on this
   canvas is visible to the contrast sweep, so arithmetic over the constants is
   the only guard that can catch a regression. The old table here read
   `{ 20: '#8b8f94', 50: '#5e646b' }` and left 9 and 200 on `var(--amber)` /
   `var(--accent)`, which never resolved (#806). */
const EMA_PERIODS = [
  { period:   9, size: 1   },
  { period:  20, size: 1.5 },
  { period:  50, size: 1.5 },
  { period: 200, size: 2   },
] as const;

interface EmaPoint { timestamp: number; value: number; }

/** The plain mean of the last `period` closes at each bar from the period-th on (lib/strategyCore.ts smaArr), as a running sum. */
function computeSmaSeries(bars: Array<{ timestamp: number; close: number }>, period: number): EmaPoint[] {
  const out: EmaPoint[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ timestamp: bars[i].timestamp, value: sum / period });
  }
  return out;
}

function computeEmaSeries(bars: Array<{ timestamp: number; close: number }>, period: number): EmaPoint[] {
  const n = bars.length;
  if (n < period) return [];
  const k = 2 / (period + 1);
  let e = 0;
  for (let i = 0; i < period; i++) e += bars[i].close;
  e /= period;
  const out: EmaPoint[] = [{ timestamp: bars[period - 1].timestamp, value: e }];
  for (let i = period; i < n; i++) {
    e = bars[i].close * k + e * (1 - k);
    out.push({ timestamp: bars[i].timestamp, value: e });
  }
  return out;
}

// How many recent structure breaks to draw. Older ones are history, not
// something to act on, and drawing every break in the window would put the
// chart back where the Arena signal-overload pass found it.
const PA_MAX = 6;


// Deterministic label spacing for S/R / GEX price tags: derived once from the
// level prices themselves, not from live pixel positions. Pixel y only exists
// inside createPointFigures, which klinecharts calls on every repaint - every
// live price tick, crosshair move, or pan - so any "is this close to a
// sibling label" check done there via shared mutable state could answer
// differently between repaints, which is what made the labels visibly
// jitter. Computing it here, once per actual data change, and baking the
// result into each overlay's own extendData keeps every repaint painting the
// same offset until the underlying levels actually change.
/* A STRATEGY / BOX LABEL NEVER SITS ON AN S/R TAG (QA #1263 on prod at 390 px, PM 2026-11-20: "Stop $85,692" drew over "S $85,692" one pixel apart, "Target" over "R $89,121", "Entry" 8 px from "R $87,659"). The S/R tags are right-aligned on their line (centre about 9 px above it); a label whose centre is within SR_TAG_APART_PX of a tag's centre is moved by that distance, away from the tag (up when level), up to three times, inside the pane. The price is never dropped. */
const SR_TAG_APART_PX = 14;
/* THE S/R TAGS NEVER COVER EACH OTHER (PM's row, 2026-12-26, also on live). Their lift used to be worked out once, when the levels were set, in PRICE terms (2.5 % of the
   spread), so after a zoom or a scroll two levels close on screen but not in price drew their tags on top of each other. Now every paint lays out all tags from where the lines
   are drawn: from the bottom tag up, a tag sits 3 px above its line unless that would overlap the tag below it, then it sits just above that one. Every tag's figure runs the
   same layout from the same prices, so they agree, and the other labels keep clear of the tags at their real places (srTagCenters). */
const SR_TAG_H = 13;   // 9 px bold text plus 2 + 2 px padding
function srTagLayout(chart: KChart | null, prices: number[]): Map<number, number> {
  const out = new Map<number, number>();
  if (!chart || !prices.length) return out;
  const ys: Array<{ price: number; y: number }> = [];
  for (const price of prices) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const o = (chart as any).convertToPixel?.({ value: price }, { paneId: 'candle_pane' });
    const oy = Array.isArray(o) ? o[0]?.y : o?.y;
    if (typeof oy === 'number' && isFinite(oy)) ys.push({ price, y: oy });
  }
  ys.sort((a, b) => b.y - a.y || a.price - b.price);   // bottom of the screen first
  let topOfBelow = Infinity;
  for (const { price, y } of ys) {
    const base = Math.min(y - 3, topOfBelow - 1);   // the tag's bottom edge (text baseline 'bottom')
    out.set(price, base);
    topOfBelow = base - SR_TAG_H;
  }
  return out;
}
/** The centre y (px) of each visible S/R tag, at the place the layout above draws it. */
function srTagCenters(chart: KChart | null, prices: number[]): number[] {
  return [...srTagLayout(chart, prices).values()].map(base => base - SR_TAG_H / 2);
}
/** WHERE EACH S/R TAG IS DRAWN, after its step clear of the fixed places (the live mark, the box's words) and of the other tags: one pass for all tags,
 *  read by the tags themselves AND by every label that keeps clear of them (QA 31 Dec, VWAP reclaim 1280: the line name kept clear of where a tag would
 *  have stood and lay on the tag that had moved). Box per price; null = the tag is left out (only its line is drawn). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function placedSrTags(chart: any, paneW: number, paneH: number, px: string, measure: (text: string) => number): Map<number, PaneBox | null> {
  const out = new Map<number, PaneBox | null>();
  const widthOf = (p: number) => Math.max(measure(`R ${px}${fmtPx(p)}`), measure(`S ${px}${fmtPx(p)}`)) + 10;
  const natural = [...srTagLayout(chart, srTagsOf(chart)).entries()].map(([p, base]) => { const w = widthOf(p); return { p, box: { x: paneW - 6 - w, y: base - SR_TAG_H, w, h: SR_TAG_H } as PaneBox }; });   // bottom of the screen first
  /* ROW 359: a tag that would meet a Draw Structure level word is not painted; its line stays. */
  const levelWords: PaneBox[] = (chart && patternLevelBoxesByChart.get(chart)) || [];
  const onLevelWord = (b: PaneBox) => levelWords.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
  const fixed = fixedPlacesOf ? fixedPlacesOf(chart, paneW, paneH, false) : [];
  if (!fixed.length) { for (const n of natural) out.set(n.p, onLevelWord(n.box) ? null : n.box); return out; }
  const placed: PaneBox[] = [];
  natural.forEach(({ p, box }, i) => {
    const o = chart?.convertToPixel?.({ value: p }, { paneId: 'candle_pane' }) as { y?: number } | Array<{ y?: number }> | undefined;
    const oy = Array.isArray(o) ? o[0]?.y : o?.y;
    const lineY = typeof oy === 'number' ? oy : box.y + box.h;
    const at = stepClearOfFixed({ x: box.x, cy: box.y + box.h / 2, w: box.w, h: box.h, lineY: () => lineY, minX: 1 }, fixed, [...placed, ...natural.slice(i + 1).map(n => n.box)], paneW, paneH);
    const stepped = at ? { x: at.x, y: at.cy - box.h / 2, w: box.w, h: box.h } : null;
    const b = stepped && !onLevelWord(stepped) ? stepped : null;
    if (b) placed.push(b);
    out.set(p, b);
  });
  return out;
}
/** THE BOX'S TEXTS ARE PAINTED LAST (klinecharts: a higher zLevel paints on top, the default is 0). The structure overlay's own chips ("Channel top", "Channel bottom") and the rails' labels sit near the right end of the chart, where the box's labels are; on a phone they covered "E" and "S", the entry and the stop of the trade. The box texts have an opaque background of their own now, so on top they cover a chip instead of being covered. */
const BOX_Z_LEVEL = 50;
/** Half the height of a chart text drawn with groundTextStyle(): the glyph box (BOX_GLYPH_H 10) with no padding, so the centre lies 5 px from the baseline edge (it was written as 6 against a 5 px truth). */
const BOX_HALF_H = BOX_GLYPH_H / 2;
/** `y` is the label's baseline y; `dy` the offset from it to the label's centre (-BOX_HALF_H for a bottom baseline, +BOX_HALF_H for a top one, 0 for middle). */
function clearOfSrTags(y: number, dy: number, tagCentres: number[], lo: number, hi: number): number {
  const first = tagCentres.find(tc => Math.abs(y + dy - tc) < SR_TAG_APART_PX);
  if (first === undefined) return y;
  /* THE NEAREST SPOT CLEAR OF EVERY TAG, away from the one it hit first (QA #1263: three fixed 14 px hops walked a pinned Target label from one tag into the next, and it ended 4.5 px from "R $89,121"). Steps of 2 px, both directions, inside lo..hi; no free spot at all keeps y. */
  const free = (v: number) => !tagCentres.some(tc => Math.abs(v + dy - tc) < SR_TAG_APART_PX);
  const away = y + dy <= first ? -1 : 1;
  for (let d = 2; d <= hi - lo; d += 2) {
    for (const dir of [away, -away]) {
      const v = y + dir * d;
      if (v >= lo && v <= hi && free(v)) return v;
    }
  }
  return Math.min(hi, Math.max(lo, y));
}

function computeLabelOffsets(levels: Array<{ price: number }>): Map<number, number> {
  const offsets = new Map<number, number>();
  if (levels.length < 2) return offsets;
  const sorted = [...levels].sort((a, b) => b.price - a.price);
  const spread = sorted[0].price - sorted[sorted.length - 1].price;
  const CLOSE = Math.max(spread * 0.025, 1e-9);
  let stack = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i - 1].price - sorted[i].price < CLOSE) stack += 1;
    else stack = 0;
    offsets.set(sorted[i].price, stack * 13);
  }
  return offsets;
}

// VOL/RSI sub-pane heights were a fixed 60px/70px regardless of total chart
// height. Fine at the ~500px mobile default, but the chart is user-resizable
// up to 1000px (see CHART_H_MIN/CHART_H_MAX below) and the price pane soaked
// up every extra pixel while these two stayed pinned - on a tall chart they
// shrank to a barely-readable sliver relative to the candles. Scale them with
// the container instead, clamped so they don't get silly at either extreme.
function applyProportionalPaneHeights(chart: KChart, containerHeight: number) {
  if (!containerHeight) return;
  const volH = Math.round(Math.min(140, Math.max(30, containerHeight * 0.09)));
  const rsiH = Math.round(Math.min(170, Math.max(30, containerHeight * 0.11)));
  chart.setPaneOptions({ id: 'vol_pane', height: volH });
  chart.setPaneOptions({ id: 'rsi_pane', height: rsiH });
}


/* QA test seam for the indicator-sync failure notice (#1369). Same shape and
   same reasoning as AuthProvider's `qaForcedEntitlementsFailure` (#1184): the
   three paths that feed the "Couldn't draw" badge are klinecharts refusing a
   call - `overrideIndicator` throwing, `createIndicator` returning null,
   `createIndicator` throwing - and nothing a browser-side script can do
   reaches inside the library to make it refuse. So the app checks a global
   itself, at the exact call site, and the badge goes through the SAME
   `failed` list, `setChartSyncIssues` and JSX a real failure would; only the
   library call is skipped.

   `page.addInitScript()` sets it before any page script (or `page.evaluate`
   sets it later - it is read each time the sync effect runs, so a test can
   draw an indicator normally and then force the params-edit path).

   Values: 'override-throw' | 'create-null' | 'create-throw'. Anything else,
   including `true`, is ignored - each names one real failure path, and a bare
   boolean would silently pick one.

   FAIL-SAFE BY CONSTRUCTION: every value can only make the chart draw LESS
   than was asked and say so; none can make it draw, or claim to have drawn,
   something it did not. BUILD-TIME DEAD ON PROD: NEXT_PUBLIC_APP_ENV is inlined
   at build time, so in a `prod` build the flag below is the literal `false`
   and the branches that read it are eliminated - not a runtime check. */
const QA_FORCE_CHART_FAIL_ENABLED = process.env.NEXT_PUBLIC_APP_ENV !== 'prod';
type QaChartFailMode = 'override-throw' | 'create-null' | 'create-throw';
function qaForcedChartFailure(): QaChartFailMode | null {
  if (!QA_FORCE_CHART_FAIL_ENABLED) return null;
  if (typeof window === 'undefined') return null;
  const v = (window as unknown as { __LHQ_QA_FORCE_CHART_INDICATOR_FAIL__?: unknown }).__LHQ_QA_FORCE_CHART_INDICATOR_FAIL__;
  return v === 'override-throw' || v === 'create-null' || v === 'create-throw' ? v : null;
}

/** A mark another mark's word must not run into (ROW 337): its candle, the price it points at, and whether it is a past (smaller) mark. */
type MarkRival = { ts: number; value: number; past: boolean; /** Row 372: the forming mark on the live candle (the newest; it never moves). */ forming?: boolean };
/** True when this mark's label box (to the LEFT of its candle: w x 2h, see strategyMarker) and the rival's box overlap in x AND y on screen, with 2 px to spare. */
function markBoxesMeet(chart: unknown, c: { x: number; y: number }, past: boolean, r: MarkRival): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = (chart as any)?.convertToPixel?.({ timestamp: r.ts, value: r.value }, { paneId: 'candle_pane' });
  const q = (Array.isArray(o) ? o[0] : o) as { x?: number; y?: number } | undefined;
  if (!q || typeof q.x !== 'number' || typeof q.y !== 'number' || !isFinite(q.x) || !isFinite(q.y)) return false;
  const { w: w1, h: h1 } = markWordSize(past), { w: w2, h: h2 } = markWordSize(r.past), m = 2;
  return c.x - w1 - m < q.x && q.x - w2 - m < c.x && c.y - h1 - m < q.y + h2 && q.y - h2 - m < c.y + h1;
}

/** The size of a strategy mark's word label: width, half height and the tip before it (CC6: a past mark is smaller). */
function markWordSize(past: boolean): { w: number; h: number; tip: number } {
  return past ? { w: 40, h: 7, tip: 8 } : { w: 50, h: 9, tip: 10 };
}

/** What a strategy mark's extendData says about its drawing (row 337): past or forming, its word, and whether its word always shows or yields to newer marks. */
type StrategyMarkData = { past?: boolean; forming?: boolean; word?: string; always?: boolean; rivals?: MarkRival[] };
type StrategyMarkShape =
  | { kind: 'word'; w: number; h: number; tip: number; /** Row 383: how far the word is moved up (-) or down (+) to stay clear of a newer mark; 0 or absent = not moved. */ dy?: number; box: PaneBox }
  | { kind: 'arrow'; half: number; depth: number; gap: number; /** Row 372: how far the arrow is moved up (-) or down (+) to stay clear of a newer mark; 0 = not moved. */ dy: number; box: PaneBox };

/** ONE ANSWER FOR WHAT A STRATEGY MARK DRAWS AND WHERE (PM, 31 Dec, row 344). The strategyMarker figure draws from it, and the line names keep off the
 *  same box (strategyMarkBoxes, liveMarkBoxes), so the two can never disagree. The word, w x 2h left of the candle, when the mark has one and it fits by the
 *  row 337 rule (the newest always; another only where its box would not meet a newer mark's); else the plain arrow, depth x 2 half. `c` is the mark's
 *  point in pane pixels at this paint, so a zoom or a drag gives the new answer. */
function strategyMarkShape(chart: unknown, c: { x: number; y: number }, d: StrategyMarkData, memoIn?: Map<string, PaneBox | null>): StrategyMarkShape {
  const past = d.past === true;
  const { w, h, tip } = markWordSize(past);
  const half = past ? 5 : 7, gap = 8, depth = past ? 16 : 20;   // CC6: in step with the word marks
  const wordBox: PaneBox = { x: c.x - w, y: c.y - h, w, h: 2 * h };
  const arrowBox: PaneBox = { x: c.x - depth, y: c.y - half, w: depth, h: 2 * half };
  if (d.always === true || !d.rivals?.length) return d.word ? { kind: 'word', w, h, tip, box: wordBox } : { kind: 'arrow', half, depth, gap, dy: 0, box: arrowBox };
  /* ROW 372: the newer marks AS DRAWN. Only a mark within reach sideways (two word widths and the gap) can meet this one, so its pixel is read first and
     its drawn box worked out only then (strategyRivalBox). The live call and the forming mark never move and keep their word box (markBoxesMeet is
     their exact test); a past mark may have lost its word or moved, so its drawn box is used. */
  const memo = memoIn ?? markMemoOf(chart, newestOf(d.rivals));
  const drawn: PaneBox[] = [];
  let wordMeets = false;
  for (const r of d.rivals) {
    const p = rivalPixel(chart, r);
    if (p && p.x - c.x >= MARK_REACH_X && sortedByTs(d.rivals)) break;   // the rivals come in time order (the builders sort them): the rest are further right
    if (!p || Math.abs(p.x - c.x) >= MARK_REACH_X) continue;
    if (r.forming || !r.past) { if (markBoxesMeet(chart, c, past, r)) wordMeets = true; const s2 = markWordSize(r.past); drawn.push({ x: p.x - s2.w, y: p.y - s2.h, w: s2.w, h: 2 * s2.h }); continue; }
    const b = strategyRivalBox(chart, r, p, d.rivals, memo);
    if (b) { drawn.push(b); if (boxesMeet(wordBox, b)) wordMeets = true; }
  }
  if (d.word && !wordMeets) return { kind: 'word', w, h, tip, box: wordBox };
  /* ROW 383 (PM, 2 Jan 2027): THE WORD MOVES BEFORE IT IS DROPPED. A past word that meets a newer mark's drawn box moves up or down until it is just
     clear of it, by at most WORD_SHIFT_MAX_WORDS word heights and inside the pane, with the short line from its tip back to its own candle and price.
     Only beyond that it becomes the arrow. Dropping the word at once turned a Buy three candles before a Sell into a dim arrow on candles of its own
     colour, so the chart read Buy, Sell, Buy, Sell, Sell. The forming mark never moves. */
  if (d.word && d.forming !== true && drawn.length) {
    const paneH = paneHeightOf(chart);
    const dyW = markShiftClear(wordBox, drawn, c.y, paneH);
    const moved: PaneBox = { ...wordBox, y: wordBox.y + dyW };
    if (dyW !== 0 && Math.abs(dyW) <= WORD_SHIFT_MAX_WORDS * 2 * h && moved.y >= 1 && moved.y + moved.h <= paneH - 1 && !drawn.some(b => boxesMeet(moved, b))) {
      const top = Math.min(moved.y, c.y), bottom = Math.max(moved.y + moved.h, c.y);
      return { kind: 'word', w, h, tip, dy: dyW, box: { x: moved.x, y: top, w, h: bottom - top } };
    }
  }
  /* ROW 372: an arrow that still meets a newer mark's drawn box moves up or down until it is just clear of it (lib/markPlacement.ts); the forming mark
     is the newest of the others and never moves. */
  const dy = d.forming === true || !drawn.length ? 0 : markShiftClear(arrowBox, drawn, c.y, paneHeightOf(chart));
  /* the box is what is DRAWN: the moved arrow and its short line back to the candle's price, so the names and the older marks keep off both */
  const top = Math.min(arrowBox.y + dy, c.y), bottom = Math.max(arrowBox.y + dy + arrowBox.h, c.y);
  return { kind: 'arrow', half, depth, gap, dy, box: { x: arrowBox.x, y: top, w: depth, h: bottom - top } };
}

/** Row 383: a past mark's word moves at most this many word heights (2 x its half height) to stay clear of a newer mark; past that it becomes the arrow. */
const WORD_SHIFT_MAX_WORDS = 2;

/** Row 372: how far sideways (px) a newer mark can stand and still meet a mark: the two widest word boxes and the gap. */
const MARK_REACH_X = 50 + 50 + MARK_CLEAR_GAP;

/* ROW 372: ONE MEMO PER PAINT. A mark's drawn box depends on the marks to its right, so each figure working the chain out again would cost the square of
   the marks on screen at every paint. The boxes are kept per chart for as long as nothing that places them changes: the visible range, the pane's height,
   the pixels of one reference point (pan, zoom and the price scale) and the newest mark (new marks). Any change starts a fresh memo, and the marks'
   drawing effects drop them all whenever they draw the marks again. One slot per newest mark, so the forming mark (whose newest rival is the live call)
   and the others do not throw each other's memo away. */
const markMemos = new WeakMap<object, Map<string, { key: string; map: Map<string, PaneBox | null> }>>();
function markMemoOf(chart: unknown, newest: MarkRival | undefined): Map<string, PaneBox | null> {
  if (!chart || typeof chart !== 'object' || !newest) return new Map();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ch = chart as any;
  const vr = ch.getVisibleRange?.() as { from?: number; to?: number } | undefined;
  const r0 = rivalPixel(chart, { ts: newest.ts, value: 0 }), r1 = rivalPixel(chart, { ts: newest.ts, value: 1 });
  const key = [vr?.from, vr?.to, paneHeightOf(chart), r0?.x, r0?.y, r1?.y, newest.ts, newest.value].join('|');
  let slots = markMemos.get(ch);
  if (!slots) { slots = new Map(); markMemos.set(ch, slots); }
  const slot = `${newest.forming ? 'f' : ''}${newest.ts}`, hit = slots.get(slot);
  if (hit && hit.key === key) return hit.map;
  const map = new Map<string, PaneBox | null>();
  if (slots.size > 8) slots.clear();
  slots.set(slot, { key, map });
  return map;
}
/** True when the rivals are in time order, oldest first (the mark builders sort them); only then may a walk stop at the first one out of reach. */
const sortedCache = new WeakMap<readonly MarkRival[], boolean>();
function sortedByTs(rivals: readonly MarkRival[]): boolean {
  let v = sortedCache.get(rivals);
  if (v === undefined) { v = rivals.every((r, i) => i === 0 || rivals[i - 1].ts <= r.ts); sortedCache.set(rivals, v); }
  return v;
}
const newestOf = (rivals: readonly MarkRival[]): MarkRival | undefined => rivals.reduce<MarkRival | undefined>((a, r) => (!a || r.ts > a.ts ? r : a), undefined);

/** The height of the candle pane in pixels, or Infinity when the chart cannot say (then no edge is assumed). */
function paneHeightOf(chart: unknown): number {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = (chart as any)?.getSize?.('candle_pane') as { height?: number } | null | undefined;
  return typeof s?.height === 'number' && s.height > 0 ? s.height : Infinity;
}

/** A mark's point in pane pixels from its candle and price, or null where it is not drawn. */
function rivalPixel(chart: unknown, r: { ts: number; value: number }): { x: number; y: number } | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = (chart as any)?.convertToPixel?.({ timestamp: r.ts, value: r.value }, { paneId: 'candle_pane' });
  const q = (Array.isArray(o) ? o[0] : o) as { x?: number; y?: number } | undefined;
  return q && typeof q.x === 'number' && typeof q.y === 'number' && isFinite(q.x) && isFinite(q.y) && q.y >= 0 ? { x: q.x, y: q.y } : null;
}

/** Row 372: where a newer PAST strategy mark is drawn, worked out the way its own figure works it out: its rivals are the marks newer than it, and it
 *  always keeps its word when it is the newest and there is no live call. Kept in `memo` for the one paint of the asking mark. */
function strategyRivalBox(chart: unknown, r: MarkRival, p: { x: number; y: number }, all: readonly MarkRival[], memo: Map<string, PaneBox | null>): PaneBox | null {
  const key = `s${r.ts}`;
  if (memo.has(key)) return memo.get(key)!;
  const hasLive = all.some(o => !o.past && !o.forming);
  const always = !hasLive && r.ts === Math.max(...all.filter(o => o.past).map(o => o.ts));
  const out = strategyMarkShape(chart, p, { past: true, word: 'w', always, rivals: always ? [] : all.filter(o => o.ts > r.ts) }, memo).box;
  memo.set(key, out);
  return out;
}

/** Row 372: the EMA ribbon's mark box as drawn (50 x 18, left of its candle), moved up or down to stay clear of the newer ribbon marks' drawn boxes
 *  (`rivals`; the newest and the forming one never move). Only a mark within reach sideways is worked out. The drawing and the phone tap both read it. */
function ribbonMarkBox(chart: unknown, c: { x: number; y: number }, rivals: readonly MarkRival[] | undefined, memoIn?: Map<string, PaneBox | null>): { box: PaneBox; dy: number } {
  const box: PaneBox = { x: c.x - 50, y: c.y - 9, w: 50, h: 18 };
  if (!rivals?.length) return { box, dy: 0 };
  const memo = memoIn ?? markMemoOf(chart, newestOf(rivals));
  const drawn: PaneBox[] = [];
  for (const r of rivals) {
    const p = rivalPixel(chart, r);
    if (p && p.x - c.x >= 50 + MARK_CLEAR_GAP && sortedByTs(rivals)) break;   // in time order: the rest are further right
    if (!p || Math.abs(p.x - c.x) >= 50 + MARK_CLEAR_GAP) continue;
    const key = r.forming ? `rf${r.ts}` : `r${r.ts}`;
    let b = memo.get(key);
    if (b === undefined) { b = r.forming ? { x: p.x - 50, y: p.y - 9, w: 50, h: 18 } : ribbonMarkBox(chart, p, rivals.filter(o => o.ts > r.ts), memo).box; memo.set(key, b); }
    if (b) drawn.push(b);
  }
  const dy = drawn.length ? markShiftClear(box, drawn, c.y, paneHeightOf(chart)) : 0;
  return { box: { ...box, y: box.y + dy }, dy };
}

/** A strategy mark's point in pane pixels, or null where the figure draws nothing (the same test as the strategyMarker figure). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function strategyMarkPixel(chart: any, o: any): { x: number; y: number } | null {
  const r = chart?.convertToPixel?.(o?.points?.[0], { paneId: 'candle_pane' });
  const c = (Array.isArray(r) ? r[0] : r) as { x?: number; y?: number } | undefined;
  if (!c || typeof c.x !== 'number' || typeof c.y !== 'number' || !isFinite(c.x) || !isFinite(c.y) || c.y < 0) return null;
  return { x: c.x, y: c.y };
}

export default function KLineProChart({ hold = false, ribbonMarks = true, strictNoteWithStrategy = false, ribbonOnlyLengths = null, onShowEmaChange, onShowRsiChange, onOpenLayers, coin, tf, onTfChange, result, emaSignal: emaSignalIn, chartAlerts, onAlertMove, gexLevels, liqClusters, liqLevels, liqHistOnly, liqHistPartial, liqHistStatus, liqHistDays, liqHistReadAt, onStructure, onLiveBars, indicators, indicatorParams, showSR, onShowSRChange, showLiq, onShowLiqChange, showEma = true, showRsi = true, onUnlock, strategyOverlay, readDrawing, strategyBoxName, strategyNoSetup, layersLocked = false, rsiByStrategy = null }: Props) {
  /* WITH A STRATEGY PICKED, ONLY THAT STRATEGY'S OWN MARKS (owner 2026-12-26; PM 2026-12-28: the amber "Possible reversal down (RSI divergence)" circle
     stood beside the EMA stack's marks on XRP and SOL 4h). The ribbon's general marks are left out: its Buy and Sell marks, its forming mark, its
     "markers filtered" note, the RSI reversal circles (and their hover tip) and the padlocks where a locked ribbon signal would be. The plan state is
     kept. With "Let the read choose" or no strategy they show as before; a layer the visitor switches on by hand (S/R, structure, liquidity) is not
     touched. Until 2026-12-28 (S1, #1413) the padlocks and the reversal circles were kept. */
  const emaSignal = useMemo(() => (ribbonMarks || !emaSignalIn
    ? emaSignalIn
    : { ...emaSignalIn, signalLongs: [], signalShorts: [], formingFrom: undefined, markersFilteredBySelection: false, strictHidesMarks: strictNoteWithStrategy ? emaSignalIn.strictHidesMarks : false, reversalWarnings: [], lockedMarkers: [] }), [ribbonMarks, emaSignalIn, strictNoteWithStrategy]);
  const showEmaRef = useRef(showEma);
  showEmaRef.current = showEma;
  /* THE ADJUSTABLE LAYER SETTINGS (owner, 2026-11-17): the four EMA ribbon lengths and the RSI length + overbought / oversold lines. Chart only: the strategy signals keep the standard lengths. Clamped here as well as in the panel, so a stale saved value cannot break the chart. */
  const num = (v: unknown, d: number, lo: number, hi: number) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  const emaP = indicatorParams?.EMA_RIBBON;
  const emaLengths = [num(emaP?.e1, 9, 2, 400), num(emaP?.e2, 20, 2, 400), num(emaP?.e3, 50, 2, 400), num(emaP?.e4, 200, 2, 400)];
  const emaLengthsKey = emaLengths.join(',');
  const emaLengthsRef = useRef(emaLengths);
  emaLengthsRef.current = emaLengths;
  const ribbonOnlyRef = useRef(ribbonOnlyLengths);
  ribbonOnlyRef.current = ribbonOnlyLengths;
  const ribbonOnlyKey = ribbonOnlyLengths ? ribbonOnlyLengths.join(',') : '';
  const rsiP = indicatorParams?.RSI;
  const rsiLen = num(rsiP?.length, 14, 2, 100), rsiOb = num(rsiP?.overbought, 70, 50, 95), rsiOs = num(rsiP?.oversold, 30, 5, 50);
  const containerRef   = useRef<HTMLDivElement>(null);
  const wrapRef        = useRef<HTMLDivElement>(null);
  const tfGroupRef     = useRef<HTMLDivElement>(null);
  const canvasFadeRef  = useRef<HTMLDivElement>(null);
  const chartRef       = useRef<KChart | null>(null);
  const wsRef          = useRef<{ close: () => void } | null>(null);
  /* RESUME (owner, 2026-11-18: the chart was empty after the tab sat 1-2 h). The live subscription publishes a "kick" here: on resume
     it decides from its own socket state whether to reconnect at once (a reconnect backfills the gap). See lib/chartResume.ts. */
  const wsKickRef      = useRef<{ state: () => { open: boolean; lastMsgAt: number | null }; reconnect: (reason: string) => void } | null>(null);
  /* The last history that loaded, per coin and timeframe. A reload that fails (the network is still waking up after a sleep, an
     exchange refuses once) used to hand the chart an EMPTY list, which wiped candles that were on screen a moment before. With this
     a failed reload keeps them, the "couldn't load" banner and its retry still run, and the chart is never blank because of a retry. */
  const lastGoodRef    = useRef<{ key: string; bars: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }[]; src: 'binance' | 'binance-futures' | 'bybit' } | null>(null);
  const analysisIds    = useRef<string[]>([]);
  const gexLevelIds    = useRef<string[]>([]);
  const liqClusterIds  = useRef<string[]>([]);
  // One overlay id per EMA_PERIODS entry, in the same order - null until the
  // overlay has actually been created (first sync after data loads).
  const emaRibbonIds   = useRef<Array<string | null>>(EMA_PERIODS.map(() => null));
  // Full bar history for EMA recompute - klinecharts keeps its own candle list
  // internally, but doesn't expose a stable "give me everything you have"
  // read outside its own indicator/DataLoader lifecycle, so this mirrors it:
  // replaced whole on load, upserted (append or replace-last) on each live tick.
  const emaBarsRef     = useRef<Array<{ timestamp: number; close: number }>>([]);
  const alertOverlayMap  = useRef<Map<string, string>>(new Map()); // alert.id → overlay id
  const onAlertMoveRef = useRef(onAlertMove);
  const coinRef        = useRef<CoinId>(coin);
  const tfRef          = useRef<ChartTf>(tf);
  /* #1572: when the newest history load was started, and which load last called back. See lib/chartSync.ts. */
  const loadBumpedAtRef  = useRef(Date.now());
  const deliveredGenRef  = useRef(-1);
  const historyRetryRef  = useRef(0);
  /* ONE OLDER-PAGE REQUEST AT A TIME (scroll-back). Reset in the `finally` of that branch, so a
     failed or superseded page cannot wedge it closed. */
  const olderInFlightRef = useRef(false);
  /* When an older page was last refused, per coin and timeframe (lib/olderPage.ts): the chart asks again on every re-layout while the view is at its
     left edge, a live tick included, so a refusal that stays is asked again at most once per OLDER_REFUSED_WAIT_MS. */
  const olderRefusedRef = useRef<{ key: string; at: number } | null>(null);
  /** True while the restore effect swaps the drawings for another coin's: the removals and creations it makes are not edits and must not be saved (race hunt #1263 A). */
  const drawingsSwapRef = useRef(false);

  // Screenshot the live canvas → show it as a frozen image while new data loads → crossfade out
  const startFade = () => {
    const el = canvasFadeRef.current;
    if (!el) return;
    const canvas = containerRef.current?.querySelector('canvas');
    if (canvas) {
      try {
        el.style.backgroundImage = `url(${canvas.toDataURL()})`;
      } catch { /* cross-origin guard */ }
    }
    el.style.transition = 'none';
    el.style.opacity = '1';
  };
  const endFade = () => {
    const el = canvasFadeRef.current;
    if (!el) return;
    el.style.transition = 'opacity 0.35s ease';
    el.style.opacity = '0';
    setTimeout(() => { if (canvasFadeRef.current) canvasFadeRef.current.style.backgroundImage = 'none'; }, 400);
  };
  const [activeTool,   setActiveTool]  = useState<string | null>(null);
  const [drawMenuOpen, setDrawMenuOpen] = useState(false);
  /* #1309 item 3 (R-32): the Draw menu ignored Escape and clicks outside it, so once open it stayed open over
     the chart until a tool or the button itself was chosen. Escape returns focus to the button. */
  const drawWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drawMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDrawMenuOpen(false);
      drawWrapRef.current?.querySelector<HTMLElement>('.klc-draw-btn')?.focus();
    };
    const onDown = (e: PointerEvent) => { if (!drawWrapRef.current?.contains(e.target as Node)) setDrawMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [drawMenuOpen]);
  /* THE "?" LEGEND (#1113, PM 2026-11-19): one line per label the chart and the scanner bar print in shorthand (R/S, MAX PAIN, γ FLIP, REALIZED, T/E/S, ↑n, ↓n, the A-F grade).
     Same close rules as the Draw menu: Escape (focus back to the button) or a press outside. */
  const [legendOpen, setLegendOpen] = useState(false);
  /* THE PHONE TOOLBAR'S TWO LISTS (picture 11, owner-approved 2026-12-25). The arrow beside the six timeframes opens "More timeframes" (30m, 2h, 1w, 1M with their long names); the stacked
     sheets open "Show on the chart": a switch per layer (the same handlers, saved settings and plan locks as the Strategy panel's switches), Draw structure (the timeframes of lib/drawStructure.ts), and the chart labels
     as the last line. One list at a time, on the chart under the toolbar, never wider than the screen. Both close on a tap outside, Escape and the phone's Back; the timeframe list also on a
     pick; focus goes into the list and back to its button. */
  const [phoneMenu, setPhoneMenu] = useState<null | 'tf' | 'layers'>(null);
  const [phoneLegend, setPhoneLegend] = useState(false);
  const phoneMenuRef = useRef<HTMLDivElement>(null);
  const tfMoreBtnRef = useRef<HTMLButtonElement>(null);
  const layersBtnRef = useRef<HTMLButtonElement>(null);
  const phoneMenuNow = useRef(phoneMenu);
  phoneMenuNow.current = phoneMenu;
  const closePhoneMenu = useCallback((refocus = true) => {
    const was = phoneMenuNow.current;
    setPhoneMenu(null);
    setPhoneLegend(false);
    if (refocus && was) (was === 'tf' ? tfMoreBtnRef : layersBtnRef).current?.focus();
  }, []);
  useBackCloses(phoneMenu !== null, () => closePhoneMenu(true), 'chart-list');
  /* SHIFT+TAB FROM THE FIRST ROW GOES BACK TO THE LIST'S BUTTON (QA's keyboard check, 2026-12-25). The list is drawn at the end of the toolbar, so the browser's own order went to the toolbar's last button instead. The list
     stays open, and Tab moves on in the page's order: no focus trap. */
  const onPhoneMenuKey = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !e.shiftKey) return;
    const first = phoneMenuRef.current?.querySelector<HTMLElement>('button:not([disabled])');
    if (!first || document.activeElement !== first) return;
    const opener = (phoneMenuNow.current === 'tf' ? tfMoreBtnRef : layersBtnRef).current;
    if (!opener) return;
    e.preventDefault();
    opener.focus();
  }, []);
  /* THE TIMEFRAME LIST SITS UNDER ITS ARROW (picture 11): 150 px wide, centred on the arrow and kept inside the toolbar; the Layers list is right-aligned (CSS). Measured before paint. */
  useLayoutEffect(() => {
    const m = phoneMenuRef.current;
    if (phoneMenu !== 'tf' || !m) return;
    const place = () => {
      const btn = tfMoreBtnRef.current; const bar = m.parentElement;
      if (!btn || !bar) return;
      const w = m.offsetWidth;
      const b = btn.getBoundingClientRect(); const t = bar.getBoundingClientRect();
      const centre = b.left + b.width / 2 - t.left - bar.clientLeft;
      m.style.left = `${Math.round(Math.max(4, Math.min(bar.clientWidth - 4 - w, centre - w / 2)))}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [phoneMenu]);
  useEffect(() => {
    if (!phoneMenu) return;
    phoneMenuRef.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closePhoneMenu(true); } };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (phoneMenuRef.current?.contains(t) || tfMoreBtnRef.current?.contains(t) || layersBtnRef.current?.contains(t)) return;
      closePhoneMenu(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true); };
  }, [phoneMenu, closePhoneMenu]);
  /* The Hyperliquid bands' "not available right now" line is drawn in the chart's top-left stack of notes (it used to sit at the bottom left, over the time labels). */
  const [hlUnavailable, setHlUnavailable] = useState(false);
  const legendWrapRef = useRef<HTMLDivElement>(null);
  const legendPanelId = useId();
  useEffect(() => {
    if (!legendOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setLegendOpen(false);
      legendWrapRef.current?.querySelector<HTMLElement>('button')?.focus();
    };
    const onDown = (e: PointerEvent) => { if (!legendWrapRef.current?.contains(e.target as Node)) setLegendOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [legendOpen]);
  /* THE PANEL ALWAYS FITS THE VIEWPORT (QA review of #2587): it opens leftward from the "?", so when the toolbar wraps and the "?" starts a row (421-1199 px) its left edge
     fell off the screen. Measured before paint and shifted back inside with an 8 px margin; the width cap already makes it narrower than the viewport, so a shift is always enough. */
  const legendPanelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = legendPanelRef.current;
    if (!legendOpen || !el) return;
    const fit = () => {
      el.style.transform = '';
      const r = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const dx = r.left < 8 ? 8 - r.left : r.right > vw - 8 ? vw - 8 - r.right : 0;
      if (dx) el.style.transform = `translateX(${Math.round(dx)}px)`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [legendOpen]);
  const [wsStatus,     setWsStatus]    = useState<'connecting' | 'live' | 'error'>('connecting');
  /* Set only when getBars EXHAUSTS its retries with nothing usable - not for
     an upstream that answered OK with a genuinely empty coin. #1073's real
     defect: the old 5s Binance-style poll was accidentally self-healing (a
     failed poll was invisible, the next one 5s later just worked); the new
     one-shot Bybit fetch replaced it with no retry, so a single upstream 502
     (Render->Bybit is flaky in both directions - QA measured it on PRODUCTION
     too, roughly half of one capture) left the chart blank for the rest of
     the session with nothing telling the user why. BONK/PEPE hit this hardest
     - no Binance fallback (lib/coins.ts), so a failed Bybit fetch has nowhere
     else to go. */
  const [historyFailed, setHistoryFailed] = useState(false);
  /* The timeframe whose history is loading after a switch, or null (#1572). Drives the "Loading 5M..." label. Set by the [coin, tf] effect,
     cleared by the load that answers for the CURRENT generation (landed or failed): a load superseded by a newer switch never clears it, so
     it is tied to the same load token as the data and cannot outlive the load. A 90 s cap is the last resort. */
  const [loadingTf, setLoadingTf] = useState<string | null>(null);
  /* Bumped each time a history load delivers its bars. The strategy marker is placed on a bar found in the chart's own data, so it must be tried again when the data arrives: the signal can land first after a coin or timeframe switch (or at first load), and the arrow was then skipped for good. */
  const [barsTick, setBarsTick] = useState(0);
  /* #1077: true only in the rare double-fallback case - this chart already
     tries Bybit, then Binance spot, then Binance futures itself before ever
     reaching /api/market/klines?source=binance-futures, and that route now
     has its OWN Bybit fallback (#1240) for when Binance refuses it too. So
     this only lights up when Bybit AND Binance-spot both failed for this
     chart AND the server's own Binance-futures attempt also failed - at
     that point the candles are genuinely Bybit's, routed through the
     Binance-shaped response, and the chart must say so rather than let a
     Binance label sit under Bybit-sourced data. */
  const [historyViaServerBybitFallback, setHistoryViaServerBybitFallback] = useState(false);
  const [fullscreen,   setFullscreen]  = useState(false);
  const [chartReady,   setChartReady]  = useState(false);
  /* ROW 232: THE FIRST LOAD SAYS IT IS LOADING TOO. "Loading {tf}..." was set only on a coin or timeframe switch, so a first open whose history was still
     in its retries (or waiting out Bybit's short pause on the server) showed an empty chart with no sign at all. Cleared where every load ends (getBars),
     and after 90 s at the latest, like the switch's own. */
  useEffect(() => {
    /* Never beside the failure line: a load that has already failed says so, and loading is not claimed over it. */
    if (!chartReady || historyFailedRef.current || (chartRef.current?.getDataList().length ?? 0) > 0) return;
    setLoadingTf(prev => prev ?? tf);
    const cap = setTimeout(() => setLoadingTf(null), 90_000);
    return () => clearTimeout(cap);
  }, [chartReady]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Which ink the overlays are drawn with. Only the price-alert line needs it
     as state - its colour is fixed when the overlay is created, so the effect
     that creates them has to re-run when the theme flips (#752). */
  const [themeInk,     setThemeInk]    = useState<'dark' | 'light'>('dark');
  const [countdown,    setCountdown]   = useState('-');
  const [priceLabelY,  setPriceLabelY] = useState<number | null>(null);
  const countdownBoxRef  = useRef<HTMLDivElement>(null);
  /* Row 229: the band the countdown box covers; the ticks the axis built last, before any text was blanked; and whose text is blank now. */
  const countdownBandRef = useRef<{ top: number; bottom: number } | null>(null);
  const axisTicksRef     = useRef<ReadonlyArray<{ coord: number; value: unknown }> | null>(null);
  const leftOutKeyRef    = useRef<string | null>(null);
  const lastCloseRef   = useRef<number>(0);
  /* Newest bar timestamp the live stream has delivered. The backfill on
     reconnect (#313) fetches everything after it - without this there is no way
     to know how much of the series the outage cost. */
  const lastBarTsRef   = useRef<number>(0);
  /* Which feed produced the chart's history. The gap backfill reads it so a
     recovery never mixes feeds - see the note at the getBars fallback (#359). */
  const histSourceRef  = useRef<'binance' | 'binance-futures' | 'bybit'>('bybit');
  /* ROW 366: the live candle is coming from a fallback (Bybit linear for a Binance futures chart, or our server). While it is, every closed candle it
     drew is replaced by the candle the marks' own read gives for that time (emaSignal.closedTail), so no closed candle stays from another venue. */
  const liveFallbackRef = useRef(false);
  /* ROW 377: the fallback feed's history re-read after a pause, ONCE per coin, timeframe and candle for the series, not per feed: its reload ends in a new
     subscription and a new feed, so a key held inside the feed would start empty and reload again every time. */
  const feedGapReadRef = useRef<string | null>(null);
  /* The subscribeBar callback of the series on screen: re-applying its newest bar repaints the chart and its indicators after closed bars were replaced. */
  const liveCbRef = useRef<((bar: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }) => void) | null>(null);
  /* A candle more than 5 % off the one on screen is left alone: a wrong unit must never be written over a right one. The marks' candles are in the
     Arena's unit, which is the chart's. */
  const closedTail = emaSignalIn?.closedTail;
  useEffect(() => {
    if (!liveFallbackRef.current || !closedTail?.length) return;
    const list = chartRef.current?.getDataList();
    if (!list || list.length < 2) return;
    let changed = false;
    for (const t of closedTail) {
      let i = list.length - 2;
      while (i >= 0 && list[i].timestamp > t.time) i--;
      if (i < 0 || list[i].timestamp !== t.time) continue;
      const b = list[i];
      if (!(b.close > 0) || Math.abs(t.close / b.close - 1) > 0.05) continue;
      if (b.open === t.open && b.high === t.high && b.low === t.low && b.close === t.close) continue;
      b.open = t.open; b.high = t.high; b.low = t.low; b.close = t.close; b.volume = t.volume;
      const e = emaBarsRef.current.find(x => x.timestamp === t.time);
      if (e) e.close = t.close;
      changed = true;
    }
    const last = list[list.length - 1];
    if (changed && last) liveCbRef.current?.({ timestamp: last.timestamp, open: last.open, high: last.high, low: last.low, close: last.close, volume: last.volume ?? 0 });   // re-applying the newest bar repaints the candles and recalculates the indicators
  }, [closedTail]);
  const [srLevels, setSrLevels]   = useState<SRLevel[]>([]);
  /* The prices the chart currently draws S/R tags for (none when the S/R layer is off): the strategy and box labels read it to stay clear of the tags. */
  const srTagPricesRef = useRef<number[]>([]);
  srTagPricesRef.current = showSR ? srLevels.map(l => l.price) : [];
  const srSetRef                  = useRef(setSrLevels);
  // Market-structure breaks (lib/priceAction.ts) - a second, price-only read
  // that runs alongside the EMA ribbon markers without touching them. Off by
  // default: the Arena signal-overload pass deliberately reduced what shows on
  // this chart, so a new marker family opts in rather than arriving unasked.
  const [showPA, setShowPA]       = useState(false);
  /* Realized liquidation clusters. ON by default, unlike showPA above: the
     owner asked for these to be displayed on the chart (#766) and a feature
     that has to be discovered through a toolbar button is not displayed. The
     toggle exists because eight extra horizontal lines is real ink on a chart
     that had a deliberate signal-reduction pass - a user who wants the candles
     alone gets one click, not a setting. */
  const [paSignals, setPaSignals] = useState<PASignal[]>([]);
  const paSetRef                  = useRef(setPaSignals);
  const [sqHover, setSqHover]     = useState(false);
  const [rwTooltip, setRwTooltip] = useState<{ x: number; y: number; dir: 'bullish' | 'bearish' } | null>(null);
  /* ROW 227: THE REVERSAL-WARNING BOX STAYS INSIDE THE WINDOW. It is centred on the pointer, so at 390 px it stood up to 110 px off the screen in 7
     of 9 pointer positions. Measured before the paint, it is moved just enough to keep an 8 px margin on both sides, in any language; where it
     already fits (any wide screen, the middle of a phone) the shift is 0 and it sits where it did. */
  const rwBoxRef = useRef<HTMLDivElement | null>(null);
  const [rwShift, setRwShift] = useState(0);
  useLayoutEffect(() => {
    const el = rwBoxRef.current;
    if (!rwTooltip || !el) { setRwShift(0); return; }
    const M = 8, w = el.offsetWidth, vw = document.documentElement.clientWidth;
    const left = rwTooltip.x - w / 2, right = rwTooltip.x + w / 2;
    setRwShift(w + 2 * M >= vw ? M - left : left < M ? M - left : right > vw - M ? vw - M - right : 0);
  }, [rwTooltip]);
  /* ROW 342 (PM, 31 Dec): A TAP OPENS THE REVERSAL WARNING'S TEXT. It opened on mouse movement only, and on a tap the chart library cancels the mouse
     events a phone sends after a touch (its tap handler calls preventDefault on touchend), so on a phone it never opened. Pointer events still arrive:
     a touch that lifts without moving, within 22 px of a marker (a finger is wider than the cursor's 14 px), opens the same text. A tap elsewhere, a
     drag, a second finger, or a change of coin or timeframe closes it. The mouse works as before; the mouse events a browser may still send just after
     a touch are ignored, so they cannot close what the tap opened. */
  const RW_MOUSE_REACH = 14, RW_TOUCH_REACH = 22, RW_AFTER_TOUCH_MS = 800, RW_TAP_SLOP = 10;
  const rwWrapRef = useRef<HTMLDivElement | null>(null);
  const rwTouch = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const rwTouchAt = useRef(0);
  /* ROW 343 (PM, 31 Dec): A TAP ON A BUY OR SELL MARKER SHOWS ITS FIRED PRICE, the tag the mouse shows on hover (the emaSignal overlay's onMouseEnter),
     same look, nothing new drawn. A tap reaches a marker within 10 px of its arrow box, the same reach beyond the drawn shape as a reversal marker's
     22 px from its centre (its ring is 12 px). When both are within reach the nearer one opens, and only one. The tapped marker is kept by its candle
     and direction, because the markers are drawn again on every new bar and a new drawing must keep the price showing. A tap elsewhere, a drag, a
     second finger, or a change of coin or timeframe hides it. */
  const RW_RING = 12, MARK_TOUCH_SLACK = RW_TOUCH_REACH - RW_RING;
  const [tapMark, setTapMark] = useState<{ ts: number; dir: 'long' | 'short' } | null>(null);
  const tapMarkRef = useRef(tapMark);
  tapMarkRef.current = tapMark;   // read by the marker drawing below, which must not draw again only because a tap changed
  const tapMarkShown = useRef<{ ts: number; dir: 'long' | 'short' } | null>(null);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const is = (o: any, k: { ts: number; dir: string } | null) => !!k && o?.points?.[0]?.timestamp === k.ts && o?.extendData?.dir === k.dir;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const o of ((chart as any).getOverlays?.({ name: 'emaSignal' }) ?? []) as any[]) {
      const on = is(o, tapMark), was = is(o, tapMarkShown.current);
      if (on !== was) chart.overrideOverlay({ id: o.id, extendData: { ...o.extendData, hovered: on } });
    }
    tapMarkShown.current = tapMark;
  }, [tapMark]);
  const closeTapped = () => { setRwTooltip(null); setTapMark(null); };
  useEffect(() => { rwTouch.current = null; setRwTooltip(null); setTapMark(null); }, [coin, tf]);
  useEffect(() => {
    if (!rwTooltip && !tapMark) return;
    const away = (ev: PointerEvent) => { if (!rwWrapRef.current?.contains(ev.target as Node)) { setRwTooltip(null); setTapMark(null); } };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [rwTooltip, tapMark]);
  /** the Buy or Sell marker nearest this point of the window, by the distance from the point to its arrow box, if that is at most `slack` px */
  const markerAt = (clientX: number, clientY: number, slack: number): { ts: number; dir: 'long' | 'short'; d: number } | null => {
    const chart = chartRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!chart || !rect) return null;
    const mx = clientX - rect.left, my = clientY - rect.top;
    let best: { ts: number; dir: 'long' | 'short'; d: number } | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const o of ((chart as any).getOverlays?.({ name: 'emaSignal' }) ?? []) as any[]) {
      const ed = o?.extendData as { dir?: string; price?: number } | undefined, p = o?.points?.[0];
      if (!ed || (ed.dir !== 'long' && ed.dir !== 'short') || ed.price == null || !isFinite(ed.price) || !p) continue;   // a padlock has no price
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = (chart as any).convertToPixel?.({ timestamp: p.timestamp, value: p.value }, { paneId: 'candle_pane' }) as { x: number; y: number } | null;
      if (!c || !isFinite(c.x) || !isFinite(c.y) || c.x < 0 || c.y < 0) continue;   // the same test as the drawing: not drawn, not tappable
      /* the arrow box as drawn (emaSignal createPointFigures): x - 50 to x - 10, y - 9 to y + 9, moved clear of a newer mark as drawn (row 372) */
      const by = c.y + ribbonMarkBox(chart, c, (o?.extendData as { rivals?: MarkRival[] } | undefined)?.rivals).dy;
      const dx = Math.max(c.x - 50 - mx, 0, mx - (c.x - 10)), dy = Math.max(by - 9 - my, 0, my - (by + 9));
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= slack && (!best || d < best.d)) best = { ts: p.timestamp, dir: ed.dir, d };
    }
    return best;
  };
  /** the reversal marker nearest this point of the window, with its distance from the marker's centre, if that is at most `reach` px */
  const reversalAt = (clientX: number, clientY: number, reach: number): { dir: 'bullish' | 'bearish'; d: number } | null => {
    const chart = chartRef.current;
    const warnings = emaSignal?.reversalWarnings;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!chart || !warnings?.length || !rect) return null;
    const mx = clientX - rect.left, my = clientY - rect.top;
    let best: { dir: 'bullish' | 'bearish'; d: number } | null = null;
    for (const w of warnings) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const coord = (chart as any).convertToPixel?.(
        { timestamp: w.timestamp, value: w.anchorPrice },
        { paneId: 'candle_pane' },
      ) as { x: number; y: number } | null;
      if (!coord || !isFinite(coord.x) || !isFinite(coord.y)) continue;
      const cy = w.dir === 'bearish' ? coord.y - 24 : coord.y + 24;
      const d = Math.sqrt((mx - coord.x) ** 2 + (my - cy) ** 2);
      if (d <= reach && (!best || d < best.d)) best = { dir: w.dir, d };
    }
    return best;
  };

  // User-adjustable chart height (drag handle below the canvas), persisted.
  // null = follow the responsive CSS default (taller-than-wide on mobile);
  // a number = explicit px override the user dragged to. The existing
  // ResizeObserver on containerRef re-fits klinecharts when this changes.
  /* The limits are in lib/chartHeightLimits.ts: one function for the drag, the keys, the saved height and aria-valuemax. */
  const [chartHeight, setChartHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);
  /* The last pointer position of a drag, and the page's auto-scroll while the pointer is at the bottom edge (a chart taller than the screen needs the page to follow the pointer). */
  const dragPointerRef = useRef<number>(0);
  const dragScrollRaf = useRef<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('lhq_chart_height');
      if (saved) {
        const n = parseInt(saved, 10);
        // Clamp to the CURRENT viewport, not just the absolute min/max - a height
        // dragged tall on a desktop window shouldn't carry over verbatim to a
        // phone (it was swallowing the whole mobile screen: 872px saved on a
        // 812px-tall viewport).
        /* The SAME limit as the drag bar and the keys (lib/chartHeightLimits.ts), on a phone too, so a height set with the bar comes back after a reload. */
        const viewportCap = chartHeightMax(window.innerWidth, window.innerHeight);
        const clamped = Math.min(n, viewportCap);
        if (Number.isFinite(n) && n >= CHART_H_MIN && n <= CHART_H_MAX && clamped >= CHART_H_MIN) setChartHeight(clamped);
      }
    } catch { /* ignore */ }
  }, []);

  const onResizeStart = (clientY: number) => {
    const h = containerRef.current?.getBoundingClientRect().height ?? 380;
    /* startY is a PAGE position (the window's scroll counted), so the page scrolling during a drag lengthens the chart the same amount. */
    dragRef.current = { startY: clientY + window.scrollY, startH: h };
    dragPointerRef.current = clientY;
  };
  /* The tallest the chart may be NOW (lib/chartHeightLimits.ts): the window's height on a desktop or tablet, 80% of it on a phone. */
  const chartMaxNow = () => (typeof window === 'undefined' ? CHART_H_SERVER_MAX : chartHeightMax(window.innerWidth, window.innerHeight));
  /* THE DRAG BAR'S aria-valuemax IS THE REAL MAXIMUM, not the server's default (QA 2026-12-21: it said 740 on a 900 px window whose tallest chart is 640): it is read from the window once the page is in the browser and again whenever the window is resized. */
  /* STARTS AT THE SERVER'S NUMBER, NOT AT THE BROWSER'S (QA 2026-12-21: the attribute still read 740 on a 900 px window): the page is rendered on the server with a 1000 px window, so a first client render that read the real window (640) disagreed with the server HTML, React reported a hydration mismatch and then never patched the attribute, because its own props had not changed. Same first value on both sides, then the effect below moves it. */
  const [chartMaxAria, setChartMaxAria] = useState(CHART_H_SERVER_MAX);
  /* THE HEIGHT THE DRAG BAR REPORTS BEFORE ANYONE HAS DRAGGED IT (QA accessibility audit 2026-12-22, #1185: axe aria-required-attr, a separator that takes focus needs aria-valuenow): the chart's own measured height. Starts at the 380 px the keyboard step assumes, so the server HTML and the first client render agree, then follows the element. */
  const [chartHNow, setChartHNow] = useState(380);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const read = () => { const h = Math.round(el.getBoundingClientRect().height); if (h > 0) setChartHNow(h); };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreen]);
  useEffect(() => {
    const read = () => setChartMaxAria(prev => { const n = chartMaxNow(); return prev === n ? prev : n; });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onResizeMove = useCallback((clientY: number) => {
    const d = dragRef.current;
    if (!d) return;
    dragPointerRef.current = clientY;
    const next = Math.max(CHART_H_MIN, Math.min(chartMaxNow(), Math.round(d.startH + (clientY + window.scrollY - d.startY))));
    setChartHeight(next);
    /* A chart taller than the screen: while the pointer is at the bottom edge the page scrolls and the chart follows. It starts only when the pointer is LOWER than where the drag began (a drag upwards to shorten the chart must not scroll the page), and it stops the moment the chart is at its limit or the page cannot scroll further. */
    if (clientY > window.innerHeight - 40 && clientY + window.scrollY > d.startY && next < chartMaxNow() && dragScrollRaf.current == null) {
      const step = () => {
        const dd = dragRef.current;
        const atLimit = (containerRef.current?.getBoundingClientRect().height ?? 0) >= chartMaxNow() - 0.5;
        if (!dd || atLimit || dragPointerRef.current <= window.innerHeight - 40 || dragPointerRef.current + window.scrollY <= dd.startY) { dragScrollRaf.current = null; return; }
        const before = window.scrollY;
        window.scrollBy(0, 16);
        if (window.scrollY === before) { dragScrollRaf.current = null; return; }
        setChartHeight(Math.max(CHART_H_MIN, Math.min(chartMaxNow(), Math.round(dd.startH + (dragPointerRef.current + window.scrollY - dd.startY)))));
        dragScrollRaf.current = requestAnimationFrame(step);
      };
      dragScrollRaf.current = requestAnimationFrame(step);
    }
  }, []);
  /* KEYBOARD AND RESET for the drag bar: Up shortens and Down lengthens by 24 px (96 with Shift), Home goes to the shortest, End to the tallest; a double click puts the height back to the default. Remembered like a drag. */
  const resizeByKey = (key: string, shift: boolean): boolean => {
    const cur = chartHeight ?? Math.round(containerRef.current?.getBoundingClientRect().height ?? 380);
    const step = shift ? 96 : 24;
    const next = key === 'ArrowUp' ? cur - step : key === 'ArrowDown' ? cur + step : key === 'Home' ? CHART_H_MIN : key === 'End' ? chartMaxNow() : null;
    if (next === null) return false;
    const h = Math.max(CHART_H_MIN, Math.min(chartMaxNow(), next));
    setChartHeight(h);
    try { localStorage.setItem('lhq_chart_height', String(h)); } catch { /* ignore */ }
    return true;
  };
  const resetChartHeight = () => { setChartHeight(null); try { localStorage.removeItem('lhq_chart_height'); } catch { /* ignore */ } };
  const onResizeEnd = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (dragScrollRaf.current != null) { cancelAnimationFrame(dragScrollRaf.current); dragScrollRaf.current = null; }
    setChartHeight(h => {
      if (h != null) { try { localStorage.setItem('lhq_chart_height', String(h)); } catch { /* ignore */ } }
      return h;
    });
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => { if (dragRef.current) { e.preventDefault(); onResizeMove(e.clientY); } };
    const up   = () => onResizeEnd();
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      /* The page left in the middle of a drag: no drag stays set and no loop goes on scrolling the next page. */
      dragRef.current = null;
      if (dragScrollRaf.current != null) { cancelAnimationFrame(dragScrollRaf.current); dragScrollRaf.current = null; }
    };
  }, [onResizeMove, onResizeEnd]);
  const { store } = useMarket();
  const { t: tl, locale: siteLocale } = useLabels();
  const { entitlementStatus, entitlementsLoading } = useAuth();
  const coinData = store.coins[coin];
  const srOverlayIds              = useRef<string[]>([]);
  const strategyOverlayIds        = useRef<string[]>([]);
  const paOverlayIds              = useRef<string[]>([]);
  const userDrawOverlayIds        = useRef<string[]>([]);
  // Track the last loaded coin/tf so we only re-fetch what actually changed,
  // and a monotonic load token so stale in-flight fetches are dropped on arrival.
  const prevCoinRef    = useRef<CoinId>(coin);
  const prevTfRef      = useRef<ChartTf>(tf);
  const loadGenRef     = useRef(0);
  /* A LONE LIVE CANDLE ON A FAILED FIRST LOAD (PM, 2026-11-20, QA's failing-text-2731 C2): the websocket handlers below called `callback(bar)` on every frame with no regard for the history, so when every kline request failed the chart still drew the one live bar next to the "Couldn't load price history" line. A live frame is now used only once the history of THIS load generation has been delivered (deliveredGenRef === loadGenRef; before that the frame is dropped, the next one a second later is used), and never over an empty chart whose history failed (historyFailedRef, kept in step with the failure state by markHistoryFailed). A refresh that fails but keeps the last good candles is unchanged (the chart still has bars); a legitimately empty history (nothing failed) still lets the first live frame start the chart. */
  const historyFailedRef = useRef(false);
  /* Z4: the chart library failed to load (lib/lazyPart.ts). The same message as a failed history read, and the creating effect runs again on libAttempt. */
  const [libFailed, setLibFailed] = useState(false);
  const [libAttempt, setLibAttempt] = useState(0);
  const libFailuresRef = useRef(0);
  const markHistoryFailed = (v: boolean) => { historyFailedRef.current = v; setHistoryFailed(v); };
  /* The "couldn't load" line below is on screen: tell us (lib/shownErrors.ts). */
  useEffect(() => { if (historyFailed || libFailed) reportShownError('chart', 'CHART_HISTORY_FAILED', { coin: coin.toLowerCase() }); }, [historyFailed, libFailed, coin]);
  const liveFrameAllowed = (): boolean =>
    deliveredGenRef.current === loadGenRef.current
    && !(historyFailedRef.current && (chartRef.current?.getDataList().length ?? 0) === 0);

  // ── Candle-close countdown ───────────────────────────────────────────
  useEffect(() => {
    /* NO ROW FOR '1w' OR '1M', DELIBERATELY (#1263). The countdown below is `periodMs - (now % periodMs)`,
       which assumes the interval divides the epoch. A week does not: `Date.now() % 604800000` counts from
       the epoch's Thursday, not the venue's Monday weekly open, so a weekly countdown would be confidently
       several days wrong. A month has no fixed length at all. `if (!periodMs) return` below leaves the
       countdown absent on both, which is the same reason `intervalToMs` in lib/candles.ts returns null for
       W and M rather than computing a boundary it cannot know. */
    const MS: Record<string, number> = {
      '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000,
      '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000,
    };
    const periodMs = MS[tf];
    if (!periodMs) { setCountdown(''); return; }   // T12: 1w/1M have no countdown; the previous timeframe's must not stay
    const tick = () => {
      const remain = periodMs - (Date.now() % periodMs);
      const h = Math.floor(remain / 3_600_000);
      const m = Math.floor((remain % 3_600_000) / 60_000);
      const s = Math.floor((remain % 60_000) / 1_000);
      setCountdown(h > 0 ? `${h}h ${String(m).padStart(2,'0')}m` : m > 0 ? `${m}m ${String(s).padStart(2,'0')}s` : `${s}s`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [tf]);

  useEffect(() => { onAlertMoveRef.current = onAlertMove; }, [onAlertMove]);

  // ── Price-label Y position - used to anchor the countdown below the price mark ──
  useEffect(() => {
    if (!chartReady) return;
    const chart = chartRef.current;
    if (!chart) return;

    const compute = () => {
      const price = lastCloseRef.current;
      if (!price) return;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const px = (chart as any).convertToPixel?.({ value: price }, { paneId: 'candle_pane' });
        if (px && typeof px.y === 'number' && isFinite(px.y) && px.y > 0) {
          setPriceLabelY(px.y);
        }
      } catch { /* ignore */ }
    };

    compute();
    // Re-run on zoom / scroll / new data
    const events = ['onVisibleRangeChange', 'onScroll', 'onZoom'] as const;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    events.forEach(ev => (chart as any).subscribeAction?.(ev, compute));
    // Polling fallback: picks up live price movement that doesn't fire scroll/zoom events
    const poll = setInterval(compute, 1500);

    return () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      events.forEach(ev => (chart as any).unsubscribeAction?.(ev, compute));
      clearInterval(poll);
    };
  }, [chartReady]);

  /* ROW 229: the price axis blanks the text of a tick that touches the countdown box (see COUNTDOWN_TICK_HALF). The filter sits on the
     axis's createTicks, so every tick build klinecharts makes itself (zoom, scroll, new data, a coin or timeframe, a theme) runs it and
     records which ticks it blanked. klinecharts builds ticks only when the axis range changes, so when the BOX moves this effect works out
     which ticks touch the new band, and forces a rebuild (forceBuildYAxisTick, the flag klinecharts sets when a pane is dragged; the width
     is not measured again, so the axis does not shift) ONLY when that set differs from the one blanked: a price that moves without
     touching a new tick, or leaving one, costs no layout. The count of those rebuilds is on the box, data-axis-rebuilds, for QA. */
  const keepTicksClearRef = useRef((p: { defaultTicks: Array<{ coord: number; value: unknown; text: string }> }) => {
    axisTicksRef.current = p.defaultTicks;
    const b = countdownBandRef.current;
    const key = touchingTickKey(p.defaultTicks, b);
    leftOutKeyRef.current = key;
    if (!b || !key) return p.defaultTicks;
    return p.defaultTicks.map(t => (t.coord + COUNTDOWN_TICK_HALF < b.top || t.coord - COUNTDOWN_TICK_HALF > b.bottom ? t : { ...t, text: '' }));
  });
  const axisRebuildsRef = useRef(0);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chartReady || !chart) return;
    const boxH = countdownBoxRef.current?.offsetHeight || COUNTDOWN_BOX_H;
    const top = priceLabelY === null ? null : countdownTop(priceLabelY, containerRef.current?.clientHeight ?? 400);
    countdownBandRef.current = top === null ? null : { top, bottom: top + boxH };
    try {
      const keepClear = keepTicksClearRef.current;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axes: Array<{ createTicks?: unknown }> = (chart as any).getDrawPaneById?.('candle_pane')?.getYAxisComponents?.() ?? [];
      let fresh = false;
      for (const axis of axes) if (axis.createTicks !== keepClear) { axis.createTicks = keepClear; fresh = true; }
      const key = axisTicksRef.current ? touchingTickKey(axisTicksRef.current, countdownBandRef.current) : null;
      if (!fresh && key === leftOutKeyRef.current) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (chart as any).layout?.({ update: true, buildYAxisTick: true, forceBuildYAxisTick: true });
      axisRebuildsRef.current += 1;
      if (countdownBoxRef.current) countdownBoxRef.current.dataset.axisRebuilds = String(axisRebuildsRef.current);
    } catch { /* the axis keeps every tick's text: the released look */ }
  }, [chartReady, priceLabelY]);

  // ── Theme sync - apply LIGHT/TERMINAL_DARK styles when the theme
  //    changes. #598 D1 follow-up: this used to run once at
  //    mount with `[]` deps and read `data-design` off the DOM directly -
  //    chartRef.current was still null the first time (every sibling effect
  //    gates on chartReady for exactly this reason), so setStyles() was a
  //    silent no-op, and nothing ever re-ran it once the chart mounted or
  //    once the design resolved. QA caught it via canvas pixel sampling:
  //    candles were still painting DARK.upColor, tags were still painting
  //    klinecharts' own untouched default. `chartReady` is now a real
  //    dependency, so this fires once the chart exists. ─────────────────
  useEffect(() => {
    if (!chartReady) return;
    const apply = () => {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      /* LIGHT WINS OVER TERMINAL (#758, owner ruling). This read
         `mode === 'terminal' ? TERMINAL_DARK : dark ? DARK : LIGHT` - `dark`
         was computed on the line above and then discarded on the terminal
         branch, so terminal + light theme painted the DARK chart onto a light
         page. The canvas is transparent, so the ground is .klc-wrap's
         var(--bg) = #E8EAED there, and against it:

           last-price text  #e8e9ea   1.01     the number the chart exists for
           candle up        #3fb950   2.11
           priceMark hi/lo  #8b8f94   2.70
           axis tickText    #7c828a   3.22

         There is no terminal-light palette. The owner chose this fallback over
         building one, accepting that in light mode the chart will not match
         the terminal shell around it - a chart that looks slightly out of
         place beats one whose price readout is at 1.01. That is the end state,
         not a stopgap: no fourth palette is booked. */
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      chartRef.current?.setStyles(resolveStyleVars(paletteFor(dark)) as any);
      /* The RSI line has to be re-applied, not just re-styled with the palette.
         Its colour is an indicator style, resolved from `var(--accent-2)` when
         createIndicator runs, and createIndicator runs once. Fixing the
         resolution alone moved the bug from "never resolves" to "resolves once":
         measured on localhost, a chart opened in terminal dark and switched to
         light kept painting RSI at #d9a626 while the live token read #754e00.
         Caught by pixel-sampling the fix rather than by trusting it. */
      chartRef.current?.overrideIndicator({
        name: 'RSI',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        styles: { lines: [{ color: resolveCssColor('var(--accent-2)'), size: 1.5 }] } as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      /* Overlay ink follows the THEME only - the overlays are drawn on a
         transparent canvas over .klc-wrap's var(--bg), which is #000000 in
         both dark themes and #E8EAED in both light ones (#752). Bumping
         themeInk re-runs the price-alert effect, whose colour is fixed at
         createOverlay time; the marker reads overlayInk at draw time and
         needs no re-creation. */
      overlayInk = dark ? OVERLAY_INK.dark : OVERLAY_INK.light;
      setThemeInk(dark ? 'dark' : 'light');
    };
    apply();
    // The theme can change without a re-render of this component -
    // 'theme-change' covers that.
    window.addEventListener('theme-change', apply);
    /* And an observer, because this effect READS an attribute rather than
       being told about it. On #707 that exact shape was wrong: a page effect
       read --bg3 before DesignModeProvider had set data-design, and the answer
       was plausible and stale. 'theme-change' only fires from lib/theme.ts's
       own paths, so a theme set any other way - and the initial resolve
       ordering - reaches this only by watching the attribute. Cheap, and it
       removes the assumption rather than betting on it. */
    const observer = new MutationObserver(apply);
    observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme', 'data-design'],
    });
    return () => {
      observer.disconnect();
      window.removeEventListener('theme-change', apply);
    };
  }, [chartReady]);

  // Keep coinRef fresh for the DataLoader closure
  useEffect(() => { coinRef.current = coin; tfRef.current = tf; }, [coin, tf]);

  // Recompute all 4 EMA lines from the full bar history and push them onto
  // the chart - create the overlay the first time, overrideOverlay (in
  // place, no remove/recreate flicker) every time after. Called after every
  // DataLoader callback: full history load, and each live tick.
  const syncEmaRibbon = useCallback(() => {
    const chart = chartRef.current;
    const bars = emaBarsRef.current;
    if (!chart) return;
    if (!showEmaRef.current) {
      /* Switched off: take the four lines off the chart. The bars stay in emaBarsRef, so switching back redraws at once. */
      emaRibbonIds.current.forEach((id, i) => { if (id) { try { chart.removeOverlay({ id }); } catch { /* already gone */ } emaRibbonIds.current[i] = null; } });
      return;
    }
    if (!bars.length) return;
    EMA_PERIODS.forEach((cfg, idx) => {
      /* CC fault 3: a length the picked strategy does not read is not drawn while ribbonOnlyLengths is set (its overlay is taken off) */
      const only = ribbonOnlyRef.current;
      if (only && !only.includes(emaLengthsRef.current[idx] ?? cfg.period)) {
        const gone = emaRibbonIds.current[idx];
        if (gone) { try { chart.removeOverlay({ id: gone }); } catch { /* already gone */ } emaRibbonIds.current[idx] = null; }
        return;
      }
      const series = computeEmaSeries(bars, emaLengthsRef.current[idx] ?? cfg.period);
      if (!series.length) return;
      const points = series.map(p => ({ timestamp: p.timestamp, value: p.value }));
      const existingId = emaRibbonIds.current[idx];
      if (existingId) {
        chart.overrideOverlay({ id: existingId, points });
      } else {
        const id = chart.createOverlay({
          name: 'emaRibbonLine',
          points,
          // Locked, like every other non-drawing overlay on this chart
          // (emaSignal, reversalWarning, srLevelLine, gexLevelLine
          // all set this). Without it klinecharts treats the
          // ribbon as a user-editable drawing: grabbing an EMA line dragged it
          // off the price data, and since each line carries hundreds of points
          // there was no way to put it back short of switching coin or
          // timeframe to force a rebuild.
          //
          // This is the cost of drawing the ribbon as an overlay rather than an
          // indicator - see the EMA_PERIODS comment for why that trade was made.
          // Indicators are inert; overlays are interactive by default, so every
          // overlay that represents DATA rather than a user drawing has to opt
          // out explicitly.
          //
          // lock only gates mouse-down and pressed-move (klinecharts
          // index.esm.js: `if (overlay.lock) return false` in
          // _figureMouseDownEvent, plus the `!overlay.lock` guard on
          // onPressedMoving), so hover and tooltips are unaffected.
          lock: true,
          /* The PERIOD travels, not the colour. An overlay is created once and
             only its points are overridden afterwards, so a colour chosen here
             would survive a theme switch and go stale; createPointFigures runs
             per repaint and can read the context that is current. */
          extendData: { period: cfg.period, size: cfg.size },
          // Higher zLevel paints on top. EMA_PERIODS is ordered fast-to-slow
          // (9, 20, 50, 200), so EMA200 (idx 3, thickest) ends up on top and
          // EMA9 (idx 0, thinnest) on the bottom - matches the original
          // indicator's figures: [e9, e20, e50, e200] array, where klinecharts
          // paints later entries over earlier ones.
          zLevel: idx,
        } as OverlayCreate);
        emaRibbonIds.current[idx] = typeof id === 'string' ? id : null;
      }
    });
  }, []);

  /* The timeframe group scrolls from 1400 px (globals.css) when a font or language leaves it too little room: the active timeframe is brought into view, and `data-clip` says which edge is cut so the CSS fades it. Where the group is not a scroll box (display: contents, below 1400 px) nothing happens. */
  useEffect(() => {
    const g = tfGroupRef.current; if (!g) return;
    const clip = () => {
      const over = g.scrollWidth - g.clientWidth;
      const v = over > 1 ? (g.scrollLeft > 1 ? (g.scrollLeft < over - 1 ? 'both' : 'start') : 'end') : null;
      if (v) { if (g.getAttribute('data-clip') !== v) g.setAttribute('data-clip', v); } else g.removeAttribute('data-clip');
    };
    const on = g.querySelector<HTMLElement>('.klc-tf-btn.on');
    if (on && g.scrollWidth > g.clientWidth + 1) g.scrollLeft = Math.max(0, on.offsetLeft - (g.clientWidth - on.offsetWidth) / 2);
    clip();
    g.addEventListener('scroll', clip, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(clip) : null;
    ro?.observe(g);
    return () => { g.removeEventListener('scroll', clip); ro?.disconnect(); };
  }, [tf]);

  const rsiLineIds = useRef<string[]>([]);
  /* Re-sync when the switch flips; the RSI pane is removed or re-created the same way. */
  useEffect(() => { syncEmaRibbon(); }, [showEma, emaLengthsKey, ribbonOnlyKey, syncEmaRibbon]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    if (!showRsi) {
      try { chart.removeIndicator({ paneId: 'rsi_pane', name: 'RSI' }); } catch { /* not there */ }
    } else {
      try {
        chart.createIndicator(
          { name: 'RSI', calcParams: [rsiLen], styles: { lines: [{ color: resolveCssColor('var(--accent-2)'), size: 1.5 }] } },
          { pane: { id: 'rsi_pane', height: 110, minHeight: 30 } }
        );
        applyProportionalPaneHeights(chart, containerRef.current?.getBoundingClientRect().height ?? 0);
      } catch { /* already present */ }
      try { chart.overrideIndicator({ name: 'RSI', paneId: 'rsi_pane', calcParams: [rsiLen] } as never); } catch { /* not there yet */ }
    }
    /* The overbought / oversold lines, drawn in the RSI pane. Re-drawn whenever the pane or a level changes. */
    for (const id of rsiLineIds.current) { try { chart.removeOverlay({ id }); } catch { /* gone */ } }
    rsiLineIds.current = [];
    if (showRsi) {
      for (const value of [rsiOb, rsiOs]) {
        try {
          const id = chart.createOverlay({ name: 'horizontalStraightLine', paneId: 'rsi_pane', points: [{ value }], lock: true, styles: { line: { style: 'dashed', color: resolveCssColor('var(--txt3)'), size: 1 } } } as never);
          if (typeof id === 'string') rsiLineIds.current.push(id);
        } catch { /* the pane is not ready; the next sync draws them */ }
      }
    }
  }, [showRsi, chartReady, rsiLen, rsiOb, rsiOs, themeInk]);   // themeInk: the dashed levels' colour is read when they are created, so a theme switch has to draw them again

  // Upsert one live-updating bar into the EMA history: replace the last entry
  // if it's the same (still-forming) candle, append if it's a genuinely new
  // one - mirrors how the DataLoader's own callback(bar) distinguishes an
  // update to the current candle from the start of the next one.
  const upsertEmaBar = useCallback((bar: { timestamp: number; close: number }) => {
    const bars = emaBarsRef.current;
    const last = bars[bars.length - 1];
    if (last && last.timestamp === bar.timestamp) bars[bars.length - 1] = bar;
    else {
      bars.push(bar);
      /* A NEW CANDLE MEANS THE ONE BEFORE IT CLOSED (PM's review, 2026-12-25): the structure markers and their Confluence vote were set only at load, so a break that happened later never
         showed. Recomputed here on the closed candles (all but the new one); the live bars carry the full OHLC. */
      if (last) {
        const closedBars = bars.slice(0, -1);
        paSetRef.current(detectStructureSignals(closedBars as unknown as Parameters<typeof detectStructureSignals>[0]).slice(-PA_MAX));
        // T9: the support and resistance levels follow every newly closed candle too, from the closed candles only.
        srSetRef.current(computeSRLevels(closedBars as unknown as Parameters<typeof computeSRLevels>[0], closedBars[closedBars.length - 1].close));
      }
    }
    syncEmaRibbon();
  }, [syncEmaRibbon]);

  // ── Init chart once ──────────────────────────────────────────────────
  /* THE LIBRARY LOADS AT ONCE (PM, Z1): its download starts when the chart mounts, beside the timeframe decision, instead of after it. Nothing is drawn
     and no candle is read before the decision; the effect below still creates the chart then, and its own import (the same module, already on its way
     or loaded) is where a failed load surfaces, as before. This one only starts the download, so its failure is left to that one. */
  useEffect(() => { void import('klinecharts').catch(() => { /* surfaced by the chart's own import below */ }); }, []);

  useEffect(() => {
    /* HELD (item U): the chart is created, and so its first candles read, only once the page has decided the timeframe. */
    if (!containerRef.current || hold) return;
    let disposed = false;

    (async () => {
      let kcLib: typeof import('klinecharts');
      try {
        kcLib = await import('klinecharts');
      } catch {
        /* Z4: never left on "Loading". Tried again on the history read's backoff (effect below); from the second failure in a row the page reloads
           once, only when our server answers (lib/lazyPart.ts): with the internet gone it keeps the page and the message. */
        if (disposed) return;
        libFailuresRef.current += 1;
        if ((await afterPartFailure('chart')) === 'reload') { window.location.reload(); return; }
        if (!disposed) setLibFailed(true);
        return;
      }
      libFailuresRef.current = 0;
      partLoaded('chart');
      setLibFailed(false);
      /* every overlay we register goes through the paint guard above (guardFigures); the rest of the library is the library's own */
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const kc = { ...kcLib, registerOverlay: (def: Record<string, any>) => (kcLib as any).registerOverlay(guardFigures(def)) } as typeof kcLib;
      if (disposed || !containerRef.current) return;

      /* THE SAR DOTS ARE TEXTBOOK WILDER (PM, 2026-11-20, QA indicators matrix #1263 D2): klinecharts' own SAR uses the current bar's extreme point and resets its acceleration factor asymmetrically, so only 1-5% of its dots matched
         TradingView's. A custom indicator registered UNDER THE SAME NAME replaces the built-in (klinecharts keeps one indicator class per name), keeps its figure, dot colours and the same calcParams (percent units: [2, 2, 20] = 0.02 / 0.02 / 0.2),
         and calls psarArr (lib/strategyCore.ts), the calculation the EMA card's PSAR row and the AI's PSAR reading use too. */
      (kc as unknown as { registerIndicator: (i: unknown) => void }).registerIndicator({
        name: 'SAR', shortName: 'SAR', series: 'price', calcParams: [2, 2, 20], precision: 2, shouldOhlc: true,
        figures: [{
          key: 'sar', title: 'SAR: ', type: 'circle',
          styles: ({ data, indicator, defaultStyles }: { data: { current?: { sar?: number; high?: number; low?: number } }; indicator: { styles?: { circles?: Array<{ upColor?: string; downColor?: string }> } }; defaultStyles: { circles: Array<{ upColor: string; downColor: string }> } }) => {
            const cur = data.current;
            const sar = cur?.sar ?? Number.MIN_SAFE_INTEGER, half = ((cur?.high ?? 0) + (cur?.low ?? 0)) / 2;
            return { color: sar < half ? (indicator.styles?.circles?.[0]?.upColor ?? defaultStyles.circles[0].upColor) : (indicator.styles?.circles?.[0]?.downColor ?? defaultStyles.circles[0].downColor) };
          },
        }],
        calc: (dataList: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume?: number }>, indicator: { calcParams: number[] }) => {
          const [a0, a1, a2] = indicator.calcParams;
          const vals = psarArr(dataList.map(d => ({ time: d.timestamp, open: d.open, high: d.high, low: d.low, close: d.close, volume: d.volume ?? 0 })), a0 / 100, a1 / 100, a2 / 100);
          return vals.map(v => (Number.isFinite(v) ? { sar: v } : {}));
        },
      });

      /* THE SMA LINE IS A ROLLING MEAN, AS ITS NAME SAYS (#1007; PM, 2026-11-20, QA indicators matrix: "draws EMA(12)"): klinecharts' own 'SMA' is the recursive SMA(N,M), which at its defaults IS EMA(12), while the verdict gating, the AI's reading and the blurb ("Simple moving average") already
         use the rolling mean of the last N closes. A custom indicator registered under the same name replaces the built-in and draws smaArr (lib/strategyCore.ts) of the closes over ONE parameter, the length (default 12), so the line, the read and the gate are one calculation. */
      (kc as unknown as { registerIndicator: (i: unknown) => void }).registerIndicator({
        name: 'SMA', shortName: 'SMA', series: 'price', calcParams: [12], precision: 2, shouldOhlc: true,
        figures: [{ key: 'sma', title: 'SMA: ', type: 'line' }],
        calc: (dataList: Array<{ close: number }>, indicator: { calcParams: number[] }) => {
          const len = Math.max(2, Math.round(indicator.calcParams[0] ?? 12));
          return smaArr(dataList.map(d => d.close), len).map(v => (Number.isFinite(v) ? { sma: v } : {}));
        },
      });

      const chart = kc.init(containerRef.current);
      if (!chart) return;
      chartRef.current = chart;
      srTagPricesByChart.set(chart, srTagPricesRef);   // row 159: the registered overlays read this chart's S/R tags through the chart they draw on
      /* klinecharts gives its inner element `tabindex="1"`. A positive tabindex jumps ahead of the page's own tab order (axe `tabindex`, PM audit 2026-11-17, #1185), so it is set to 0: the chart stays reachable, in its place. */
      for (const el of [containerRef.current, ...Array.from(containerRef.current.querySelectorAll<HTMLElement>('[tabindex]'))]) {
        if (Number(el.getAttribute('tabindex')) > 0) el.setAttribute('tabindex', '0');
      }

      // Apply current theme via setStyles (avoids DeepPartial type gymnastics)
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      chart.setStyles(resolveStyleVars(paletteFor(dark)) as any);

      // EMA 9/20/50/200 ribbon - drawn as 4 emaRibbonLine overlays (registered
      // below, synced via syncEmaRibbon), not a klinecharts built-in indicator.
      // See the EMA_PERIODS comment above for why.
      chart.createIndicator('VOL', { pane: { id: 'vol_pane', height: 90, minHeight: 30 } });
      // RSI-14 (Wilder's smoothing) - matches the period used everywhere else
      // in the app (marketStore rsi14/rsi1h/rsi4h/rsiDaily), instead of the
      // built-in indicator's default 3-line [6,12,24] preset.
      chart.createIndicator(
        { name: 'RSI', calcParams: [14], styles: { lines: [{ color: resolveCssColor('var(--accent-2)'), size: 1.5 }] } },
        { pane: { id: 'rsi_pane', height: 110, minHeight: 30 } }
      );
      /* The panes start at their final proportional heights, not at 90 / 110 px: drawn at 90 / 110 first they were cut to about 30 / 40 px on the next read and the candles grew into the room, a jump of the whole chart (arena layout shift). */
      applyProportionalPaneHeights(chart, containerRef.current?.getBoundingClientRect().height ?? 0);

      // Keeps this pane's Y-axis tracking only the VISIBLE candles' high/low,
      // not the full loaded history. candle_pane hosts no klinecharts
      // indicators (RSI/VOL live in their own panes; the EMA ribbon below is
      // drawn as overlays, not an indicator) - it did until 2026-08, when the
      // EMA200 line was still a registered indicator here. klinecharts folds
      // every indicator's value into a pane's auto Y-range unconditionally,
      // and neither this override's createRange NOR the indicator's own
      // series type stopped it: a long EMA sitting far from the current price
      // cluster still dragged the whole axis wide enough to crush real
      // candles into a fraction of the pane, confirmed live on PEPE/BONK's
      // 15m chart (measured ~11x wider than the actual visible price range).
      // Fixed by moving the ribbon off the indicator pipeline entirely, not
      // by anything in this function - overlays are exempt from that fold,
      // proven by removing every overlay on the chart and watching the axis
      // not move at all. This override stays as a still-useful, still-correct
      // safety net for the visible-range-only behavior itself.
      chart.overrideYAxis({
        paneId: 'candle_pane',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        createRange: ({ chart: c, defaultRange }: any) => {
          try {
            const vis = c.getVisibleRange();
            const bars = c.getDataList();
            const from = Math.max(0, Math.floor(vis.realFrom));
            const to = Math.min(bars.length - 1, Math.ceil(vis.realTo));
            let lo = Infinity, hi = -Infinity;
            for (let i = from; i <= to; i++) {
              const b = bars[i];
              if (!b) continue;
              if (b.low  < lo) lo = b.low;
              if (b.high > hi) hi = b.high;
            }
            if (!isFinite(lo) || !isFinite(hi)) return defaultRange;
            return { ...defaultRange, realFrom: lo, realTo: hi, realRange: hi - lo };
          } catch {
            return defaultRange;
          }
        },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      if (!emaSignalOverlayRegistered) {
        emaSignalOverlayRegistered = true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        /* THE LINE'S OWN LABEL, so a chart with four dashed lines says which is which (owner,
           2026-11-10). Registered rather than using the built-in `simpleAnnotation`, which draws a
           50px stalk and an arrowhead per annotation - that is a pointer, not a label, and four of
           them crowd the window it is trying to explain.

           STYLES ARE READ FROM overlayInk AT DRAW TIME (#1263). An earlier comment here claimed a
           figure with no styles "takes the chart's own themed defaults, so this follows the theme by
           construction" - wrong, and QA/PM caught it in two steps: klinecharts' `text()` figure is a
           filled CHIP, defaulting to white text on a `#1677FF` ground with a `#1677FF` border. Setting
           only `color` left the blue chip (and in light mode put dark text on it). So the chip's
           background and border are set from overlayInk too, per theme, with the text at >=13:1 on its
           ground in both - read at draw time exactly as the marker and alert overlays read overlayInk
           (written by the theme-sync effect), so it still follows a theme flip on the next frame with
           nothing to re-create, and it is now correct rather than accidentally blue. */
        (kc as any).registerOverlay({ name: 'rect',
          /* T13: the toolbar's Rect tool had no overlay behind it, so it drew nothing. Two points (totalStep 3: two clicks and done), in the chart's theme
             colours read at draw time from overlayInk, like the structure chips below. */
          totalStep: 3,
          needDefaultPointFigure: true,
          needDefaultXAxisFigure: true,
          needDefaultYAxisFigure: true,
          createPointFigures: ({ coordinates }: { coordinates: Array<{ x: number; y: number }> }) => {
            const a = coordinates[0], b = coordinates[1];
            if (!a || !b || ![a.x, a.y, b.x, b.y].every(isFinite)) return [];
            const ink = overlayInk.structLabel;
            return [{ type: 'rect', attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(Math.abs(a.x - b.x), 1), height: Math.max(Math.abs(a.y - b.y), 1) }, styles: { style: 'stroke', color: ink, borderColor: ink, borderSize: 1 } }];
          },
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'structureLabel',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          createPointFigures: ({ overlay, coordinates }: { overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const text = typeof overlay.extendData === 'string' ? overlay.extendData : '';
            if (!text || !coordinates.length) return [];
            /* Above and to the right of the line's start, so it does not sit on the line itself.
               `baseline: 'bottom'` keeps it clear of the first candle the line touches.

               PINNED TO x >= 6, AND y FOLLOWS THE SEGMENT TO THAT x (#1263, PM audit). A structure
               line can START off the left edge - the swing it was drawn through scrolled out of view
               - so `coordinates[0].x` is negative and the label ("... · 3 touches") was clipped off
               the left. Clamping x to 6 pins it at the left edge like the sibling S/R labels. But the
               y must move with it: holding the off-screen start's y floats the label at the wrong
               height. With both endpoints now on this overlay, interpolate y along the segment at the
               clamped x. A line that starts on-screen is unaffected (x + 4 is past 6, no clamp). */
            const x0 = coordinates[0].x, y0 = coordinates[0].y;
            const x = Math.max(6, x0 + 4);
            let y = y0;
            if (x > x0 + 4 && coordinates.length >= 2 && coordinates[1].x !== x0) {
              const tt = (x - x0) / (coordinates[1].x - x0);
              y = y0 + tt * (coordinates[1].y - y0);
            }
            /* THE BLUE WAS THE CHIP, NOT THE TEXT (#1263, PM audit). klinecharts' `text()` figure
               defaults to a filled chip: white text on `#1677FF` with a `#1677FF` border. Setting
               only `color` left that blue box, and in light mode put dark text on it - worse. So the
               background and border are set from overlayInk too, per theme, with the text at >=13:1
               on its ground in both. Read at draw time, so a theme flip is picked up on the next
               frame with nothing to re-create. */
            return [{
              type: 'text',
              attrs: { x, y: y - 4, text, align: 'left', baseline: 'bottom' },
              styles: {
                color: overlayInk.structLabel, size: 10, weight: '700',
                backgroundColor: overlayInk.structLabelBg, borderColor: overlayInk.structLabelBorder, borderSize: 1,
                paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2,
              },
            }];
          },
        });
        (kc as any).registerOverlay({
          name: 'emaSignal',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          // Hovering a marker reveals the price the signal actually fired at.
          // The marker is drawn offset from its anchor so it does not cover the
          // candle, which means you cannot read the level off the y-axis by
          // eye - the number has to be stated. extendData is mutated in place
          // and the chart told to repaint, because a stationary cursor emits no
          // further mousemove, so relying on the next natural frame would leave
          // the label missing until the user jiggled the mouse.
          onMouseEnter: (e: any) => {
            if (e?.overlay?.extendData) {
              e.overlay.extendData.hovered = true;
              e.chart?.overrideOverlay({ id: e.overlay.id, extendData: e.overlay.extendData });
            }
          },
          onMouseLeave: (e: any) => {
            if (e?.overlay?.extendData) {
              e.overlay.extendData.hovered = false;
              e.chart?.overrideOverlay({ id: e.overlay.id, extendData: e.overlay.extendData });
            }
          },
          createPointFigures: ({ chart, overlay, coordinates }: { chart?: unknown; overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const { dir, pending, price, hovered, word, px, rivals } = overlay.extendData as {
              dir: 'long' | 'short' | 'locked'; pending: boolean; price?: number; hovered?: boolean; word?: string; px?: string; rivals?: MarkRival[];
            };
            /* HOLLOW UNTIL THE RULE CONFIRMS (owner, 2026-12-15, #1263; it replaces the 2026-10-22 "solid, identical" choice): a signal still forming on the live candle, or
               still holding its persistence check, is an outline; it turns solid when confirmed and goes away if it fails. */
            const coord = coordinates[0];
            if (!coord || !isFinite(coord.x) || !isFinite(coord.y) || coord.x < 0 || coord.y < 0) return [];
            const x = coord.x;
            const y = coord.y;
            /* A locked signal: a padlock above the candle, neutral grey, no direction and no price tag. The shackle is an arc, the body
               a rounded rect. It says a signal is here and that this plan does not see it. */
            if (dir === 'locked') {
              return [
                { type: 'arc', attrs: { x, y: y - 26, r: 4.5, startAngle: Math.PI, endAngle: 2 * Math.PI }, styles: { style: 'stroke', borderColor: 'rgba(150,155,160,0.95)', borderSize: 1.5 } },
                { type: 'rect', attrs: { x: x - 7, y: y - 26, width: 14, height: 11 }, styles: { style: 'stroke_fill', color: 'rgba(150,155,160,0.25)', borderColor: 'rgba(150,155,160,0.95)', borderSize: 1.5, borderRadius: 2 } },
              ];
            }

            // Sits on the far side of the marker from the candle - below a Buy,
            // above a Sell - so it never lands on top of the price action.
            const col = dir === 'long' ? '#22c55e' : '#ef4444';
            /* ROW 372: the box moves up or down, just clear of a newer ribbon mark it would lie under (ribbonMarkBox); its short line still runs to its
               own candle and price. `yb` is the box's middle. */
            const yb = y + ribbonMarkBox(chart, coord, rivals).dy;
            const priceTag = (): any[] => {
              if (!hovered || price == null || !isFinite(price)) return [];
              return [{
                type: 'text',
                // Trailing zeros stripped: an alt priced at 0.00001234 and BTC at 67000 cannot share a fixed precision.
                attrs: { x: x - 33, y: dir === 'long' ? yb + 22 : yb - 22, text: (px ?? '$') + Number(price.toPrecision(6)).toString(), align: 'center', baseline: 'middle' },
                styles: { color: '#ffffff', size: 12, weight: 'bold', paddingLeft: 6, paddingRight: 6, paddingTop: 4, paddingBottom: 4, borderRadius: 3, backgroundColor: col },
              }];
            };
            /* The arrow points at the fired price, with a short line from its tip to the candle. CC6 (owner 2026-12-30): about 25 % larger than before
               (box 50 x 18, word 11 px, price tag in step), still beside the candle and never on it. */
            return [
              { type: 'line', attrs: { coordinates: [{ x: x - 10, y: yb }, { x, y }] }, styles: { color: col, size: 1.5 } },
              {
                type: 'polygon',
                attrs: { coordinates: [{ x: x - 10, y: yb }, { x: x - 19, y: yb - 9 }, { x: x - 50, y: yb - 9 }, { x: x - 50, y: yb + 9 }, { x: x - 19, y: yb + 9 }] },
                styles: pending ? { style: 'stroke', borderColor: col, borderSize: 1.5 } : { style: 'fill', color: col },
              },
              {
                type: 'text',
                attrs: { x: x - 33, y: yb, text: word ?? (dir === 'long' ? 'Buy' : 'Sell'), align: 'center', baseline: 'middle' },
                styles: { color: pending ? col : '#ffffff', size: 11, weight: 'bold', backgroundColor: 'transparent' },
              },
              ...priceTag(),
            ];
          },
        });
      }

      if (!structureOverlayRegistered) {
        structureOverlayRegistered = true;
        // Market-structure break. Colour family is deliberately NOT the
        // green/red of the EMA buy/sell markers, nor the amber of the reversal
        // diamond - a trader glancing at this chart has to be able to tell
        // instantly which system fired, and three signal types sharing two
        // colours would defeat that. Sky blue for bullish structure, violet for
        // bearish, with the direction also written into the glyph so the
        // meaning survives for anyone who reads colour poorly.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'structureBreak',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ overlay, coordinates }: { overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const { dir, kind, volumeBacked } = overlay.extendData as {
              dir: 'bull' | 'bear'; kind: 'BOS' | 'CHOCH'; volumeBacked: boolean;
            };
            const coord = coordinates[0];
            if (!coord || !isFinite(coord.x) || !isFinite(coord.y) || coord.x < 0 || coord.y < 0) return [];
            const isBull = dir === 'bull';
            const col = isBull ? '#38bdf8' : '#a78bfa';
            // Placed on the far side of the candle from the EMA markers, which
            // sit within 28px of their anchor - keeps the two families from
            // colliding when both fire on the same bar.
            const y = isBull ? coord.y + 46 : coord.y - 46;
            // Volume backing is written into the text rather than drawn as an
            // outline: only the styles already proven on the other text figures
            // in this file are used here, and "did anyone actually trade this
            // level" reads better as a mark than as a 1px border nobody notices.
            const label = `${isBull ? '▲' : '▼'} ${kind === 'CHOCH' ? 'CHoCH' : 'BOS'}${volumeBacked ? ' ⚡' : ''}`;
            return [
              {
                type: 'text',
                attrs: { x: coord.x, y, text: label, align: 'center', baseline: 'middle' },
                styles: {
                  color: '#ffffff', size: 9, weight: 'bold',
                  paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2,
                  borderRadius: 2, backgroundColor: col,
                },
              },
            ];
          },
        });
      }

      if (!reversalOverlayRegistered) {
        reversalOverlayRegistered = true;
        // Amber diamond - deliberately NOT green/red like the confirmed buy/sell
        // markers. This is a leading exhaustion warning (RSI divergence), not an
        // instruction - different color family so it can't be mistaken for one.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'reversalWarning',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ overlay, coordinates }: { overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const { dir } = overlay.extendData as { dir: 'bullish' | 'bearish' };
            const coord = coordinates[0];
            if (!coord || !isFinite(coord.x) || !isFinite(coord.y) || coord.y < 0) return [];
            const cx = coord.x;
            // bearish warning sits above price (potential top); bullish sits below (potential bottom)
            const cy = dir === 'bearish' ? coord.y - 24 : coord.y + 24;
            // N-gon approximating a circle - used to build the ring layers
            const ring = (r: number, n = 16): Array<{ x: number; y: number }> => {
              const pts: Array<{ x: number; y: number }> = [];
              for (let i = 0; i < n; i++) {
                const a = (2 * Math.PI / n) * i - Math.PI / 2;
                pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
              }
              return pts;
            };
            // Chevron direction: V-down for bearish (potential top), V-up for bullish (potential bottom)
            const v = dir === 'bearish'
              ? [{ x: cx - 3.5, y: cy - 2.5 }, { x: cx, y: cy + 2.5 }, { x: cx + 3.5, y: cy - 2.5 }]
              : [{ x: cx - 3.5, y: cy + 2.5 }, { x: cx, y: cy - 2.5 }, { x: cx + 3.5, y: cy + 2.5 }];
            return [
              // Outer glow ring
              { type: 'polygon', attrs: { coordinates: ring(12) }, styles: { style: 'stroke', borderColor: overlayInk.markerGlow, borderSize: 5 } },
              // Translucent amber fill
              { type: 'polygon', attrs: { coordinates: ring(9) }, styles: { style: 'fill', color: overlayInk.markerFill } },
              // Crisp amber ring
              { type: 'polygon', attrs: { coordinates: ring(9) }, styles: { style: 'stroke', borderColor: overlayInk.markerRing, borderSize: 1.5 } },
              // Center diamond accent. Was 'var(--amber-2)', which a canvas
              // fillStyle cannot resolve - it never drew (#752).
              { type: 'polygon', attrs: { coordinates: [{ x: cx, y: cy - 3 }, { x: cx + 3, y: cy }, { x: cx, y: cy + 3 }, { x: cx - 3, y: cy }] }, styles: { style: 'fill', color: overlayInk.markerCore } },
              // Directional chevron (two line segments)
              { type: 'line', attrs: { coordinates: [v[0], v[1]] }, styles: { color: overlayInk.chevron, size: 1.5 } },
              { type: 'line', attrs: { coordinates: [v[1], v[2]] }, styles: { color: overlayInk.chevron, size: 1.5 } },
            ];
          },
        });
      }

      if (!emaRibbonLineRegistered) {
        emaRibbonLineRegistered = true;
        // One continuous polyline per EMA period - see the EMA_PERIODS /
        // computeEmaSeries / syncEmaRibbon comments above for why this
        // replaced a klinecharts built-in indicator.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'emaRibbonLine',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ overlay, coordinates }: { overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const { period, size } = overlay.extendData as { period: EmaPeriod; size: number };
            const pts = coordinates.filter(c => c && isFinite(c.x) && isFinite(c.y));
            if (pts.length < 2) return [];
            const root = document.documentElement;
            return [{
              type: 'line',
              attrs: { coordinates: pts },
              styles: {
                style: 'solid',
                color: emaInk(period, {
                  terminal: root.getAttribute('data-design') === 'terminal',
                  dark: root.getAttribute('data-theme') !== 'light',
                }),
                size,
              },
            }];
          },
        });
      }

      if (!srLevelLineRegistered) {
        srLevelLineRegistered = true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'srLevelLine',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { srType, price, labelYOffset, px } = overlay.extendData as { srType: 'support' | 'resistance'; price: number; labelYOffset?: number; px?: string };
            const y = coordinates[0]?.y;
            if (y == null || !isFinite(y) || y < 0) return [];
            const ink = lineInk(srType === 'resistance' ? 'srResistance' : 'srSupport',
                                   document.documentElement.getAttribute('data-theme') !== 'light');
            const color = ink.bg;
            const rightX = (bounding?.width ?? 9999);
            const labelY = srTagLayout(chart, srTagsOf(chart)).get(price) ?? (y - 3 - (labelYOffset ?? 0));
            const tagText = `${srType === 'resistance' ? 'R' : 'S'} ${px ?? '$'}${fmtPx(price)}`;
            /* CC fault 1: the tags keep clear of the fixed places (the live mark, the box's words): up, down or left along their line, else only the line is
               drawn. ALL TAGS IN ONE PASS (QA 31 Dec, VWAP ADA 1h: two tags stood 3 px on each other): each steps clear of the fixed places and of the other
               tags, the ones already placed where they ended; every tag's overlay works out the same pass and draws its own result. */
            let tagRight = rightX - 6, tagBase = labelY, showTag = true;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const measure9 = (txt: string) => { const v = (kc as any).utils?.calcTextWidth?.(txt, 9, '700'); return typeof v === 'number' && isFinite(v) ? v : txt.length * 9 * 0.62; };
            const mine = placedSrTags(chart, rightX, bounding?.height ?? 300, px ?? '$', measure9).get(price);
            if (mine === null) showTag = false;
            else if (mine) { tagRight = mine.x + mine.w; tagBase = mine.y + mine.h; }
            const figs = [
              {
                type: 'line',
                attrs: { coordinates: [{ x: 0, y }, { x: rightX, y }] },
                styles: { style: 'dashed', color, size: 1, dashedValue: [4, 3] },
              },
              {
                type: 'text',
                attrs: { x: tagRight, y: tagBase, text: tagText, align: 'right', baseline: 'bottom' },
                // #598 D1 residual, QA pixel-sampled: no backgroundColor meant
                // klinecharts filled the label with its own default primary
                // (#1677ff) instead of anything from this file's palette -
                // same shape as the priceTag figure above, which already
                // sets its own backgroundColor and never had the bug.
                styles: {
                  color: ink.text, size: 9, weight: '700',
                  paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2,
                  backgroundColor: color,
                  // registerOverlay is a one-time, module-level registration
                  // (srLevelLineRegistered guards it) - createPointFigures is
                  // what runs per repaint, so design mode has to be read
                  // fresh here rather than closed over from a React value at
                  // registration time, same reason the EMA ribbon colour
                  // above reads document.documentElement directly instead of
                  // capturing `mode`.
                  borderRadius: document.documentElement.getAttribute('data-design') === 'terminal' ? 0 : 3,
                },
              },
            ];
            return showTag ? figs : figs.slice(0, 1);
          },
        });
      }

      if (!gexLevelLineRegistered) {
        gexLevelLineRegistered = true;
        // GEX context lines (BTC options): the max-pain magnet and the zero-gamma
        // flip level. Deliberately OFF the green/red/amber palette used by S/R,
        // buy/sell markers and warnings - violet = magnet, cyan = regime boundary -
        // so they can never be mistaken for a directional signal. Context only.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'gexLevelLine',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { gexType, price, labelYOffset, px } = overlay.extendData as { gexType: 'maxpain' | 'flip'; price: number; labelYOffset?: number; px?: string };
            const y = coordinates[0]?.y;
            if (y == null || !isFinite(y) || y < 0) return [];
            const ink = lineInk(gexType === 'maxpain' ? 'gexMaxPain' : 'gexFlip',
                                   document.documentElement.getAttribute('data-theme') !== 'light');
            const color = ink.bg;
            const label = gexType === 'maxpain' ? 'MAX PAIN' : 'γ FLIP';
            const rightX = (bounding?.width ?? 9999);
            const labelY = y - 3 - (labelYOffset ?? 0);
            return [
              /* cut at a Draw Structure level word: this line paints after the words, so it would run through them (row 359) */
              ...lineAroundLevelWords(chart, y, 0, rightX).map(([a, b]) => ({
                type: 'line',
                attrs: { coordinates: [{ x: a, y }, { x: b, y }] },
                styles: { style: 'dashed', color, size: 1, dashedValue: [2, 4] },
              })),
              {
                type: 'text',
                attrs: { x: 6, y: labelY, text: `${label} ${px ?? '$'}${fmtPx(price)}`, align: 'left', baseline: 'bottom' },
                styles: {
                  color: ink.text, size: 9, weight: '700',
                  paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2,
                  backgroundColor: color,
                  borderRadius: document.documentElement.getAttribute('data-design') === 'terminal' ? 0 : 3,
                },
              },
            ];
          },
        });
      }

      if (!liqClusterLineRegistered) {
        liqClusterLineRegistered = true;
        /* Realized liquidation clusters - the price levels where positions
           actually blew up over the last 24h, streamed live from Binance
           forceOrder and Bybit allLiquidation (components/LiqFeed.tsx).
           THE LABEL IS THE SAFETY-CRITICAL PART, not the geometry. Coinglass
           sold PREDICTED liquidation levels: where open positions WOULD blow
           up, which traders read as a forward magnet. These are the opposite -
           fuel already spent, price memory. Drawn on a chart the two are
           indistinguishable, so the word REALIZED is in the label itself and
           __tests__/liqClusters.test.mts asserts it stays there. A line that
           silently changes tense is confidently wrong with nothing to reveal
           it.

           #1075, owner-directed: this used to sit on the LEFT edge as a wide
           `REALIZED LIQ $79,000 · $130K` chip, opposite S/R's compact right-edge
           `R $80,139` chips - two visual languages for the same kind of thing
           (a horizontal price level), and the loudest one carried the least
           actionable data. Now it matches srLevelLine's chip POSITION exactly
           (right edge, same padding/background/radius) but not its content.
           S/R prints price because for a support/resistance line the price IS
           the fact; the line's own y-position already says where a liq band
           is, twice over (position plus the axis) - printing price a third
           time would say nothing S/R doesn't already say better, and would
           make an $81K band and a $13K band read identically. The dollar
           total is the one thing on this label nothing else on screen shows,
           so it survives and price doesn't: `REALIZED $81K`, not
           `REALIZED $79,400`.
           `REALIZED` (not `REALIZED LIQ`) - "LIQ" was redundant with the `Liq`
           toggle that controls this whole layer; REALIZED is the one word
           that must survive any further shortening.

           KNOWN GAP, not fixed in #1075: S/R and this now compute their own
           vertical label-stack offsets independently (`computeLabelOffsets`
           is called once per overlay type, same as it already was for S/R vs
           GEX). Sharing the right edge makes a collision between an S/R chip
           and a Liq band chip more likely than it was when they were on
           opposite edges. Not unified here - flagged for the owner's
           localhost look. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          name: 'liqClusterLine',
          totalStep: 1,
          needDefaultPointFigure: false,
          needDefaultXAxisFigure: false,
          needDefaultYAxisFigure: false,
          /* ONE OVERLAY FOR THE WHOLE LAYER (owner, 2026-12-10): the tags are placed in this chart's own pixels (lib/liqLayers.ts placeLiqLabels), so two levels a
             few dollars apart on a zoomed-out 1d chart cannot print on top of each other: close levels of one kind merge into one line, and a tag that still collides
             (with another tag or with an S/R tag) steps up or down to the nearest free spot. Estimated levels are drawn in their own colour, with a longer dash. */
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ overlay, bounding, yAxis }: { overlay: any; bounding: any; yAxis: any }) => {
            const ex = overlay.extendData as { levels: LiqLevel[]; texts: Record<string, string>; sr: Array<{ price: number; offset: number }> };
            if (!yAxis || !ex?.levels?.length) return [];
            const rightX = (bounding?.width ?? 9999);
            const h = bounding?.height ?? 9999;
            const py = (price: number) => yAxis.convertToPixel(price) as number;
            const placed = placeLiqLabels(
              ex.levels.map(l => ({ y: py(l.price), kind: l.kind, side: l.side, usd: l.usd })).filter(l => Number.isFinite(l.y) && l.y <= h),
              (ex.sr ?? []).map(l => py(l.price) - 3 - l.offset).filter(Number.isFinite),
              { maxY: h },
            );
            const dark = document.documentElement.getAttribute('data-theme') !== 'light';
            const radius = document.documentElement.getAttribute('data-design') === 'terminal' ? 0 : 3;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const figures: any[] = [];
            for (const p of placed) {
              const ink = lineInk(p.kind === 'estimated' ? 'liqEstimated' : 'liqCluster', dark);
              const tpl = ex.texts[`${p.kind}_${p.side}`] ?? '';
              figures.push(
                {
                  type: 'line',
                  attrs: { coordinates: [{ x: 0, y: p.y }, { x: rightX, y: p.y }] },
                  styles: { style: 'dashed', color: ink.bg, size: 1, dashedValue: p.kind === 'estimated' ? [6, 4] : [1, 4] },
                },
                ...(p.hidden ? [] : [{
                  type: 'text',
                  attrs: { x: rightX - 6, y: p.labelY, text: tpl.replace('@@USD@@', fmtLiqUsd(p.usd)), align: 'right', baseline: 'bottom' },
                  styles: {
                    color: ink.text, size: 9, weight: '700',
                    paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2,
                    backgroundColor: ink.bg,
                    borderRadius: radius,
                  },
                }]),
              );
            }
            return figures;
          },
        });
      }

      /* THE PICKED STRATEGY'S DRAWINGS (owner, 2026-11-15): four canvas overlays, all locked, none takes layout space. A level runs from the candle it stood on to the right edge; a zone is a box between two
         candles; a polyline carries any number of points (like emaRibbonLine); the marker is an arrow on the signal candle. Colours are resolved per paint from the design tokens, so both themes read. The
         text is resolved through t() by the caller and travels in extendData. */
      if (!strategyOverlayRegistered) {
        strategyOverlayRegistered = true;
        const roleInk = (role: string): string => resolveCssColor(role === 'invalid' ? 'var(--amber)' : role === 'ref' ? 'var(--txt2)' : 'var(--accent)');
        const withAlpha = (css: string, a: number): string => {
          const hex = /^#([0-9a-f]{6})$/i.exec(css.trim());
          if (hex) { const v = parseInt(hex[1], 16); return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`; }
          const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(css.trim());
          return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})` : css;
        };
        /* A LABEL IS A BOX IN ITS ROLE COLOUR (PM visual sign-off, tracker 1263): a tinted ground with a 1 px border and the text in the same ink, so a label stays readable over candles in both themes and reads as watch/confirm (accent), wrong-if (amber) or reference (neutral) at a glance. The box is 14 px tall, so the stacking step below is 15. THE TINT IS OPAQUE (8% of the ink mixed into the panel ground, PM: text keeps at least 4.5:1 on it in both themes; measured dark accent 4.78, dark neutral 4.73, dark amber 10.8, light 6.0 to 8.1): a translucent tint over candles let the ground vary and dropped the dark neutral label to 4.44. */
        const solidTint = (ink: string, a: number): string => {
          const parse = (css: string): number[] | null => {
            const hex = /^#([0-9a-f]{6})$/i.exec(css.trim());
            if (hex) { const v = parseInt(hex[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
            const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(css.trim());
            return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
          };
          const i = parse(ink), g = parse(resolveCssColor('var(--bg1)'));
          if (!i || !g) return withAlpha(ink, a);
          return `rgb(${i.map((v, k) => Math.round(v * a + g[k] * (1 - a))).join(', ')})`;
        };
        const labelStyles = (ink: string) => ({ style: 'stroke_fill', color: ink, size: 10, weight: '700', backgroundColor: solidTint(ink, 0.08), borderColor: withAlpha(ink, 0.55), borderSize: 1, borderRadius: 3, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2 });
        /* THE TAG STEP OF THE LINE LABELS WORKS ON DRAWN BOXES (PM, 2026-12-27, QA full run on qa 921132e5b, BTC 1d Channel breakout at 1280 px: "Channel bottom" was walked down one 14 px hop per S/R tag, then the clamp to the pane's foot put it back on "S $66,382").
           The steps for labels against labels stay as they were; only the tag step and the final clamp are replaced by lib/lineLabelPlacement.ts stepClearOfTags, which needs the boxes as drawn: a label is its text, 4 + 4 padding and a 1 px border (16 px tall with the border), a tag is its text and 5 + 5 padding, 13 px tall, where srTagLayout puts it, right-aligned 6 px from the edge. */
        const textW = (text: string, size: number): number => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = (kc as any).utils?.calcTextWidth?.(text, size, '700');
          return typeof w === 'number' && isFinite(w) ? w : text.length * size * 0.62;
        };
        const LINE_LABEL_H = 14 + 2;
        const lineLabelW = (text: string) => textW(text, 10) + 8 + 2;
        /* WHERE THE STRATEGY'S PRICE LABELS ("Wrong if", Entry, Target) ARE DRAWN, ONE FUNCTION FOR THE LABELS AND FOR THE LINE NAMES (PM 2026-12-28, QA cell
           arena-label-gap-1228: "Wrong if" lay over "EMA 200" by the same 40.8 x 6 px with and without the first fix). The labels were placed by the keep-apart pass
           and THEN the S/R tag step, which can move a label up, down or left; the names were given a copy of the keep-apart pass only, so where a tag moved a
           label the names kept clear of a place it no longer was. Now both read this: every level of the strategy in the pane, at its line, kept apart (15 px,
           inside the pane), then the tag step on the drawn boxes. Returned by level index (the prices order): the label's x, its baseline and its drawn box, or
           null for a level outside the visible prices (its label sits at the pane edge). The price labels are placed first; the names give way to them. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const levelLabelLayout = (chart: any, lv: { prices: number[]; fromTss: number[]; texts: string[] } | undefined, paneH: number, W: number, px: string): Array<{ x: number; base: number; box: PaneBox; hidden?: boolean } | null> => {
          if (!lv || !chart) return [];
          /* A NAME NEVER HANGS HALF OFF THE PANE (PM, 1 Jan 2027: the AI read's "Cancels" level a few pixels under the top edge had its name cut in half).
             A line with no room above it for its name gets the name below it; near the bottom edge the name above the line has room. LO is the lowest
             baseline whose whole label is inside the pane. */
          const GAP = 15, LO = LINE_LABEL_H + 1, HI = paneH - 4;
          const items: Array<{ k: number; y: number; oy: number; ox: number }> = [];
          for (let k = 0; k < lv.prices.length; k++) {
            const o = chart.convertToPixel?.({ timestamp: lv.fromTss[k], value: lv.prices[k] }, { paneId: 'candle_pane' });
            const q = Array.isArray(o) ? o[0] : o;
            if (!q || typeof q.y !== 'number' || !isFinite(q.y) || q.y < 0 || q.y > paneH) continue;
            const below = q.y - 3 < LO;   // no room above the line: the name goes under it
            items.push({ k, y: below ? Math.min(paneH - 4, q.y + 3 + LINE_LABEL_H - 1) : q.y - 3, oy: q.y, ox: typeof q.x === 'number' && isFinite(q.x) ? Math.max(0, q.x) : 0 });
          }
          items.sort((p1, p2) => p1.y - p2.y || p1.k - p2.k);
          for (let i = 0; i < items.length; i++) items[i].y = Math.max(LO, i === 0 ? items[i].y : Math.max(items[i].y, items[i - 1].y + GAP));
          for (let i = items.length - 1; i >= 0; i--) items[i].y = Math.min(items[i].y, i === items.length - 1 ? HI : items[i + 1].y - GAP);
          const out: Array<{ x: number; base: number; box: PaneBox; hidden?: boolean } | null> = lv.prices.map(() => null);
          const tagC = srTagCenters(chart, srTagsOf(chart));
          const reached = (cy: number) => tagC.some(tc => Math.abs(cy - tc) < SR_TAG_APART_PX);
          /* a label is its text, 4 + 4 padding and a 1 px border; drawn left-aligned at x with its bottom on the baseline */
          const boxAt = (x: number, base: number, k: number): PaneBox => ({ x, y: base - (LINE_LABEL_H - 1), w: lineLabelW(lv.texts[k] ?? ''), h: LINE_LABEL_H });
          const stack: StackLabel[] = items.map(q => ({
            x: Math.min(W - 6, Math.max(6, q.ox + 6)), cy: q.y - (LINE_LABEL_H / 2 - 1), w: lineLabelW(lv.texts[q.k] ?? ''), h: LINE_LABEL_H,
            touched: reached(q.oy - 3 - BOX_HALF_H) || reached(q.y - BOX_HALF_H), lineY: () => q.oy, minX: 1,
          }));
          /* the tag step (PM 2026-12-27): a label a tag reaches keeps its place if its box is clear, else moves at most one label height up or down, else left
             along its line; labels no tag reaches stay exactly where the pass put them */
          const drawnTags = srTagBoxesDrawn(chart, W, paneH, px);
          const steps = tagC.length ? stepClearOfTags(stack, drawnTags, paneH) : null;
          /* CC fault 1: then the fixed places (the live mark, the box's words and the box itself): up, down or left of them, else the label is left out */
          const fixed = fixedPlacesOf ? fixedPlacesOf(chart, W, paneH, true) : [];
          /* ROW 353 (PM, 1 Jan): then the other drawn marks, past and forming (strategyMarkBoxes; the live one is already a fixed place): up, down or
             along its own line, else it stays where it was. A past mark never takes a label away. The labels after this one are counted at their
             places from the steps above, so a label never steps onto a neighbour's place when levels lie close together. */
          const marks = strategyMarkBoxes(chart);
          const plannedBox = (j: number): PaneBox => {
            const sj = steps?.[j];
            return sj && sj.moved !== 'kept' ? boxAt(sj.x, sj.cy + (LINE_LABEL_H / 2 - 1), items[j].k) : boxAt(stack[j].x, items[j].y, items[j].k);
          };
          const placedBoxes: PaneBox[] = [];
          items.forEach((q, i) => {
            const st = steps?.[i];
            const moved = st && st.moved !== 'kept';
            let x = moved ? st.x : stack[i].x, base = moved ? st.cy + (LINE_LABEL_H / 2 - 1) : q.y;
            const w = lineLabelW(lv.texts[q.k] ?? '');
            if (fixed.length) {
              const cy = base - (LINE_LABEL_H / 2 - 1);
              const at = stepClearOfFixed({ x, cy, w, h: LINE_LABEL_H, lineY: () => q.oy, minX: 1 }, fixed, [...placedBoxes, ...drawnTags], W, paneH);
              if (!at) { out[q.k] = { x, base, box: boxAt(x, base, q.k), hidden: true }; return; }
              x = at.x; base = at.cy + (LINE_LABEL_H / 2 - 1);
            }
            if (marks.length) {
              const later: PaneBox[] = [];
              for (let j = i + 1; j < items.length; j++) later.push(plannedBox(j));
              const cy0 = base - (LINE_LABEL_H / 2 - 1);
              const at = stepClearOfMarks({ x, cy: cy0, w, h: LINE_LABEL_H, lineY: () => q.oy, minX: q.ox }, marks, fixed, [...placedBoxes, ...later, ...drawnTags], W, paneH);
              if (at) {
                const stepped = at.x !== x || at.cy !== cy0;
                x = at.x; base = at.cy + (LINE_LABEL_H / 2 - 1);
                /* ROW 358: a label that stepped onto the chart's lowest- or highest-price number slides right past it, same height, where that is free */
                if (stepped) {
                  const numbers = [lowMarkBox(chart, W, 'low'), lowMarkBox(chart, W, 'high')].filter((b): b is PaneBox => b !== null);
                  const past = numbers.length ? slidePastNumber(boxAt(x, base, q.k), numbers, [...marks, ...fixed, ...placedBoxes, ...later, ...drawnTags], W) : null;
                  if (past) x = past.x;
                }
              }
            }
            out[q.k] = { x, base, box: boxAt(x, base, q.k) };
            placedBoxes.push(boxAt(x, base, q.k));
          });
          return out;
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const srTagBoxes = (chart: any, paneW: number, px: string): PaneBox[] => {
          /* the tags' places BEFORE their step clear of the fixed places. Read by the trade box: its words ARE fixed places the tags step around, so the box
             cannot read the stepped tags (that would ask the box's words of itself). The line names read srTagBoxesDrawn. */
          const out: PaneBox[] = [];
          for (const [price, base] of srTagLayout(chart, srTagsOf(chart))) {
            const tw = Math.max(textW(`R ${px}${fmtPx(price)}`, 9), textW(`S ${px}${fmtPx(price)}`, 9)) + 10;
            out.push({ x: paneW - 6 - tw, y: base - SR_TAG_H, w: tw, h: SR_TAG_H });
          }
          return out;
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const srTagBoxesDrawn = (chart: any, paneW: number, paneH: number, px: string): PaneBox[] =>
          /* the tags where they are DRAWN (placedSrTags), so a name keeps clear of a tag that moved, not of the place it left (QA 31 Dec, VWAP reclaim 1280) */
          [...placedSrTags(chart, paneW, paneH, px, txt => textW(txt, 9)).values()].filter((b): b is PaneBox => !!b);
        /* WHERE THE TRADE BOX'S LABELS ARE DRAWN, ONE FUNCTION FOR THE BOX AND FOR THE LINE NAMES (PM 2026-12-28, QA's cross cells: "Stop $9600.00 (-3.87%)"
           lay over "EMA 200", and the Stop label over the tag "S $10,017"). The box worked its labels out inside its own drawing, so nothing else could see
           them; now the box draws from this, and the line names give way to its label boxes as they do to the price labels. Order: the S/R tags first, then
           the price and box labels, then the names. The places are the box's own rules (apart from the entry, on their own side, pinned to the pane edge,
           Entry and R:R between Stop and Target), plus one more: a Target or Stop label whose DRAWN box meets a drawn S/R tag moves clear of it, on its
           own side of the entry and inside the pane; if no such place exists it stays where it was. */
        type BoxLabelOut = { key: 'target' | 'stop' | 'entry' | 'rr'; text: string; x: number; y: number; align: 'left' | 'right'; baseline: 'top' | 'bottom'; color: 'green' | 'red' | 'ink'; box: PaneBox };
        type BoxData = { hasTarget: boolean; targetText: string; entryText: string; stopText: string; rrText: string; entryLabelled?: boolean; outside?: boolean; px?: string; long?: boolean };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const positionBoxLayout = (chart: any, e: { x: number; y: number }, t: { x: number; y: number } | undefined, sPt: { x: number; y: number }, w: number, H: number, d: BoxData) => {
          const narrow = w < 460;
          const x0e = Math.max(0, e.x);
          let x1 = Math.min(w - 4, x0e + Math.max(110, w * 0.35));
          let outLab = false;
          if (d.outside && !narrow) { const xo = Math.min(w - 4 - 150, x0e + Math.max(110, w * 0.35)); if (xo - x0e >= 40) { x1 = xo; outLab = true; } }
          const tagC = srTagCenters(chart, srTagsOf(chart));
          if (d.entryLabelled) tagC.push(e.y - 9);
          const tagBoxes = srTagBoxes(chart, w, d.px ?? '$');
          const APART_PX = BOX_LABEL_APART_PX;
          const apart = (y: number, outward: 1 | -1): number => (Math.abs(y - e.y) >= APART_PX ? y : Math.min(H - 10, Math.max(10, e.y + outward * APART_PX)));
          const keepSide = (y: number, above: boolean): number => above ? Math.max(10, Math.min(y, e.y - APART_PX)) : Math.min(H - 4, Math.max(y, e.y + APART_PX));
          const pin = (y: number, text: string, short: string): { y: number; text: string } => {
            if (y < 10) return { y: 10, text: `${text} ↑` };
            if (y > H - 10) return { y: H - 10, text: `${text} ↓` };
            void short;   // CC fault 2 (PM 31 Dec): whole words on every width, as the Target always was; the single letters are gone
            return { y, text };
          };
          const lx = outLab ? x1 + 6 : x1 - 4, lalign: 'left' | 'right' = outLab ? 'left' : 'right';
          /* the drawn box of a box text: the glyph box (BOX_GLYPH_H tall, BOX_TEXT_PAD above and below) and BOX_TEXT_PAD_X each side */
          const drawn = (text: string, x: number, y: number, align: 'left' | 'right', baseline: 'top' | 'bottom'): PaneBox => {
            const tw = textW(text, 10) + 2 * BOX_TEXT_PAD_X, th = BOX_GLYPH_H + 2 * BOX_TEXT_PAD;
            return { x: align === 'left' ? x : x - tw, y: baseline === 'top' ? y : y - th, w: tw, h: th };
          };
          const meets = (a: PaneBox, b: PaneBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          /* A TARGET OR STOP LABEL STAYS NEAR ITS LINE (PM 2026-12-28, QA's cross Sell at 1280: the Stop label sat 62 px from its own line after moving clear
             of the S/R tags). It is never left out: it is a level the customer acts on. The order:
               1. its place as before (apart from the entry, on its own side), kept if its glyph centre is within 30 px of its line, else its line's height;
               2. clear of the drawn tags: the nearest height within 30 px of its line, on its own side of the entry and inside the pane;
               3. none: at its line's height, moved left along the line until its box is clear of the tags, inside the pane;
               4. none: at its line's height, over the tag.
             A label pinned to the pane's edge (its level is outside the visible prices) keeps its arrow and its place, as before. */
          const MAX_FROM_LINE = 30;
          const th = BOX_GLYPH_H + 2 * BOX_TEXT_PAD;
          const centre = (y: number, baseline: 'top' | 'bottom') => (baseline === 'top' ? y + th / 2 : y - th / 2);
          const atLine = (lineY: number, baseline: 'top' | 'bottom') => (baseline === 'top' ? lineY - th / 2 : lineY + th / 2);
          /* `avoid`: drawn box labels already placed (the Stop is given the Target's box: the two never lie on each other) */
          const clearAt = (text: string, x: number, y: number, baseline: 'top' | 'bottom', avoid: PaneBox[] = []) => { const b = drawn(text, x, y, lalign, baseline); return !tagBoxes.some(tb => meets(b, tb)) && !avoid.some(ab => meets(b, ab)); };
          const placeLevel = (text: string, y0: number, baseline: 'top' | 'bottom', above: boolean, lineY: number, pinned: boolean, avoid: PaneBox[] = []): { x: number; y: number } => {
            if (pinned) return { x: lx, y: y0 };
            const near = (yy: number) => Math.abs(centre(yy, baseline) - lineY) <= MAX_FROM_LINE;
            const top = (yy: number) => (baseline === 'top' ? yy : yy - th);
            const inPane = (yy: number) => top(yy) >= 2 && top(yy) + th <= H - 2;
            const ownSide = (yy: number) => (above ? yy <= e.y - APART_PX : yy >= e.y + APART_PX);
            const y1 = near(y0) ? y0 : atLine(lineY, baseline);
            if (clearAt(text, lx, y1, baseline, avoid)) return { x: lx, y: y1 };
            const cands: number[] = [];
            for (const tb of [...tagBoxes, ...avoid]) { cands.push(tb.y - th - 1 + (baseline === 'top' ? 0 : th)); cands.push(tb.y + tb.h + 1 + (baseline === 'top' ? 0 : th)); }
            const ok = cands.filter(yy => near(yy) && inPane(yy) && ownSide(yy) && clearAt(text, lx, yy, baseline, avoid)).sort((p1, p2) => Math.abs(p1 - y1) - Math.abs(p2 - y1));
            if (ok.length) return { x: lx, y: ok[0] };
            const yl = atLine(lineY, baseline);
            for (let x = lx - 4; drawn(text, x, yl, lalign, baseline).x >= 2; x -= 4) if (clearAt(text, x, yl, baseline, avoid)) return { x, y: yl };
            /* nothing clear of the tags: still clear of `avoid`, the nearest height within 30 px of its line inside the pane (a tag may be under it, never the other label) */
            if (avoid.length) {
              for (let dd = 0; dd <= MAX_FROM_LINE; dd++) for (const sg of [1, -1]) { const yy = yl + sg * dd; if (inPane(yy) && !avoid.some(ab => meets(drawn(text, lx, yy, lalign, baseline), ab))) return { x: lx, y: yy }; }
            }
            return { x: lx, y: yl };
          };
          const labels: BoxLabelOut[] = [];
          let targetLabel: BoxLabel | null = null;
          if (d.hasTarget && t && [t.x, t.y].every(isFinite)) {
            /* THE TARGET'S SIDE IS THE TRADE'S (PM 31 Dec, QA label-gap 1a-ema100-last: entry and target on one pixel row read the target as "below", the Stop's side, and both labels took one place) */
            const up = d.long != null ? d.long : t.y < e.y, bl: 'top' | 'bottom' = up ? 'top' : 'bottom';
            const tp = pin(apart(up ? t.y + 3 : t.y - 3, up ? -1 : 1), d.targetText, 'T');
            const pinned = tp.text !== d.targetText;
            const at = placeLevel(tp.text, keepSide(clearOfSrTags(tp.y, up ? BOX_HALF_H : -BOX_HALF_H, tagC, 10, H - 4), up), bl, up, t.y, pinned);
            targetLabel = { y: at.y, hang: up, above: up };
            labels.push({ key: 'target', text: tp.text, x: at.x, y: at.y, align: lalign, baseline: bl, color: 'green', box: drawn(tp.text, at.x, at.y, lalign, bl) });
          }
          /* the Stop's side is the trade's too (a long's stop is below the entry), and its label keeps clear of the Target's drawn box */
          const sUp = d.long != null ? !d.long : sPt.y < e.y, sbl: 'top' | 'bottom' = sUp ? 'top' : 'bottom';
          const sp = pin(apart(!sUp ? sPt.y - 3 : sPt.y + 3, !sUp ? 1 : -1), d.stopText, 'S');
          const sPinned = sp.text !== d.stopText;
          const targetBox = labels.find(l => l.key === 'target')?.box;
          const sAt = placeLevel(sp.text, keepSide(clearOfSrTags(sp.y, !sUp ? -BOX_HALF_H : BOX_HALF_H, tagC, 10, H - 4), sUp), sbl, sUp, sPt.y, sPinned, targetBox ? [targetBox] : []);
          const stopLabel: BoxLabel = { y: sAt.y, hang: sUp, above: sUp };
          labels.push({ key: 'stop', text: sp.text, x: sAt.x, y: sAt.y, align: lalign, baseline: sbl, color: 'red', box: drawn(sp.text, sAt.x, sAt.y, lalign, sbl) });
          /* Entry and R:R sit just right of the box when its labels are outside, else at the entry candle; between Stop and Target (lib/boxLabelPlacement.ts) */
          const ex = (outLab ? x1 + 2 : Math.max(0, e.x)) + 4;
          /* within 30 px of the entry line, or left out (lib/boxLabelPlacement.ts ENTRY_RR_MAX_FROM_LINE) */
          const placed = placeEntryAndRr(clearOfSrTags(e.y - 3, -BOX_HALF_H, tagC, 10, H - 4), clearOfSrTags(e.y + 3, BOX_HALF_H, tagC, 10, H - 4), targetLabel ? [stopLabel, targetLabel] : [stopLabel], H, !d.entryLabelled, tagC, e.y);
          /* CC fault 2: Entry and R:R are whole words with the price. One that would run past the pane's right edge is written as the Target is: right-aligned at
             the box's right side, so it runs left (past the box's left side only when the box is narrower than the words), never past the right edge. */
          const besideBox = (text: string): { x: number; align: 'left' | 'right' } =>
            ex + textW(text, 10) + 2 * BOX_TEXT_PAD_X <= w - 4 ? { x: ex, align: 'left' } : { x: Math.min(w - 4, x1 - 4), align: 'right' };
          if (!d.entryLabelled && placed.entry !== null) { const et = d.entryText; const at = besideBox(et); labels.push({ key: 'entry', text: et, x: at.x, y: placed.entry, align: at.align, baseline: 'bottom', color: 'ink', box: drawn(et, at.x, placed.entry, at.align, 'bottom') }); }
          if (d.rrText && placed.rr !== null) { const at = besideBox(d.rrText); labels.push({ key: 'rr', text: d.rrText, x: at.x, y: placed.rr, align: at.align, baseline: 'top', color: 'ink', box: drawn(d.rrText, at.x, placed.rr, at.align, 'top') }); }
          return { x0: x0e, x1, outLab, labels };
        };
        /* the drawn boxes of the strategy trade box's labels, as the box draws them (for the line names) */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const strategyBoxLabelBoxes = (chart: any, W: number, H: number): PaneBox[] => {
          const out: PaneBox[] = [];
          for (const o of chart?.getOverlays?.({ groupId: 'strategy_box' }) ?? []) {
            const pts = o.points as Array<{ timestamp: number; value: number }> | undefined;
            if (!pts || pts.length < 3) continue;
            const r = chart.convertToPixel(pts, { paneId: 'candle_pane' });
            const c = (Array.isArray(r) ? r : [r]) as Array<{ x?: number; y?: number }>;
            const e = c[0], t = c[1], sP = c[2];
            if (!e || !sP || ![e.x, e.y, sP.x, sP.y].every(v => typeof v === 'number' && isFinite(v))) continue;
            const L = positionBoxLayout(chart, e as { x: number; y: number }, t && isFinite(t.x as number) && isFinite(t.y as number) ? t as { x: number; y: number } : undefined, sP as { x: number; y: number }, W, H, o.extendData as BoxData);
            if (L.x1 <= L.x0) continue;
            for (const lb of L.labels) out.push(lb.box);
          }
          return out;
        };
        /* the live (not past, not forming) strategy mark: its drawn shape (a word box 50 x 18 left of its candle, or the plain arrow) */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const liveMarkBoxes = (chart: any): PaneBox[] => {
          const out: PaneBox[] = [];
          for (const o of chart?.getOverlays?.({ groupId: 'strategy_overlay', name: 'strategyMarker' }) ?? []) {
            const d = o.extendData as StrategyMarkData | undefined;
            if (!d || d.past || d.forming) continue;
            const c = strategyMarkPixel(chart, o);
            if (c) out.push(strategyMarkShape(chart, c, d).box);
          }
          return out;
        };
        /* ROW 344 (PM, 31 Dec, BTC 4h at 1440: "EMA 100" lay 16 x 7 px under the "Sell" word of a past mark, so it read "E..00"): EVERY strategy mark's drawn
           shape, live, forming or past, for the line names to keep off, from strategyMarkShape: the same function the strategyMarker figure draws from. The
           marks never move; the names do. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const strategyMarkBoxes = (chart: any): PaneBox[] => {
          const out: PaneBox[] = [];
          for (const o of chart?.getOverlays?.({ groupId: 'strategy_overlay', name: 'strategyMarker' }) ?? []) {
            const d = o.extendData as StrategyMarkData | undefined;
            const c = d ? strategyMarkPixel(chart, o) : null;   // null: the figure draws nothing there either
            if (d && c) out.push(strategyMarkShape(chart, c, d).box);
          }
          return out;
        };
        /* the trade box's own area (its two coloured rects), for the level labels */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const boxAreas = (chart: any, W: number, H: number): PaneBox[] => {
          const out: PaneBox[] = [];
          for (const o of chart?.getOverlays?.({ groupId: 'strategy_box' }) ?? []) {
            const pts = o.points as Array<{ timestamp: number; value: number }> | undefined;
            if (!pts || pts.length < 3) continue;
            const r = chart.convertToPixel(pts, { paneId: 'candle_pane' });
            const c = (Array.isArray(r) ? r : [r]) as Array<{ x?: number; y?: number }>;
            const ys = [c[0]?.y, (o.extendData as BoxData)?.hasTarget ? c[1]?.y : undefined, c[2]?.y].filter((v): v is number => typeof v === 'number' && isFinite(v));
            const e = c[0], sP = c[2];
            if (!e || !sP || ys.length < 2 || typeof e.x !== 'number' || !isFinite(e.x)) continue;
            const L = positionBoxLayout(chart, e as { x: number; y: number }, c[1] && isFinite(c[1].x as number) && isFinite(c[1].y as number) ? c[1] as { x: number; y: number } : undefined, sP as { x: number; y: number }, W, H, o.extendData as BoxData);
            if (L.x1 <= L.x0) continue;
            const top = Math.max(0, Math.min(...ys)), bot = Math.min(H, Math.max(...ys));
            out.push({ x: L.x0, y: top, w: L.x1 - L.x0, h: Math.max(1, bot - top) });
          }
          return out;
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        fixedPlacesOf = (chart: any, W: number, H: number, withBoxArea: boolean): PaneBox[] => [
          ...liveMarkBoxes(chart), ...strategyBoxLabelBoxes(chart, W, H), ...(withBoxArea ? boxAreas(chart, W, H) : []),
        ];
        /* ROW 350 (PM 31 Dec, QA picture label-gap-true-1a-signal-390): the box's caption (bottom left) lay over the number of the chart's lowest price on a phone.
           The caption gives way to that number only. Three parts:
             1. where each strategy line's name, level label, zone label and the read band's label is DRAWN, noted by the overlay that draws it at every paint (noteDrawnTexts): their
                places come out of long per-line steps, so the caption reads the answer instead of working it out again. The box paints last (BOX_Z_LEVEL), so
                in one paint the names are already noted;
             2. the lowest-price number's WHOLE drawn box (lowMarkBox): klinecharts draws it itself, at the lowest low of the visible candles, its arrow and
                its 10 px text to the right of the candle on the left half of the chart and to the left of it on the right half;
             3. the caption's place (captionPlace): where it always was, unless its box meets the number's; then one row up, else to the right of the number,
                each only where it meets no line name, no label of the box (Stop among them), no status word, no GEX tag, no Buy / Sell mark, no S/R tag
                and not the number; else where it always was. */
        const drawnTexts = new WeakMap<object, Map<string, PaneBox[]>>();
        /* the drawn box of a text figure, as klinecharts measures it (getTextRect: padding + text + padding wide, padding + size + padding tall) and its border */
        const textFigureBox = (attrs: Record<string, unknown>, styles: Record<string, unknown> | undefined): PaneBox | null => {
          const s = styles ?? {};
          const num = (v: unknown, dflt: number) => (typeof v === 'number' && isFinite(v) ? v : dflt);
          const x = num(attrs.x, NaN), y = num(attrs.y, NaN), text = typeof attrs.text === 'string' ? attrs.text : '';
          if (!isFinite(x) || !isFinite(y) || !text) return null;
          const size = num(s.size, 12), bd = num(s.borderSize, 0);
          const w = num(s.paddingLeft, 0) + textW(text, size) + num(s.paddingRight, 0) + 2 * bd;
          const h = num(s.paddingTop, 0) + size + num(s.paddingBottom, 0) + 2 * bd;
          const align = attrs.align, baseline = attrs.baseline;
          const bx = align === 'right' || align === 'end' ? x - w : align === 'center' ? x - w / 2 : x;
          const by = baseline === 'bottom' ? y - h : baseline === 'middle' ? y - h / 2 : y;
          return { x: bx, y: by, w, h };
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const noteDrawnTexts = <A extends { chart: any; overlay: any }>(draw: (a: A) => Array<Record<string, unknown>>) => (a: A): Array<Record<string, unknown>> => {
          const figs = draw(a);
          if (a.chart && a.overlay?.id != null) {
            let m = drawnTexts.get(a.chart);
            if (!m) { m = new Map(); drawnTexts.set(a.chart, m); }
            m.set(String(a.overlay.id), figs.flatMap((f) => { const b = f.type === 'text' ? textFigureBox((f.attrs ?? {}) as Record<string, unknown>, f.styles as Record<string, unknown> | undefined) : null; return b ? [b] : []; }));
          }
          return figs;
        };
        /* the noted boxes of the strategy overlays that still exist and show (an overlay removed since its last paint is forgotten) */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const drawnStrategyTexts = (chart: any): PaneBox[] => {
          const m = chart ? drawnTexts.get(chart) : undefined;
          if (!m) return [];
          const live = new Set<string>();
          for (const name of ['strategyPolyline', 'strategyLevelLine', 'strategyZone', 'readBand', 'patternShape']) for (const o of chart.getOverlays?.({ name }) ?? []) if (o?.visible !== false) live.add(String(o.id));
          for (const id of [...m.keys()]) if (!live.has(id)) m.delete(id);
          return [...m.values()].flat();
        };
        /* the lowest-price number klinecharts draws (CandleHighLowPriceView): arrow, bent line and text, from the same candles, styles and formatting */
        /* ROW 358: the same for the highest-price number (side 'high'), as the library draws it: at the first highest high, its text above the high when
           the low is drawn below it. The low's answer is unchanged. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lowMarkBox = (chart: any, W: number, side: 'low' | 'high' = 'low'): PaneBox | null => {
          const pm = chart?.getStyles?.()?.candle?.priceMark;
          const ps = side === 'high' ? pm?.high : pm?.low;
          if (!pm?.show || !ps?.show) return null;
          const list = chart.getDataList?.() ?? [];
          const vr = chart.getVisibleRange?.();
          if (!vr || !list.length) return null;
          let hi = -Infinity, lo = Infinity, li = -1, hiI = -1;
          for (let i = Math.max(0, vr.realFrom ?? vr.from ?? 0); i < Math.min(list.length, vr.realTo ?? vr.to ?? 0); i++) {
            const k = list[i];
            if (!k || !isFinite(k.high) || !isFinite(k.low)) continue;
            if (k.high > hi) { hi = k.high; hiI = i; }   // the first highest candle, as the library keeps it
            if (k.low < lo) { lo = k.low; li = i; }   // the first lowest candle, as the library keeps it
          }
          if (li < 0) return null;
          const pick = (r: unknown) => (Array.isArray(r) ? r[0] : r) as { x?: number; y?: number } | undefined;
          const own = side === 'high' ? { i: hiI, v: hi } : { i: li, v: lo };
          const p = pick(chart.convertToPixel?.({ dataIndex: own.i, value: own.v }, { paneId: 'candle_pane' }));
          const hy = pick(chart.convertToPixel?.({ value: side === 'high' ? lo : hi }, { paneId: 'candle_pane' }))?.y;
          if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) return null;
          /* the library: the low's text below the low when the high is drawn above it; the high's text above the high when the low is drawn below it */
          const down = side === 'high' ? !(typeof hy === 'number' && p.y < hy) : typeof hy === 'number' && hy < p.y;
          const o0 = down ? 2 : -2, o1 = down ? 5 : -5;
          const tipY = p.y + o0, textY = tipY + o1;
          const prec = chart.getSymbol?.()?.pricePrecision ?? 2;
          const sep = chart.getThousandsSeparator?.(), fold = chart.getDecimalFold?.();
          const raw = own.v.toFixed(prec);
          const txt = fold?.format ? fold.format(sep?.format ? sep.format(raw) : raw) : (sep?.format ? sep.format(raw) : raw);
          const size = typeof ps.textSize === 'number' ? ps.textSize : 12, off = typeof ps.textOffset === 'number' ? ps.textOffset : 5;
          const tw = textW(txt, size);
          const right = p.x > W / 2;
          const tx0 = right ? p.x - 5 - off - tw : p.x + 5 + off;
          const x0 = Math.min(tx0, p.x - 2), x1 = Math.max(tx0 + tw, p.x + 2);
          const y0 = Math.min(tipY, tipY + o0, textY - size / 2), y1 = Math.max(tipY, tipY + o0, textY + size / 2);
          return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        };
        /* the MAX PAIN and flip tags of gexLevelLine, as that overlay draws them: at the left edge (x 6), 3 px (plus its labelYOffset) above its line, baseline bottom,
           9 px text with 5 / 2 px padding; a line above the pane draws nothing */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const gexTagBoxes = (chart: any): PaneBox[] => {
          const out: PaneBox[] = [];
          for (const o of chart?.getOverlays?.({ name: 'gexLevelLine' }) ?? []) {
            if (o?.visible === false) continue;
            const g = o.extendData as { gexType?: 'maxpain' | 'flip'; price?: number; labelYOffset?: number; px?: string } | undefined;
            const pt = (o.points as Array<{ timestamp?: number; value?: number }> | undefined)?.[0];
            if (!g || !pt || typeof pt.value !== 'number' || typeof g.price !== 'number') continue;
            const r = chart.convertToPixel?.({ value: pt.value }, { paneId: 'candle_pane' });
            const y = (Array.isArray(r) ? r[0] : r)?.y;
            if (typeof y !== 'number' || !isFinite(y) || y < 0) continue;
            const text = `${g.gexType === 'maxpain' ? 'MAX PAIN' : 'γ FLIP'} ${g.px ?? '$'}${fmtPx(g.price)}`;
            const b = textFigureBox({ x: 6, y: y - 3 - (g.labelYOffset ?? 0), text, align: 'left', baseline: 'bottom' }, { size: 9, paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2 });
            if (b) out.push(b);
          }
          return out;
        };
        const CAPTION_ROW = 14;   // the status word's row above the caption (y H - 20 against H - 6)
        /* a place must not meet: the number, the box's labels and status word (`others`), the strategy's line names and level, zone and band labels, the GEX
           tags (MAX PAIN, flip), every Buy / Sell mark of the strategy (past ones too) and the S/R tags where they are drawn */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const captionPlace = (chart: any, text: string, W: number, H: number, others: PaneBox[], px: string): { x: number; y: number } => {
          const home = { x: 6, y: H - 6 };
          const th = BOX_GLYPH_H + 2 * BOX_TEXT_PAD, cw = textW(text, 10) + 2 * BOX_TEXT_PAD_X;
          const boxAt = (x: number, yb: number): PaneBox => ({ x, y: yb - th, w: cw, h: th });
          const meets = (a: PaneBox, b: PaneBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          const mark = chart ? lowMarkBox(chart, W) : null;
          if (!mark || !meets(boxAt(home.x, home.y), mark)) return home;   // nothing in its way: it does not move
          const taken = [mark, ...others, ...drawnStrategyTexts(chart), ...gexTagBoxes(chart), ...strategyMarkBoxes(chart), ...srTagBoxesDrawn(chart, W, H, px)];
          const free = (x: number, yb: number) => { const b = boxAt(x, yb); return b.y >= 2 && b.x >= 2 && b.x + b.w <= W - 4 && !taken.some(o => meets(b, o)); };
          if (free(home.x, home.y - CAPTION_ROW)) return { x: home.x, y: home.y - CAPTION_ROW };
          const rx = mark.x + mark.w + 6;
          if (free(rx, home.y)) return { x: rx, y: home.y };
          return home;   // both places taken: it stays where it is
        };
        const base = { totalStep: 1, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'strategyLevelLine',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: noteDrawnTexts(({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { role, text, prices, rank, slotBase, fromTss, texts, px } = overlay.extendData as { role: string; text: string; prices?: number[]; rank?: number; slotBase?: number; fromTss?: number[]; texts?: string[]; px?: string };
            const c = coordinates[0];
            if (!c || !isFinite(c.x) || !isFinite(c.y)) return [];
            /* A LEVEL OFF THE VISIBLE PRICE WINDOW STILL SHOWS (QA drawings audit #1263, 390 px 4h: the EMA 50 / 200 levels sat above the visible prices and the strategy drew nothing in view): its label, with its price, goes to the pane edge it lies beyond, with an arrow, stacked with the other off-window labels on that edge. */
            const paneH = bounding?.height ?? 300;
            if (c.y < 0 || c.y > paneH) {
              const above = c.y < 0;
              let slot = slotBase ?? 0;
              if (prices && rank != null && chart) {
                for (let k = 0; k < prices.length; k++) {
                  if (k === rank) continue;
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const o = (chart as any).convertToPixel?.({ value: prices[k] }, { paneId: 'candle_pane' });
                  const oy = Array.isArray(o) ? o[0]?.y : o?.y;
                  if (typeof oy === 'number' && isFinite(oy) && (above ? oy < 0 : oy > paneH) && (k < rank)) slot++;
                }
              }
              return [{ type: 'text', attrs: { x: (bounding?.width ?? 9999) - 6, y: clearOfSrTags(above ? 12 + slot * 17 : paneH - 12 - slot * 17, above ? BOX_HALF_H : -BOX_HALF_H, srTagCenters(chart, srTagsOf(chart)), 4, paneH - 4), text: `${text} ${above ? '↑' : '↓'}`, align: 'right', baseline: above ? 'top' : 'bottom' }, styles: labelStyles(roleInk(role)) }];
            }
            /* LABELS THAT COLLIDE ARE KEPT APART, INSIDE THE PANE (PM ruling #2372; QA matrix 2026-12-21: "Range high", "NY open" and "Range low" printed on top of each other on 82 of 1,373 cells). Every level of this strategy that sits in the pane gets the label place just above its line; the places are then
               pushed apart to at least 15 px, downward from the top and, if that runs past the bottom, upward from the bottom, never leaving the pane. The old rule lifted a label 15 px per close lower level, and near the top of the pane the lift was clamped to the same y for all of them. */
            /* the same edge rule as levelLabelLayout: no room above the line for its name, the name stands below it */
            let labelBase = c.y - 3 < LINE_LABEL_H + 1 ? Math.min(paneH - 4, c.y + 3 + LINE_LABEL_H - 1) : c.y - 3;
            let keptApart = false;
            let noLabel = false;
            const x0 = Math.max(0, c.x), x1 = bounding?.width ?? 9999;
            let labelX = Math.min(x1 - 6, Math.max(6, x0 + 6));
            const tagC = srTagCenters(chart, srTagsOf(chart));
            /* its place is the shared layout's (levelLabelLayout above): keep-apart, then the tag step, the same answer the line names give way to */
            if (prices && rank != null && chart && fromTss && texts) {
              const mine = levelLabelLayout(chart, { prices, fromTss, texts }, paneH, x1, px ?? '$')[rank];
              if (mine) { labelBase = mine.base; labelX = mine.x; keptApart = true; }
              if (mine?.hidden) noLabel = true;   // CC fault 1: no free place beside the fixed places, so only the line is drawn
            }
            if (x0 >= x1) return [];
            const ink = roleInk(role);
            const lineFig = { type: 'line', attrs: { coordinates: [{ x: x0, y: c.y }, { x: x1, y: c.y }] }, styles: { style: role === 'confirm' || role === 'ref' ? 'solid' : 'dashed', color: ink, size: role === 'ref' ? 1 : 1.5, dashedValue: [5, 3] } };
            if (noLabel) return [lineFig];
            return [
              lineFig,
              { type: 'text', attrs: { x: labelX, y: keptApart ? labelBase : clearOfSrTags(labelBase, -BOX_HALF_H, tagC, 10, paneH - 4), text, align: 'left', baseline: 'bottom' }, styles: labelStyles(ink) },
            ];
          }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'strategyZone',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: noteDrawnTexts(({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { kind, text, priceText, slot } = overlay.extendData as { kind: 'supply' | 'demand'; text: string; priceText?: string; slot?: number };
            const a = coordinates[0], b = coordinates[1];
            if (!a || !b || ![a.x, a.y, b.x, b.y].every(isFinite)) return [];
            const x0 = Math.max(0, Math.min(a.x, b.x)), x1 = Math.min(bounding?.width ?? 9999, Math.max(a.x, b.x));
            const y0 = Math.min(a.y, b.y), h = Math.abs(a.y - b.y);
            const inkZ = resolveCssColor(kind === 'demand' ? 'var(--green)' : 'var(--red)');
            /* A ZONE THAT ENDS LEFT OF THE VISIBLE CANDLES STILL SHOWS (QA drawings audit #1263, fair value gap 390 px 4h: the latest gap is older than the bars in view): its label, with its price, sits at the left edge at the zone's height, with an arrow. */
            if (x1 <= x0) {
              const leftOf = Math.max(a.x, b.x) < 0;
              const paneH0 = bounding?.height ?? 300;
              if (!text || !leftOf) return [];
              return [{ type: 'text', attrs: { x: 4, y: Math.min(paneH0 - 10, Math.max(10, y0 + h / 2)), text: `← ${text}${priceText ? ' ' + priceText : ''}`, align: 'left', baseline: 'middle' }, styles: { ...groundTextStyle(), color: inkZ, size: 10, weight: '700' } }];
            }
            const ink = inkZ;
            /* A LABELLED ZONE OFF THE VISIBLE PRICE WINDOW STILL SHOWS (QA drawings audit #1263: at 390 px the supply zone sat above the visible prices, so the strategy drew nothing in view): its label goes to the pane edge it lies beyond, with its price and an arrow, the same idea as the Target / Stop labels. Unlabelled zones (the S/R bands) are left alone. */
            const paneH = bounding?.height ?? 300, yBottom = y0 + Math.max(h, 1);
            if (text && (yBottom < 0 || y0 > paneH)) {
              const above = yBottom < 0, off = 10 + (slot ?? 0) * 12;
              return [{ type: 'text', attrs: { x: x1 - 4, y: clearOfSrTags(above ? Math.min(paneH - 10, off) : Math.max(10, paneH - off), above ? BOX_HALF_H : -BOX_HALF_H, srTagCenters(chart, srTagsOf(chart)), 4, paneH - 4), text: `${text}${priceText ? ' ' + priceText : ''} ${above ? '↑' : '↓'}`, align: 'right', baseline: above ? 'top' : 'bottom' }, styles: { ...groundTextStyle(), color: ink, size: 10, weight: '700' } }];
            }
            /* THE LABEL SITS AT THE ZONE'S FAR EDGE, RIGHT END (#1263 box 9, then box 91). The Buy / Sell triangle of the signal candle sits on the PRICE side of the zone (a long's marker is below the candle's low, which is
               just above a demand zone's top), so a label above a demand zone's top covered it (box 91, "Demand" on top of the Buy marker). Demand: under the BOTTOM edge, right-aligned. Supply mirrors it: above the TOP
               edge, right-aligned. Neither covers the marker, which is on the other side. */
            const demand = kind === 'demand';
            /* CC (QA 31 Dec, supply/demand BTC 15m: "Supply" touched "Stop $49,428"): the zone's word takes the same last step as the other labels, up, down or
               left of the live mark and the box's words, else it is left out (the zone stays) */
            let zx = x1 - 4, zy = demand ? y0 + Math.max(h, 1) + 3 : y0 - 3, zShow = !!text;
            const zw = text ? textW(text, 10) + 2 * BOX_TEXT_PAD_X : 0;
            /* A NAME WIDER THAN ITS ZONE (row 361, PM 1 Jan 2027: a 15 px fair value gap on BTC 4h had its name run 60 px left over the candles): it starts at
               the zone's left edge and runs right, where the zone ends at the last candle and the space is free, if it fits before the pane's right edge;
               else it stays right-aligned as before. The step clear of the fixed labels below still follows. Kept as the text's right end, so the figure is unchanged. */
            if (text && zw > x1 - x0 && x0 + 2 + zw <= (bounding?.width ?? 9999) - 2) zx = x0 + 2 + zw;
            if (text && chart && fixedPlacesOf) {
              const fixed = fixedPlacesOf(chart, bounding?.width ?? 9999, paneH, false);
              if (fixed.length) {
                const zh = BOX_GLYPH_H + 2 * BOX_TEXT_PAD;
                const cy = demand ? zy + zh / 2 : zy - zh / 2, edgeY = demand ? y0 + Math.max(h, 1) : y0;
                const at = stepClearOfFixed({ x: zx - zw, cy, w: zw, h: zh, lineY: () => edgeY, minX: Math.max(1, x0) }, fixed, [], bounding?.width ?? 9999, paneH);
                if (!at) zShow = false; else { zx = at.x + zw; zy = demand ? at.cy - zh / 2 : at.cy + zh / 2; }
              }
            }
            return [
              { type: 'rect', attrs: { x: x0, y: y0, width: x1 - x0, height: Math.max(h, 1) }, styles: { style: 'stroke_fill', color: withAlpha(ink, 0.14), borderColor: ink, borderSize: 1 } },
              /* NO TEXT FIGURE FOR AN UNLABELLED ZONE (the Draw Structure box's S/R bands are created with text ''): an empty text was drawn anyway, and klinecharts gave it its default blue chip, an 8 x 18 px blue bar at the right end of every band (PM 2026-12-24, seen left of the box labels in the SELL picture). */
              ...(text && zShow ? [{ type: 'text', attrs: { x: zx, y: zy, text, align: 'right', baseline: demand ? 'top' : 'bottom' }, styles: { ...groundTextStyle(), color: ink, size: 10, weight: '700' } }] : []),
            ];
          }),
        });
        /* THE LIQUIDITY BAND A READ NAMES (owner 2026-12-21): a light amber band across the pane between the two prices of the read's own "where liquidations cluster" text, labelled at its left edge. Two points: its high and its low. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, totalStep: 2, name: 'readBand',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: noteDrawnTexts(({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { text } = overlay.extendData as { text: string };
            const a = coordinates[0], b = coordinates[1];
            if (!a || !b || ![a.y, b.y].every(isFinite)) return [];
            const paneH = bounding?.height ?? 300, w = bounding?.width ?? 9999;
            const top = Math.max(0, Math.min(a.y, b.y)), bot = Math.min(paneH, Math.max(a.y, b.y));
            if (bot <= top) return [];
            const amber = resolveCssColor('var(--amber)');
            return [
              { type: 'rect', attrs: { x: 0, y: top, width: w, height: Math.max(bot - top, 1) }, styles: { style: 'stroke_fill', color: withAlpha(amber, 0.14), borderColor: withAlpha(amber, 0.45), borderSize: 1 } },
              { type: 'text', attrs: { x: 6, y: Math.min(paneH - 4, bot - 3), text, align: 'left', baseline: 'bottom' }, styles: { ...groundTextStyle(), color: amber, size: 10, weight: '700' } },
            ];
          }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'strategyPolyline',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: noteDrawnTexts(({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const { role, text, slot, ends, idx, series, texts, px, levels } = overlay.extendData as { role: string; text: string; slot?: number; ends?: number[]; idx?: number; series?: Array<Array<{ timestamp: number; value: number }>>; texts?: string[]; px?: string; levels?: { prices: number[]; fromTss: number[]; texts: string[] } };
            const pts = coordinates.filter(c => c && isFinite(c.x) && isFinite(c.y));
            if (pts.length < 1) return [];
            const ink = roleInk(role);
            /* A LINE WHOLLY OFF THE VISIBLE PRICE WINDOW STILL SHOWS (same rule as the level line above): its label goes to the pane edge it lies beyond, with an arrow. */
            const paneH = bounding?.height ?? 300;
            const wholeAbove = pts.every(q => q.y < 0), wholeBelow = pts.every(q => q.y > paneH);
            /* A LINE WHOLLY LEFT OF THE VISIBLE CANDLES STILL SHOWS (QA drawings audit R4 #1263: XAU 1h at 390 px, the channel's and the RSI divergence's swing lines lay left of the 307 px pane; AAPL's last-session VWAP too): its label sits at the left edge at the line's height, with an arrow. */
            const wholeLeft = pts.every(q => q.x < 0);
            /* ROW 341 (PM, 31 Dec: at 390 px "MA 200" stood above "EMA 100" at the lower edge, though the EMA 100 is nearer the price). The names of the lines
               whose end is beyond one edge of the pane are put in rows by price: the line farthest beyond the edge takes the row at the edge, and a name that
               would overlap names already placed goes one row past all of them. So pinned names keep the order of their prices at both edges, and every line
               works out the same rows from the same ends. The rows stay below the number of lines beyond that edge, inside what the names in the pane keep clear. */
            const edgeTextW = (txt: string) => txt.length * 6.5 + 14;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const toPx = (ser: Array<{ timestamp: number; value: number }>): Array<{ x: number; y: number }> => { const r = ser.length ? (chart as any)?.convertToPixel?.(ser, { paneId: 'candle_pane' }) : []; return (Array.isArray(r) ? r : [r]).map((q: { x?: number; y?: number } | undefined) => ({ x: Number(q?.x), y: Number(q?.y) })).filter((q: { x: number; y: number }) => isFinite(q.x) && isFinite(q.y)); };
            /* the x where a line leaves the pane through that edge, from its last point inside the pane; null when it has none (wholly off the prices) */
            const crossX = (q: Array<{ x: number; y: number }>, up: boolean): number | null => {
              const edgeY = up ? 0 : paneH;
              for (let a = q.length - 1; a > 0; a--) {
                const p1 = q[a - 1], p2 = q[a];
                const in1 = p1.y >= 0 && p1.y <= paneH, out2 = up ? p2.y < 0 : p2.y > paneH;
                if (in1 && out2) return p1.x + (p2.x - p1.x) * ((edgeY - p1.y) / ((p2.y - p1.y) || 1));
              }
              return null;
            };
            /* the centre of a name at the edge: at the crossing, kept inside the pane, or right-aligned at the right end when there is no crossing */
            const edgeCenterX = (x: number | null, txt: string): number => {
              const w = bounding?.width ?? 9999;
              return x != null ? Math.min(w - 6, Math.max(6 + edgeTextW(txt) / 2, x)) : w - 6 - edgeTextW(txt) / 2;
            };
            /* ROW 384 (PM, 2 Jan 2027, QA run 53229091345, BTC 1h EMA Buy at 1280: "MA 200 ↑" lay under "Target $52,719 (+10.91%) ↑" at the top edge). The rows
               counted only the other names on that edge; the trade box's labels and the S/R tags pinned to the same edge were not in them. Now a name at the
               top or the bottom edge takes the first row, from the one the other names leave it, whose drawn box meets no label of the trade box and no S/R
               tag where it is drawn. If no such row lies within the pane's half, the name is left out (its line stays), as in the last step of the names in
               the pane. Every line works out the same rows from the same ends, so the stack still agrees. No box and no tag on that edge: as before.
               The result is -1 for a name left out; `pushed` says a label or tag moved some name on that edge (the names in the pane then keep its row clear). */
            const edgeRows = (up: boolean, mineX: number | null): { row: number; byK: Map<number, number>; pushed: boolean } => {
              if (!(ends && idx != null && series && chart)) return { row: slot ?? 0, byK: new Map(), pushed: false };
              const cand: Array<{ k: number; y: number; x: number; w: number; cr: boolean }> = [];
              ends.forEach((v, k) => {
                let y = NaN;
                if (k === idx) y = pts[pts.length - 1].y;
                else if (Number.isFinite(v)) {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const o = (chart as any).convertToPixel?.({ value: v }, { paneId: 'candle_pane' });
                  const oy = Array.isArray(o) ? o[0]?.y : o?.y;
                  if (typeof oy === 'number') y = oy;
                }
                if (!isFinite(y) || !(up ? y < 0 : y > paneH)) return;
                const txt = k === idx ? text : texts?.[k] ?? '';
                const cx = k === idx ? mineX : crossX(toPx(series[k] ?? []), up);
                cand.push({ k, y, x: edgeCenterX(cx, txt), w: edgeTextW(txt), cr: cx != null });
              });
              cand.sort((a, b) => (up ? a.y - b.y : b.y - a.y) || a.k - b.k);   // farthest beyond the edge first
              const W = bounding?.width ?? 9999;
              const blocks = cand.length ? [...strategyBoxLabelBoxes(chart, W, paneH), ...srTagBoxesDrawn(chart, W, paneH, px ?? '$')] : [];
              /* the drawn box of candidate c's name in row r: LINE_LABEL_H tall from its baseline (klinecharts: padding + size + padding, and the border);
                 right-aligned at the right end when its line has no crossing, else centred at the crossing (the same x the figures below draw at) */
              const nameBox = (c: number, r: number): PaneBox => {
                const txt = cand[c].k === idx ? text : texts?.[cand[c].k] ?? '';
                const bw = lineLabelW(`${txt} ${up ? '↑' : '↓'}`);
                const bx = cand[c].cr ? cand[c].x - bw / 2 : W - 6 - bw;
                const by = up ? 12 + r * 17 - 1 : paneH - 12 - r * 17 - (LINE_LABEL_H - 1);
                return { x: bx, y: by, w: bw, h: LINE_LABEL_H };
              };
              const inHalf = (r: number) => (up ? 12 + r * 17 - 1 + LINE_LABEL_H <= paneH / 2 : paneH - 12 - r * 17 - (LINE_LABEL_H - 1) >= paneH / 2);
              const hitsBlock = (b: PaneBox) => blocks.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
              const rows: number[] = [];
              const byK = new Map<number, number>();
              let pushed = false;
              for (let c = 0; c < cand.length; c++) {
                let r = 0;
                for (let e = 0; e < c; e++) if (rows[e] >= 0 && Math.abs(cand[e].x - cand[c].x) < (cand[e].w + cand[c].w) / 2) r = Math.max(r, rows[e] + 1);
                const r0 = r;
                while (blocks.length && inHalf(r) && hitsBlock(nameBox(c, r))) r++;
                if (r !== r0) pushed = true;
                if (!inHalf(r) && (r !== r0 || (blocks.length > 0 && hitsBlock(nameBox(c, r))))) r = -1;   // no free row within the pane's half: left out
                rows.push(r);
                byK.set(cand[c].k, r);
              }
              return { row: byK.has(idx) ? byK.get(idx)! : slot ?? 0, byK, pushed };
            };
            const edgeRow = (up: boolean, mineX: number | null): number => edgeRows(up, mineX).row;
            if (wholeLeft && !wholeAbove && !wholeBelow) {
              const ly = Math.min(paneH - 10, Math.max(10, pts[pts.length - 1].y));
              return [{ type: 'text', attrs: { x: 4, y: ly, text: `← ${text}`, align: 'left', baseline: 'middle' }, styles: labelStyles(roleInk(role)) }];
            }
            if (wholeAbove || wholeBelow) {
              const wr = edgeRow(wholeAbove, null);
              if (wr < 0) return [];   // row 384: no free row at that edge, the name is left out
              return [{ type: 'text', attrs: { x: (bounding?.width ?? 9999) - 6, y: wholeAbove ? 12 + wr * 17 : paneH - 12 - wr * 17, text: `${text} ${wholeAbove ? '↑' : '↓'}`, align: 'right', baseline: wholeAbove ? 'top' : 'bottom' }, styles: labelStyles(roleInk(role)) }];
            }
            const end = pts[pts.length - 1];
            /* A LINE WHOSE END IS ABOVE OR BELOW THE VISIBLE PRICES (row 222, QA matrix on #3673, 390 px: "EMA 50" on "EMA 100" in 7 cells). Its name goes to the
               pane edge it lies beyond, in row `slot`, with an arrow, exactly like a line wholly off the prices; the part of the line inside the pane is still drawn.
               Every line's name is placed from the same test, the END of each line, so all lines compute one and the same stack: before, a line partly inside the
               pane with its end off it kept its own name in its own stack (clamped into the pane), while the other lines took its end as an edge row and left it
               out of theirs, and the two layouts put two names on one height. */
            if (end.y < 0 || end.y > paneH) {
              const up = end.y < 0;
              /* CC5 (owner 2026-12-30): the name stands where its line LEAVES the pane, at that edge, not in a fixed row at the right end. Names of several
                 lines leaving on the same edge move down (or up) one row only when they would overlap. A line wholly off the pane keeps the edge rows above. */
              const W = bounding?.width ?? 9999, LH = 17;
              const mineX = crossX(pts, up);
              const textW = edgeTextW;
              const row = edgeRow(up, mineX);
              const lx = mineX != null ? Math.min(W - 6, Math.max(6 + textW(text) / 2, mineX)) : W - 6;
              const ly = up ? 12 + row * LH : paneH - 12 - row * LH;
              return [
                ...(pts.length >= 2 ? [{ type: 'line', attrs: { coordinates: pts }, styles: { style: 'solid', color: ink, size: 1.25 } }] : []),
                ...(row < 0 ? [] : [{ type: 'text', attrs: { x: lx, y: ly, text: `${text} ${up ? '↑' : '↓'}`, align: mineX != null ? 'center' : 'right', baseline: up ? 'top' : 'bottom' }, styles: labelStyles(roleInk(role)) }]),   // same figure as the wholly-off branch above; row 384: none when left out
              ];
            }
            /* ONE RULE, NO OVERLAP: the labels of this strategy's lines are put in order from the top of the screen down; when a label would sit within one label's height (17 px) of the one above it, it moves down to just under it. Every line works out the same stack from the same ends, so they agree. A label pushed below the pane is clamped to the pane's foot. */
            let labelY = end.y;
            let otherNames: PaneBox[] = [];   // row 344: where the stack put the other lines' names, so the last step does not land this one on them
            let labelX = end.x + 4;
            /* ROW 359 (PM, 1 Jan 2027): WHILE A TRADE BOX IS SHOWN, A NAME DOES NOT WALK LEFT PAST ITS OWN LINE'S END. The walk left runs just above or below
               the line, and with the box's words right of the last candle it put the EMA 9 and 20 names on the last candles' bodies (BTC 15m). The name
               still moves up or down; if that is taken it is left out while the box is open (the last step's rule), and its line stays. No box, no change. */
            const boxOpen = !!chart && strategyBoxLabelBoxes(chart, bounding?.width ?? 9999, paneH).length > 0;
            if (ends && idx != null && ends.length > 1 && chart) {
              const LH = 17;
              const ys = ends.map((v, k) => {
                if (k === idx) return end.y;
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const o = Number.isFinite(v) ? (chart as any).convertToPixel?.({ value: v }, { paneId: 'candle_pane' }) : null;
                const oy = Array.isArray(o) ? o[0]?.y : o?.y;
                return typeof oy === 'number' && isFinite(oy) ? oy : NaN;
              });
              const order = ys.map((y, k) => ({ y, k })).filter(q => isFinite(q.y) && q.y >= 0 && q.y <= paneH).sort((m, n) => m.y - n.y || m.k - n.k);   // a line whose end is off the pane has its own edge label (above) and never pushes this one; this line's own end is inside the pane here
              /* ONE STACK FOR LINES AND S/R TAGS (PM, QA picture of #3115: the EMA 200 label sat over the "S $68,594" tag): a label that would land within a tag's reach moves down to just under that tag, then the stack carries on from there, so a later label never goes back onto it. */
              /* SAME ORDER AS THE LINES, EACH AS NEAR ITS LINE AS IT CAN BE (PM, 2026-12-12, QA picture of #3115: with a nearest-spot rule the EMA 200 label jumped to the top of the others, away from its line): the labels keep the top-to-bottom order of their lines and sit at least 17 px apart. Where they are too close, the group is spread about its centre (isotonic least-squares: the smallest total movement that keeps the order and the gaps), so no label goes far from its line. Then a label that lands within 14 px of an S/R tag drops to just under it and the labels after it follow. Every line works out the same layout from the same ends, so they agree. */
              /* ROW 222 (PM 2026-12-28): the stack is placed by lib/lineLabelStack.ts, which keeps the whole stack inside the pane AND one label height apart. The
                 old inline code clamped each label to the pane's foot on its own, so near the bottom of a short pane (a phone) two or more names landed on one height. */
              /* THE EDGE ROWS ARE TAKEN (row 222, PM): a line wholly above or below the visible prices puts its name at the pane's edge, in row k (its line
                 number, 17 px each, see the wholeAbove / wholeBelow branch above); the names inside the pane keep clear of those rows instead of landing on one. */
              let lo = 10, hi = paneH - 10;
              ys.forEach((y, k) => {
                if (k === idx || !isFinite(y)) return;
                if (y < 0) lo = Math.max(lo, 12 + k * 17 + LH + LH / 2);
                else if (y > paneH) hi = Math.min(hi, paneH - 12 - k * 17 - LH - LH / 2);
              });
              /* row 384: where a box label or an S/R tag moved an edge name to a later row, the names in the pane keep that row clear as well */
              for (const up of [true, false]) {
                if (!ys.some((y, k) => k !== idx && isFinite(y) && (up ? y < 0 : y > paneH))) continue;
                const er = edgeRows(up, null);
                if (!er.pushed) continue;
                const far = Math.max(-1, ...[...er.byK.values()]);
                if (far < 0) continue;
                if (up) lo = Math.max(lo, 12 + far * 17 + LH + LH / 2); else hi = Math.min(hi, paneH - 12 - far * 17 - LH - LH / 2);
              }
              const pos = stackLabelYs(order.map(q => q.y), lo, hi, LH);
              const tags = srTagCenters(chart, srTagsOf(chart));
              const mine = order.findIndex(q => q.k === idx);
              if (mine >= 0) labelY = Math.min(pos[mine], hi);
              /* THE TAG STEP (PM 2026-12-27; it was: one 14 px hop per tag, then the clamp to the pane's foot, which put "Channel bottom" back on "S $66,382"). A label a tag reaches (the old hop's reach, at its stack place or after the clamp) keeps its place if its box is clear, else moves at most one label height up or down, else left along its own line, clear of the tags' width and the other labels. A label no tag reaches stays exactly where the stack put it. */
              /* the names give way to the price labels and to the trade box's labels, where each is drawn (levelLabelLayout, positionBoxLayout) */
              /* row 344: and to every strategy mark's drawn shape; the edge rows of the names whose lines leave the pane (row 341) are kept clear as bands */
              const paneW = bounding?.width ?? 9999;
              const edgeBands: PaneBox[] = [
                ...(lo > 10 ? [{ x: 0, y: 0, w: paneW, h: lo - LH / 2 }] : []),
                ...(hi < paneH - 10 ? [{ x: 0, y: hi + LH / 2, w: paneW, h: paneH - hi - LH / 2 }] : []),
              ];
              const lvBoxes = mine >= 0 ? [...levelLabelLayout(chart, levels, paneH, paneW, px ?? '$').flatMap(q => (q && !q.hidden ? [q.box] : [])), ...strategyBoxLabelBoxes(chart, paneW, paneH), ...strategyMarkBoxes(chart), ...edgeBands] : [];
              if (mine >= 0 && (tags.length || lvBoxes.length)) {
                const W = bounding?.width ?? 9999;
                const bars = chart.getDataList?.() ?? [];
                const fromTs: number = bars[Math.max(0, (chart.getVisibleRange?.()?.from ?? 0) - 1)]?.timestamp ?? -Infinity;
                /* The other lines' pixels are converted only when a label really moves left along its line (lazy, once): a stack no tag touches costs one end point per line. */
                const pixMemo = new Map<number, Array<{ x: number; y: number }>>();
                const pixOf = (k: number): Array<{ x: number; y: number }> => {
                  if (k === idx) return pts;
                  const hit = pixMemo.get(k); if (hit) return hit;
                  const ser = series?.[k] ?? [];
                  let i0 = ser.findIndex(p => p.timestamp >= fromTs); if (i0 < 0) i0 = ser.length - 1;
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const r = ser.length ? (chart as any).convertToPixel?.(ser.slice(Math.max(0, i0 - 1)), { paneId: 'candle_pane' }) : [];
                  const got = (Array.isArray(r) ? r : [r]).map((q: { x?: number; y?: number } | undefined) => ({ x: Number(q?.x), y: Number(q?.y) })).filter((q: { x: number; y: number }) => isFinite(q.x) && isFinite(q.y));
                  pixMemo.set(k, got); return got;
                };
                const endX = (k: number): number => {   // the x of line k's last point: one conversion
                  if (k === idx) return end.x;
                  const ser = series?.[k] ?? [], last = ser[ser.length - 1];
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const o = last ? (chart as any).convertToPixel?.(last, { paneId: 'candle_pane' }) : null;
                  const ox = Array.isArray(o) ? o[0]?.x : o?.x;
                  return typeof ox === 'number' && isFinite(ox) ? ox : end.x;
                };
                const reached = (cy: number) => tags.some(tc => Math.abs(cy - tc) < SR_TAG_APART_PX);
                const stack: StackLabel[] = order.map((q, r) => ({
                  x: endX(q.k) + 4, cy: Math.min(pos[r], hi), w: lineLabelW(texts?.[q.k] ?? text), h: LINE_LABEL_H, touched: reached(pos[r]) || reached(Math.min(pos[r], hi)),
                  lineY: (x: number) => polylineYAt(pixOf(q.k), x),
                  get minX() { return Math.max(1, pixOf(q.k)[0]?.x ?? 1, boxOpen ? endX(q.k) + 4 : 1); },
                }));
                const placed = stepClearOfTags(stack, [...srTagBoxesDrawn(chart, W, paneH, px ?? '$'), ...lvBoxes], paneH);
                const st = placed[mine];
                if (st.moved !== 'kept') { labelX = st.x; labelY = st.cy; }
                otherNames = placed.flatMap((p, r) => (r === mine ? [] : [{ x: p.x, y: p.cy - stack[r].h / 2, w: stack[r].w, h: stack[r].h }]));
              }
            } else if (chart) {
              /* A STRATEGY WITH ONE LINE has no stack, and had no tag step at all: its label printed on an S/R tag. The same tag step (PM 2026-12-27): it moves only when a tag reaches it or it is drawn on one.
                 Row 344: the marks' drawn shapes are in the same step, so a single line's name keeps off them as well. */
              const obstacles = [...(srTagsOf(chart).length ? srTagBoxesDrawn(chart, bounding?.width ?? 9999, paneH, px ?? '$') : []), ...strategyMarkBoxes(chart)];
              if (obstacles.length) {
                const tags = srTagCenters(chart, srTagsOf(chart));
                const st = stepClearOfTags([{ x: end.x + 4, cy: end.y, w: lineLabelW(text), h: LINE_LABEL_H, touched: tags.some(tc => Math.abs(end.y - tc) < SR_TAG_APART_PX), lineY: (x: number) => polylineYAt(pts, x), minX: Math.max(1, pts[0].x, boxOpen ? end.x + 4 : 1) }], obstacles, paneH)[0];
                if (st.moved !== 'kept') { labelX = st.x; labelY = st.cy; }
              }
            }
            /* CC fault 1: last, the fixed places (the live mark and the box's words): up, down or left along its line, else the name is left out (its line stays) */
            let showName = true;
            const fixedN = chart && fixedPlacesOf ? [...fixedPlacesOf(chart, bounding?.width ?? 9999, bounding?.height ?? 300, false), ...strategyMarkBoxes(chart)] : [];
            if (fixedN.length) {
              /* the drawn S/R tags are obstacles here too: a step away from the live mark must not land the name on a tag */
              const at = stepClearOfFixed({ x: labelX, cy: labelY, w: lineLabelW(text), h: LINE_LABEL_H, lineY: (x: number) => polylineYAt(pts, x), minX: Math.max(1, pts[0]?.x ?? 1, boxOpen ? end.x + 4 : 1) }, fixedN, [...(chart ? srTagBoxesDrawn(chart, bounding?.width ?? 9999, bounding?.height ?? 300, px ?? '$') : []), ...otherNames], bounding?.width ?? 9999, bounding?.height ?? 300);
              if (!at) showName = false; else { labelX = at.x; labelY = at.cy; }
            }
            // ONE point is a text tag only (the existing ribbon line it labels is already drawn by the chart)
            return [
              ...(pts.length >= 2 ? [{ type: 'line', attrs: { coordinates: pts }, styles: { style: 'solid', color: ink, size: 1.25 } }] : []),
              ...(showName ? [{ type: 'text', attrs: { x: labelX, y: labelY, text, align: 'left', baseline: 'middle' }, styles: labelStyles(ink) }] : []),
            ];
          }),
        });
        /* THE POSITION BOX (owner decision 2026-11-17, #1263: "box, no arrow"): from the entry candle, a green reward area between the entry and the target and a red risk area between the entry and the stop, with
           Target / Entry / Stop labels carrying the price and the percent distance, "R:R x.x" and ONE caption. Three points on the entry candle: the entry, the target (or the entry again when there is none) and the stop.
           NOTHING in this overlay is a predicted path or an arrow, and none is ever drawn. On a narrow chart the labels are the single letters T / E / S. Locked, no layout space. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'positionBox', totalStep: 3,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const d = overlay.extendData as { hasTarget: boolean; targetText: string; entryText: string; stopText: string; rrText: string; caption: string; entryLabelled?: boolean; outside?: boolean; grey?: boolean; status?: string };
            const e = coordinates[0], t = coordinates[1], s = coordinates[2];
            if (!e || !s || ![e.x, e.y, s.x, s.y].every(isFinite)) return [];
            const w = bounding?.width ?? 9999;
            /* THE STRATEGY'S BOX (owner 2026-12-21, "labels outside the box on the right"): with `outside` the box stops 150 px short of the right edge and its Target / Entry / Stop / R:R labels sit to the right of it, left-aligned; the entry line also runs left of the entry candle. Too narrow a chart for that keeps the labels inside, as before. A grey box (target hit or stopped) is drawn in the muted ink. */
            /* the box's edges and its labels' places come from positionBoxLayout (above), the same answer the line names give way to */
            const L = positionBoxLayout(chart, e, t, s, w, bounding?.height ?? 300, d);
            const { x0, x1, outLab } = L;
            if (x1 <= x0) return [];
            const ink = resolveCssColor('var(--txt2)');
            /* EVERY TEXT OF THE BOX SITS ON AN OPAQUE BACKGROUND IN THE CHART'S OWN GROUND (PM 2026-12-24): radius 0, no border, vertical padding BOX_TEXT_PAD, so the drawn box is exactly the box lib/boxLabelPlacement.ts judges. */
            const boxText = groundTextStyle();
            /* A FINISHED BOX KEEPS ITS COLOURS (owner 2026-12-25, CC2): target area green, stop area red, paler than an open one (fill and edge), and its words
               'Target hit' / 'Stopped' (d.status) tell it apart, not the colour alone. The labels keep their full colour so they stay readable. */
            const green = resolveCssColor('var(--green)'), red = resolveCssColor('var(--red)');
            const fillA = d.grey ? 0.07 : 0.16, edge = (c: string) => (d.grey ? withAlpha(c, 0.45) : c);
            const out: Array<Record<string, unknown>> = [];
            if (d.hasTarget && t && [t.x, t.y].every(isFinite)) out.push({ type: 'rect', attrs: { x: x0, y: Math.min(e.y, t.y), width: x1 - x0, height: Math.max(Math.abs(e.y - t.y), 1) }, styles: { style: 'stroke_fill', color: withAlpha(green, fillA), borderColor: edge(green), borderSize: 1 } });
            out.push({ type: 'rect', attrs: { x: x0, y: Math.min(e.y, s.y), width: x1 - x0, height: Math.max(Math.abs(e.y - s.y), 1) }, styles: { style: 'stroke_fill', color: withAlpha(red, fillA), borderColor: edge(red), borderSize: 1 } });
            out.push({ type: 'line', attrs: { coordinates: [{ x: outLab ? Math.max(0, x0 - 120) : x0, y: e.y }, { x: x1, y: e.y }] }, styles: { style: 'solid', color: ink, size: 1 } });
            for (const lb of L.labels) out.push({ type: 'text', attrs: { x: lb.x, y: lb.y, text: lb.text, align: lb.align, baseline: lb.baseline }, styles: { ...boxText, color: lb.color === 'green' ? green : lb.color === 'red' ? red : ink, size: 10, weight: '700' } });
            /* row 350: the caption gives way to the lowest-price number (captionPlace); the box's labels and its status word are in its way like the line names */
            const capH = bounding?.height ?? 300;
            const statusFig = d.status ? { type: 'text', attrs: { x: 6, y: capH - 20, text: d.status, align: 'left', baseline: 'bottom' }, styles: { ...boxText, color: ink, size: 10, weight: '700' } } : null;
            const statusBox = statusFig ? textFigureBox(statusFig.attrs, statusFig.styles) : null;
            const cap = captionPlace(chart, d.caption, w, capH, [...L.labels.map(lb => lb.box), ...(statusBox ? [statusBox] : [])], (overlay.extendData as BoxData).px ?? '$');
            out.push({ type: 'text', attrs: { x: cap.x, y: cap.y, text: d.caption, align: 'left', baseline: 'bottom' }, styles: { ...boxText, color: ink, size: 10, weight: '400' } });
            if (statusFig) out.push(statusFig);
            /* THE BOX TAKES NO EVENTS (it is painted on top, zLevel BOX_Z_LEVEL): a figure with ignoreEvent is skipped by klinecharts' hit test, so a click, a hover or a drag on an alert line, a price line or the crosshair under the box still reaches it. The overlay is locked already (no drag); this also keeps its figures from consuming the click. */
            out.forEach((f) => { f.ignoreEvent = true; });
            return out;
          },
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'strategyMarker',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: ({ chart, overlay, coordinates }: { chart?: unknown; overlay: any; coordinates: Array<{ x: number; y: number }> }) => {
            const { dir, past, forming, word } = overlay.extendData as { dir: 'long' | 'short'; past?: boolean; forming?: boolean; word?: string };
            const c = coordinates[0];
            if (!c || !isFinite(c.x) || !isFinite(c.y) || c.y < 0) return [];
            const solid = resolveCssColor(dir === 'long' ? 'var(--green)' : 'var(--red)');
            /* S2 (owner finding, 25 Dec 2026, #1413): the picked strategy's marks carry the same word as the ribbon's (CHART_EMA_MARK_BUY / _SELL), in a label
               pointing at the fired price; a past one is smaller. ROW 337 (PM on live BTC 4h, 31 Dec): the NEWEST mark always shows its word (`always`), and
               any other one loses it only when its label box would really overlap a newer mark's box (`rivals`), in x AND y, worked out here in pixels at
               every paint, so it follows zoom and pan. It was the sideways distance alone, so two marks four candles apart lost both words while they stood
               about 48 px apart in height. The position box's labels sit to the right of the signal candle and these to its left, so they do not meet. */
            /* word or arrow, and the sizes, from strategyMarkShape (row 344): the line names keep off the very same box. CC6: about 25 % larger, the past mark in
               step; the longest word (ru, 4 letters) fits both. */
            const shape = strategyMarkShape(chart, c, overlay.extendData as StrategyMarkData);
            if (shape.kind === 'word') {
              const { w, h, tip } = shape;
              const ink2 = inkOnFill(solid);
              const wy = c.y + (shape.dy ?? 0);   // row 383: a moved word; its short line still runs to its own candle and price
              return [
                { type: 'line', attrs: { coordinates: [{ x: c.x - tip, y: wy }, { x: c.x, y: c.y }] }, styles: { color: solid, size: 1.5 } },
                {
                  type: 'polygon',
                  attrs: { coordinates: [{ x: c.x - tip, y: wy }, { x: c.x - tip - h, y: wy - h }, { x: c.x - w, y: wy - h }, { x: c.x - w, y: wy + h }, { x: c.x - tip - h, y: wy + h }] },
                  styles: forming ? { style: 'stroke', borderColor: solid, borderSize: 1.5 } : { style: 'fill', color: solid },
                },
                {
                  type: 'text',
                  attrs: { x: c.x - (w + tip + h) / 2, y: wy, text: word ?? '', align: 'center', baseline: 'middle' },
                  /* CC3 / CC4 (owner 2026-12-30): the word of a hollow (forming) mark and of a past mark sits on a backing in the chart's own ground, only as large
                     as the word (1 px padding), so the live-price line does not run through it and a same-colour candle under it does not swallow it. The live
                     call's solid mark is unchanged. */
                  styles: forming || past
                    ? { color: resolveCssColor(dir === 'long' ? 'var(--green-fg)' : 'var(--red)'), size: past ? 10 : 11, weight: 'bold', backgroundColor: resolveCssColor('var(--bg)'), borderSize: 0, borderRadius: 0, paddingLeft: 1, paddingRight: 1, paddingTop: 0, paddingBottom: 0 }
                    : { color: ink2, size: 11, weight: 'bold', backgroundColor: 'transparent' },
                },
              ];
            }
            // a PAST signal's arrow is smaller and lighter than the live call's, so the one that is current still reads first (owner, 2026-11-19: a trader sees the strategy working on the candles)
            const ink = past ? withAlpha(solid, 0.6) : solid;
            const { half, gap, depth, dy } = shape;
            const ay = c.y + dy;   // row 372: moved clear of a newer mark; the short line still runs to its own candle and price
            // an arrow pointing at the price the signal fired at, with a short line to the candle; hollow while it is only forming
            /* ROW 382: A PAST ARROW MOVED CLEAR OF A NEWER MARK sits on the same backing as the words (CC3 / CC4): the chart's own ground, only as large as
               the arrow (1 px padding), so the candles it now lies on do not swallow it. Same size and colour as before; an arrow in its own place is unchanged. */
            const backing = past && dy !== 0
              ? [{ type: 'rect', attrs: { x: c.x - depth - 1, y: ay - half - 1, width: depth - gap + 2, height: 2 * half + 2 }, styles: { style: 'fill', color: resolveCssColor('var(--bg)') } }]
              : [];
            return [
              ...backing,
              { type: 'line', attrs: { coordinates: [{ x: c.x - gap, y: ay }, { x: c.x, y: c.y }] }, styles: { color: ink, size: 1.5 } },
              { type: 'polygon', attrs: { coordinates: [{ x: c.x - gap, y: ay }, { x: c.x - depth, y: ay - half }, { x: c.x - depth, y: ay + half }] }, styles: forming ? { style: 'stroke', borderColor: ink, borderSize: 1.5 } : { style: 'stroke_fill', color: ink, borderColor: ink, borderSize: 1 } },
            ];
          },
        });
        /* ONE DRAW STRUCTURE SHAPE (row 359, the owner's approved pictures, 1 Jan 2027): its lines, its swing path with a dot on each turning point,
           its name in a chip clear of the candles and of the other names, and, on the one shape that has them, the levels right of the last candle
           with the one line about them. A finished shape is pale. Points, in order: the path, the line ends, the span's high and low at its start
           and its high at its end (for the name), then one point per level at the last candle. Colours are read per paint, so both themes follow. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (kc as any).registerOverlay({
          ...base, name: 'patternShape',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          createPointFigures: noteDrawnTexts(({ chart, overlay, coordinates, bounding }: { chart: any; overlay: any; coordinates: Array<{ x: number; y: number }>; bounding: any }) => {
            const d = overlay.extendData as PatternShapeData | undefined;
            if (!d) return [];
            const W = bounding?.width ?? 9999, paneH = bounding?.height ?? 300;
            const ok = (q: { x: number; y: number } | undefined): q is { x: number; y: number } => !!q && isFinite(q.x) && isFinite(q.y);
            const op = d.finished ? 0.38 : 1;
            /* blue as on the approved pictures, per theme (OVERLAY_INK.patternLine): the design's accent is gold in both themes, and beside the amber Stop the two could not be told apart */
            const lineInk = withAlpha(overlayInk.patternLine, op);
            const pathInk = withAlpha(overlayInk.structLabel, 0.85 * op);
            const figs: Array<Record<string, unknown>> = [];
            for (const [i, j] of d.segs) {
              const a = coordinates[i], b = coordinates[j];
              if (ok(a) && ok(b)) figs.push({ type: 'line', attrs: { coordinates: [a, b] }, styles: { color: lineInk, size: 2 } });
            }
            const path = coordinates.slice(0, d.nPath).filter(ok);
            if (path.length >= 2) figs.push({ type: 'line', attrs: { coordinates: path }, styles: { color: pathInk, size: 1.5 } });
            for (const q of path) figs.push({ type: 'circle', attrs: { x: q.x, y: q.y, r: 3 }, styles: { style: 'fill', color: pathInk } });
            /* THE NAME: above the span's highest candle, or below its lowest, whichever is nearer and free of the other names; never off the pane. */
            /* ONLY WHILE A PART OF THE SPAN IS IN THE PANE: a shape scrolled wholly out to one side has no name over candles it has nothing to do with. */
            const hi = coordinates[d.boxAt], lo = coordinates[d.boxAt + 1], spanEnd = coordinates[d.boxAt + 2];
            /* ROW 367: A TREND LINE'S NAME STANDS BESIDE THE LINE, at its right end or along it, 4 px off it (well inside 24), on free ground: no
               candle, chip, level or other name under it. A line has no body, so a name above the candles would belong to nothing. If no such place
               is free, the chart shows no name; the list still has it. */
            const lineSeg = d.line && d.segs[0] ? [coordinates[d.segs[0][0]], coordinates[d.segs[0][1]]] : null;
            if (d.line) { if (lineSeg && ok(lineSeg[0]) && ok(lineSeg[1])) {
              const [A, B] = lineSeg[0].x <= lineSeg[1].x ? [lineSeg[0], lineSeg[1]] : [lineSeg[1], lineSeg[0]];
              const x0 = Math.max(0, A.x), x1 = Math.min(W, B.x);
              if (x1 - x0 > 20) {
                const CH = 21, tw = textW(d.name, 12) + 14;
                const yAt = (x: number) => B.x === A.x ? A.y : A.y + (B.y - A.y) * (x - A.x) / (B.x - A.x);
                const own = drawnTexts.get(chart)?.get(String(overlay.id)) ?? [];
                const taken = [...drawnStrategyTexts(chart).filter((o) => !own.includes(o)), ...(chartHtmlBlocksByChart.get(chart) ?? [])];
                /* the candles on screen, as pixels: only those in the visible range (the same walk as lowMarkBox), so a long history scrolled
                   back does not cost one conversion per loaded candle per paint. Not cut at the line's ends: a name wider than a short line reaches past
                   them, and the pixel check below keeps only the candles near the line and its name. */
                const bars: Array<{ x: number; top: number; bot: number }> = [];
                const list = (chart.getDataList?.() ?? []) as Array<{ timestamp: number; high: number; low: number }>;
                const vr = chart.getVisibleRange?.();
                const inView: typeof list = [];
                if (vr) for (let i = Math.max(0, vr.realFrom ?? vr.from ?? 0); i < Math.min(list.length, vr.realTo ?? vr.to ?? 0); i++) if (list[i]) inView.push(list[i]);
                for (const k of inView) {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const r = (chart as any).convertToPixel?.([{ timestamp: k.timestamp, value: k.high }, { timestamp: k.timestamp, value: k.low }], { paneId: 'candle_pane' }) as Array<{ x: number; y: number }> | null;
                  const p = Array.isArray(r) ? r : null;
                  if (!p || !ok(p[0]) || !ok(p[1]) || p[0].x < x0 - tw - 8 || p[0].x > x1 + 8) continue;
                  bars.push({ x: p[0].x, top: Math.min(p[0].y, p[1].y), bot: Math.max(p[0].y, p[1].y) });
                }
                const free = (x: number, y: number) => y - CH >= 2 && y <= paneH - 2 && x >= 4 && x + tw <= W - 4
                  && !taken.some((o) => x < o.x + o.w + 6 && o.x < x + tw + 6 && y - CH < o.y + o.h + 4 && o.y < y + 4)
                  && !bars.some((b) => b.x >= x - 4 && b.x <= x + tw + 4 && b.top < y + 2 && b.bot > y - CH - 2);
                let spot: { x: number; y: number } | null = null;
                for (const fr of [1, 0.8, 0.6, 0.4, 0.2]) {
                  const px = x0 + (x1 - x0) * fr;
                  const x = Math.max(6, Math.min(fr === 1 ? px - tw : px - tw / 2, W - tw - 6));
                  const yA = yAt(x), yB = yAt(x + tw);
                  for (const y of [Math.min(yA, yB) - 4, Math.max(yA, yB) + 4 + CH]) if (!spot && free(x, y)) spot = { x, y };
                  if (spot) break;
                }
                if (spot) figs.push({
                  type: 'text', attrs: { x: spot.x, y: spot.y, text: d.name, align: 'left', baseline: 'bottom' },
                  styles: {
                    color: withAlpha(overlayInk.structLabel, d.finished ? 0.6 : 1), size: 12, weight: '400',
                    backgroundColor: overlayInk.structLabelBg, borderColor: withAlpha(overlayInk.structLabelBorder, d.finished ? 0.6 : 1), borderSize: 1, borderRadius: 2,
                    paddingLeft: 7, paddingRight: 7, paddingTop: 4, paddingBottom: 4,
                  },
                });
              }
            } } else if (ok(hi) && ok(lo) && ok(spanEnd) && spanEnd.x >= 0 && hi.x <= W) {
              const CH = 21, tw = textW(d.name, 12) + 14;
              const x = Math.max(6, Math.min(hi.x, W - tw - 6));
              /* the other shapes' names and the strategy texts as last painted; this shape's own boxes are not in its way */
              const own = drawnTexts.get(chart)?.get(String(overlay.id)) ?? [];
              const taken = [...drawnStrategyTexts(chart).filter((o) => !own.includes(o)), ...(chartHtmlBlocksByChart.get(chart) ?? [])];
              const meets = (y: number) => taken.some((o) => x < o.x + o.w + 6 && o.x < x + tw + 6 && y - CH < o.y + o.h + 4 && o.y < y + 4);
              const tries: number[] = [];
              for (let k = 0; k < 6; k++) { tries.push(hi.y - 8 - k * (CH + 4)); tries.push(lo.y + 8 + CH + k * (CH + 4)); }
              const inPane = (t: number) => t - CH >= 2 && t <= paneH - 2;
              /* A SECOND ROUND AT THE SAME x (PM 1 Jan 2027), only when none of the 12 places is free, as when the span is as high as the pane: right under
                 and right over every box in the way, with meets' own 4 px gap and one pixel more so a candidate never fails on its own box by rounding; the one
                 nearest its home wins. The name may then lie inside the shape, which beats one nobody can read. Only if none is free, the home place. */
              const second = () => taken
                .flatMap((o) => [o.y + o.h + 4 + CH + 1, o.y - 4 - 1])
                .filter((t) => inPane(t) && !meets(t))
                .sort((p, q) => Math.abs(p - (hi.y - 8)) - Math.abs(q - (hi.y - 8)))[0];
              const y = tries.find((t) => inPane(t) && !meets(t)) ?? second() ?? Math.min(paneH - 2, Math.max(CH + 2, hi.y - 8));
              figs.push({
                type: 'text', attrs: { x, y, text: d.name, align: 'left', baseline: 'bottom' },
                styles: {
                  color: withAlpha(overlayInk.structLabel, d.finished ? 0.6 : 1), size: 12, weight: '400',
                  backgroundColor: overlayInk.structLabelBg, borderColor: withAlpha(overlayInk.structLabelBorder, d.finished ? 0.6 : 1), borderSize: 1, borderRadius: 2,
                  paddingLeft: 7, paddingRight: 7, paddingTop: 4, paddingBottom: 4,
                },
              });
            }
            /* THE LEVELS, right of the last candle on free ground (PM 1 Jan 2027, against the approved pictures): a short gap after the candle, the dash,
               then the word; the words at least a row apart. Drawn only while the last candle is in the pane and every word fits before the pane's right
               edge, so no dash or word ever lies on a candle; the chart keeps that room free while levels are shown (requestStructures). S/R tags that
               would meet a word are not painted (placedSrTags reads the boxes noted here; their lines stay). Up to 600 px of pane a short dash. */
            const marks = d.levels
              .map((lv, k) => ({ lv, c: coordinates[d.levelAt + k] }))
              .filter((m): m is { lv: PatternShapeData['levels'][number]; c: { x: number; y: number } } => ok(m.c))
              .sort((a, b) => a.c.y - b.c.y);
            const levelBoxes: PaneBox[] = [];
            /* THE NEWEST CANDLE AT PAINT TIME, not the one that was last when the button was pressed: on 1h a new candle opens within the hour and would
               stand under the dash. The level points give only the y. */
            const list = marks.length ? chart?.getDataList?.() : null;
            const newest = list && list.length ? list[list.length - 1] : null;
            const np = newest ? chart?.convertToPixel?.({ timestamp: newest.timestamp, value: newest.close }, { paneId: 'candle_pane' }) : null;
            const lastX = Array.isArray(np) ? np[0]?.x : np?.x;
            if (marks.length && typeof lastX === 'number' && isFinite(lastX) && lastX >= 0 && lastX <= W) {
              const half = chart?.getBarSpace?.()?.halfBar ?? 3;
              const x0 = lastX + half + PATTERN_LEVEL_GAP, x1 = x0 + (W < 600 ? PATTERN_DASH_NARROW : PATTERN_DASH), tx = x1 + PATTERN_LEVEL_GAP;
              let lastY = -Infinity;
              const rows = marks.map((m) => {
                const ink = m.lv.tone === 'entry' ? overlayInk.patternLine : resolveCssColor(m.lv.tone === 'stop' ? 'var(--amber)' : m.lv.tone === 'target_long' ? 'var(--green-fg)' : 'var(--red)');
                const ty = Math.max(m.c.y, lastY + PATTERN_WORD_ROW); lastY = ty;
                const text = { type: 'text', attrs: { x: tx, y: ty, text: m.lv.text, align: 'left', baseline: 'middle' }, styles: { ...groundTextStyle(), color: ink, size: 11, weight: '700' } };
                return { m, ink, text, box: textFigureBox(text.attrs, text.styles) };
              });
              if (chart) patternLevelWordWByChart.set(chart, Math.max(0, ...rows.map((r) => r.box?.w ?? 0)));
              if (rows.every((r) => r.box && r.box.x + r.box.w <= W - 2)) {
                for (const r of rows) {
                  figs.push({ type: 'line', attrs: { coordinates: [{ x: x0, y: r.m.c.y }, { x: x1, y: r.m.c.y }] }, styles: { color: r.ink, size: 2 } });
                  figs.push(r.text);
                  if (r.box) levelBoxes.push(r.box);
                }
              }
            }
            /* only the one shape that has levels writes them: a finished shape or one without levels, painted after it, must not blank its boxes */
            if (chart && d.levels.length > 0) {
              /* ONE MORE PAINT WHEN THE BOXES CHANGE, never a loop: the S/R tags paint before this shape and read the boxes of the paint before, so when the
                 words moved (the first paint, the room just kept, a scroll) they are painted once more with the new ones; the same boxes ask for nothing. */
              const prev = patternLevelBoxesByChart.get(chart) ?? [];
              const key = (bs: PaneBox[]) => bs.map((b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)}`).join(';');
              patternLevelBoxesByChart.set(chart, levelBoxes);
              if (key(prev) !== key(levelBoxes)) { const id = overlay.id; setTimeout(() => chart.overrideOverlay?.({ id }), 60); }
            }
            if (d.note && levelBoxes.length) {
              figs.push({ type: 'text', attrs: { x: 6, y: paneH - 6, text: d.note, align: 'left', baseline: 'bottom' }, styles: { ...groundTextStyle(), color: resolveCssColor('var(--txt2)'), size: 11, weight: '400' } });
            }
            return figs;
          }),
        });
      }

      // DataLoader
      const loader: DataLoader = {
        getBars: async ({ symbol, period, callback, type, timestamp }) => {
          // Snapshot the load token; if a newer coin/tf switch happens while this
          // fetch is in flight, the result is stale and must be discarded so it
          // can't overwrite the chart with the wrong timeframe/coin.
          const myGen = loadGenRef.current;
          const stale = () => myGen !== loadGenRef.current;
          const c   = coinRef.current;
          /* venueSymbols, not the editorial maps: Arena offers the whole universe (#1263). */
          const { binance: bnSym, bybit: bybitSym } = venueSymbols(c);
          /* ── SCROLL-BACK: OLDER CANDLES, FETCHED WHEN THE USER REACHES THE LEFT EDGE ──────────
           *
           * klinecharts asks for OLDER bars with type `'forward'`, and the name is the opposite of
           * the intuition. Verified in the library's own reducer rather than inferred from the word:
           * `case 'forward'` does `data.concat(this._dataList)` - a PREPEND, so older - while
           * `case 'backward'` does `this._dataList.concat(data)`. Taking the name at face value
           * loads the wrong end of the chart and looks like nothing happening.
           *
           * `end` is one millisecond before the oldest bar we hold, because both venues treat that
           * bound as INCLUSIVE and would otherwise hand back a duplicate of it. The filter below is
           * a second guard on the same seam, for a venue that rounds the bound to its own candle
           * boundary.
           *
           * ONE REQUEST AT A TIME. A fast scroll fires several of these; `exchangeGuard` paces the
           * requests but would still let them interleave and prepend out of order. The ref refuses
           * the overlapping ones and answers `forward: true`, so the next scroll retries rather than
           * the chart concluding the history has ended.
           *
           * NO SIDE EFFECTS HERE, deliberately. `applyBars` sets `lastCloseRef` and the S/R levels
           * from its LAST bar; on an older page that bar is weeks old, so running it would move the
           * live price and redraw support and resistance off stale history. Overlays stay anchored
           * because klinecharts v10 keys them by timestamp rather than by index.
           *
           * Binance FUTURES, not spot, for these pages: the spot allowlist is still the editorial
           * 50 (#2127), so a universe coin is refused there while futures carries all 461. */
          if (type === 'forward') {
            if (timestamp == null) { callback([], false); return; }
            if (olderInFlightRef.current) { callback([], { forward: true }); return; }
            const olderKey = `${c}|${period.span}${period.type}`;
            const lastRefused = olderRefusedRef.current;
            if (lastRefused && lastRefused.key === olderKey && Date.now() - lastRefused.at < OLDER_REFUSED_WAIT_MS) { callback([], { forward: true }); return; }
            olderInFlightRef.current = true;
            try {
              const endMs = timestamp - 1;
              type Bar = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
              let older: Bar[] = [];
              let refused = false;
              /* ROW 226: OLDER PAGES COME FROM THE VENUE THAT GAVE THE FIRST PAGE (histSourceRef, set when those candles were delivered). This asked
                 Bybit whenever the coin had a Bybit symbol, so a chart whose history came from Binance because Bybit refused loaded nothing on
                 scroll-back until Bybit answered again. A Binance page is converted to the chart's one unit (lib/candleUnit.ts), as the first page is. */
              const histSrc = histSourceRef.current;
              if (bybitSym && (histSrc === 'bybit' || !bnSym)) {
                const json = await fetchBybitKlinesRetry(bybitSym, periodToBybitInterval(period), 1000, {
                  extraParams: { end: String(endMs) },
                  isStale: stale,
                  attemptTimeoutMs: HISTORY_ATTEMPT_TIMEOUT_MS,
                });
                if (stale()) return;   /* STALE: SAY NOTHING (race hunt #1263 C). The library applies a late callback to whatever series is current, so `([], false)` here switched off older-history loading for the NEW coin and cleared its loading flag; resetData already reset that flag for the switch. */
                /* A null answer (refused after its tries) or a Bybit error reply is a refusal, not the end of the history (lib/olderPage.ts). */
                const list = json && ((json as { retCode?: number }).retCode ?? 0) === 0 ? json.result?.list : undefined;   // the route's own rule: a retCode, when given, must be 0
                if (!Array.isArray(list)) refused = true;
                older = [...(list ?? [])].reverse().map(k => ({
                  timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
                  low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
                }));
              } else if (bnSym) {
                const bnSource = histSrc === 'binance' ? 'binance' : 'binance-futures';   // spot answers at most 1000 rows, futures 1500
                /* A REFUSED PAGE IS READ ONCE MORE (lib/olderPage.ts): this read had a single try, so a short pause switched older history off. */
                const readPage = async (): Promise<PageRead<(string | number)[]>> => {
                  try {
                    const r = await fetch(
                      `/api/market/klines?source=${bnSource}&symbol=${bnSym}&interval=${periodToBnInterval(period)}&limit=1000&end=${endMs}`,
                      { signal: deadlineSignal(HISTORY_ATTEMPT_TIMEOUT_MS) },
                    );
                    if (!r.ok) return null;
                    const j = await r.json() as unknown;
                    return Array.isArray(j) ? j as (string | number)[][] : null;
                  } catch { return null; }
                };
                const page = await readOnceMore(readPage, stale);
                if (stale()) return;   /* STALE: SAY NOTHING (race hunt #1263 C). The library applies a late callback to whatever series is current, so `([], false)` here switched off older-history loading for the NEW coin and cleared its loading flag; resetData already reset that flag for the switch. */
                if (page === null) refused = true;
                else {
                  older = page.map(k => toUnitOf({
                    timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
                    low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
                  }, bnSym, bybitSym ?? bnSym));
                }
              }
              /* A BAR AT OR AFTER THE SEAM IS A DUPLICATE, and a non-finite timestamp would sort
                 anywhere, so both are dropped before the prepend. An empty ANSWER is how a venue
                 says it has no more history, and `forward: false` stops the chart asking again; a refused read keeps it open (lib/olderPage.ts). */
              if (stale()) return;   // the coin or timeframe changed while the page was being read: these candles belong to the old series and must not be prepended to the new one
              const bars = older.filter(b => Number.isFinite(b.timestamp) && b.timestamp < timestamp);
              /* THE RIBBON'S OWN BAR LIST GETS THE OLDER PAGE TOO (owner bug, 2026-12-10: scrolled back, the EMA ribbon drew only at the far right while the SMA, which klinecharts
                 computes from its own list, covered the whole history). The ribbon is an overlay computed from `emaBarsRef`, which only the first load and the live ticks fed. The page
                 is prepended in order, and the four lines are recomputed from the longest history now held, so each starts as soon as it has `period` candles and not before. */
              if (bars.length) {
                const have = emaBarsRef.current;
                const first = have.length ? have[0].timestamp : Infinity;
                const add = bars.filter(x => x.timestamp < first).map(x => ({ timestamp: x.timestamp, close: x.close }));
                if (add.length) { emaBarsRef.current = [...add, ...have]; syncEmaRibbon(); setBarsTick(n => n + 1); }
              }
              olderRefusedRef.current = refused ? { key: olderKey, at: Date.now() } : null;
              callback(bars, { forward: olderPageForward(bars, refused) });
            } catch {
              /* A failed page is not the end of the history, so the door stays open: the next scroll
                 retries rather than the chart deciding this coin has no older candles. */
              if (!stale()) { olderRefusedRef.current = { key: olderKey, at: Date.now() }; callback([], { forward: true }); }
            } finally {
              olderInFlightRef.current = false;
            }
            return;
          }
          const loadKey = `${c}|${period.span}${period.type}`;
          /* A failed load keeps the candles already on screen for this coin and timeframe (lastGoodRef). Returns false when there are
             none to keep, and the caller then reports the empty chart as before. */
          const keepLastGood = (): boolean => {
            const kept = lastGoodRef.current;
            if (!kept || kept.key !== loadKey || !kept.bars.length) return false;
            deliveredGenRef.current = myGen;
            histSourceRef.current = kept.src;   // row 158: the remembered source is the kept candles' own
            callback(kept.bars, { forward: true });
            /* T5 (PM's review, 2026-12-25): kept candles that are behind now (the newest is more than one candle old past the settle time) are still shown, but
               the retry is scheduled and the existing notice says so (historyFailed drives both). Kept candles that are current raise nothing. */
            const keptMs = TF_MS[tf];
            const newestOpen = kept.bars[kept.bars.length - 1].timestamp;
            if (keptMs && newestOpen + 2 * keptMs + CLOSE_SKEW_MS < Date.now()) markHistoryFailed(true);
            return true;
          };
          /* Row 158: the source is set HERE, when the candles are delivered, never before a stale() check: the Binance path used to set it first, so a
             superseded load could leave it on Binance while the candles on screen were Bybit's, and the gap backfill then read the wrong venue. */
          const applyBars = (bars: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }[], src: 'binance' | 'binance-futures' | 'bybit') => {
            /* ROW 346: nothing delivered means no venue was used; the live stream then opens on this coin's own first venue (Bybit when it has a pair), never the previous coin's */
            histSourceRef.current = bars.length ? src : (bnSym ? 'binance-futures' : 'bybit');
            if (bars.length) lastGoodRef.current = { key: loadKey, bars, src };
            if (bars.length) {
              lastCloseRef.current = bars[bars.length - 1].close;
              publishChartPrice(c, bars[bars.length - 1].close);   // row 366: the Arena top price starts at the chart's last close
              srSetRef.current(computeSRLevels(bars, bars[bars.length - 1].close));
              // Cap at the most recent few: a long window can hold a dozen
              // structure breaks, and older ones are history rather than
              // actionable - showing them all just recreates the chart clutter
              // the Arena signal-overload pass removed.
              /* closed candles only (PM's review, 2026-12-25); the live handler recomputes at every close (upsertEmaBar) */
              paSetRef.current(detectStructureSignals(dropFormingBy(bars, b => b.timestamp, TF_MS[tf] ?? 0, Date.now() - CLOSE_SKEW_MS)).slice(-PA_MAX));
              emaBarsRef.current = [...bars];   // T4: a copy; the chart keeps and changes the array it was given
              syncEmaRibbon();
            }
            if (bars.length) historyRetryRef.current = 0;
            deliveredGenRef.current = myGen;
            /* AN OBJECT, NOT `false`. Passing `false` tells klinecharts there is no more data in
               EITHER direction, so it would never request an older page and the scroll-back branch
               above would be dead code. An empty history is the one case with nothing older to ask
               for. */
            callback(bars, { forward: bars.length > 0 });
          };
          markHistoryFailed(false); // clear any previous coin's failure banner immediately
          setHistoryViaServerBybitFallback(false); // same - clear the previous coin's label immediately
          try {
            /* ROW 366: THE COIN'S ONE MARKET (lib/candleMarket.ts), the perpetual: Binance futures first, then Bybit linear; Bybit first only for a coin
               Binance does not list. The marks, the alerts and the signal log read the same order, so a candle on the chart is the candle they judged.
               #1059 had put Bybit first because Binance futures refused this server's address then; a refusal now goes to Bybit at once (the exchange
               guard, lib/exchangeGuard.ts), so the order can follow the market again. Spot is not used for candles: on many coins the spot market has long
               runs of candles with no trade on the short timeframes, which turn the chart into dashes and empty the ATR the signal rules read. */
            let handled = false;
            let bybitCut = false;   // ROW 346: the first-page budget stopped the Bybit attempts (Bybit is asked again if Binance refuses too)
            const bybitBars = (j: Awaited<ReturnType<typeof fetchBybitKlinesRetry>>) => [...(j?.result?.list ?? [])].reverse().map(k => ({
              timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
            }));
            if (bybitSym && !bnSym) {
              const iv = periodToBybitInterval(period);
              // #1073/#1080: retry lives in lib/bybitKlines.ts, shared with
              // every other Bybit-klines caller rather than a private copy -
              // see that file's own comment for why (#1079's whole defect
              // was the old 5s poll's incidental retry-through-repetition
              // going away with nothing replacing it).
              /* ROW 346: with nothing on screen for this coin and timeframe and a Binance pair to fall back to, the Bybit attempts together get one budget
                 (BYBIT_FIRST_PAGE_BUDGET_MS) besides each attempt's own; when it runs out they stop and the Binance path below starts. Candles already on
                 screen or kept for this load keep the full retry, as before. */
              const kept0 = lastGoodRef.current;
              const nothingShown = !(kept0 && kept0.key === loadKey && kept0.bars.length);
              const budget = nothingShown && bnSym ? deadlineSignal(BYBIT_FIRST_PAGE_BUDGET_MS) : null;
              const json = await fetchBybitKlinesRetry(bybitSym, iv, 1000, {
                isStale: stale, attemptTimeoutMs: HISTORY_ATTEMPT_TIMEOUT_MS,
                ...(budget ? { signal: budget } : {}),
              });
              bybitCut = json === null && !!budget?.aborted;
              if (stale()) return; // superseded by a newer switch - drop it
              const list = [...(json?.result?.list ?? [])].reverse();
              // Raw contract price, NOT converted to per-token. See
              // chartDisplaySymbol in lib/coins: klinecharts cannot render a
              // 2e-8 candle range and degenerates into a zero-centred axis with
              // negative ticks. The chart label carries the 1000 prefix so the
              // scale is stated rather than implied. A no-op for every coin
              // that isn't 1000x-denominated - only pepe/bonk carry that prefix.
              const bars = list.map(k => ({
                timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
                low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
              }));
              if (bars.length) {
                applyBars(bars, 'bybit');
                handled = true;
              } else if (!bnSym) {
                // Every attempt failed (json === null - a real refusal, not a
                // coin with genuinely no candles) and there's no Binance
                // fallback for this coin. This IS the #1073 defect if left
                // silent - say so rather than a chart with nothing on it and
                // no explanation.
                /* A FAILED LOAD THAT KEPT THE LAST GOOD CANDLES SHOWS NO FAILURE LINE (failing-text sweep 2, owner's rule: last good value, not a failure): the flag is raised only when nothing was kept. */
                if (!(json === null && keepLastGood())) { if (json === null) markHistoryFailed(true); applyBars([], 'bybit'); }
                handled = true;
              }
              // else: Bybit had nothing (refused after retries, or genuinely
              // empty) - fall through to Binance below rather than a blank
              // chart, same resilience the old Binance-primary order gave the
              // other way.
            }

            if (!handled && bnSym) {
              const iv = periodToBnInterval(period);
              // THE PERPETUAL (row 366; the reasoning below is the history of this branch).
              //
              // This used to hit api.binance.com (spot) only, with no fallback,
              // and a `catch` that silently called back with an empty array. If
              // that one host was unreachable the user got a blank chart with no
              // explanation - which is exactly what happened: verified live that
              // api.binance.com fails from the browser while fapi.binance.com,
              // the Binance websockets and Bybit all answer normally, and that
              // the same spot URL returns 200 from a server. So it is blocked at
              // the browser, not the network.
              //
              // That is not an edge case. Binance's SPOT API is geo-blocked in
              // the US, and crypto-exchange API hosts are on common ad/privacy
              // blocklists, so a whole class of users would only ever see an
              // empty chart. Meanwhile the app already had the right answer
              // elsewhere: app/api/market/snapshot tries futures then spot (this
              // used to live in MarketProvider.fetchKlines). The chart just never
              // got the same treatment.
              //
              // That reasoning was about the BROWSER calling Binance directly.
              // These now go through /api/market/klines, so the fetch happens
              // server-side and a client-side geo-block or filter list never
              // touches it - which is why spot can lead again (#359).
              //
              // Futures candles are still what the funding, OI and liquidation
              // data refer to. That argues for showing futures ALONGSIDE, not
              // for silently joining futures history to a spot stream, which is
              // what this used to do.
              const tryFetch = async (url: string, budgetMs = HISTORY_ATTEMPT_TIMEOUT_MS): Promise<{ data: (string | number)[][]; viaBybitFallback: boolean } | null> => {
                try {
                  const res = await fetch(url, { signal: deadlineSignal(budgetMs) }); // #1572: a hung request fails over to the next source
                  if (!res.ok) return null;
                  const j = await res.json();
                  if (!Array.isArray(j) || !j.length) return null;
                  // #1077: the klines route sets this only when it silently
                  // retried against Bybit because Binance refused the
                  // request - see that route's own comment on the header.
                  return { data: j as (string | number)[][], viaBybitFallback: res.headers.get('X-Data-Source') === 'bybit-fallback' };
                } catch { return null; }
              };
              /* THE PERPETUAL, AT MOST 1000 CANDLES (row 366). #359 had put spot first so the history matched a spot live stream; the chart is on the
                 perpetual now, history and live, like its marks and the alerts (see the note at the top of getBars). 1000 is Binance futures' cheaper weight
                 step for one call; older pages load on scroll. A refusal here goes to Bybit linear below (the same market). */
              /* THE FIRST VENUE GETS THE FIRST-PAGE BUDGET (row 346, now Binance's): with nothing on screen for this coin and timeframe and a Bybit pair
                 to fall back to, a hanging Binance answer gives way after BYBIT_FIRST_PAGE_BUDGET_MS, not the full attempt time, and Bybit linear starts. */
              const keptNow = lastGoodRef.current;
              const nothingOnScreen = !(keptNow && keptNow.key === loadKey && keptNow.bars.length);
              const result = await tryFetch(`/api/market/klines?source=binance-futures&symbol=${bnSym}&interval=${iv}&limit=1000`, nothingOnScreen && bybitSym ? BYBIT_FIRST_PAGE_BUDGET_MS : HISTORY_ATTEMPT_TIMEOUT_MS);
              const src: 'binance' | 'binance-futures' = 'binance-futures';
              let raw = result?.data ?? [];
              if (stale()) return; // superseded by a newer switch - drop it
              // Set only for the load that wins the race above (#1244 fix):
              // this used to fire before the stale check, so a load for one
              // interval could tag the label true and then a DIFFERENT,
              // slower-resolving load for another interval - even one that
              // ultimately has nothing to do with what's on screen - would
              // reset it to false at ITS OWN start (see the unconditional
              // setHistoryViaServerBybitFallback(false) above) and never set
              // it back if that load's own fallback attempt came back empty.
              // Tying the true-set to the exact bars this call is about to
              // apply means the label always matches what's actually drawn.
              if (result?.viaBybitFallback) setHistoryViaServerBybitFallback(true);
              /* ROW 158: ONE UNIT PER COIN. The chart draws a coin in its Bybit symbol's unit when it has one (the Bybit stream, its gap backfill and the
                 older pages all arrive in it), so a Binance history is converted once, here, before S/R, structure, the ribbon, the last close and the kept
                 candles see it. A no-op for every coin whose two venues share a scale; for sats, tag, toshi and turbo it is the 10x or 1000x. */
              const unitSym = bybitSym ?? bnSym;
              const bars = raw.map(k => toUnitOf({
                timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
                low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
              }, bnSym, unitSym));
              if (!bars.length) {
                console.error('[chart] no kline source reachable for', bnSym, iv);
                // #1073: both Bybit (after retry) and Binance spot+futures came
                // up empty - the same "silent blank chart" defect class, for a
                // coin that DOES have a fallback. Surface it the same way.
              }
              /* ROW 346, never worse than before: when the first-page budget cut Bybit short and Binance refused as well, Bybit gets its full retry before
                 the failure line shows. */
              let finalBars = bars;
              let finalSrc: 'binance' | 'binance-futures' | 'bybit' = src;
              if (!bars.length && bybitSym && (bybitCut || !!bnSym)) {   // row 366: Bybit linear is the second venue of a Binance futures chart
                const again = await fetchBybitKlinesRetry(bybitSym, periodToBybitInterval(period), 1000, { isStale: stale, attemptTimeoutMs: HISTORY_ATTEMPT_TIMEOUT_MS });
                if (stale()) return;
                const bb = bybitBars(again);
                if (bb.length) { finalBars = bb; finalSrc = 'bybit'; }
              }
              if (finalBars.length === 0 && keepLastGood()) { /* last good candles kept: no failure line */ } else { if (finalBars.length === 0) markHistoryFailed(true); applyBars(finalBars, finalSrc); }
            } else if (!handled) {
              applyBars([], bnSym ? 'binance-futures' : 'bybit');   // ROW 346 / 366: this coin's own first venue, not the previous coin's
            }
            endFade();
            setLoadingTf(null);
            setBarsTick(n => n + 1);
          } catch { if (!stale()) { if (!keepLastGood()) { markHistoryFailed(true); histSourceRef.current = bnSym ? 'binance-futures' : 'bybit'; deliveredGenRef.current = myGen; callback([], false); } endFade(); setLoadingTf(null); } }
          void symbol; // suppress unused
        },

        subscribeBar: ({ period, callback: rawCallback }) => {
          /* Row 366: every live bar also sets the Arena's top price (lib/chartLastPrice.ts), the chart's own last price. */
          const callback = (bar: Parameters<typeof rawCallback>[0]) => { publishChartPrice(c, bar.close); rawCallback(bar); };
          const c        = coinRef.current;
          /* venueSymbols, not the editorial maps: Arena offers the whole universe (#1263). */
          const { binance: bnSym, bybit: bybitSym } = venueSymbols(c);
          wsRef.current?.close();
          /* #1572: lastBarTsRef is only ever written by live frames, so a new subscription (another timeframe or coin) inherited the
             previous one's last-bar time, and a reconnect before the first frame would backfill from the WRONG point. 0 means "nothing
             streamed yet - getBars owns it", which both backfills already honour. */
          lastBarTsRef.current = 0;

          /* The live stream follows the history's venue (row 346, #359: history and live ticks must come from the same venue, or the chart's feed
             silently changes mid-session). Row 366: Binance futures first, Bybit linear as its fallback (see getBars).
             This used to be a 5s REST poll (Bybit had no WebSocket client
             here yet) while Binance got a real WS - the one visible
             asymmetry a straight primary/fallback flip would have shipped
             quietly. Real WS client instead, adapted from the exact pattern
             already proven in LiqFeed.tsx's connectBB: v5 public stream,
             host alternation between stream.bybit.com and its bytick.com
             mirror (extensions/networks that block one often allow the
             other), reconnect with the same exponential backoff and
             `online`-listener shortcut this file's own Binance branch
             already established for #306. */
          /* ROW 366: THE LAST-RESORT LIVE FEED, when no stream gives a candle: the chart's own market (Binance futures) from our server at a slower step.
             It reads the 1m candles (a short, shared cache entry per coin) and folds the newest into the forming candle of this timeframe. Each candle
             it draws is replaced by the marks' read once it closes (liveFallbackRef).
             ROW 377, AFTER A PAUSE: (a) when the newest candle on the chart is 2 or more candles behind the one this step would draw (a sleep with the
             tab left visible: its steps did not run), the candles in between are read first, by the chart's own history load (once per coin, timeframe
             and candle, feedGapReadRef), and nothing is added meanwhile, so no gap closes up on the time axis; when that read still ends behind, the gap
             is the venue's own and the candle is drawn; (b) the feed reports itself like the two streams (wsKickRef): open while it
             runs, with the time of its last good step, and its "reconnect" is one step now. So a short return to the tab reads no history. */
          /* Where our server's feed can run at all: a Binance futures symbol and a fixed step (TF_MS has no 1w or 1M). Elsewhere nothing hands over to it,
             so the stream in use keeps reconnecting as before. */
          const serverFeedCan = !!bnSym && !!TF_MS[tf];
          const startServerFeed = () => {
            const ms = TF_MS[tf];
            if (!bnSym || !ms) return;
            liveFallbackRef.current = true;
            let stopped = false;
            let lastGoodAt: number | null = null;
            /* THE LIVE DOT FOLLOWS THE FEED: two steps in a row without a fresh candle (about 30 s) say "connecting" instead of "live", so an old price is never
               shown as live; the next good step says live again. A step held back by the chart itself (liveFrameAllowed) is not a failure. */
            let fails = 0;
            const failed = () => { fails += 1; if (fails >= 2 && !stopped) setWsStatus('connecting'); };
            const step = async () => {
              try {
                const r = await fetch(`/api/market/klines?source=binance-futures&symbol=${bnSym}&interval=1m&limit=2`, { signal: deadlineSignal(10_000) });
                if (stopped) return;
                if (!r.ok) { failed(); return; }
                const rows = await r.json() as (string | number)[][];
                const k = Array.isArray(rows) ? rows[rows.length - 1] : null;
                if (!k) { failed(); return; }
                if (!liveFrameAllowed()) return;
                const m = toUnitOf({ timestamp: Number(k[0]), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }, bnSym, bybitSym ?? bnSym);
                const bucket = Math.floor(m.timestamp / ms) * ms;
                const last = chartRef.current?.getDataList()?.at(-1);
                if (last && last.timestamp > bucket) return;
                const gapKey = `${bnSym}|${tf}|${bucket}`;
                if (last && bucket - last.timestamp >= 2 * ms && feedGapReadRef.current !== gapKey) {
                  /* row 377 (a): candles are missing between the chart's newest one and now; the history is read again before anything is added. Once per
                     candle for the series: when the history read for this candle still ends behind, the gap is the venue's own and the candle is drawn. */
                  feedGapReadRef.current = gapKey;
                  const chart = chartRef.current;
                  if (!chart) return;
                  console.warn('[chart] fallback feed: candles missing after a pause, reading the history again');
                  loadGenRef.current += 1; loadBumpedAtRef.current = Date.now(); historyRetryRef.current = 0;
                  chart.resetData();
                  return;
                }
                const bar = last && last.timestamp === bucket
                  ? { ...last, high: Math.max(last.high, m.high), low: Math.min(last.low, m.low), close: m.close }
                  : { timestamp: bucket, open: m.open, high: m.high, low: m.low, close: m.close, volume: 0 };
                lastCloseRef.current = bar.close;
                lastBarTsRef.current = bar.timestamp;
                upsertEmaBar(bar);
                callback(bar);
                lastGoodAt = Date.now();
                fails = 0;
                setWsStatus('live');
              } catch { if (!stopped) failed(); /* the next step tries again */ }
            };
            void step();
            const h = setInterval(() => { void step(); }, SERVER_LIVE_STEP_MS);
            /* row 377 (b): the resume check reads the feed the way it reads a stream */
            wsKickRef.current = {
              state: () => ({ open: !stopped, lastMsgAt: lastGoodAt }),
              reconnect: () => { if (!stopped) void step(); },
            };
            wsRef.current = { close: () => { stopped = true; clearInterval(h); wsKickRef.current = null; } };
          };
          const startBybit = (bybitSym: string) => {
            const iv = periodToBybitInterval(period);
            /* ROW 366: a Bybit stream standing in for Binance futures that gives no candle in BINANCE_LIVE_FIRST_FRAME_MS: our server's feed. */
            let gotBybitFrame = false;
            const noFrameTimer = serverFeedCan ? setTimeout(() => {
              if (gotBybitFrame) return;
              wsRef.current?.close();
              startServerFeed();
            }, BINANCE_LIVE_FIRST_FRAME_MS) : null;

            let attempt = 0;
            /* Host alternation persists across reconnects independent of the
               backoff counter - LiqFeed's bbRetriesRef2 does the same, so a
               run of failures keeps trying BOTH domains rather than only
               ever the first one `attempt` resets back to. */
            let hostTry = 0;
            let timer: ReturnType<typeof setTimeout> | null = null;
            let cancelled = false;
            let live: WebSocket | null = null;
            let reconnected = false;
            /* T4: while a gap backfill runs, live frames are held and applied after it, newest last, so a backfilled bar never overwrites a newer live one and a live
               frame never lands before the bars it follows. */
            let backfilling = false;
            let held: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }> = [];
            /* #1572: the time of the last frame of ANY kind (candle or pong), the heartbeat, and the watchdog that replaces a socket
               that has gone quiet. See lib/streamWatch.ts for what was measured. */
            let lastMsgAt = Date.now();
            let suspect = false; // quiet for STREAM_SUSPECT_MS: the dot says so before the watchdog replaces the socket
            let pingTimer: ReturnType<typeof setInterval> | null = null;
            const stopPing = () => { if (pingTimer) { clearInterval(pingTimer); pingTimer = null; } };

            /* Same shape and purpose as the Binance branch's backfillGap
               below, but Bybit's REST kline response is `{result:{list}}`
               newest-first, not a flat oldest-first array - different
               enough to duplicate rather than force through one parser. */
            const backfillGapBybit = async (
              sym: string, interval: string,
              cb: (bar: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }) => void,
            ) => {
              /* The first connect too (T4): history kept from an earlier load can end before now; its newest bar is where the backfill starts. */
              const chartNewest = chartRef.current?.getDataList()?.at(-1)?.timestamp ?? 0;
              const since = lastBarTsRef.current || (chartNewest && chartNewest + 2 * (TF_MS[tf] ?? Infinity) < Date.now() ? chartNewest : 0);
              if (!since) return;
              backfilling = true;
              try {
                // #1080 (PM/DevOps whole-migration audit): this reconnect
                // backfill runs precisely when the socket has already proved
                // unreliable, and had no retry at all - missed by the
                // original site sweep because that was a grep for a literal
                // "source=bybit" in a URL, and this one already matched that
                // literally but was still overlooked being inside the chart
                // component #1079 was filed against rather than a separate
                // call site. Same helper, same isStale pattern getBars above
                // already uses for the initial history load.
                const d = await fetchBybitKlinesRetry(sym, interval, 500, {
                  isStale: () => cancelled,
                  signal: deadlineSignal(12_000),
                });
                if (d === null || cancelled) return;
                const rows = [...(d.result?.list ?? [])].reverse();
                const missed = barsFrom(
                  rows.map(k => ({ timestamp: Number(k[0]), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })),
                  since,
                );
                for (const bar of missed) {
                  lastBarTsRef.current = bar.timestamp;
                  lastCloseRef.current = bar.close;
                  upsertEmaBar(bar);
                  cb(bar);
                }
              } catch { /* The stream is already live, so a failed backfill
                           doesn't break the chart - but the gap it leaves is
                           PERMANENT, not deferred to the next reconnect.
                           onmessage below advances lastBarTsRef on every
                           live bar regardless of whether this backfill ever
                           ran, so `since` marches past the hole within
                           seconds and no later attempt can reach it again.
                           A chart missing candles doesn't look damaged - the
                           time axis just closes up and reads as continuous.
                           Retry (#1080) makes this rarer; it doesn't change
                           what happens on the attempts that still fail, and
                           forcing a full history reload here is more
                           machinery than a rare, now-retried failure justifies. */ }
              finally {
                backfilling = false;
                const queued = held.sort((a, b) => a.timestamp - b.timestamp); held = [];
                // C1 (PM's review of #3587): after a coin or timeframe switch this load is cancelled; its held frames belong to the old chart and are dropped.
                for (const bar of cancelled ? [] : queued) {
                  if (bar.timestamp < lastBarTsRef.current) continue;
                  lastCloseRef.current = bar.close;
                  lastBarTsRef.current = bar.timestamp;
                  upsertEmaBar(bar);
                  cb(bar);
                }
              }
            };

            const connect = () => {
              if (cancelled) return;
              // bytick.com is Bybit's alternate domain - less likely to be
              // blocked by the same extension/network filter as the primary.
              const host = hostTry % 2 === 0
                ? 'wss://stream.bybit.com/v5/public/linear'
                : 'wss://stream.bytick.com/v5/public/linear';
              const ws = new WebSocket(host);
              live = ws;
              lastMsgAt = Date.now();
              ws.onopen = () => {
                attempt = 0;
                setWsStatus('live');
                ws.send(JSON.stringify({ op: 'subscribe', args: [`kline.${iv}.${bybitSym}`] }));
                stopPing();
                pingTimer = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('{"op":"ping"}'); }, BYBIT_PING_EVERY_MS);
                void backfillGapBybit(bybitSym, iv, callback);   // T4: the first connect too (it returns at once when nothing needs filling)
                reconnected = true;
              };
              ws.onerror = () => setWsStatus('error');
              ws.onclose = () => {
                stopPing();
                /* Any close that is not OURS means the feed is gone: only `cancelled` says the close was ours. This used to also
                   require `!e.wasClean`, so a clean close from the exchange (code 1000) was read as "us" and the chart stayed frozen
                   forever (#1572, reproduced). A superseded socket (`ws !== live`) never schedules a second reconnect. */
                if (cancelled || ws !== live) return;
                setWsStatus('connecting');
                attempt += 1;
                hostTry += 1;
                // Offline or hidden: lib/reconnectDelay.ts backs off to 30 s; `online` and the resume handler reconnect at once.
                const delay = reconnectDelayMs(attempt, linkState());
                if (timer) clearTimeout(timer);
                timer = setTimeout(connect, delay);
              };
              ws.onmessage = (e: MessageEvent) => {
                /* ONLY A REAL FRAME COUNTS AS LIFE (PM, 2 Jan 2027): a frame that is not JSON, or of a shape Bybit does not send, is dropped BEFORE it
                   can tell the watchdog the stream is alive. A pong and the subscription answer still count (lib/streamWatch.ts: a quiet coin). */
                let msg: { op?: string; topic?: string; data?: Array<Record<string, string | number>> };
                try { msg = JSON.parse(e.data as string); } catch { return; }
                if (!msg || typeof msg !== 'object') return;
                const control = msg.op === 'subscribe' || msg.op === 'ping' || msg.op === 'pong';
                const k0 = !control && msg.topic?.startsWith('kline.') && Array.isArray(msg.data) ? msg.data[0] : undefined;
                if (!control && !(k0 && typeof k0 === 'object' && Number.isFinite(Number(k0.start)) && Number.isFinite(Number(k0.close)))) return;
                lastMsgAt = Date.now();
                if (suspect) { suspect = false; setWsStatus('live'); }
                try {
                  if (control) return; // subscription ack / pong, not a bar
                  const k = k0 as Record<string, string | number>;
                  // Raw, matching the history load above - the live bar must
                  // be on the same scale as the candles it is appended to
                  // (see the "raw contract price" note in getBars).
                  const bar = {
                    timestamp: Number(k.start), open: Number(k.open), high: Number(k.high),
                    low: Number(k.low), close: Number(k.close), volume: Number(k.volume),
                  };
                  gotBybitFrame = true;
                  if (!liveFrameAllowed()) return; // no history for this load yet, or it failed and the chart is empty: no lone live candle
                  if (backfilling) { held = [...held.filter(b => b.timestamp !== bar.timestamp), bar]; return; }   // T4: applied after the backfill
                  lastCloseRef.current = bar.close;
                  lastBarTsRef.current = bar.timestamp;
                  upsertEmaBar(bar);
                  callback(bar);
                } catch { /* malformed frame - wait for the next one */ }
              };
            };

            const onOnline = () => {
              if (cancelled) return;
              if (live && live.readyState === WebSocket.OPEN) return;
              attempt = 0;
              if (timer) clearTimeout(timer);
              connect();
            };
            window.addEventListener('online', onOnline);

            /* A socket that is "open" or stuck connecting but delivers nothing is dead: drop it and take the normal reconnect path. */
            const watchdog = setInterval(() => {
              if (cancelled || !live || live.readyState === WebSocket.CLOSED || live.readyState === WebSocket.CLOSING) return;
              if (!suspect && live.readyState === WebSocket.OPEN && isStreamStalled(lastMsgAt, Date.now(), STREAM_SUSPECT_MS)) { suspect = true; setWsStatus('connecting'); }
              if (!isStreamStalled(lastMsgAt, Date.now())) return;
              const dead = live;
              live = null;
              suspect = false;
              dead.onclose = null; dead.onmessage = null; dead.onerror = null;
              try { dead.close(); } catch { /* already gone */ }
              stopPing();
              setWsStatus('connecting');
              attempt += 1;
              hostTry += 1;
              if (timer) clearTimeout(timer);
              timer = setTimeout(connect, reconnectDelayMs(attempt, linkState()));
            }, STREAM_WATCH_EVERY_MS);

            connect();

            wsKickRef.current = {
              state: () => ({ open: !!live && live.readyState === WebSocket.OPEN, lastMsgAt: live ? lastMsgAt : null }),
              reconnect: () => {
                if (cancelled) return;
                const old = live;
                live = null;
                suspect = false;
                if (old) { old.onclose = null; old.onmessage = null; old.onerror = null; try { old.close(); } catch { /* already gone */ } }
                stopPing();
                setWsStatus('connecting');
                attempt = 0;
                if (timer) clearTimeout(timer);
                connect();
              },
            };

            wsRef.current = {
              close: () => {
                cancelled = true;
                if (noFrameTimer) clearTimeout(noFrameTimer);
                wsKickRef.current = null;
                clearInterval(watchdog);
                stopPing();
                window.removeEventListener('online', onOnline);
                if (timer) clearTimeout(timer);
                live?.close();
              },
            };
          };
          const startBinance = (bnSym: string) => {
            const iv = periodToBnInterval(period);
            /* ROW 346: a coin with a Bybit pair on Binance history falls back to the Bybit stream, as before, when the Binance stream gives no candle
               frame within BINANCE_LIVE_FIRST_FRAME_MS (blocked in some browsers): live candles from the other venue beat no live candles. */
            let gotFrame = false;
            /* A SILENT STREAM IS NOT A BLOCKED ONE (code review, PM 2 Jan 2027): no frame in the first BINANCE_LIVE_FIRST_FRAME_MS moved the live candle to the
               other venue for the whole visit, also for a quiet coin or a slow connection. A stream that errored, closed or never opened still hands over for
               good, as before; an OPEN but silent one is kept, a stand-in draws the live candle meanwhile, and Binance's first frame ends the stand-in. */
            let opened = false, broke = false;
            /* ONE FRESH TRY PER "online" EVENT AFTER A HANDOVER (PM, 3 Jan 2027). A stream that closed or errored before its first candle used to hand the live
               candle to the other venue for the whole visit, so a line that was only slow when the network dropped never got Binance back. Now the handover keeps
               the other venue as a stand-in and pauses this stream's own retries; each `online` event (onOnline below) opens ONE new Binance socket. It takes over
               only when it delivers a real candle (the stand-in ends as on the silent path); a try that fails or stays silent changes nothing on screen and
               schedules no retry of its own. Not on any other signal: where Binance is blocked for good, only the browser's own "back online" asks again. */
            let handedOver = false;
            let handedKick: typeof wsKickRef.current = null;   // this stream's own resume check, put back when a fresh try takes over
            let standIn: { close: () => void } | null = null;
            let own: { close: () => void } | null = null;
            let fallbackBefore = false;   // the fallback flag as it was before the stand-in, put back when Binance takes over again
            const firstFrameTimer = setTimeout(() => {
              if (cancelled || gotFrame || (!bybitSym && !serverFeedCan)) return;
              fallbackBefore = liveFallbackRef.current;
              liveFallbackRef.current = true;   // row 366: closed candles it draws are replaced by the marks' read
              if (firstFrameAction(opened, broke) === 'handover') {
                handedOver = true;
                if (timer) { clearTimeout(timer); timer = null; }
                const dead = live; live = null;
                if (dead) { dead.onclose = null; dead.onmessage = null; dead.onerror = null; try { dead.close(); } catch { /* already gone */ } }
              }
              own = wsRef.current;
              const ownKick = wsKickRef.current;
              if (bybitSym) startBybit(bybitSym); else startServerFeed();
              standIn = wsRef.current;
              wsRef.current = { close: () => { standIn?.close(); own?.close(); } };
              /* the page's resume check keeps judging this stream; after a handover it judges the stand-in, the live source, until a fresh try takes over */
              if (handedOver) handedKick = ownKick; else wsKickRef.current = ownKick;
            }, BINANCE_LIVE_FIRST_FRAME_MS);

            /* RECONNECT (#306).
             *
             * This socket used to be opened once. On a network drop it closed,
             * `onclose` set the status dot to 'connecting', and nothing ever
             * connected - so the chart froze at the last bar and stayed there
             * until the user reloaded. The dot was honest and permanent.
             *
             * Backoff so a server-side rejection cannot become a reconnect
             * storm, capped so a long outage still recovers promptly. `online`
             * short-circuits the wait: the browser knows the network returned
             * before any timer would have fired.
             *
             * This is the main branch (rows 346 and 366): Binance futures is the
             * first venue of every coin it lists, so nearly every chart streams
             * here. The branch above is for a coin Binance does not list, and
             * for the fallback when this stream gives no candle. */
            let attempt = 0;
            let timer: ReturnType<typeof setTimeout> | null = null;
            let cancelled = false;
            /* Declared before `connect`, which captures it. Ordering matters:
               relying on the call happening later would break the moment someone
               moved it. */
            let live: WebSocket | null = null;
            /* False until the first connect completes, so the initial open does
               not trigger a backfill that getBars has already done. */
            let reconnected = false;
            /* T4: while a gap backfill runs, live frames are held and applied after it, newest last, so a backfilled bar never overwrites a newer live one and a live
               frame never lands before the bars it follows. */
            let backfilling = false;
            let held: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }> = [];
            let lastMsgAt = Date.now(); // #1572: see the Bybit branch above and lib/streamWatch.ts
            let suspect = false;

            /* Fetch what closed while we were away and push it through the same
               callback the stream uses.
               Ascending order matters: klinecharts' update path upserts by
               timestamp, so bars must arrive oldest-first or a later bar is
               overwritten by an earlier one. */
            const backfillGap = async (
              sym: string, interval: string,
              cb: (bar: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }) => void,
            ) => {
              /* The first connect too (T4): history kept from an earlier load can end before now; its newest bar is where the backfill starts. */
              const chartNewest = chartRef.current?.getDataList()?.at(-1)?.timestamp ?? 0;
              const since = lastBarTsRef.current || (chartNewest && chartNewest + 2 * (TF_MS[tf] ?? Infinity) < Date.now() ? chartNewest : 0);
              if (!since) return;                       // nothing streamed yet - getBars owns it
              backfilling = true;
              try {
                // #1080 (PM/DevOps whole-migration audit): histSourceRef
                // defaults to 'bybit' (declared above) and getBars can leave
                // it there, so this reconnect backfill can hit Bybit despite
                // living inside the Binance WS reconnect block below -
                // missed by the original sweep because the source came from
                // a ref, not a literal "source=bybit" in the URL. Row 379:
                // Binance / binance-futures are read with the same three tries
                // (at once, +500 ms, +1500 ms), each with its own time limit
                // inside the 12 s for the whole backfill.
                let rows: (string | number)[][];
                if (histSourceRef.current === 'bybit') {
                  const d = await fetchBybitKlinesRetry(sym, interval, 500, {
                    isStale: () => cancelled,
                    signal: deadlineSignal(12_000),
                  });
                  if (d === null || cancelled) return;
                  rows = [...(d.result?.list ?? [])].reverse();
                } else {
                  /* ROW 379: THE MISSED CANDLES ARE READ AGAIN WHEN THE FIRST READ FAILS. One failed read (a 502, a timeout) left the gap for good (see the
                     catch below), so the read gets the Bybit path's three tries: at once, +500 ms, +1500 ms, each within GAP_ATTEMPT_TIMEOUT_MS and all
                     within the 12 s of the whole backfill, and none after a coin or timeframe switch. The live frames stay held until the last try ends. */
                  const total = deadlineSignal(12_000);
                  let got: (string | number)[][] | null = null;
                  for (let attempt = 0; attempt < 3 && !cancelled && !total.aborted && got === null; attempt++) {
                    if (attempt > 0) await new Promise(res => setTimeout(res, attempt === 1 ? 500 : 1500));
                    if (cancelled || total.aborted) break;
                    try {
                      const attemptSignal = typeof AbortSignal.any === 'function' ? AbortSignal.any([total, deadlineSignal(GAP_ATTEMPT_TIMEOUT_MS)]) : total;
                      const r = await fetch(`/api/market/klines?source=${histSourceRef.current}&symbol=${sym}&interval=${interval}&limit=500`, { signal: attemptSignal });
                      if (!r.ok) continue;
                      // #1077: same header this route sets on getBars' own
                      // history load above - a reconnect backfill can hit the
                      // server's Bybit fallback too, independent of whether the
                      // initial load did.
                      if (r.headers.get('X-Data-Source') === 'bybit-fallback') setHistoryViaServerBybitFallback(true);
                      const body = await r.json();
                      if (Array.isArray(body)) got = body as (string | number)[][];
                    } catch { /* a timeout or a network error: the next try */ }
                  }
                  if (got === null || cancelled) return;
                  rows = got;
                }
                /* ROW 346: Binance rows in the coin's one unit (row 158), as the first page and the older pages are; Bybit rows already are */
                const fromBn = histSourceRef.current !== 'bybit';
                const missed = barsFrom(
                  rows.map(k => { const b = { timestamp: Number(k[0]), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }; return fromBn ? toUnitOf(b, bnSym, bybitSym ?? bnSym) : b; }),
                  since,
                );
                for (const bar of missed) {
                  lastBarTsRef.current = bar.timestamp;
                  lastCloseRef.current = bar.close;
                  upsertEmaBar(bar);
                  cb(bar);
                }
              } catch { /* The stream is already live, so a failed backfill
                           doesn't break the chart - but the gap it leaves is
                           PERMANENT, not deferred to the next reconnect.
                           onmessage below advances lastBarTsRef on every
                           live bar regardless of whether this backfill ever
                           ran, so `since` marches past the hole within
                           seconds and no later attempt can reach it again.
                           A chart missing candles doesn't look damaged - the
                           time axis just closes up and reads as continuous.
                           Retry (#1080) makes this rarer; it doesn't change
                           what happens on the attempts that still fail, and
                           forcing a full history reload here is more
                           machinery than a rare, now-retried failure justifies. */ }
              finally {
                backfilling = false;
                const queued = held.sort((a, b) => a.timestamp - b.timestamp); held = [];
                // C1 (PM's review of #3587): after a coin or timeframe switch this load is cancelled; its held frames belong to the old chart and are dropped.
                for (const bar of cancelled ? [] : queued) {
                  if (bar.timestamp < lastBarTsRef.current) continue;
                  lastCloseRef.current = bar.close;
                  lastBarTsRef.current = bar.timestamp;
                  upsertEmaBar(bar);
                  cb(bar);
                }
              }
            };

            const connect = () => {
              if (cancelled) return;
              /* T7: the live socket follows the history's market: futures history (binance-futures) gets the futures stream, spot history the spot one. */
              const ws = new WebSocket(histSourceRef.current === 'binance-futures'
                ? `wss://fstream.binance.com/market/ws/${bnSym.toLowerCase()}@kline_${iv}`
                : `wss://stream.binance.com:9443/ws/${bnSym.toLowerCase()}@kline_${iv}`);
              live = ws;
              lastMsgAt = Date.now();
              ws.onopen    = () => {
                attempt = 0;
                opened = true;
                if (handedOver) return;   // a fresh try after a handover: nothing on screen changes until it delivers a candle
                setWsStatus('live');
                /* BACKFILL THE GAP (#313).
                 *
                 * #309 restores the stream; it does not recover the candles that
                 * closed while it was down. getBars only runs on mount and on a
                 * symbol/period change, so before this the chart resumed live and
                 * kept a hole where the outage was - and a hole in a candle series
                 * is not visibly a hole, it is a chart that looks fine and is wrong.
                 *
                 * The first connect too (T4, PM's review 2026-12-25): it reads only when the chart's newest bar is
                 * already behind now (history kept from an earlier load), so a normal page load fires no second fetch. */
                void backfillGap(bnSym, iv, callback);   // T4: the first connect too
                reconnected = true;
              };
              ws.onerror   = () => { if (!gotFrame) broke = true; if (!handedOver) setWsStatus('error'); };
              ws.onclose   = () => {
                // Only `cancelled` is us. A clean close from the exchange is a dead feed too (#1572); a superseded socket stays quiet.
                if (cancelled || ws !== live) return;
                if (!gotFrame) broke = true;
                if (handedOver) { live = null; return; }   // a failed fresh try: no retry of its own, the stand-in stays
                setWsStatus('connecting');
                attempt += 1;
                const delay = reconnectDelayMs(attempt, linkState()); // same rule as the Bybit branch
                if (timer) clearTimeout(timer);
                timer = setTimeout(connect, delay);
              };
              ws.onmessage = (e: MessageEvent) => {
                /* ONLY A KLINE FRAME COUNTS (PM, 2 Jan 2027): a frame that is not JSON, or has no candle (`k`), is dropped BEFORE it can tell the
                   watchdog the stream is alive, and never throws. Binance's /ws/<sym>@kline_<iv> stream sends nothing else. */
                let k: Record<string, string | number> | undefined;
                try { k = (JSON.parse(e.data as string) as { k?: Record<string, string | number> } | null)?.k; } catch { return; }
                if (!k || typeof k !== 'object' || !Number.isFinite(Number(k.t)) || !Number.isFinite(Number(k.c))) return;
                lastMsgAt = Date.now();
                if (suspect) { suspect = false; setWsStatus('live'); }
                gotFrame = true;
                if (handedOver) { handedOver = false; setWsStatus('live'); if (handedKick) { wsKickRef.current = handedKick; handedKick = null; } }   // the fresh try delivered a candle: this stream takes over again
                /* Binance speaks again: the stand-in stops and this stream is the live candle's source once more. */
                if (standIn) { const s = standIn; standIn = null; s.close(); if (own) wsRef.current = own; liveFallbackRef.current = fallbackBefore; }
                /* ROW 346: in the coin's one unit, before it is held or applied (sats, tag, toshi, turbo are 10x or 1000x apart on the two venues) */
                const bar = toUnitOf({ timestamp: Number(k.t), open: Number(k.o), high: Number(k.h), low: Number(k.l), close: Number(k.c), volume: Number(k.v) }, bnSym, bybitSym ?? bnSym);
                if (!liveFrameAllowed()) return; // same gate as the Bybit handler above
                if (backfilling) { held = [...held.filter(b => b.timestamp !== bar.timestamp), bar]; return; }   // T4: applied after the backfill
                lastCloseRef.current = bar.close;
                lastBarTsRef.current = bar.timestamp;
                upsertEmaBar(bar);
                callback(bar);
              };
            };

            /* Nothing in this app listened for `online` before this (#306) - the
               endpoints that recovered did so by accident of having a timer. */
            const onOnline = () => {
              if (cancelled) return;
              if (live && live.readyState === WebSocket.OPEN) return;
              attempt = 0;                       // the network is back; do not serve out a long backoff
              if (timer) clearTimeout(timer);
              connect();
            };
            window.addEventListener('online', onOnline);

            const watchdog = setInterval(() => {
              if (handedOver) return;   // a fresh try is judged by its first candle only
              if (cancelled || !live || live.readyState === WebSocket.CLOSED || live.readyState === WebSocket.CLOSING) return;
              if (!suspect && live.readyState === WebSocket.OPEN && isStreamStalled(lastMsgAt, Date.now(), STREAM_SUSPECT_MS)) { suspect = true; setWsStatus('connecting'); }
              if (!isStreamStalled(lastMsgAt, Date.now())) return;
              const dead = live;
              live = null;
              suspect = false;
              dead.onclose = null; dead.onmessage = null; dead.onerror = null;
              try { dead.close(); } catch { /* already gone */ }
              setWsStatus('connecting');
              attempt += 1;
              if (timer) clearTimeout(timer);
              timer = setTimeout(connect, reconnectDelayMs(attempt, linkState()));
            }, STREAM_WATCH_EVERY_MS);

            connect();

            wsKickRef.current = {
              state: () => ({ open: !!live && live.readyState === WebSocket.OPEN, lastMsgAt: live ? lastMsgAt : null }),
              reconnect: () => {
                if (cancelled) return;
                const old = live;
                live = null;
                suspect = false;
                if (old) { old.onclose = null; old.onmessage = null; old.onerror = null; try { old.close(); } catch { /* already gone */ } }
                setWsStatus('connecting');
                attempt = 0;
                if (timer) clearTimeout(timer);
                connect();
              },
            };

            wsRef.current = {
              close: () => {
                cancelled = true;
                wsKickRef.current = null;
                clearInterval(watchdog);
                window.removeEventListener('online', onOnline);
                if (timer) clearTimeout(timer);
                if (firstFrameTimer) clearTimeout(firstFrameTimer);
                live?.close();
              },
            };
          };
          /* ROW 346: the live stream is the HISTORY'S venue (histSourceRef, set when getBars delivered the candles; klinecharts calls subscribeBar from that
             delivery). It read "has a Bybit pair", so a Bybit coin whose history came from Binance got Bybit live ticks on Binance candles. */
          liveCbRef.current = callback;
          /* ROW 366: history from the second venue means the live stream is a fallback too: its closed candles are replaced by the marks' read. */
          liveFallbackRef.current = histSourceRef.current === 'bybit' && !!bnSym;
          if (bybitSym && histSourceRef.current === 'bybit') startBybit(bybitSym);
          else if (bnSym) startBinance(bnSym);
          else if (bybitSym) startBybit(bybitSym);
        },

        unsubscribeBar: () => {
          wsRef.current?.close();
          wsRef.current = null;
          setWsStatus('connecting');
        },
      };

      chart.setDataLoader(loader);
      /* #1572: the chart is created after an async import, so `coin` and `tf` here are the values from MOUNT. If the timeframe was
         seeded from saved settings or clicked in that gap, the [coin, tf] effect below returned early (no chart yet) and would never run
         again for that value: the chart was left on the old timeframe while the page said the new one (reproduced: chart 1h, selected 4h).
         Read the latest values and tell that effect they are already applied. */
      setChartSymbolPeriod(chart, coinRef.current, tfRef.current);
      prevCoinRef.current = coinRef.current;
      prevTfRef.current   = tfRef.current;

      if (!disposed) {
        /* #712: settle-poll the container instead of a single fixed-delay
           resize. The one-shot `setTimeout(resize, 100)` this replaces
           assumed the surrounding layout - the rail, the macro cards, #656's
           own oversized panels next to this one - finishes reflowing within
           100ms of chart creation. On a real page with real network-fetched
           data it does not always: QA measured a live container 800px tall
           holding a canvas drawn at 614px, on `staging`, not a synthetic
           timing.

           A `ResizeObserver` already watches this container further down and
           calls resize() on every change it sees - that is correct and
           stays. This poll is the backstop for the case the observer cannot
           cover: the FIRST chart creation is a one-time mount effect
           (`[]` below), so if the container's height is still climbing
           when `kc.init()` first measures it, klinecharts' resize() needs to
           be told again once things stop moving, not just when they change -
           and "stopped moving" is a state the observer alone does not signal.

           Same shape as #697's contrast settle-gate earlier tonight: poll a
           cheap proxy (height, not a full relayout) until two consecutive
           reads agree, rather than guess a duration long enough for every
           page and network condition. Bounded at 3s so a container that
           genuinely never stops resizing (unlikely, but not provable from
           here) cannot poll forever. */
        let lastH = -1;
        let stableReads = 0;
        const settleStart = Date.now();
        const pollSettle = () => {
          if (disposed || !containerRef.current) return;
          const h = containerRef.current.getBoundingClientRect().height;
          chartRef.current?.resize();
          if (chartRef.current) applyProportionalPaneHeights(chartRef.current, h);
          if (h === lastH) {
            stableReads++;
            // Two consecutive matching reads, 150ms apart: not a coincidence
            // of the container being unchanged for one frame - genuinely
            // settled, so stop spending timers on it.
            if (stableReads >= 2) return;
          } else {
            stableReads = 0;
            lastH = h;
          }
          if (Date.now() - settleStart > 3000) return; // bounded, see comment above
          setTimeout(pollSettle, 150);
        };
        setTimeout(pollSettle, 100); // first read at the same delay the old single-shot used
        setChartReady(true);
      }
    })();

    // Resize chart whenever the container changes dimensions (handles mobile
    // viewport changes, and the drag-resize handle further down this file) -
    // also re-applies VOL/RSI pane proportions so they track the new height.
    const ro = new ResizeObserver(entries => {
      chartRef.current?.resize();
      const h = entries[0]?.contentRect?.height;
      if (chartRef.current && h) applyProportionalPaneHeights(chartRef.current, h);
    });
    // Captured now, used in cleanup. Reading containerRef.current inside the
    // cleanup function is a real leak, not a style nit: by the time cleanup
    // runs React may already have detached the node and nulled the ref, so the
    // dispose() below would silently no-op and leave the klinecharts instance
    // and its listeners alive. The dispose has to name the exact element the
    // chart was mounted on, which is this one.
    const containerEl = containerRef.current;
    if (containerEl) ro.observe(containerEl);

    return () => {
      disposed = true;
      ro.disconnect();
      wsRef.current?.close();
      wsRef.current = null;
      import('klinecharts').then(({ dispose }) => {
        if (containerEl) dispose(containerEl);
      }).catch(() => { /* never loaded: nothing to dispose */ });
      chartRef.current = null;
    };
  }, [hold, libAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Z4: the library's next try, on the same backoff as a failed history read and at once when the browser is back online. */
  useEffect(() => {
    if (!libFailed) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (ms: number) => {
      timer = setTimeout(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) { schedule(ms); return; }
        setLibAttempt(a => a + 1);
      }, ms);
    };
    schedule(historyRetryDelayMs(libFailuresRef.current - 1));
    const onOnline = () => { clearTimeout(timer); setLibAttempt(a => a + 1); };
    window.addEventListener('online', onOnline);
    return () => { clearTimeout(timer); window.removeEventListener('online', onOnline); };
  }, [libFailed, libAttempt]);

  // ── Reload on coin / tf change ───────────────────────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const coinChanged = prevCoinRef.current !== coin;
    const tfChanged   = prevTfRef.current   !== tf;
    if (!coinChanged && !tfChanged) return; // nothing actually changed

    startFade();
    analysisIds.current.forEach(id => chart.removeOverlay({ id }));
    analysisIds.current = [];
    alertOverlayMap.current.forEach(oid => chart.removeOverlay({ id: oid }));
    alertOverlayMap.current.clear();
    chart.removeOverlay({ name: 'emaSignal' });
    chart.removeOverlay({ name: 'reversalWarning' });
    srOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
    srOverlayIds.current = [];
    chart.removeOverlay({ name: 'emaRibbonLine' });
    emaRibbonIds.current = EMA_PERIODS.map(() => null);
    emaBarsRef.current = [];
    /* The price label's anchor read the old coin's last close until the first new bar (race hunt #1263 F): no price, no label, until this coin's own price arrives. */
    lastCloseRef.current = 0;
    setPriceLabelY(null);
    setSrLevels([]);
    /* The structure-break markers are the old coin's (race hunt #1263 E): cleared with the other overlays, so a new load that fails leaves an empty chart, not the old coin's markers. */
    setPaSignals([]);
    setActiveTool(null);

    // klinecharts' setSymbol AND setPeriod each call resetData() -> getBars().
    // Calling both on one switch fires two parallel fetches whose init callbacks
    // race - the slower (stale) one can win and paint the wrong timeframe/coin.
    // So only call the setter that actually changed, and bump loadGenRef before
    // each so any in-flight fetch from a previous switch is discarded on arrival.
    historyRetryRef.current = 0;
    if (coinChanged) {
      loadGenRef.current += 1; loadBumpedAtRef.current = Date.now();
      /* venueSymbols, not the editorial maps: Arena offers the whole universe (#1263). */
      const { binance: bnSym, bybit: bybitSym } = venueSymbols(coin);
      const baseSym  = bnSym ?? bybitSym ?? 'BTCUSDT';
      chart.setSymbol({ ticker: chartDisplaySymbol(coin), shortName: chartDisplaySymbol(coin), pricePrecision: COIN_DEC[coin] ?? 2 });
    }
    if (tfChanged) {
      loadGenRef.current += 1; loadBumpedAtRef.current = Date.now();
      chart.setPeriod(TF_TO_PERIOD[tf] ?? TF_TO_PERIOD['15m']);
    }

    prevCoinRef.current = coin;
    prevTfRef.current   = tf;

    // Safety: clear the freeze-frame overlay even if no getBars fires (e.g. an
    // unsupported symbol) so the chart can never stay stuck behind the screenshot.
    const fallback = setTimeout(endFade, 2000);
    setLoadingTf(tf);
    const loadingCap = setTimeout(() => setLoadingTf(null), 90_000);
    return () => { clearTimeout(fallback); clearTimeout(loadingCap); };
  }, [coin, tf]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Retry a history load that failed (#1572) ───────────────────────────
     getBars gives up after its own retries and tells klinecharts "no candles", which leaves an empty chart and a banner that says to
     switch timeframe or reload. QA measured it: switch timeframe while the connection is down, come back online, and the chart stayed
     at 1 live bar for 5+ minutes. Retry on a backoff, and at once when the browser says it is online again. `resetData` reloads the
     current period and re-opens the live subscription; bumping the generation first drops any older load still in flight. */
  useEffect(() => {
    if (!historyFailed) return;
    const chart = chartRef.current;
    if (!chart) return;
    const retry = () => { loadGenRef.current += 1; loadBumpedAtRef.current = Date.now(); chart.resetData(); };
    /* Offline: do not burn an attempt, but do not stop either. This used to `return` and leave the `online` event as the only way
       back, so an `online` that fired before this effect was listening (or never fired, on a network that came back without the
       browser noticing) left the chart failed until a refresh. Now it checks again at the same delay. */
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (ms: number) => {
      timer = setTimeout(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) { schedule(ms); return; }
        historyRetryRef.current += 1;
        retry();
      }, ms);
    };
    schedule(historyRetryDelayMs(historyRetryRef.current));
    const onOnline = () => { clearTimeout(timer); historyRetryRef.current = 0; retry(); };
    window.addEventListener('online', onOnline);
    return () => { clearTimeout(timer); window.removeEventListener('online', onOnline); };
  }, [historyFailed]);

  /* ── Resume: the tab came back (owner, 2026-11-18) ─────────────────────────
     Hidden for an hour or two, the tab's timers ran about once a minute or not at all, a sleep may have killed the socket without a
     close event, and the canvas may have lost its pixels. So on visible / pageshow (back-forward cache) / resume (unfrozen):
     repaint, then ask lib/chartResume.ts what the data needs - nothing, a reconnect now (whose open backfills the gap), or a full
     reload (no candles, or a gap wider than the backfill). A reload that fails keeps the candles already drawn (lastGoodRef). */
  useEffect(() => {
    if (!chartReady) return;
    const onResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const chart = chartRef.current;
      if (!chart) return;
      try { chart.resize(); } catch { /* not laid out yet */ }
      const list = chart.getDataList();
      const sock = wsKickRef.current?.state() ?? { open: false, lastMsgAt: null };
      const action = resumeAction({
        lastBarTs: list.length ? list[list.length - 1].timestamp : null,
        periodMs: periodMs(TF_TO_PERIOD[tfRef.current] ?? TF_TO_PERIOD['15m']),
        now: Date.now(),
        socketOpen: sock.open,
        lastMsgAt: sock.lastMsgAt,
      });
      if (action.do === 'none') return;
      console.warn('[chart] resume:', action.do, action.reason);
      if (action.do === 'reconnect' && wsKickRef.current) { wsKickRef.current.reconnect(action.reason); return; }
      loadGenRef.current += 1; loadBumpedAtRef.current = Date.now(); historyRetryRef.current = 0;
      chart.resetData();
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) onResume(); };
    /* A canvas whose backing store the browser dropped comes back blank; repaint it. Capture, because the event does not bubble. */
    const onCanvasRestored = () => { try { chartRef.current?.resize(); } catch { /* ignore */ } };
    const host = containerRef.current;
    document.addEventListener('visibilitychange', onResume);
    document.addEventListener('resume', onResume);
    window.addEventListener('pageshow', onPageShow);
    host?.addEventListener('contextrestored', onCanvasRestored, true);
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      document.removeEventListener('resume', onResume);
      window.removeEventListener('pageshow', onPageShow);
      host?.removeEventListener('contextrestored', onCanvasRestored, true);
    };
  }, [chartReady]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Self-heal: the chart must agree with the selected timeframe (#1572) ─
     One check every 10 s (reads about a dozen timestamps): the period klinecharts holds must be the selected one, and once the load for
     it has called back the candles must be that timeframe's. A mismatch is put right (set the period, or reload) instead of being left
     on screen. A load that has not answered within STALE_LOAD_MS is started again. See lib/chartSync.ts for what each case is. */
  useEffect(() => {
    if (!chartReady) return;
    const id = setInterval(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const wanted = TF_TO_PERIOD[tfRef.current] ?? TF_TO_PERIOD['15m'];
      const verdict = checkChartSync({
        wanted,
        actual: chart.getPeriod() ?? null,
        timestamps: chart.getDataList().map(d => d.timestamp),
        loadDelivered: deliveredGenRef.current === loadGenRef.current,
        loadAgeMs: Date.now() - loadBumpedAtRef.current,
      });
      if (verdict.ok) return;
      console.warn('[chart] out of sync, healing:', verdict.reason);
      loadGenRef.current += 1; loadBumpedAtRef.current = Date.now();
      if (verdict.heal === 'set-period') chart.setPeriod(wanted); else chart.resetData();
    }, 10_000);
    return () => clearInterval(id);
  }, [chartReady]); // eslint-disable-line react-hooks/exhaustive-deps

  /* THE QA SEAM (lib/qaChartSeam.ts): on a non-production build, `window.__LHQ_QA_CHART__.get()` returns a plain copy of what the chart holds. Read-only; absent on production. */
  useEffect(() => {
    if (!chartReady) return;
    return installQaChartSeam(() => chartRef.current, () => ({ coin, tf, layers: { sr: showSR, structure: showPA, liq: showLiq, ema: showEma, rsi: showRsi, gex: !!gexLevels } }));
  }, [chartReady, coin, tf, showSR, showPA, showLiq, showEma, showRsi, gexLevels]);

  // ── Fullscreen API ───────────────────────────────────────────────────
  useEffect(() => {
    const onFsChange = () => {
      const isFs = !!document.fullscreenElement;
      setFullscreen(isFs);
      // Let CSS transition finish then tell klinecharts to repaint
      setTimeout(() => chartRef.current?.resize(), 60);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  /* WHERE THE BROWSER HAS NO ELEMENT FULL SCREEN (iPhone Safari, and any browser that refuses it) the button used to do nothing. It then fills the viewport itself (`.klc-fs-fallback`: fixed, the whole
     screen) and Escape or the same button leaves it (owner, 2026-12-21: "make sure chart size is changeable", full-screen on the phone). Where the API works nothing changes. */
  const [fsFallback, setFsFallback] = useState(false);
  const leaveFallback = () => { setFsFallback(false); setFullscreen(false); setTimeout(() => chartRef.current?.resize(), 60); };
  useEffect(() => {
    if (!fsFallback) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') leaveFallback(); };
    window.addEventListener('keydown', onKey);
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = prev; };
  }, [fsFallback]); // eslint-disable-line react-hooks/exhaustive-deps

  /* THE PHONE'S BACK LEAVES THE CHART'S FULL SCREEN, NOT THE ARENA (QA's button test, PM 2026-12-25): the same one-step mechanism as the chart's two lists, for our own full-size view and for
     the browser's. Leaving with the button or Escape takes the step away again. */
  useBackCloses(fullscreen, () => {
    if (fsFallback) { leaveFallback(); return; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (document as any).exitFullscreen?.() ?? (document as any).webkitExitFullscreen?.();
  }, 'chart-full');
  const handleFullscreen = () => {
    if (fsFallback) { leaveFallback(); return; }
    if (!fullscreen) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const el = wrapRef.current as any;
      const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
      const fillViewport = () => { setFsFallback(true); setFullscreen(true); setTimeout(() => chartRef.current?.resize(), 60); };
      if (typeof req !== 'function') { fillViewport(); return; }
      try {
        const r = req.call(el);
        if (r && typeof r.catch === 'function') r.catch(fillViewport);
      } catch { fillViewport(); }
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (document as any).exitFullscreen?.() ?? (document as any).webkitExitFullscreen?.();
    }
  };

  /* ── Entry / SL / TP lines removed (#260) ──────────────────────────────
     The research output is a directional read now and no longer issues trade
     levels, so there is nothing left for this effect to draw.

     The CLEANUP is kept deliberately. Any overlay this effect created before
     the change still has to be removed when `result` changes, and a stale
     ENTRY line left floating on the chart after a new analysis would be worse
     than the old behaviour - it would be a price level attached to nothing.
     Dropping the effect entirely would have left that dangling for anyone whose
     chart was already showing them.

     Support/resistance is a separate mechanism and is unaffected: those are
     observations about the chart, not instructions about a position, and only
     the second kind was removed. */
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    analysisIds.current.forEach(id => chart.removeOverlay({ id }));
    analysisIds.current = [];
  }, [result]);

  /* ── The forming marker: what the live candle would fire if it closed now (lib/formingMarker.ts). Read every 5 s and when the signal or the strategy changes;
     the price is in the key so the marker follows the live price. ── */
  const [forming, setForming] = useState<{ key: string; ema: FormingSignal[]; strategy: FormingSignal[] }>({ key: '', ema: [], strategy: [] });
  const strategyFormingShown = forming.strategy.length > 0;
  const formingSources = useRef({ emaSignal, strategyOverlay });
  formingSources.current = { emaSignal, strategyOverlay };
  const readForming = useCallback(() => {
    const bars = chartRef.current?.getDataList() ?? [];
    const { emaSignal: e, strategyOverlay: o } = formingSources.current;
    const ema = bars.length && e && !e.loading ? e.formingFrom?.(bars.slice(-3)) ?? [] : [];
    const strategy = bars.length ? o?.formingFrom?.(bars.slice(-3)) ?? [] : [];
    const key = ema.length || strategy.length ? JSON.stringify([ema, strategy, bars[bars.length - 1].close]) : '';
    setForming(prev => (prev.key === key ? prev : { key, ema, strategy }));
  }, []);
  useEffect(() => {
    readForming();
    const id = setInterval(readForming, 5000);
    return () => clearInterval(id);
  }, [readForming, emaSignal, strategyOverlay, chartReady, barsTick]);

  // ── EMA signal markers - all significant crosses in the loaded data ──────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;

    chart.removeOverlay({ name: 'emaSignal' });
    if (!emaSignal || emaSignal.loading) return;
    /* The marker's own word, in the reader's language (QA #74); the arrow keeps its size. */
    const markBuy = tl('CHART_EMA_MARK_BUY');
    const markSell = tl('CHART_EMA_MARK_SELL');

    /* A SIGNAL SITS AT THE PRICE IT FIRED AT (owner, 2026-12-15, #1263): the close of the candle the rule fired on, read from the chart's own bars so a 1000x
       contract is in the chart's unit. A locked (direction-less) marker stays where it was. */
    const closeAt = new Map(chart.getDataList().map(b => [b.timestamp, b.close]));
    const place = (dir: 'long' | 'short' | 'locked', ts: number, price: number, pending: boolean, rivals?: MarkRival[]) => {
      chart.createOverlay({
        // lock stays on. In klinecharts it only gates mouse-down and
        // pressed-move (index.esm.js: `if (overlay.lock) return false` in
        // _figureMouseDownEvent, and the `!overlay.lock` guard on
        // onPressedMoving), so hover still fires and the marker stays
        // undraggable - dropping it would let a user drag a signal off its
        // candle.
        name: 'emaSignal', lock: true,
        // price is carried in extendData as well as in the point, because
        // createPointFigures only receives screen coordinates - by the time it
        // runs, the price behind the y pixel is gone.
        extendData: { dir, pending, price, hovered: dir !== 'locked' && tapMarkRef.current?.ts === ts && tapMarkRef.current.dir === dir, word: dir === 'long' ? markBuy : markSell, px: currencyPrefix(coinRef.current), rivals },   // row 159: HK$ on a HK coin, not a bare $
        points: [{ timestamp: ts, value: price }],
      } as OverlayCreate);
    };

    /* Locked coin (lib/signalCoinGate.ts): the buy/sell markers are replaced by a direction-less padlock where each signal was. */
    for (const m of emaSignal.lockedMarkers ?? []) if (emaSignal.signalLock) place('locked', m.timestamp, m.anchorPrice, false);
    /* ROW 372: each Buy / Sell mark is handed the NEWER marks (the forming one on the live candle among them), so one that would lie under a newer mark's
       box moves just clear of it (ribbonMarkBox). */
    markMemos.delete(chart);   // row 372: the marks are drawn again
    const all: Array<{ dir: 'long' | 'short'; ts: number; pending: boolean; forming: boolean }> = [
      ...emaSignal.signalLongs.map(sig => ({ dir: 'long' as const, ts: sig.firedAt ?? sig.timestamp, pending: sig.pending ?? false, forming: false })),
      ...emaSignal.signalShorts.map(sig => ({ dir: 'short' as const, ts: sig.firedAt ?? sig.timestamp, pending: sig.pending ?? false, forming: false })),
      ...forming.ema.map(f => ({ dir: f.dir, ts: f.timestamp, pending: true, forming: true })),
    ].filter(m => closeAt.has(m.ts)).sort((a, b) => a.ts - b.ts);
    for (const m of all) {
      const rivals: MarkRival[] = m.forming ? [] : all.filter(o => o.ts > m.ts).map(o => ({ ts: o.ts, value: closeAt.get(o.ts)!, past: false, forming: o.forming }));
      place(m.dir, m.ts, closeAt.get(m.ts)!, m.pending, rivals);
    }
  }, [emaSignal, chartReady, forming, barsTick, siteLocale, tl('CHART_EMA_MARK_BUY')]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Reversal warnings - RSI divergence, a leading heads-up distinct from the
  //     ribbon's confirmed buy/sell markers above ─────────────────────────────
  // Re-enabled per user request - these amber RSI-divergence markers can
  // contradict the ribbon's own Buy/Sell markers and the AI read (mid-trend
  // exhaustion warning, not a confirmed signal), but the user wants them
  // visible on the chart again rather than only feeding the Confluence
  // "RSI Divergence Warning" penalty silently.
  const SHOW_REVERSAL_WARNINGS = true;
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;

    chart.removeOverlay({ name: 'reversalWarning' });
    if (!SHOW_REVERSAL_WARNINGS) return;
    if (!emaSignal || emaSignal.loading) return;

    for (const w of emaSignal.reversalWarnings) {
      chart.createOverlay({
        name: 'reversalWarning', lock: true,
        extendData: { dir: w.dir },
        points: [{ timestamp: w.timestamp, value: w.anchorPrice }],
      } as OverlayCreate);
    }
  }, [emaSignal, chartReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Sync price alert lines ───────────────────────────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;

    // Remove stale alert overlays
    alertOverlayMap.current.forEach(oid => chart.removeOverlay({ id: oid }));
    alertOverlayMap.current.clear();

    if (!chartAlerts?.length) return;

    chartAlerts.forEach(alert => {
      const id = chart.createOverlay({
        name: 'horizontalStraightLine',
        groupId: 'price_alerts',
        lock: false,
        points: [{ value: alert.target_price }],
        styles: {
          // Baked in at creation, which is why themeInk is in this effect's
          // deps - the line is the control the user drags, and at 1.78:1 on a
          // light chart it was close to invisible (#752).
          line: { style: 'dashed', color: overlayInk.alertLine, size: 1, dashedValue: [5, 3] },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onPressedMoveEnd: ({ overlay }: { overlay: { points: Array<{ value?: number }> } }) => {
          const newPrice = overlay.points[0]?.value;
          if (newPrice !== undefined) onAlertMoveRef.current?.(alert.id, newPrice);
        },
      } as OverlayCreate);
      if (typeof id === 'string') alertOverlayMap.current.set(alert.id, id);
    });
  }, [chartAlerts, chartReady, themeInk]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Draw / redraw S/R level lines ───────────────────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    srOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
    srOverlayIds.current = [];
    if (!showSR || !srLevels.length) return;
    const labelOffsets = computeLabelOffsets(srLevels);
    for (const level of srLevels) {
      const id = chart.createOverlay({
        name: 'srLevelLine',
        groupId: 'sr_levels',
        lock: true,
        extendData: { srType: level.type, price: level.price, labelYOffset: labelOffsets.get(level.price) ?? 0, px: currencyPrefix(coinRef.current) },   // row 159: the prefix travels with the overlay
        points: [{ value: level.price }],
      } as OverlayCreate);
      if (typeof id === 'string') srOverlayIds.current.push(id);
    }
  }, [srLevels, showSR, chartReady, coin]); // eslint-disable-line react-hooks/exhaustive-deps -- coin: the prefix travels in extendData (row 159)

  // ── The picked strategy's drawings: its levels, zone or line, and the arrow on a signal candle ──────────
  // Latest state only: everything from the previous state is removed first, so a new strategy, coin or timeframe never leaves a stale line. ovLabelProbe changes when the labels or the language do, so the text is redrawn.
  /* `ovLabelProbe` also changes when the strategy's position box shows or hides, so the effect below (whose dependency list is pinned) redraws the entry, stop and target lines it gives way to the box. */
  // '#f': a forming strategy mark is on the live candle, so the words of the marks near it are measured against it (S2)
  const ovLabelProbe = tl('STRAT_OV_BREAK') + (strategyBoxName != null && strategyCallFrom(strategyOverlay) ? '#box' : '') + (strategyFormingShown ? '#f' : '');
  /* THE PICKED STRATEGY'S LIVE CALL AS A POSITION BOX (owner 2026-12-21, option B): drawn only when the page names the strategy (strategyBoxName) and it has a live BUY or SELL. Its entry, stop and target lines are then the box. */
  const strategyCall = strategyBoxName != null ? strategyCallFrom(strategyOverlay) : null;
  const strategyCallKey = strategyCall ? `${strategyCall.ts}|${strategyCall.dir}|${strategyCall.entry}|${strategyCall.stop}|${strategyCall.target}` : '';
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    strategyOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
    strategyOverlayIds.current = [];
    /* While the strategy's position box is shown its entry, stop and target are the box, so those three plain lines are left out (the box draws them with their prices). */
    const boxShown = strategyBoxName != null && !!strategyCallFrom(strategyOverlay);
    /* Row 219: with the stop too close for a trade box, the plain Entry, Stop and Target lines are left out too, or the box's levels would stay as lines. */
    const ov = (boxShown || callTooClose(strategyOverlay)) && strategyOverlay ? { ...strategyOverlay, levels: strategyOverlay.levels.filter(l => l.labelKey !== 'STRAT_OV_ENTRY' && l.labelKey !== 'STRAT_OV_STOP' && l.labelKey !== 'STRAT_OV_TARGET') } : strategyOverlay;
    if (!ov) return;
    /* ROW 232: NOTHING OF A STRATEGY ON A CHART WITHOUT CANDLES. Its lines, labels and marks come from its own candle read, so while the chart's history is
       still loading or has failed they stood alone on an empty chart (PEPE 15m, an axis of 0 to 10 with EMA labels at its edge). They are drawn once the
       chart has candles: this effect runs again on barsTick. */
    if (chart.getDataList().length === 0) return;
    const px = currencyPrefix(coinRef.current);
    /* ONE UNIT (row 158, replacing #1263's conversion here): the chart draws every coin in its primary venue's unit (lib/candleUnit.ts), which is the
       strategy's unit too (fetchOHLCV, arenaPriceUnit), so its levels, zones and lines are handed to the chart as they are. */
    const add = (name: string, points: Array<{ timestamp: number; value: number }>, extendData: Record<string, unknown>) => {
      if (!points.length || !points.every(p => Number.isFinite(p.timestamp) && Number.isFinite(p.value))) return;
      const id = chart.createOverlay({ name, groupId: 'strategy_overlay', lock: true, points, extendData } as OverlayCreate);
      if (typeof id === 'string') strategyOverlayIds.current.push(id);
    };
    ov.zones.forEach((z, zi) => add('strategyZone', [{ timestamp: z.fromTs, value: z.top }, { timestamp: z.toTs, value: z.bottom }], { kind: z.kind, text: tl(z.labelKey), priceText: `${px}${fmtPx(((z.top + z.bottom) / 2))}`, slot: zi }));
    /* A STRATEGY'S MOVING-AVERAGE LINE IS DRAWN OVER THE WHOLE HISTORY HELD, like the ribbon (PM, 2026-12-10: scrolled back, the EMA stack's four EMAs and the cross's 50 and 200 stopped at the
       strategy's own recent window). Those lines are recomputed here from the chart's bar list, which scroll-back extends; every other line (a channel rail, a swing) is the strategy's own points. */
    const fullEma = (l: { labelKey: string; labelParams?: Record<string, string | number> }): Array<{ timestamp: number; value: number }> | null => {
      if (l.labelKey !== 'STRAT_OV_EMA' && l.labelKey !== 'STRAT_OV_MA') return null;
      const n = Number(l.labelParams?.n);
      if (!Number.isFinite(n) || n < 2) return null;
      /* MA {n} is the plain mean of the last n closes (the EMA stack's MA 200 on 4h, row 296), the same as lib/strategyCore.ts smaArr */
      const series = l.labelKey === 'STRAT_OV_MA' ? computeSmaSeries(emaBarsRef.current, n) : computeEmaSeries(emaBarsRef.current, n);
      return series.length >= 2 ? series.map(q => ({ timestamp: q.timestamp, value: q.value })) : null;
    };
    /* LINE LABELS NEVER OVERLAP (owner, #1263 item 145; QA picture of #3115, BTC 1w 390: the EMA 20 and EMA 50 labels sat on each other at the right end): every polyline is built first, and each carries the last value of ALL the lines so its label can find where the others' labels sit. */
    const lineSeries = ov.lines.map(l => fullEma(l) ?? l.points.map(p => ({ timestamp: p.ts, value: p.price })));
    const lineEnds = lineSeries.map(q => (q.length ? q[q.length - 1].value : NaN));
    const lineTexts = ov.lines.map(l => tl(l.labelKey, l.labelParams));   // the tag step measures every label of the stack (series, texts, px)
    const byPrice = [...ov.levels].sort((a, b) => a.price - b.price);
    const prices = byPrice.map(l => l.price);
    const levelTexts = byPrice.map(l => `${tl(l.labelKey, l.labelParams)} ${px}${fmtPx(l.price)}`), fromTss = byPrice.map(l => l.fromTs);   // the tag step measures every label of the stack
    /* the line names give way to the price labels where they are drawn (levelLabelLayout), so each line is handed the levels too */
    ov.lines.forEach((l, li) => add('strategyPolyline', lineSeries[li], { role: l.role, text: tl(l.labelKey, l.labelParams), slot: li, ends: lineEnds, idx: li, series: lineSeries, texts: lineTexts, px, levels: { prices, fromTss, texts: levelTexts } }));
    ov.levels.forEach(l => add('strategyLevelLine', [{ timestamp: l.fromTs, value: l.price }], { role: l.role, prices, rank: byPrice.indexOf(l), slotBase: ov.lines.length, text: `${tl(l.labelKey, l.labelParams)} ${px}${fmtPx(l.price)}`, fromTss, texts: levelTexts, px }));
    /* The live call and the strategy's last few PAST signals on the candles in view (lib/strategies/chartDrawings.ts recentSignals), each with its word (S2)
       and its distance in candles to the nearest other strategy mark, the forming one on the live candle included, so a word that would run into the
       next mark is left out (strategyMarker). */
    const bars = chart.getDataList();
    const idxOf = new Map(bars.map((b, i) => [b.timestamp, i]));
    const marks = [
      ...(ov.marker ? [{ ts: ov.marker.ts, dir: ov.marker.dir, past: false }] : []),
      ...(ov.history ?? []).map(h => ({ ts: h.ts, dir: h.dir, past: true })),
    ].filter(m => idxOf.has(m.ts));
    /* ROW 337: the newest mark (the live call, or else the latest past mark) always keeps its word; every other mark gives way only to a NEWER mark whose box
       it would really overlap (strategyMarker, in pixels), the forming mark on the live candle counted as the newest of the others. */
    const live = bars.length ? bars[bars.length - 1] : null;
    markMemos.delete(chart);   // row 372: the marks are drawn again, so every kept box is worked out again
    const formingRival: MarkRival[] = strategyFormingShown && live ? [{ ts: live.timestamp, value: live.close, past: false, forming: true }] : [];
    const newestTs = marks.length ? Math.max(...marks.map(m => m.ts)) : null;
    const hasLive = marks.some(m => !m.past);
    marks.forEach((m) => {
      const i = idxOf.get(m.ts)!;
      const always = !m.past || (!hasLive && m.ts === newestTs);
      const rivals: MarkRival[] = always ? [] : [...marks.filter(o => o.ts > m.ts).map(o => ({ ts: o.ts, value: bars[idxOf.get(o.ts)!].close, past: o.past })), ...formingRival].sort((a, b) => a.ts - b.ts);
      add('strategyMarker', [{ timestamp: m.ts, value: bars[i].close }], { dir: m.dir, past: m.past, word: tl(m.dir === 'long' ? 'CHART_EMA_MARK_BUY' : 'CHART_EMA_MARK_SELL'), always, rivals });
    });
  }, [strategyOverlay, chartReady, themeInk, ovLabelProbe, barsTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The picked strategy's live call as a position box, anchored on its own signal candle (owner 2026-12-21). A read never moves it. Once a later candle has reached the target or the stop the box stays where it is, greyed, with "Target hit" or "Stopped". ──
  const [boxStatus, setBoxStatus] = useState<'open' | 'target' | 'stopped'>('open');
  useEffect(() => {
    if (!strategyCall) { setBoxStatus(prev => (prev === 'open' ? prev : 'open')); return; }
    const read = () => { const next = callStatus(chartRef.current?.getDataList() ?? [], strategyCall); setBoxStatus(prev => (prev === next ? prev : next)); };
    read();
    const id = setInterval(read, 5000);
    return () => clearInterval(id);
  }, [strategyCallKey, chartReady, barsTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const callBoxIds = useRef<string[]>([]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    callBoxIds.current.forEach(id => chart.removeOverlay({ id }));
    callBoxIds.current = [];
    if (!strategyCall || strategyBoxName == null) return;
    /* Row 232, as for the strategy's lines: no position box on a chart without candles (it is drawn when they arrive: barsTick). */
    if (chart.getDataList().length === 0) return;
    const px = currencyPrefix(coinRef.current);
    const entry = strategyCall.entry, stop = strategyCall.stop, target = strategyCall.target != null ? strategyCall.target : null;
    const pct = (v: number) => { const x = (v - entry) / entry * 100; return (x >= 0 ? '+' : '') + x.toFixed(2) + '%'; };
    const id = chart.createOverlay({ name: 'positionBox', groupId: 'strategy_box', lock: true, zLevel: BOX_Z_LEVEL,
      points: [{ timestamp: strategyCall.ts, value: entry }, { timestamp: strategyCall.ts, value: target ?? entry }, { timestamp: strategyCall.ts, value: stop }],
      extendData: {
        hasTarget: target != null,
        targetText: target != null ? `${tl('STRAT_OV_TARGET')} ${px}${fmtPx(target)} (${pct(target)})` : '',
        entryText: `${tl('STRAT_OV_ENTRY')} ${px}${fmtPx(entry)}`,
        entryLabelled: false,
        long: stop < entry,   // the trade's direction: the Target and Stop labels take their sides from it, never from pixels
        px,   // the S/R tags' widths are measured with the coin's own price prefix (positionBoxLayout)
        stopText: `${tl('STRAT_OV_STOP')} ${px}${fmtPx(stop)} (${pct(stop)})`,
        rrText: target != null && strategyCall.rr != null ? tl('CHANNEL_BOX_RR', { rr: strategyCall.rr.toFixed(1) }) : '',
        caption: tl('READ_DRAW_FROM_STRATEGY', { name: strategyBoxName }),
        outside: true,
        grey: boxStatus !== 'open',
        status: boxStatus === 'target' ? tl('READ_DRAW_TARGET_HIT') : boxStatus === 'stopped' ? tl('READ_DRAW_STOPPED') : '',
      } } as OverlayCreate);
    if (typeof id === 'string') callBoxIds.current.push(id);
  }, [strategyCallKey, strategyBoxName, boxStatus, chartReady, barsTick, themeInk, ovLabelProbe]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── What the last Quick or Deep read carries, drawn as lines and a band (lib/readOnChart.ts, owner 2026-12-21): its support and resistance, the nearest above and below, the watch and cancel levels, and the liquidity band when its text names a price range. No entry, stop or target: a read has none. ──
  const readOverlayIds = useRef<string[]>([]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    readOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
    readOverlayIds.current = [];
    if (!readDrawing) return;
    const list = chart.getDataList();
    if (!list || list.length < 2) return;
    const fromTs = list[Math.max(0, list.length - 40)].timestamp;
    const px = currencyPrefix(coinRef.current);
    const add = (name: string, points: Array<{ timestamp: number; value: number }>, extendData: Record<string, unknown>) => {
      if (!points.every(pt => Number.isFinite(pt.timestamp) && Number.isFinite(pt.value))) return;
      const id = chart.createOverlay({ name, groupId: 'read_overlay', lock: true, points, extendData } as OverlayCreate);
      if (typeof id === 'string') readOverlayIds.current.push(id);
    };
    const byPrice = [...readDrawing.levels].sort((a, b) => a.price - b.price);
    const prices = byPrice.map(l => l.price);
    const nameKey = { support: 'READ_DRAW_SUPPORT', resistance: 'READ_DRAW_RESISTANCE', watch: 'READ_DRAW_WATCH', cancel: 'READ_DRAW_CANCEL' } as const;
    readDrawing.levels.forEach(l => add('strategyLevelLine', [{ timestamp: fromTs, value: l.price }], {
      role: l.kind === 'watch' ? 'confirm' : l.kind === 'cancel' ? 'invalid' : 'ref', prices, rank: byPrice.indexOf(l), slotBase: 0,
      text: `${tl(nameKey[l.kind])} ${px}${fmtPx(l.price)}`, fromTss: byPrice.map(() => fromTs), texts: byPrice.map(b => `${tl(nameKey[b.kind])} ${px}${fmtPx(b.price)}`), px,
    }));
    if (readDrawing.band) add('readBand', [{ timestamp: fromTs, value: readDrawing.band.hi }, { timestamp: fromTs, value: readDrawing.band.lo }], { text: `${tl('READ_DRAW_LIQUIDITY')} ${px}${fmtPx(readDrawing.band.lo)}–${px}${fmtPx(readDrawing.band.hi)}` });
  }, [readDrawing, chartReady, themeInk, ovLabelProbe, barsTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The picked strategy's forming arrow, redrawn as the live price moves ──
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    const ids: string[] = [];
    const bars = chart.getDataList();
    const idxOf = new Map(bars.map((b, i) => [b.timestamp, i]));
    markMemos.delete(chart);   // row 372: the forming mark is drawn again
    /* ROW 337: the forming mark keeps its word unless its box would really overlap the live call's or a past mark's (strategyMarker, in pixels) */
    const others: MarkRival[] = [
      ...(strategyOverlay?.marker && idxOf.has(strategyOverlay.marker.ts) ? [{ ts: strategyOverlay.marker.ts, value: bars[idxOf.get(strategyOverlay.marker.ts)!].close, past: false }] : []),
      ...(strategyOverlay?.history ?? []).filter(h => idxOf.has(h.ts)).map(h => ({ ts: h.ts, value: bars[idxOf.get(h.ts)!].close, past: true })),
    ];
    for (const f of forming.strategy) {
      const i = idxOf.get(f.timestamp);
      if (i === undefined) continue;
      const bar = bars[i];
      // S2: hollow, with its word only when its box does not overlap the live call's or a past mark's
      const id = chart.createOverlay({ name: 'strategyMarker', lock: true, points: [{ timestamp: bar.timestamp, value: bar.close }], extendData: { dir: f.dir, forming: true, word: tl(f.dir === 'long' ? 'CHART_EMA_MARK_BUY' : 'CHART_EMA_MARK_SELL'), rivals: others.filter(o => o.ts !== bar.timestamp) } } as OverlayCreate);
      if (typeof id === 'string') ids.push(id);
    }
    return () => ids.forEach(id => chart.removeOverlay({ id }));
  }, [forming, chartReady, strategyOverlay, siteLocale]); // eslint-disable-line react-hooks/exhaustive-deps

  // Publish the newest structure break upward. Separate from the drawing effect
  // below so it is not gated on showPA - a consumer scoring the market wants the
  // signal whether or not the user has markers switched on.
  const onStructureRef = useRef(onStructure);
  useEffect(() => { onStructureRef.current = onStructure; }, [onStructure]);
  /* LIVE BARS FOR THE SOUND ALERTS: every 5 s hand the last 22 bars the chart already holds (the live stream keeps the last one current) to the page, tagged with the
     coin and timeframe, so the page can tell a stale batch from the chart it is showing. */
  const onLiveBarsRef = useRef(onLiveBars);
  useEffect(() => { onLiveBarsRef.current = onLiveBars; }, [onLiveBars]);
  useEffect(() => {
    const id = setInterval(() => {
      const cb = onLiveBarsRef.current;
      const chart = chartRef.current;
      if (!cb || !chart) return;
      const list = chart.getDataList();
      if (!list || list.length < 22) return;
      cb({ coin: coinRef.current, tf, bars: list.slice(-22).map(b => ({ timestamp: b.timestamp, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume ?? 0 })) });
    }, 5000);
    return () => clearInterval(id);
  }, [tf]);
  useEffect(() => {
    onStructureRef.current?.(paSignals.length ? paSignals[paSignals.length - 1] : null);
  }, [paSignals]);

  // ── Draw / redraw market-structure break markers ─────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    paOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
    paOverlayIds.current = [];
    if (!showPA || !paSignals.length) return;
    for (const sig of paSignals) {
      const id = chart.createOverlay({
        name: 'structureBreak',
        groupId: 'structure_breaks',
        lock: true,
        extendData: { dir: sig.dir, kind: sig.kind, volumeBacked: sig.volumeBacked },
        points: [{ timestamp: sig.timestamp, value: sig.price }],
      } as OverlayCreate);
      if (typeof id === 'string') paOverlayIds.current.push(id);
    }
  }, [paSignals, showPA, chartReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── GEX context lines (BTC only): max-pain magnet + zero-gamma flip ──────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    gexLevelIds.current.forEach(id => chart.removeOverlay({ id }));
    gexLevelIds.current = [];
    if (!gexLevels) return;
    const lines: Array<{ gexType: 'maxpain' | 'flip'; price: number }> = [];
    if (gexLevels.maxPain != null && isFinite(gexLevels.maxPain)) lines.push({ gexType: 'maxpain', price: gexLevels.maxPain });
    if (gexLevels.flip    != null && isFinite(gexLevels.flip))    lines.push({ gexType: 'flip',    price: gexLevels.flip });
    const labelOffsets = computeLabelOffsets(lines);
    for (const l of lines) {
      const id = chart.createOverlay({
        name: 'gexLevelLine',
        groupId: 'gex_levels',
        lock: true,
        extendData: { ...l, labelYOffset: labelOffsets.get(l.price) ?? 0, px: currencyPrefix(coinRef.current) },   // row 159
        points: [{ value: l.price }],
      } as OverlayCreate);
      if (typeof id === 'string') gexLevelIds.current.push(id);
    }
  }, [gexLevels, chartReady, coin]); // eslint-disable-line react-hooks/exhaustive-deps -- coin: the prefix travels in extendData (row 159)

  // ── Realized liquidation cluster lines (#766) ────────────────────────────
  /* Deliberately NOT built on store.btcLiqLevels. That array is permanently
     empty - Coinglass retired the v2 endpoints this app called, v4 answers
     401 on this tier, and pendings/PENDING.md:18 defers it until revenue
     (MarketProvider.tsx:927-946). An overlay fed from it would compile, pass
     review and never draw a single line. The source here is LiqFeed's live
     keyless streams, lifted through the page - see app/arena/page.tsx.
     The slice is defensive: the caller already limits to LIQ_CLUSTER_LINES,
     but this effect is what actually decides how much ink lands on the chart,
     so it enforces the ruling itself rather than trusting its input.

     #1075: `mergeLiqBands` runs AFTER the eight-heaviest selection below, not
     instead of it - #766's "eight" still means the eight heaviest raw
     clusters, same as before. What changes is that those eight no longer
     draw one line each unconditionally: clusters within
     `LIQ_BAND_MERGE_BUCKETS` bucket-widths of a neighbour collapse into one band, so the
     chart can show anywhere from 2 to 8 lines depending on how clustered the
     heaviest eight happen to be at that moment. */
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;
    liqClusterIds.current.forEach(id => chart.removeOverlay({ id }));
    liqClusterIds.current = [];
    if (!showLiq || !liqLevels?.length) return;
    /* The tag wording per kind and side; the dollar figure is filled in at draw time (it may be a merged total). */
    const U = '@@USD@@';
    const texts: Record<string, string> = {
      realized_long: tl('CHART_LIQ_REALIZED_LONGS', { usd: U }), realized_short: tl('CHART_LIQ_REALIZED_SHORTS', { usd: U }), realized_mixed: tl('CHART_LIQ_REALIZED_MIXED', { usd: U }),
      estimated_long: tl('CHART_LIQ_EST_LONGS', { usd: U }), estimated_short: tl('CHART_LIQ_EST_SHORTS', { usd: U }), estimated_mixed: tl('CHART_LIQ_EST_MIXED', { usd: U }),
    };
    /* THE LIQUIDATION TAG YIELDS TO AN S/R TAG (#1263): the S/R tags keep their own offsets; the layer steps clear of them (placeLiqLabels, in pixels). */
    const srOffsets = computeLabelOffsets(srLevels);
    const sr = showSR && srLevels.length ? srLevels.map(l => ({ price: l.price, offset: srOffsets.get(l.price) ?? 0 })) : [];
    const id = chart.createOverlay({
      name: 'liqClusterLine',
      groupId: 'liq_clusters',
      lock: true,
      extendData: { levels: liqLevels, texts, sr },
      points: [{ value: liqLevels[0].price }],
    } as OverlayCreate);
    if (typeof id === 'string') liqClusterIds.current.push(id);
  }, [liqLevels, showLiq, chartReady, srLevels, showSR, tl]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── The strategy selection's klinecharts indicators (#930) ─────────────────
   *
   * ADDITIVE, AND THAT IS A PRODUCT DECISION RATHER THAN A SHORTCUT. The
   * overlays this chart already draws - the EMA ribbon, liquidation clusters,
   * S/R and GEX lines - are driven by their own props and are on today for
   * everyone. Gating those on the selection would mean an empty selection shows
   * a bare chart, and an empty selection is the DEFAULT ("let the read choose").
   * So selecting an overlay-backed indicator is currently a no-op: it is
   * already drawn. Selecting a builtin adds it.
   *
   * WHICH ENTRIES DO SOMETHING HERE, said plainly because the panel offers 21
   * and this handles a subset:
   *
   *   source: 'builtin'  createIndicator - SMA, SAR, RSI, MACD, BOLL
   *   source: 'overlay'  already drawn from its own prop, nothing to do
   *   source: 'new'      NOT IMPLEMENTED - no calculation exists yet
   *
   * A `new` entry selected today draws nothing. That is visible to the user as
   * "I picked Supertrend and no line appeared", which is worse than the chip
   * being absent - but the chip list is the owner-approved design and inventing
   * a different one here would be the larger wrong. Recorded rather than hidden.
   *
   * `pane` comes from the registry and is not cosmetic: klinecharts folds every
   * indicator's values into its pane's auto Y-range, which is why a long EMA on
   * the candle pane once dragged the axis ~11x wider than the visible range. An
   * entry marked `own` gets its own pane for that reason. */
  /* #1347 item 11: the sync effect below has two silent-failure paths -
     `createIndicator` returning null for an indicator the chip list still
     shows as selected (the registry's own unit test should make this
     unreachable for a real builtin id, but "should" is not "does" if that
     test and this chart ever drift), and `overrideIndicator` throwing on a
     param edit, which used to just leave the OLD line on screen with no
     sign the new value hasn't taken effect ("next sync retries" is true but
     invisible). Both land here as one shared, low-noise notice - one
     mechanism for "the chart couldn't draw what you selected/changed",
     matching the Bybit-fallback badge's own precedent (below) rather than
     inventing a second corner-label pattern. */
  const [chartSyncIssues, setChartSyncIssues] = useState<string[]>([]);
  const activeIndicatorIds = useRef<Map<string, string>>(new Map());
  /* Last calcParams actually applied per active indicator, serialized for a
     cheap diff (#1008). Lets a param edit on an indicator that stays selected
     take an `overrideIndicator` path instead of falling through to
     remove/recreate - see the plan on #1008 for why update-in-place matters
     here: it is the same reasoning `activeIndicatorIds` already exists for on
     the selection side, just applied to the params side too. */
  const activeParamsRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;

    const wanted = new Map<string, IndicatorEntry>();
    for (const id of indicators) {
      const entry = findIndicator(id);
      // A default pane (RSI) is already drawn: selecting its chip never adds a second one (owner, 2026-10-08).
      if (entry && entry.source === 'builtin' && !DEFAULT_PANE_INDICATORS.has(id)) wanted.set(id, entry);
    }

    /* REMOVE BY THE INDICATOR'S OWN ID, not by pane.
     *
     * `createIndicator` returns the id it assigned, and `IndicatorFilter` is
     * `Partial<Pick<Indicator, 'id' | 'paneId' | 'name'>>` - so an id is both
     * exact and safe. Removing by `paneId` would have taken out everything in
     * that pane, which for `candle_pane` means the chart's own overlays. */
    for (const [key, indicatorId] of [...activeIndicatorIds.current.entries()]) {
      if (wanted.has(key)) continue;
      try { chart.removeIndicator({ id: indicatorId }); } catch { /* already gone */ }
      activeIndicatorIds.current.delete(key);
      activeParamsRef.current.delete(key);
    }

    // Add what is newly selected.
    const failed: string[] = [];
    const qaFail = qaForcedChartFailure();
    for (const [key, entry] of wanted) {
      const calcParams = toCalcParams(entry, indicatorParams?.[key]);
      const serialized = JSON.stringify(calcParams);

      const existingId = activeIndicatorIds.current.get(key);
      if (existingId) {
        /* Already on the chart - only a params edit is new. Compare against
           the last-applied snapshot rather than overriding unconditionally on
           every sync: this effect also re-runs for unrelated reasons (e.g.
           `chartReady` toggling), and an unconditional override would recreate
           the theme-independent styling churn `overrideIndicator` exists to
           avoid in the first place. */
        if (activeParamsRef.current.get(key) !== serialized) {
          try {
            /* `name` is the one required field on `IndicatorCreate` (klinecharts'
               own type - everything else, `id` included, is optional via
               `ExcludePickPartial`). Passing both `id` and `name` targets this
               exact instance rather than every indicator sharing the name -
               relevant for RSI, which also has an always-on pane elsewhere on
               this chart (line ~997). */
            if (qaFail === 'override-throw') throw new Error('QA-forced overrideIndicator failure');
            chart.overrideIndicator({ id: existingId, name: entry.id, calcParams });
            activeParamsRef.current.set(key, serialized);
          } catch {
            // #1347 item 11: leave the stale snapshot so the next sync
            // retries, as before - now also surfaced, since the chart still
            // shows the OLD line under the input's NEW value until a retry
            // succeeds, with nothing saying so.
            failed.push(entry.label);
          }
        }
        continue;
      }

      try {
        /* `CreateIndicatorOptions` is `{ isStack?, pane?: PaneOptions, yAxis? }`
         * - the pane always goes under a `pane` key, for the candle pane as
         * much as for a new one.
         *
         * QA caught the first version passing `{ id: 'candle_pane' }` here.
         * `id` is not a key of that type, so it was ignored, klinecharts made a
         * fresh pane for every candle-pane indicator, and the later remove
         * targeted a pane the indicator had never been in - one permanent
         * zombie pane per select/deselect cycle, for SMA, PSAR and Bollinger.
         *
         * THE CAST IS WHY IT SHIPPED. `(chart as any)` turned a compile error
         * into a live defect; without it this never builds. It is gone. */
        if (qaFail === 'create-throw') throw new Error('QA-forced createIndicator failure');
        const indicatorId = qaFail === 'create-null' ? null : chart.createIndicator(
          { name: entry.id, calcParams },
          entry.pane === 'own'
            ? { pane: { id: `strat_${key.toLowerCase()}`, height: 90, minHeight: 30 } }
            /* STACKED, so two or three candle-pane indicators (SMA / SAR / Bollinger) all draw (QA indicators matrix #1263, D1 HIGH: without isStack klinecharts removes the pane's earlier indicator when another is created, so choosing two or more drew only the LAST while the chips of all read pressed). */
            : { isStack: true, pane: { id: 'candle_pane' } },
        );
        /* NULL, NOT A THROW. `createIndicator` returns `Nullable<string>` and
         * gives back null for a name klinecharts does not know - it does not
         * raise. The previous comment here claimed the catch handled that; it
         * never could, because nothing was thrown. A null simply leaves nothing
         * in the map, so the next sync does not try to remove an indicator that
         * was never created. The registry test that checks every builtin id
         * against the 27 names klinecharts ships is what actually guards it -
         * #1347 item 11 adds a visible fallback for the residual case that
         * test doesn't cover (a drift between the registry and whatever
         * klinecharts version is actually loaded), rather than leaving the
         * chip selected and pressed with nothing to show for it. */
        if (indicatorId) {
          activeIndicatorIds.current.set(key, indicatorId);
          activeParamsRef.current.set(key, serialized);
        } else {
          failed.push(entry.label);
        }
      } catch {
        // a genuine render error - leave the map untouched and carry on
        failed.push(entry.label);
      }
    }
    setChartSyncIssues(failed);
  }, [indicators, indicatorParams, chartReady]);

  // ── Restore user-drawn lines for this coin, and swap them out on coin change ──
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartReady) return;

    /* SWAPPING THE COIN'S DRAWINGS IS NOT THE TRADER EDITING THEM (race hunt #1263 A): removing the old coin's drawings here fired their `onRemoved`, which saved under `coinRef.current`, already the NEW
       coin. The new coin's own saved drawings were overwritten with the old coin's, and it was left holding the old coin's last drawing. While the swap runs nothing is saved, and a drawing saves under
       the coin it was created for. */
    drawingsSwapRef.current = true;
    try {
      userDrawOverlayIds.current.forEach(id => chart.removeOverlay({ id }));
      userDrawOverlayIds.current = [];

      userDrawOverlayIds.current = drawSaved(chart, loadDrawings(coin), coin, drawingsSwapRef);
    } finally {
      drawingsSwapRef.current = false;
    }
  }, [coin, chartReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Draw Structure (#1818 option D) ──────────────────────────────────
  const [proposals, setProposals] = useState<DrawnShape[]>([]);
  /* TRUE FROM THE CLICK ON DRAW STRUCTURE until the chart is cleared. (It also drew the Channel strategy's rails and risk box until that strategy was removed, 2026-12-28.) */
  const [dsClicked, setDsClicked] = useState(false);
  const [dsLoading, setDsLoading] = useState(false);
  /* ROW 387: THE ERROR IS KEPT AS ITS LABEL KEY, not as words, so it follows the language when it changes; only the not-Pro answer (403) carries
     the server's own sentence, which is kept as it came. */
  const [dsError, setDsError] = useState<{ key: LabelKey } | { text: string } | null>(null);
  /* A SUCCESSFUL READ THAT PROPOSED NOTHING IS ITS OWN STATE, not an error and not the initial
     one. Without it the panel below opens on `proposals.length > 0 || dsError`, so a response
     carrying zero structures opened nothing at all: the button flicked from "Reading the
     chart..." back to "Draw Structure" and the user - who has just spent one of a capped number
     of AI calls - was shown no difference between that and a click that did not register.
     `DRAW_STRUCTURE_NONE` was written for this and had no render site in the repository. */
  const [dsNone, setDsNone] = useState(false);
  /* Too few closed candles at this timeframe for a read: an answer of its own, with its own sentence. */
  const [dsTooFew, setDsTooFew] = useState(false);
  /* Row 219: the channel setup box was left out because its stop is too close to cover trading costs; the Draw structure menu says so, so the button never seems to do nothing. */
  const proposalIds = useRef<string[]>([]);
  /** The right offset set for the Draw Structure levels, and the one before it, so Clear can give it back (row 359). */
  const levelRoomRef = useRef<{ before: number; set: number } | null>(null);

  /* THE DRAW STRUCTURE MENU HAS AN OPEN STATE (#1263). It used to render whenever there was something to
     show - proposals, an error or "none" - and its only control was Clear, which also deletes the lines. So
     after a read the menu covered the chart for good: Escape and a click elsewhere did nothing. The Draw menu
     beside it already had the right shape (open flag, Escape, click-away), and this mirrors it.

     THE LINES AND THE MENU ARE SEPARATE THINGS. Closing the menu never touches the overlays: they live in
     PROPOSAL_GROUP and only `clearProposals` removes them. The menu opens by itself when a read finishes
     (result, error or "none") and is closed by Escape or a click outside; the button reopens it while
     proposals exist, WITHOUT a new request, so reopening spends no read.

     `dsMenuShown` is what is actually on screen. The flag alone can be stale (Clear and the coin/timeframe
     effect empty the content without touching it), and aria-expanded must describe the screen. */
  const [dsMenuOpen, setDsMenuOpen] = useState(false);
  const dsWrapRef = useRef<HTMLDivElement>(null);
  const dsMenuShown = dsMenuOpen && (proposals.length > 0 || !!dsError || dsNone || dsTooFew);
  useEffect(() => {
    if (!dsMenuShown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDsMenuOpen(false);
      dsWrapRef.current?.querySelector<HTMLElement>('.klc-draw-btn')?.focus();
    };
    /* ON A PHONE THE MENU LIVES IN THE LAYERS LIST (PM's review, 2026-12-25), and the toolbar's own Draw Structure box (dsWrapRef) is not drawn there: a press inside that list or on its
       button is inside, or "Clear" lost its click and a tap on the row closed and reopened the menu. */
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (dsWrapRef.current?.contains(t) || phoneMenuRef.current?.contains(t) || layersBtnRef.current?.contains(t)) return;
      setDsMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [dsMenuShown]);

  /* The two setState calls BAIL OUT when there is nothing to clear, returning the previous
     reference so React skips the re-render. This runs from an effect on every coin and
     timeframe change - which is most of what this chart does - and an unconditional
     setState([]) there is a new array each time, so every tf click would re-render the
     whole chart toolbar to replace one empty list with another. */
  const clearProposals = useCallback(() => {
    const chart = chartRef.current;
    if (chart) chart.removeOverlay({ groupId: PROPOSAL_GROUP });
    if (chart) { patternLevelBoxesByChart.delete(chart); patternLevelWordWByChart.delete(chart); }
    /* the room kept for the levels goes back, unless the reader has scrolled or zoomed since it was set */
    const room = levelRoomRef.current;
    levelRoomRef.current = null;
    if (chart && room && Math.abs((chart.getOffsetRightDistance?.() ?? -1) - room.set) < 1) chart.setOffsetRightDistance(room.before);
    proposalIds.current = [];
    setProposals(prev => (prev.length === 0 ? prev : []));
    setDsClicked(prev => (prev === false ? prev : false));
    setDsError(prev => (prev === null ? prev : null));
    /* Same bail-out as the two above, for the same reason: this runs from the coin/timeframe
       effect, which is most of what this chart does. */
    setDsNone(prev => (prev === false ? prev : false));
    setDsTooFew(prev => (prev === false ? prev : false));
  }, []);

  /* Proposals are about ONE window. Changing coin or timeframe makes every index they were
     built from meaningless, so they go rather than being redrawn against candles they were
     never fitted to. */
  useEffect(() => { clearProposals(); }, [coin, tf, clearProposals]);

  /* ROW 359: WHAT STANDS OVER THE CHART'S TOP LEFT, in pane pixels, so a shape's name is not placed under it: every visible child of the top-left column
     (badges, notices, the price-alert chips) and the chips where they stand outside it. A ResizeObserver alone missed a chip that only MOVED, when a notice
     above it came or went with the chip's size unchanged; so the column itself is observed (its size changes with every notice), and its children list.
     The shapes are painted again only when the boxes really changed, so their names take the next free place. */
  useEffect(() => {
    const chart = chartRef.current, root = containerRef.current;
    if (!chart || !root) return;
    const column = () => wrapRef.current?.querySelector<HTMLElement>('[data-testid="chart-topleft"]') ?? null;
    let last = '';
    const measure = () => {
      const o = root.getBoundingClientRect();
      const col = column();
      const els: HTMLElement[] = col ? [...col.children].filter((c): c is HTMLElement => c instanceof HTMLElement) : [];
      const chips = wrapRef.current?.querySelector<HTMLElement>('[data-testid="chart-alert-chips"]') ?? null;
      if (chips && !(col && col.contains(chips))) els.push(chips);
      const boxes: PaneBox[] = [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) boxes.push({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
      }
      const key = boxes.map((b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)}`).join(';');
      if (key === last) return;
      last = key;
      chartHtmlBlocksByChart.set(chart, boxes);
      for (const id of proposalIds.current) chart.overrideOverlay({ id });
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(measure) : null;
    const col = column();
    if (ro) { ro.observe(root); if (col) { ro.observe(col); for (const c of col.children) ro.observe(c); } }
    if (mo && col) mo.observe(col, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    return () => { ro?.disconnect(); mo?.disconnect(); };
  }, [chartAlerts, chartReady]);

  /* ONE NAME, TWO SURFACES: the chip on the chart and the menu row, so the two cannot drift. A direction belongs to the name only where the
     pattern itself has one (a bullish or bearish rectangle, pennant, flag or trend continuation); a wedge says whether it reverses or continues. */
  const shapeName = useCallback((s: DrawnShape): string => {
    const directional = s.kind === 'rectangle' || s.kind === 'pennant' || s.kind === 'flag' || s.kind === 'trend_continuation';
    const wedge = s.kind === 'rising_wedge' || s.kind === 'falling_wedge';
    const key = directional ? `${s.dir === 'bullish' ? 'BULLISH' : 'BEARISH'}_${s.kind.toUpperCase()}`
      : wedge && s.variant ? `${s.kind.toUpperCase()}_${s.variant.toUpperCase()}`
      : s.kind.toUpperCase();
    const name = tl(`DRAW_STRUCTURE_KIND_${key}` as Parameters<typeof tl>[0]);
    return s.finished ? tl('DRAW_STRUCTURE_FINISHED', { name }) : name;
  }, [tl]);

  const requestStructures = useCallback(async () => {
    const chart = chartRef.current;
    if (!chart || dsLoading) return;
    setDsError(null);
    setDsNone(false);
    setDsTooFew(false);
    setDsLoading(true);
    setDsClicked(true);
    // T10: the coin and timeframe at the click; an answer that arrives after either changed is dropped, never drawn on the other chart.
    const coinAtClick = coinRef.current, tfAtClick = tfRef.current;
    try {
      const token = await getAuthToken();
      if (!token) { setDsError({ key: 'DRAW_STRUCTURE_SIGNED_OUT' }); return; }
      /* THE WINDOW THE USER IS LOOKING AT, sent rather than re-fetched server-side: the chart may be on rescaled Bybit bars, and the shapes must
         land on these candles. The route validates it, drops the forming candle and sends every point back as a timestamp. */
      const data0 = chart.getDataList();
      /* THE LAST 600 ONLY (PM, 1 Jan 2027): every scroll to the left loads more candles, and the route reads the last 500 closed ones and refuses
         more than 1500, so a trader who scrolled back would otherwise be told the chart could not be read. */
      const candles = data0.slice(-600).map(d => ({
        timestamp: d.timestamp, open: d.open, high: d.high, low: d.low, close: d.close,
      }));
      const res = await fetch('/api/draw-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ coin: coinRef.current, tf, candles }),
        signal: deadlineSignal(30_000),
      });
      const data = await res.json().catch(() => ({})) as
        { shapes?: unknown; tooFew?: unknown; error?: unknown; message?: unknown };
      if (coinRef.current !== coinAtClick || tfRef.current !== tfAtClick) return;
      if (!res.ok) {
        /* Signed out and not Pro say so in their own words; every other failure is the one sentence the customer already knows (PM, 1 Jan 2027),
           never a server's English detail. */
        const msg = res.status === 401 ? { key: 'DRAW_STRUCTURE_SIGNED_OUT' as const }
          : res.status === 403 && typeof data.message === 'string' ? { text: data.message }
          : { key: 'DRAW_STRUCTURE_FAILED' as const };
        reportShownHttp('chart', 'DRAW_STRUCTURE_FAILED', res.status, { coin: String(coinRef.current).toLowerCase(), tf });
        setDsError(msg);
        return;
      }
      clearProposals();
      setDsClicked(true);   // clearProposals just reset it: this read is still the one the menu belongs to
      if (data.tooFew === true) { setDsTooFew(true); return; }
      const all = (Array.isArray(data.shapes) ? data.shapes : []) as DrawnShape[];
      /* ON A PHONE AT MOST 2 (PM, 1 Jan 2027): three names and their lines do not fit a 390 px chart. The first two are the highest ranked. */
      const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
      const list = phone ? all.slice(0, 2) : all;
      const lastTs = data0.length ? data0[data0.length - 1].timestamp : null;
      const px = currencyPrefix(coinAtClick);
      let maxLevelText = 0;
      const ids: string[] = [];
      for (const s of list) {
        /* The span's highest high and lowest low, so the name sits clear of the candles under it. */
        const tss = [...s.path.map(p => p.timestamp), ...s.lines.flatMap(l => [l.a.timestamp, l.b.timestamp])];
        if (!tss.length) continue;
        const t0 = Math.min(...tss), t1 = Math.max(...tss);
        let hi = -Infinity, lo = Infinity;
        for (const c of data0) if (c.timestamp >= t0 && c.timestamp <= t1) { hi = Math.max(hi, c.high); lo = Math.min(lo, c.low); }
        if (!Number.isFinite(hi) || !Number.isFinite(lo)) continue;
        const points: Array<{ timestamp: number; value: number }> = [];
        for (const p of s.path) points.push({ timestamp: p.timestamp, value: p.price });
        const segs: Array<[number, number]> = [];
        for (const l of s.lines) {
          points.push({ timestamp: l.a.timestamp, value: l.a.price }, { timestamp: l.b.timestamp, value: l.b.price });
          segs.push([points.length - 2, points.length - 1]);
        }
        const boxAt = points.length;
        points.push({ timestamp: t0, value: hi }, { timestamp: t0, value: lo }, { timestamp: t1, value: hi });
        const levelAt = points.length;
        const levels: PatternShapeData['levels'] = [];
        const levelKeys: NonNullable<PatternShapeData['src']>['levelKeys'] = [];
        if (lastTs != null) {
          /* THE NUMBER FORM OF THE S/R TAGS BESIDE THEM (fmtPx with the coin's prefix), one more digit where two levels would read alike */
          const nums = fmtDistinctPx(s.levels.flatMap((lv) => [lv.entry, ...(lv.stop != null ? [lv.stop] : []), lv.target]));
          let k = 0;
          for (const lv of s.levels) {
            const add = (price: number, tone: PatternShapeData['levels'][number]['tone'], key: 'DRAW_STRUCTURE_LEVEL_ENTRY' | 'DRAW_STRUCTURE_LEVEL_STOP' | 'DRAW_STRUCTURE_LEVEL_TARGET') => {
              points.push({ timestamp: lastTs, value: price });
              const priceText = px + nums[k++];
              levelKeys.push({ key, price: priceText });
              levels.push({ tone, text: tl(key, { price: priceText }) });
              maxLevelText = Math.max(maxLevelText, levels[levels.length - 1].text.length);
            };
            add(lv.entry, 'entry', 'DRAW_STRUCTURE_LEVEL_ENTRY');
            if (lv.stop != null) add(lv.stop, 'stop', 'DRAW_STRUCTURE_LEVEL_STOP');
            add(lv.target, lv.dir === 'long' ? 'target_long' : 'target_short', 'DRAW_STRUCTURE_LEVEL_TARGET');
          }
        }
        const extendData: PatternShapeData = {
          name: shapeName(s), line: s.kind === 'trend_line' || s.kind === 'horizontal_level', finished: s.finished, nPath: s.path.length, segs, boxAt, levelAt, levels,
          note: levels.length ? tl('DRAW_STRUCTURE_LEVELS_NOTE') : null,
          src: { shape: s, levelKeys },
        };
        /* In PROPOSAL_GROUP, locked and never saved: Clear, a coin change and a timeframe change remove it, and it never becomes a drawing. */
        const id = chart.createOverlay({ name: 'patternShape', groupId: PROPOSAL_GROUP, lock: true, points, extendData } as OverlayCreate);
        if (typeof id === 'string') ids.push(id);
      }
      proposalIds.current = ids;
      /* ROOM FOR THE LEVELS (PM 1 Jan 2027), once the first paint has measured the words; the painter itself asks for the one more paint the S/R tags
         need whenever its word boxes change. The room: while a shape with levels is shown and the newest candle is in view,
         the chart keeps free ground right of the last candle for the gap, the dash, the widest word as the painter measured it and, from 600 px of pane,
         the S/R tag column, moved ONCE here. clearProposals gives it back, only if the reader has not scrolled or zoomed since. A new candle keeps this
         offset while the last bar is in view (klinecharts StoreImp: the single-bar push leaves the right bar count as it is). */
      if (maxLevelText > 0) {
        setTimeout(() => {
          const c = chartRef.current;
          if (!c || c !== chart || proposalIds.current !== ids) return;
          const wordW = patternLevelWordWByChart.get(c) ?? 0;
          const vr = c.getVisibleRange?.();
          const data = c.getDataList?.() ?? [];
          const paneW = containerRef.current?.clientWidth ?? 800;
          if (wordW > 0 && vr && vr.realTo >= data.length - 1) {
            const narrow = paneW < 600;
            const tagW = narrow ? 0 : Math.max(0, ...srTagsOf(c).map((p) => (`R ${px}${fmtPx(p)}`.length * 9 * 0.62) + 10 + 6));
            const needed = Math.ceil((c.getBarSpace?.()?.halfBar ?? 3) + PATTERN_LEVEL_GAP + (narrow ? PATTERN_DASH_NARROW : PATTERN_DASH) + PATTERN_LEVEL_GAP + wordW + 4 + tagW);
            const before = c.getOffsetRightDistance?.() ?? 0;
            if (before < needed) { c.setOffsetRightDistance(needed); levelRoomRef.current = { before, set: c.getOffsetRightDistance?.() ?? needed }; }
          }
        }, 60);
      }
      setProposals(list);
      /* AFTER clearProposals(), which has just set this back to false: no shape on this window is a real answer. */
      setDsNone(list.length === 0);
    } catch {
      reportShownHttp('chart', 'DRAW_STRUCTURE_FAILED', null, { coin: String(coinRef.current).toLowerCase(), tf });
      setDsError({ key: 'DRAW_STRUCTURE_FAILED' });
    } finally {
      setDsLoading(false);
      /* Every way a read ends leaves something to show - shapes, an error, "none" or too few candles - so it opens on all of them. */
      setDsMenuOpen(true);
      /* ON A PHONE the answer is shown inside the Layers list: if the list was closed while the read ran, it opens again, so an error or "nothing found" is not lost (PM's review, 2026-12-25). */
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches && phoneMenuNow.current !== 'layers') { setPhoneLegend(false); setPhoneMenu('layers'); }
    }
  }, [tf, tl, dsLoading, clearProposals, shapeName]);
  /* ROW 387: A LANGUAGE CHANGE REWRITES THE DRAWN PROPOSALS' WORDS (name, levels, note) from their keys; `tl` changes exactly when the labels do.
     The shapes, their points and the room kept for the levels stay as they are. */
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays?.({ groupId: PROPOSAL_GROUP }) ?? []) {
      const d = o.extendData as PatternShapeData | undefined;
      if (!d?.src) continue;
      const { shape, levelKeys } = d.src;
      const next: PatternShapeData = {
        ...d,
        name: shapeName(shape),
        levels: d.levels.map((lv, i) => (levelKeys[i] ? { ...lv, text: tl(levelKeys[i].key, { price: levelKeys[i].price }) } : lv)),
        note: d.note != null ? tl('DRAW_STRUCTURE_LEVELS_NOTE') : null,
      };
      if (next.name === d.name && next.note === d.note && next.levels.every((lv, i) => lv.text === d.levels[i].text)) continue;
      chart.overrideOverlay({ id: o.id, extendData: next });
    }
  }, [tl, shapeName]);
  /* NO acceptProposal / dropProposal ANY MORE (owner, 2026-11-10). Keep/Discard is gone, so the
     promotion that moved a proposal into DRAWING_GROUP is gone with it - which means nothing the
     model draws can reach the user's persisted drawing store at all now, rather than merely not
     reaching it until they chose. clearProposals() below removes the whole group. */



  // ── Drawing toolbar ──────────────────────────────────────────────────
  const handleTool = (toolId: string) => {
    const chart = chartRef.current;
    if (!chart) return;
    /* T1 (PM's review, 2026-12-25): picking the same tool again cancels only the line still being drawn, the last one this toolbar started, by its own id.
       Removing by name took every line of that tool, and onRemoved saved the emptied list. A line is unfinished while klinecharts' currentStep is not -1
       (finished); when the tool's last line is already finished (a two-point line whose onDrawEnd did not reset the tool), the pick starts a new line. */
    const pending = userDrawOverlayIds.current[userDrawOverlayIds.current.length - 1];
    const pendingOverlay = pending ? chart.getOverlays({ id: pending }).find(o => o.id === pending) : undefined;
    const unfinished = !!pendingOverlay && (pendingOverlay as { currentStep?: number }).currentStep !== -1;
    if (activeTool === toolId && unfinished) {
      userDrawOverlayIds.current.pop();
      chart.removeOverlay({ id: pending });
      setActiveTool(null);
    } else {
      const owner = coinRef.current;   // the drawing belongs to the coin it was started on, whatever the chart shows when it ends
      const id = chart.createOverlay({
        name: toolId,
        groupId: DRAWING_GROUP,
        onDrawEnd: () => { setActiveTool(null); if (!drawingsSwapRef.current) saveDrawings(chart, owner); },   // T1: a finished line ends the tool
        onRemoved: ({ overlay }: { overlay?: { id?: string } }) => { if (!drawingsSwapRef.current) saveDrawings(chart, owner, overlay?.id); },
        onPressedMoveEnd: () => { if (!drawingsSwapRef.current) saveDrawings(chart, owner); },
      } as OverlayCreate);
      if (typeof id === 'string') userDrawOverlayIds.current.push(id);
      setActiveTool(toolId);
    }
  };

  /* 142h: "Clear all" can be taken back for 8 seconds. The drawings go at once (as before); Undo saves them again and, if the same coin is still showing, draws them. */
  const undo = useUndoDelete();
  const putBack = (forCoin: CoinId, before: PersistedOverlay[]) => {
    try { localStorage.setItem(drawingsKey(forCoin), JSON.stringify([...before, ...loadDrawings(forCoin)])); } catch { /* storage unavailable */ }
    const chart = chartRef.current;
    if (chart && coinRef.current === forCoin) userDrawOverlayIds.current.push(...drawSaved(chart, before, forCoin, drawingsSwapRef));
  };

  const handleClear = () => {
    const forCoin = coin;
    const before = loadDrawings(forCoin); // read before removing: each removal saves what is left
    // T8: the person's drawings only. With no filter this also removed the EMA ribbon, the S/R levels, the alert lines and every other layer.
    chartRef.current?.removeOverlay({ groupId: DRAWING_GROUP });
    userDrawOverlayIds.current = [];
    setActiveTool(null);
    try { localStorage.removeItem(drawingsKey(coin)); } catch { /* ignore */ }
    if (before.length) undo.start(() => {}, () => putBack(forCoin, before));
  };

  /* ── Setup Quality: price near strong S/R + squeeze forming ── */
  // #1609: no setup chip on a coin the viewer's plan locks (Free / trial off BTC/ETH/SOL), and none while the plan is still loading for such a coin.
  // Its tooltip ("Possible long zone") says a trade is there, which contradicts a chart that is clean on purpose. Signed-out visitors keep
  // it (their ladder is unchanged); Pro and unlocked coins are unchanged. Both chips (Prime Setup and Setup Forming) share this slot.
  const setupChipHidden = emaSignal?.signalLock === 'free' || emaSignal?.planPending === true;
  const setupQuality = (() => {
    if (setupChipHidden) return null;
    const price = lastCloseRef.current;
    if (!price || !srLevels.length) return null;
    const sq = computeSqueezeScore(coinData);
    const nearSR = srLevels.find(level => {
      const pct = Math.abs(price - level.price) / price * 100;
      return pct < 0.8 && level.touches >= 2;
    })!;
    if (!nearSR || sq.score < 50 || sq.dir === 'NEUTRAL') return null;
    const aligned =
      (nearSR.type === 'support'    && sq.dir === 'SHORT_SQ') ||
      (nearSR.type === 'resistance' && sq.dir === 'LONG_LIQ');
    // Squeeze + support/resistance confluence - a separate read from the
    // chart's own EMA Buy/Sell marker, not a confirmation or restatement of
    // it. The copy below says so explicitly (past confusion: "signals
    // aren't aligned yet" read as if it meant the Buy/Sell signal itself).
    if (sq.score >= 65 && aligned) return {
      label: tl('CHART_SETUP_PRIME_LABEL'),
      detail: tl(nearSR.type === 'support' ? 'CHART_SETUP_PRIME_DETAIL_SUPPORT' : 'CHART_SETUP_PRIME_DETAIL_RESISTANCE', { touches: nearSR.touches, score: sq.score }),
      explanation: nearSR.type === 'support'
        ? tl('CHART_SETUP_PRIME_LONG_TIP')
        : tl('CHART_SETUP_PRIME_SHORT_TIP'),
      color: 'var(--amber)', bg: 'rgba(251,191,36,0.10)', bdr: 'rgba(251,191,36,0.28)',
    };
    return {
      label: tl('CHART_SETUP_FORMING_LABEL'),
      detail: tl(nearSR.type === 'support' ? 'CHART_SETUP_FORMING_DETAIL_SUPPORT' : 'CHART_SETUP_FORMING_DETAIL_RESISTANCE', { touches: nearSR.touches, score: sq.score }),
      explanation: tl(nearSR.type === 'support' ? 'CHART_SETUP_FORMING_TIP_SUPPORT' : 'CHART_SETUP_FORMING_TIP_RESISTANCE'),
      color: 'var(--accent)', bg: 'rgba(26,122,255,0.10)', bdr: 'rgba(26,122,255,0.28)',
    };
  })();
  /* THE SETUP CHIP, ONE MARKUP IN TWO PLACES (PM, 2026-12-23): in the toolbar from 641 px, and in the top-left notes of the chart up to 640 px, where the one-row toolbar has no room for it (it squeezed the timeframes to two). */
  const renderSetupChip = () => setupQuality && (
    <span style={{
      fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '2px 8px', borderRadius: 6,
      color: setupQuality.color, background: setupQuality.bg,
      border: `0.5px solid ${setupQuality.bdr}`,
      whiteSpace: 'nowrap', cursor: 'default',
      display: 'flex', alignItems: 'center', gap: 5,
    }}>
      {setupQuality.label}
      {/* `Tip` rather than the hand-rolled `.sq-info` this used to be (#850).
       *
       * WHAT WAS WRONG: `.sq-info` was `cursor: help` with a
       * `:hover`-only `.sq-tooltip` — no `tabIndex`, no `role`, no
       * `aria-label`, no Escape. A keyboard user could not reach it, a
       * screen reader announced nothing, and the glyph inside it meant
       * `no-duplicate-controls.spec.ts` could not see it either: that
       * spec selects on role and tabIndex, so an unnamed control with
       * neither is not in its selector set at all. It is a worse defect
       * than the duplicate names #846 was about, and invisible to the
       * instrument that found those.
       *
       * WHY NOT RE-DERIVE IT HERE: Tip already solves this exact
       * problem — role="button", tabIndex, aria-label, Enter/Space to
       * toggle, Escape to dismiss, and a portalled panel that survives
       * transformed ancestors. Writing a second keyboard implementation
       * on the chart toolbar would be a second thing to keep correct.
       *
       * `body` keeps the three tiers of emphasis the hand-rolled panel
       * had; `text` is the flat string a screen reader announces. The
       * accessible name is the sentence, not the glyph. */}
      <Tip
        text={`${setupQuality.label}. ${setupQuality.detail} ${setupQuality.explanation}`}
        width={240}
        iconColor={setupQuality.color}
        body={
          <>
            <div style={{ fontWeight: 600, color: 'rgba(255,255,255,0.9)', marginBottom: 6 }}>
              {setupQuality.label}
            </div>
            <div style={{ color: 'rgba(255,255,255,0.38)', lineHeight: 1.55, marginBottom: 8 }}>
              {setupQuality.detail}
            </div>
            <div style={{ color: 'rgba(255,255,255,0.72)', lineHeight: 1.7 }}>
              {setupQuality.explanation}
            </div>
          </>
        }
      />
    </span>
  );

  /* The Liq button exists only when there is something to turn on; the Hyperliquid bands and their "not available" line follow the same rule, so the line can never show with no button to switch it off. */
  const liqButtonShown = !!((liqClusters && liqClusters.length > 0) || (liqLevels && liqLevels.length > 0) || liqHistStatus);
  /* The Draw structure menu's content and the chart labels' lines, shared by the toolbar's own menus and the phone's Layers list, so the two can never say different things. */
  const dsMenuBody = (<>
    {dsError
                  ? <div className="klc-draw-item">{'key' in dsError ? tl(dsError.key) : dsError.text}</div>
                  : dsNone
                  /* NO "Discard all" ON THIS BRANCH. There is nothing to discard, and the
                     message clears itself the way the error does - on the next request, or on
                     the coin/timeframe effect. Same single-line shape as the error branch
                     rather than a new one, so this adds no CSS: globals.css is landing-gated. */
                  ? <div className="klc-draw-item">{tl('DRAW_STRUCTURE_NONE')}</div>
                  /* NO PER-LINE KEEP/DISCARD. Owner, 2026-11-10: "I don't think this is a good
                     idea where we ask user about this." The lines are already drawn by the time
                     this panel opens - dashed, locked, and in PROPOSAL_GROUP, which `saveDrawings`
                     does not persist - so the trader reads the chart instead of answering a
                     question per line. One Clear removes them all.

                     WHAT WAS DELIBERATELY KEPT, because it is what stops an AI line quietly
                     becoming the trader's own: proposals stay in their own unpersisted group with
                     `lock: true` and a dashed style. Accepting one used to MOVE it into
                     DRAWING_GROUP, where it became an ordinary saved drawing - that promotion is
                     gone with the question that justified it, so nothing the model drew can end up
                     in the user's drawing store at all now.

                     The type list stays: with the Keep/Discard buttons gone it is the only thing
                     naming what was drawn. */
                  : dsTooFew
                  ? <div className="klc-draw-item">{tl('DRAW_STRUCTURE_TOO_FEW')}</div>
                  : (<>
                      <div className="klc-draw-item">{tl('DRAW_STRUCTURE_PANEL_TITLE')}</div>
                      {DRAW_STRUCTURE_NOISY_TFS.includes(tf) && (
                        <div className="klc-draw-item">{tl('DRAW_STRUCTURE_LOWER_TF_NOTE')}</div>
                      )}
                      {/* What is drawn, by the same name as its chip on the chart ("finished" included), so the two cannot drift. */}
                      {proposals.map((s, k) => (
                        <div key={`${s.kind}-${s.path[0]?.timestamp ?? s.lines[0]?.a.timestamp ?? k}-${k}`} className="klc-draw-item">
                          {shapeName(s)}
                        </div>
                      ))}
                      <button className="klc-draw-item klc-draw-clear" onClick={() => { clearProposals(); setDsMenuOpen(false); }}>
                        {tl('DRAW_STRUCTURE_CLEAR')}
                      </button>
                    </>)}
  </>);
  const legendRows = (
([
                ['R / S', 'CHART_LEGEND_SR'],
                ['MAX PAIN', 'CHART_LEGEND_MAX_PAIN'],
                ['γ FLIP', 'CHART_LEGEND_GEX_FLIP'],
                ['REALIZED', 'CHART_LEGEND_REALIZED2'],
                ['T · E · S', 'CHART_LEGEND_POSITION'],
                ['↑ n', 'CHART_LEGEND_SQZ_UP'],
                ['↓ n', 'CHART_LEGEND_SQZ_DOWN'],
                ['A–F', 'CHART_LEGEND_GRADE'],
              ] as const).map(([chip, key]) => (
                <div key={key} className="klc-draw-item" style={{ whiteSpace: 'normal', cursor: 'default', fontWeight: 400 }}>
                  <strong style={{ fontFamily: 'var(--font-mono), monospace', color: 'var(--txt)' }}>{chip}</strong> {tl(key)}
                </div>
              ))
  );
  /* THE PHONE LAYERS LIST: one row per layer, a real switch, the same handler as the toolbar button and the Strategy panel's chip. A locked layer shows the lock and its tap opens the plan gate
     (the page's handler does that); a layer the coin has no data for is off and cannot be switched on. */
  /* A LOCKED SWITCH SAYS IT IS PRO (QA's screen reader check, 2026-12-25): the lock is drawn only, so its name carries the word, the same as a locked timeframe row in the other list. */
  const layerRow = (key: string, name: string, on: boolean, onToggle: () => void, opts: { locked?: boolean; disabled?: boolean } = {}) => (
    <button key={key} type="button" role="switch" aria-checked={on && !opts.locked} aria-label={opts.locked ? `${name} ${tl('DRAW_STRUCTURE_PRO_TAG')}` : undefined} disabled={opts.disabled} className={`klc-pmenu-row klc-pmenu-switch${on && !opts.locked ? ' on' : ''}`} onClick={onToggle}>
      <span className="klc-pmenu-name">{opts.locked && <Lock size={12} aria-hidden="true" />}{name}</span>
      <span className="klc-pmenu-knob" aria-hidden="true" />
    </button>
  );
  const hasLiqData = !!(liqLevels && liqLevels.length > 0);
  return (
    <div className={`klc-wrap${fsFallback ? ' klc-fs-fallback' : ''}`} ref={wrapRef}>
      {/* Toolbar */}
      <div className="klc-toolbar" data-arena-part="chart-controls">
        {/* Scale badge for the 1000-denominated meme perps (PEPE, BONK).
            Those two plot Bybit's raw 1000-token contract price, because
            klinecharts cannot render a ~2e-8 axis without collapsing it - see
            chartDisplaySymbol in lib/coins. So the chart shows ~0.0029 while the
            rest of the app correctly shows ~0.0000029, a 1000x difference on the
            same screen.

            That was supposed to be stated by the "1000" prefix in setSymbol's
            ticker, but klinecharts only paints the symbol inside its OHLC
            tooltip, and that tooltip is deliberately set to follow_cross so it
            does not cover the candles on a short mobile pane. Net effect: the
            prefix only appeared while actively dragging a crosshair, so in
            normal use nothing told the user the axis was per-1000-tokens - on a
            trading app, where people read entries and stops straight off the
            chart. Rendering it as real DOM here makes it unconditional. */}
        {chartDisplaySymbol(coin).startsWith('1000') && (
          <span className="klc-scale-badge" title={tl('CHART_SCALE_BADGE_TITLE')}>
            {chartDisplaySymbol(coin)}
          </span>
        )}
        {/* TF selector */}
        <div className="klc-tf-group" ref={tfGroupRef}>
        {TFS.map(t => {
          /* THE FAST TIMEFRAMES SHOW THEIR LOCK TO A CONFIRMED FREE ACCOUNT (#1185, PM 2026-11-17): the click already opens the upgrade modal, but nothing said so before it. The lock is a badge over the button's corner, so no width changes when the plan read settles; the name says PRO for a screen reader. */
          const locked = isGatedTf(t) && entitlementStatus === 'not_entitled' && !entitlementsLoading;
          return (
            <button
              key={t}
              className={`klc-tool-btn klc-tf-btn${tf === t && !hold ? ' on' : ''}${PHONE_EXTRA_TFS.includes(t) ? ' klc-tf-extra' : ''}`}
              onClick={() => onTfChange?.(t)}
              {...(locked ? { 'aria-label': `${t} ${tl('DRAW_STRUCTURE_PRO_TAG')}`, title: `${t} ${tl('DRAW_STRUCTURE_PRO_TAG')}`, style: { position: 'relative' as const } } : {})}
            >
              {t}
              {locked && (
                <span aria-hidden="true" style={{ position: 'absolute', top: -5, right: -4, display: 'inline-flex', background: 'var(--bg2)', borderRadius: '50%', padding: 1, color: 'var(--accent-2)' }}>
                  <Lock size={9} />
                </span>
              )}
            </button>
          );
        })}
        </div>
        <button
          type="button"
          ref={tfMoreBtnRef}
          className={`klc-tool-btn klc-more-btn${phoneMenu === 'tf' ? ' on' : ''}`}
          aria-expanded={phoneMenu === 'tf'}
          aria-label={tl('CHART_MORE_TIMEFRAMES')}
          title={tl('CHART_MORE_TIMEFRAMES')}
          onClick={() => { if (phoneMenu === 'tf') closePhoneMenu(true); else { setPhoneLegend(false); setPhoneMenu('tf'); } }}
        >
          <svg className="klc-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
          <span className="klc-btn-txt">{tl('ARENA_CHART_MORE')}</span>
        </button>
        <div className="klc-sep" />

        {/* DRAW STRUCTURE. Offered on the timeframes of lib/drawStructure.ts (1h to 1M since 1 Jan 2027, when our own rules replaced the AI).
            15m and 30m are absent rather than configurable, because a setting invites someone to turn it on.

            A CONFIRMED FREE ACCOUNT NOW SEES IT LOCKED, NOT ABSENT (owner, 2026-11-10). It used
            to be hidden outright, so a Free visitor had no idea the feature existed and nothing
            invited them to upgrade. The locked branch is below.

            `entitlementStatus` is 'unknown' when every entitlement retry failed, and the conscious
            decision for that case (which AuthProvider requires each call site to make) is to show
            the WORKING button: hiding a paid feature from a paying customer because OUR read failed
            is the worse error, and the route refuses a genuine free account server-side regardless.
            So 'unknown' keeps today's behaviour and only 'not_entitled' locks. Reuses the Draw
            menu's classes so this adds no CSS - globals.css is a landing-gated file and this
            needs none of it. */}
        {drawStructureAvailable(tf) && entitlementStatus === 'not_entitled' && onUnlock && !entitlementsLoading && (
          <div className="klc-draw-wrap klc-ds-wrap">
            {/* NEVER `requestStructures` ON THIS BRANCH. The server already refuses a Free
                account, but a call that is certain to be refused is a wasted round trip and, on
                the AI path, a wasted quota check - so this button only opens the upsell.

                `aria-label` IS SET EXPLICITLY, and that is #959's lesson rather than belt and
                braces: the visible content here is an icon plus two separate text nodes, which a
                screen reader would otherwise announce as "Draw Structure Pro" with no indication
                that it is locked or what tapping does. The Lock icon itself carries aria-hidden,
                so it contributes nothing - the name has to come from the label. */}
            <button
              className="klc-tool-btn klc-draw-btn klc-ds-btn"
              onClick={onUnlock}
              aria-label={tl('DRAW_STRUCTURE_LOCKED_ARIA')}
              title={tl('DRAW_STRUCTURE_LOCKED_ARIA')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Lock size={11} />
              {tl('DRAW_STRUCTURE_BUTTON')}
              {/* Inline rather than a new class, for the same reason the rest of this block
                  reuses the Draw menu's classes: globals.css is landing-gated and this needs
                  none of it. Tokens only, so it follows the theme. */}
              <span style={{
                fontSize: 'var(--fs-micro)', fontWeight: 700,
                color: 'var(--accent-2)',
              }}>{tl('DRAW_STRUCTURE_PRO_TAG')}</span>
            </button>
          </div>
        )}

        {/* WHILE THE PLAN IS BEING READ, the plain button stands in (inert), not the locked one with its PRO tag: `entitlementStatus` is 'not_entitled' until the read settles, so a Pro account first saw the 170 px locked group (3 toolbar rows at 360 ru) and then the 103-148 px plain one (2 rows), moving the chart 30 px at about 1.5 s (QA run 44192577624, CLS 0.233). */}
        {((drawStructureAvailable(tf) && entitlementStatus !== 'not_entitled') || (drawStructureAvailable(tf) && entitlementsLoading)) && (
          <div className="klc-draw-wrap klc-ds-wrap" ref={dsWrapRef}>
            <button
              className={`klc-tool-btn klc-draw-btn klc-ds-btn${proposals.length ? ' on' : ''}`}
              /* WITH PROPOSALS ON THE CHART the button toggles the menu and makes NO request: the read is
                 already paid for. With none, it requests exactly as it always did (also after an error or a
                 "none" answer). To ask again with lines present, use Clear and then this button - the menu's
                 own item, no new control. */
              onClick={proposals.length > 0 ? () => setDsMenuOpen(v => !v) : requestStructures}
              aria-expanded={dsMenuShown}
              disabled={dsLoading || entitlementsLoading}
              title={tl('DRAW_STRUCTURE_BUTTON')}
            >
              {dsLoading ? tl('DRAW_STRUCTURE_LOADING') : tl('DRAW_STRUCTURE_BUTTON')}
            </button>
            {dsMenuShown && (
              <div className="klc-draw-menu">
                {dsMenuBody}
              </div>
            )}
          </div>
        )}

        {/* Drawing tools collapsed into a Draw menu so the toolbar stays clean */}
        <div className="klc-draw-wrap" ref={drawWrapRef}>
          <button
            className={`klc-tool-btn klc-draw-btn${activeTool ? ' on' : ''}`}
            onClick={() => setDrawMenuOpen(v => !v)}
            aria-expanded={drawMenuOpen}
            title={tl('CHART_DRAW_TITLE')}
          >
            {activeTool ? tl(TOOL_LABEL_KEYS[activeTool as keyof typeof TOOL_LABEL_KEYS] ?? 'CHART_DRAW') : tl('CHART_DRAW')} <span aria-hidden="true">{drawMenuOpen ? '▴' : '▾'}</span>
          </button>
          {drawMenuOpen && (
            <div className="klc-draw-menu">
              {TOOLS.map(({ id }) => (
                <button
                  key={id}
                  className={`klc-draw-item${activeTool === id ? ' on' : ''}`}
                  onClick={() => { handleTool(id); setDrawMenuOpen(false); }}
                >
                  {tl(TOOL_LABEL_KEYS[id])}
                </button>
              ))}
              <button className="klc-draw-item klc-draw-clear" onClick={() => { handleClear(); setDrawMenuOpen(false); }}>{tl('CHART_CLEAR_ALL')}</button>
            </div>
          )}
        </div>
        <div className="klc-sep" />
        {onShowEmaChange && (
          <button className={`klc-tool-btn klc-layer-btn${showEma !== false ? ' on' : ''}`} aria-pressed={showEma !== false} onClick={() => onShowEmaChange(showEma === false)}>
            {tl('STRATEGY_PANEL_LAYER_EMA_SHORT')}
          </button>
        )}
        {onShowRsiChange && (
          <button className={`klc-tool-btn klc-layer-btn${showRsi !== false ? ' on' : ''}`} aria-pressed={showRsi !== false} onClick={() => onShowRsiChange(showRsi === false)}>
            {tl('STRATEGY_PANEL_LAYER_RSI_SHORT')}
          </button>
        )}
        <button
          className={`klc-tool-btn${showSR ? ' on' : ''}`}
          aria-pressed={showSR}
          onClick={() => onShowSRChange(!showSR)}
          title={tl('CHART_SR_TITLE')}
        >
          {tl('CHART_SR')}
        </button>

        <button
          className={`klc-tool-btn${showPA ? ' on' : ''}`}
          aria-pressed={showPA}
          onClick={() => setShowPA(v => !v)}
          title={tl('CHART_STRUCTURE_TITLE')}
        >
          {tl('CHART_STRUCTURE')}
        </button>

        {liqButtonShown && (
          <button
            className={`klc-tool-btn${showLiq ? ' on' : ''}`}
            aria-pressed={showLiq}
            onClick={() => onShowLiqChange(!showLiq)}
            title={`${tl('CHART_LIQ_TITLE_REALIZED')} ${(liqHistDays ?? 1) > 1 ? tl('CHART_LIQ_WINDOW_DAYS', { days: liqHistDays ?? 0 }) : tl('CHART_LIQ_WINDOW_24H')}${liqHistReadAt ? ` ${tl('CHART_LIQ_READ_AT', { time: new Date(liqHistReadAt).toLocaleTimeString(dateLocale(siteLocale), { hour: '2-digit', minute: '2-digit' }) })}` : ''}${liqHistOnly ? ` ${tl('CHART_LIQ_HIST_FROM', { venue: liqHistOnly === 'BN' ? 'Binance' : 'Bybit' })}` : ''}${liqHistPartial ? ` ${tl('LIQ_HISTORY_PARTIAL')}` : ''}${liqHistStatus === 'loading' ? ` ${tl('CHART_LIQ_LOADING', { days: liqHistDays ?? 0 })}` : liqHistStatus === 'unavailable' ? ` ${tl('CHART_LIQ_UNAVAILABLE', { days: liqHistDays ?? 0 })}` : ''}`}
          >
            {tl('CHART_LIQ')}{liqHistOnly ? `, ${tl('CHART_LIQ_VENUE_ONLY', { venue: liqHistOnly === 'BN' ? 'Binance' : 'Bybit' })}` : ''}{liqHistStatus === 'loading' ? '…' : liqHistStatus === 'unavailable' ? ` ${tl('CHART_LIQ_NA')}` : ''}
          </button>
        )}

        {/* The price-alert chips are NOT in this row any more: they arrive about 3 s after load, and one more chip in a row that is nearly full wrapped the toolbar onto a second line (+31 px on the whole chart, CLS 0.248, QA run 43758076073). They are an overlay on the canvas (below). */}

        <span style={{ marginLeft: 'auto' }} />
        {setupQuality && (
          <div className="sq-badge">
            {renderSetupChip()}
          </div>
        )}
        {/* THE FEED DOT TAKES NO ROOM IN THE TOOLBAR ROW (arena layout shift, #1263). It was a 6 px flex item after the button, so on a phone it was the item that wrapped onto its OWN row when something
            else in the row changed width, adding a row and pushing the whole chart canvas down 13 px (CLS 0.104 on every signed-in 390 px load, QA run 43647909628). It now hangs just outside the button's
            right edge, in the toolbar's own padding, so it sits where it did and can never make a row. */}
        {/* The legend reuses existing classes only (globals.css is landing-gated): `klc-clear` is the class the phone rule lets through, so the "?" stays visible at 390 where the manual tools hide;
            `klc-ds-wrap` makes the toolbar the menu's anchor on a phone, so the panel spans the chart instead of spilling off the right edge. */}
        <div className="klc-draw-wrap klc-ds-wrap" ref={legendWrapRef}>
          <button
            className={`klc-tool-btn klc-clear${legendOpen ? ' on' : ''}`}
            onClick={() => setLegendOpen(v => !v)}
            aria-expanded={legendOpen}
            aria-controls={legendPanelId}
            aria-label={tl('CHART_LEGEND_ARIA')}
            title={tl('CHART_LEGEND_ARIA')}
          >
            ?
          </button>
          {legendOpen && (
            <div
              id={legendPanelId}
              ref={legendPanelRef}
              className="klc-draw-menu"
              role="region"
              aria-label={tl('CHART_LEGEND_TITLE')}
              style={{ left: 'auto', right: 0, width: 'min(320px, calc(100vw - 32px))', cursor: 'default' }}
            >
              <div className="klc-draw-item" style={{ whiteSpace: 'normal', cursor: 'default', color: 'var(--txt)' }}>{tl('CHART_LEGEND_TITLE')}</div>
              {legendRows}
            </div>
          )}
        </div>
        {onOpenLayers && (
          <button
            type="button"
            ref={layersBtnRef}
            className={`klc-tool-btn klc-layers-btn${phoneMenu === 'layers' ? ' on' : ''}`}
            aria-expanded={phoneMenu === 'layers'}
            aria-label={tl('ARENA_STRATEGY_LAYERS')}
            title={tl('ARENA_STRATEGY_LAYERS')}
            onClick={() => { if (phoneMenu === 'layers') closePhoneMenu(true); else { setPhoneLegend(false); setPhoneMenu('layers'); } }}
          >
            <svg className="klc-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8 12 3.5Z" /><path d="m3.5 12.2 8.5 4.5 8.5-4.5" /><path d="m3.5 16.2 8.5 4.5 8.5-4.5" /></svg>
            <span className="klc-btn-txt">{tl('ARENA_STRATEGY_LAYERS')}</span>
          </button>
        )}
        <span className="klc-fs-wrap">
          <button
            className="klc-tool-btn klc-fullscreen-btn"
            onClick={handleFullscreen}
            title={fullscreen ? tl('CHART_EXIT_FULLSCREEN') : tl('CHART_FULLSCREEN')}
            aria-label={fullscreen ? tl('CHART_EXIT_FULLSCREEN') : tl('CHART_FULLSCREEN')}
          >
            <svg className="klc-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{fullscreen ? <path d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5" /> : <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />}</svg>
            <span className="klc-fs-glyph" aria-hidden="true">{fullscreen ? '⊠' : '⛶'}</span><span className="klc-fs-text">{fullscreen ? tl('CHART_EXIT_FULLSCREEN') : tl('CHART_FULLSCREEN')}</span>
          </button>
          <span
            className={`klc-ws-dot${wsStatus === 'live' ? ' live' : wsStatus === 'error' ? ' err' : ''}`}
            role="img"
            aria-label={wsStatus === 'live' ? tl('CHART_FEED_LIVE') : wsStatus === 'error' ? tl('CHART_FEED_OFFLINE') : tl('CHART_FEED_CONNECTING')}
            title={wsStatus === 'live' ? tl('CHART_FEED_LIVE') : wsStatus === 'error' ? tl('CHART_FEED_OFFLINE') : tl('CHART_FEED_CONNECTING')}
          />
        </span>
        {/* A LIGHT POPOVER, NOT A DIALOG (a11y statement: dialogs keep focus inside): a labelled group of buttons that Tab may leave; Escape and a tap outside close it and Escape gives focus back to its button (closePhoneMenu). The button carries the open state (aria-expanded). */}
        {phoneMenu && (
          <div ref={phoneMenuRef} className={`klc-pmenu klc-pmenu-${phoneMenu}`} role="group" aria-label={phoneMenu === 'tf' ? tl('CHART_MORE_TIMEFRAMES') : tl('CHART_SHOW_ON_CHART')} onKeyDown={onPhoneMenuKey}>
            {phoneMenu === 'tf' ? PHONE_EXTRA_TFS.map(t => {
              const locked = isGatedTf(t) && entitlementStatus === 'not_entitled' && !entitlementsLoading;
              return (
                <button
                  key={t}
                  type="button"
                  className={`klc-pmenu-row klc-pmenu-tf${tf === t && !hold ? ' on' : ''}`}
                  aria-pressed={tf === t && !hold}
                  aria-label={locked ? `${tl(TF_LONG_KEYS[t])} ${tl('DRAW_STRUCTURE_PRO_TAG')}` : tl(TF_LONG_KEYS[t])}
                  onClick={() => { onTfChange?.(t); closePhoneMenu(true); }}
                >
                  <span className="klc-pmenu-name"><b>{t}</b>{tl(TF_LONG_KEYS[t])}</span>
                  {locked && <Lock size={12} aria-hidden="true" />}
                </button>
              );
            }) : (<>
              <div className="klc-pmenu-title">{tl('CHART_SHOW_ON_CHART')}</div>
              {onShowEmaChange && layerRow('ema', tl('STRATEGY_PANEL_LAYER_EMA_SHORT'), showEma !== false, () => onShowEmaChange(showEma === false))}
              {onShowRsiChange && layerRow('rsi', rsiByStrategy ? tl('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY', { strategy: rsiByStrategy }) : tl('STRATEGY_PANEL_LAYER_RSI_SHORT'), showRsi !== false, () => onShowRsiChange(showRsi === false), { disabled: !!rsiByStrategy })}
              {layerRow('sr', tl('CHART_LAYER_SR_LONG'), showSR, () => onShowSRChange(!showSR), { locked: layersLocked })}
              {layerRow('structure', tl('CHART_LAYER_STRUCTURE_LONG'), showPA, () => setShowPA(v => !v))}
              {layerRow('liq', tl('CHART_LAYER_LIQ_LONG'), showLiq && hasLiqData, () => onShowLiqChange(!showLiq), { locked: layersLocked, disabled: !hasLiqData && !layersLocked })}
              {/* DRAW STRUCTURE: an action, not a layer, so a plain row without a switch (PM 2026-12-25); the same timeframes, the same lock and words as the toolbar's button; its proposals open here. */}
              {drawStructureAvailable(tf) && entitlementStatus === 'not_entitled' && onUnlock && !entitlementsLoading && (
                <button type="button" className="klc-pmenu-row klc-pmenu-action" aria-label={tl('DRAW_STRUCTURE_LOCKED_ARIA')} onClick={() => { closePhoneMenu(false); onUnlock(); }}>
                  <span className="klc-pmenu-name"><Lock size={12} aria-hidden="true" />{tl('DRAW_STRUCTURE_BUTTON')}</span>
                  <span className="klc-pmenu-tag">{tl('DRAW_STRUCTURE_PRO_TAG')}</span>
                </button>
              )}
              {((drawStructureAvailable(tf) && entitlementStatus !== 'not_entitled') || (drawStructureAvailable(tf) && entitlementsLoading)) && (<>
                <button type="button" className={`klc-pmenu-row klc-pmenu-action${proposals.length ? ' on' : ''}`} aria-expanded={dsMenuShown} disabled={dsLoading || entitlementsLoading} onClick={proposals.length > 0 ? () => setDsMenuOpen(v => !v) : requestStructures}>
                  <span className="klc-pmenu-name">{dsLoading ? tl('DRAW_STRUCTURE_LOADING') : tl('DRAW_STRUCTURE_BUTTON')}</span>
                </button>
                {dsMenuShown && <div className="klc-pmenu-sub">{dsMenuBody}</div>}
              </>)}
              <button type="button" className="klc-pmenu-row klc-pmenu-action" aria-expanded={phoneLegend} onClick={() => setPhoneLegend(v => !v)}>
                <span className="klc-pmenu-name">{tl('CHART_LEGEND_TITLE')}</span>
                <svg className="klc-pmenu-check" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{phoneLegend ? <path d="m6 15 6-6 6 6" /> : <path d="m6 9 6 6 6-6" />}</svg>
              </button>
              {phoneLegend && <div className="klc-pmenu-sub">{legendRows}</div>}
            </>)}
          </div>
        )}
      </div>

      {/* Chart canvas */}
      <div
        ref={rwWrapRef}
        className="klc-canvas-wrap"
        style={{ position: 'relative' }}
        onMouseMove={(e) => {
          if (Date.now() - rwTouchAt.current < RW_AFTER_TOUCH_MS) return;
          const hit = reversalAt(e.clientX, e.clientY, RW_MOUSE_REACH);
          setRwTooltip(hit ? { x: e.clientX, y: e.clientY, dir: hit.dir } : null);
        }}
        onMouseLeave={() => { if (Date.now() - rwTouchAt.current >= RW_AFTER_TOUCH_MS) setRwTooltip(null); }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          rwTouchAt.current = Date.now();
          /* A finger that is not the first one down is a pinch. The first finger always starts afresh: a count of fingers down could stay up for good when
             the touched figure is redrawn under the finger and its pointerup never reaches here (PM, row 342). */
          if (!e.isPrimary) { rwTouch.current = null; closeTapped(); return; }
          rwTouch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const t0 = rwTouch.current;
          if (e.pointerType !== 'touch' || !t0 || t0.id !== e.pointerId || t0.moved) return;
          if (Math.abs(e.clientX - t0.x) + Math.abs(e.clientY - t0.y) > RW_TAP_SLOP) { t0.moved = true; closeTapped(); }   // a drag
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'touch') return;
          rwTouchAt.current = Date.now();
          const t0 = rwTouch.current;
          rwTouch.current = null;
          if (!t0 || t0.id !== e.pointerId || t0.moved) return;
          /* the nearer of the two, measured from each one's drawn shape; only one opens */
          const rev = reversalAt(e.clientX, e.clientY, RW_TOUCH_REACH);
          const mark = markerAt(e.clientX, e.clientY, MARK_TOUCH_SLACK);
          const revD = rev ? Math.max(0, rev.d - RW_RING) : Infinity;
          if (rev && (!mark || revD <= mark.d)) { setTapMark(null); setRwTooltip({ x: e.clientX, y: e.clientY, dir: rev.dir }); }
          else if (mark) { setRwTooltip(null); setTapMark({ ts: mark.ts, dir: mark.dir }); }
          else closeTapped();
        }}
        onPointerCancel={(e) => {
          if (e.pointerType !== 'touch') return;
          rwTouchAt.current = Date.now();
          rwTouch.current = null;
          closeTapped();
        }}
      >
        <div
          ref={containerRef}
          className="klc-canvas"
          role="img"
          aria-label={`${coin.toUpperCase()}/USDT ${tf}`}
          style={chartHeight != null && !fullscreen ? { height: chartHeight } : undefined}
        />
        {/* The Hyperliquid liquidation bands: drawn only while the Liq button is on, no text on them, the amount on hover, tap or focus. */}
        <HlBands chartRef={chartRef} ready={chartReady} coin={coin} tf={tf} show={showLiq && liqButtonShown} onUnavailable={setHlUnavailable} />
        {/* Screenshot crossfade - holds old chart image while new data loads, then fades out */}
        <div ref={canvasFadeRef} style={{
          position: 'absolute', inset: 0,
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          opacity: 0,
          pointerEvents: 'none',
        }} />
        {/* While a new timeframe loads the chart still holds the previous one's candles (klinecharts keeps the list until the load calls back),
            so say which timeframe is loading. Text only, theme tokens, no layout change; gone the moment the load lands or fails (#1572). */}
        {/* Never beside the failure line (#3668, PM): while a failure is shown, "Loading…" is not. */}
        {/* HELD (item U): the timeframe is not decided yet; the same loading line, naming none. */}
        {hold && (
          <div
            role="status"
            aria-live="polite"
            data-testid="chart-loading-label"
            style={{
              position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
              padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
              fontSize: 'var(--fs-caption)', fontWeight: 600,
              color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)',
            }}
          >
            {tl('COMMON_LOADING')}
          </div>
        )}
        {loadingTf && !historyFailed && !libFailed && (
          <div
            role="status"
            aria-live="polite"
            data-testid="chart-loading-label"
            style={{
              position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
              padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
              fontSize: 'var(--fs-caption)', fontWeight: 600,
              color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)',
            }}
          >
            {tl('CHART_LOADING_TF', { tf: loadingTf.toUpperCase() })}
          </div>
        )}
        {/* THE TOP-LEFT NOTICES ARE ONE COLUMN (owner bug, 2026-12-10: the "Bybit (Binance unreachable)" badge printed on top of the "Markers filtered by your selection" chip). Each used to be
            positioned on its own at nearly the same corner. They now stack, whichever are showing, with the price-alert chips last; nothing here takes the pointer. */}
        <div className="klc-topleft" data-testid="chart-topleft" style={{ position: 'absolute', top: 8, left: 8, zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, pointerEvents: 'none', maxWidth: 'calc(100% - 96px)' }}>
        {hlUnavailable && (
          <div role="status" data-testid="chart-hl-unavailable" style={{ padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)' }}>
            {tl('CHART_LIQ_HL_UNAVAILABLE')}
          </div>
        )}
        {setupQuality && <div className="klc-sq-note" data-testid="chart-setup-note" style={{ pointerEvents: 'auto' }}>{renderSetupChip()}</div>}
        {/* #1077: the rare double-fallback case (Bybit AND Binance-spot both
            failed for this chart, and the server's own Binance-futures
            attempt also got refused by Binance and silently retried against
            Bybit) - honest label so Bybit-sourced candles are never shown
            under an implied Binance source. Same treatment
            components/WhaleTradesFeed.tsx got in #1228.

            Contrast (#1185): this badge and the "Couldn't draw" one below were
            .65 white on a .72 pill - 3.87:1 over a white chart ground, 4.16:1
            over the light theme's --bg1, under the 4.5:1 floor. They now use
            the .80-on-.88 pair the history-failed notice above already uses,
            which is 8.06:1 on white (the worst case: the ground behind a
            translucent pill is whatever the chart drew there, so the lightest
            ground is the one that has to pass) and 8.34:1 on --bg1. */}
        {historyViaServerBybitFallback && (
          <div>
            <div style={{
              fontSize: 'var(--fs-caption)',
              color: 'rgba(255,255,255,0.80)',
              background: 'rgba(30,30,30,0.88)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 4,
              padding: '3px 8px',
            }}>
              {tl('CHART_BYBIT_FALLBACK')}
            </div>
          </div>
        )}
        {strategyNoSetup && !loadingTf && (
          <div
            role="status"
            data-testid="chart-strategy-no-setup"
            style={{
              padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
              fontSize: 'var(--fs-caption)', fontWeight: 600,
              color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)',
            }}
          >
            {tl('STRAT_NO_SETUP')}
          </div>
        )}
        {emaSignal?.markersFilteredBySelection && !loadingTf && (
          <div
            role="status"
            aria-live="polite"
            data-testid="chart-markers-filtered"
            style={{
              padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
              fontSize: 'var(--fs-caption)', fontWeight: 600,
              color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)',
            }}
          >
            {tl('CHART_MARKERS_FILTERED')}
          </div>
        )}
        {/* ROW 365: the strict switch leaves out marks the default rule gives in the newest candles; one plain line, in the same place and style */}
        {emaSignal?.strictHidesMarks && !emaSignal?.markersFilteredBySelection && !loadingTf && (
          <div
            role="status"
            aria-live="polite"
            data-testid="chart-markers-strict"
            style={{
              padding: '3px 10px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
              fontSize: 'var(--fs-caption)', fontWeight: 600,
              color: 'var(--txt2)', background: 'var(--bg1)', border: '1px solid var(--bdr3)',
            }}
          >
            {tl('CHART_MARKERS_STRICT')}
          </div>
        )}
        {/* PRICE-ALERT CHIPS, AN OVERLAY (not toolbar content). Absolutely positioned at the chart's top-left, below the corner badges (rows at top 8 to 30 px); the container takes no pointer events and the chips are display-only, so the chart stays draggable beneath them. It cannot move anything when it appears, whatever the toolbar's width. Kept to the left of the price scale and the S/R tags, which are on the right. */}
        {chartAlerts && chartAlerts.length > 0 && (
          <div className="klc-legend klc-legend-overlay" data-testid="chart-alert-chips">
            {chartAlerts.map(alert => (
              <span
                key={alert.id}
                className="klc-price-chip"
                style={{ color: 'var(--amber)', background: 'rgba(245,158,11,0.08)', borderColor: 'rgba(245,158,11,0.2)', cursor: 'default' }}
                title={tl('CHART_ALERT_CHIP_TITLE', { direction: String(alert.direction), price: `${currencyPrefix(coin)}${fmtPx(alert.target_price)}`, label: alert.label ? `, ${alert.label}` : '' })}
              >
                {alert.direction === 'above' ? '↑' : '↓'} {currencyPrefix(coin)}{fmtPx(alert.target_price)}
                {alert.label ? <>&nbsp;·&nbsp;{alert.label}</> : null}
              </span>
            ))}
          </div>
        )}
        </div>
        {/* THE CHART SAYS THE MARKERS ARE FILTERED (#1263/#985, owner 2026-11-12). When a selected
            indicator is removing buy/sell markers, a reader must be told - a marker that silently
            vanishes reads as "no signal here" rather than "your selection hid it". Hidden while a
            timeframe loads so it never stacks with the loading label; top-left, clear of the
            centre loading label and the price-anchored countdown. Reads the flag the EMA hook
            sets, so it can never disagree with whether the markers were actually filtered. */}
        {/* Drag-to-resize handle - grab and drag to set chart height (Bybit-style),
            persisted. Hidden in fullscreen (height is fixed to the viewport there). */}
        {!fullscreen && (
          <div
            className="klc-resize-handle"
            onPointerDown={(e) => { e.preventDefault(); onResizeStart(e.clientY); }}
            onDoubleClick={resetChartHeight}
            onKeyDown={(e) => { if (resizeByKey(e.key, e.shiftKey)) e.preventDefault(); }}
            role="separator"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-valuemin={CHART_H_MIN}
            aria-valuemax={chartMaxAria}
            aria-valuenow={Math.max(CHART_H_MIN, Math.min(chartMaxAria, chartHeight ?? chartHNow))}
            aria-label={tl('CHART_RESIZE')}
            title={tl('CHART_RESIZE')}
          >
            <span className="klc-resize-grip" />
          </div>
        )}
        {/* Reversal warning hover tooltip */}
        {rwTooltip && (
          <div ref={rwBoxRef} style={{
            position: 'fixed',
            top: rwTooltip.y - 52,
            left: rwTooltip.x + rwShift,
            transform: 'translateX(-50%)',
            zIndex: 9999,
            background: '#13172e',
            border: '0.5px solid rgba(245,158,11,0.35)',
            borderRadius: 8,
            padding: '7px 12px',
            fontSize: 'var(--fs-caption)',
            lineHeight: 1.5,
            color: 'rgba(255,255,255,0.78)',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 400,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            boxShadow: '0 6px 20px rgba(0,0,0,0.7)',
            textTransform: 'none',
            letterSpacing: 'normal',
          }}>
            <span style={{ color: 'var(--amber)', marginRight: 5, lineHeight: 0 }}><Warn size={13} /></span>
            {rwTooltip.dir === 'bearish'
              ? tl('CHART_RW_BEARISH')
              : tl('CHART_RW_BULLISH')}
          </div>
        )}

        {/* Candle-close countdown - anchored below the klinecharts current-price label.
            Clamped away from the bottom-right corner because the global "Ask AI" FAB
            (components/GrokChat.tsx, fixed to the viewport's bottom-right) lives there
            too - whenever price trades in the lower part of the visible range, the
            unclamped badge would drift into and overlap the FAB. */}
        {priceLabelY !== null && (
          <div ref={countdownBoxRef} data-testid="chart-candle-countdown" style={{
            position: 'absolute',
            right: 0,
            top: Math.min(priceLabelY + 11, (containerRef.current?.clientHeight ?? 400) - 90),
            pointerEvents: 'none',
            /* THEME TOKENS, NOT A FIXED DARK CHIP (PM: the countdown read 1.21:1 in the LIGHT theme). --txt2 / --bdr follow the theme.
               ROW 229: an OPAQUE ground in the axis's own colour (--bg, the .klc-wrap background the price axis is painted on). It was --bg1 at 92%.
               The axis is painted above this box (see COUNTDOWN_TICK_HALF), so the ground alone hid nothing: an axis tick whose text touches the
               box has its text blanked while they touch (its grid line stays). Place, size, paint order and text colour are unchanged; the top is countdownTop()'s sum. */
            background: 'var(--bg)',
            border: '1px solid var(--bdr)',
            borderTop: 'none',
            borderRadius: '0 0 3px 3px',
            padding: '1px 6px 2px',
            fontSize: 'var(--fs-caption)',
            fontFamily: 'monospace',
            color: 'var(--txt2)',
            lineHeight: 1.5,
            userSelect: 'none',
            minWidth: 54,
            textAlign: 'center',
          }}>
            {countdown}
          </div>
        )}

        {/* #1073: a retry-exhausted history load must not read as "still
            loading" or "nothing to show" - both look identical to an empty
            chart otherwise. Only shown after every attempt (Bybit's 3 retries,
            then Binance spot+futures where that fallback exists) has come back
            with nothing; a coin that genuinely has no candles yet, or one
            still mid-retry, does not trigger this. */}
        {(historyFailed || libFailed) && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(30,30,30,0.88)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 4,
              padding: '6px 12px',
              fontSize: 'var(--fs-caption)',
              color: 'rgba(255,255,255,0.80)',
            }}>
              <Warn size={13} />
              {tl('CHART_HISTORY_FAILED', { coin: coin.toUpperCase() })}
            </div>
          </div>
        )}


        {/* #1347 item 11: an indicator the chip list still shows as selected
            that failed to draw or failed to pick up a param edit, surfaced
            here rather than left silent - see the sync effect's own comment
            above for the two failure paths this covers. Same corner-label
            treatment as the Bybit-fallback badge above, opposite corner so
            the two never overlap if both are true at once. */}
        {chartSyncIssues.length > 0 && (
          <div style={{ position: 'absolute', top: 8, right: 8, pointerEvents: 'none' }}>
            <div style={{
              fontSize: 'var(--fs-caption)',
              color: 'rgba(255,255,255,0.80)',
              background: 'rgba(30,30,30,0.88)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 4,
              padding: '3px 8px',
            }}>
              {tl('CHART_COULDNT_DRAW', { issues: chartSyncIssues.join(', ') })}
            </div>
          </div>
        )}
      </div>
      {undo.node}
    </div>
  );
}

// ── Price formatter for chip labels ──────────────────────────────────────
// The sub-0.01 branch used toFixed(6), which printed a PEPE support at
// 0.0000271 as "$0.00003" - a level chip that rounds away the level. Same
// rounding-floor family as the structure card's "$0"; significant digits fix
// both without a per-coin table.
/** fmtPx for a set of levels, with one more significant digit at a time (up to 10) while two different prices would read as the same number. */
function fmtDistinctPx(prices: number[]): string[] {
  const clash = (xs: string[]) => xs.some((x, i) => xs.some((y, j) => j > i && y === x && prices[i] !== prices[j]));
  let out = prices.map(fmtPx);
  for (let d = 5; clash(out) && d <= 10; d++) out = prices.map((p) => (p >= 10000 ? p.toLocaleString('en-US', { maximumSignificantDigits: d }) : p.toLocaleString('en-US', { maximumSignificantDigits: d, useGrouping: false })));
  return out;
}
function fmtPx(n: number): string {
  if (n >= 10000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 100)   return n.toFixed(2);
  if (n >= 1)     return n.toFixed(3);
  if (n >= 0.01)  return n.toFixed(4);
  return n.toLocaleString('en-US', { maximumSignificantDigits: 4 });
}

/* Cluster size for the overlay label. Its own formatter rather than LiqFeed's
   fmtUSD: this one shares a ~28-character label with a price, so it rounds
   harder ($4.2M, $840K) than the feed's two-decimal version. */
function fmtLiqUsd(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (n >= 999_500) return '$' + (n / 1_000_000).toFixed(1) + 'M'; // from 999,500 the K line below would round up to "$1000K"
  if (n >= 1_000)     return '$' + Math.round(n / 1_000) + 'K';
  return '$' + Math.round(n);
}

// ── Helper ────────────────────────────────────────────────────────────────
function setChartSymbolPeriod(chart: KChart, coin: CoinId, tf: ChartTf) {
  /* venueSymbols, not the editorial maps: Arena offers the whole universe (#1263). */
  const { binance: bnSym, bybit: bybitSym } = venueSymbols(coin);
  chart.setSymbol({ ticker: chartDisplaySymbol(coin), shortName: chartDisplaySymbol(coin), pricePrecision: COIN_DEC[coin] ?? 2 });
  chart.setPeriod(TF_TO_PERIOD[tf] ?? TF_TO_PERIOD['15m']);
}
