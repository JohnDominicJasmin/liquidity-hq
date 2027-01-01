/* THE WRITTEN RULES OF DRAW STRUCTURE'S PATTERNS (row 359, owner 1 Jan 2027: "you have to identify more patterns", with his two pictures as the
 * spec). One place for every number a pattern's name depends on; lib/chartPatterns.ts reads only these. A name is given only when the turning
 * points fulfil that pattern's rule here. All distances are in ATR(14) at the pattern, so the same rule reads a BTC chart and a small coin alike.
 *
 * Shared words:
 *   - T, the touch band: TOUCH_ATR x ATR. Two prices within T are "equal"; a close may sit T past a boundary and still be inside it.
 *   - A clear move before: at least PRIOR_MOVE_ATR between the pattern's first turning point and the lowest (highest) close of the
 *     PRIOR_LOOKBACK candles before it.
 *   - Flat: a line that moves less than the smaller of FLAT_ATR and FLAT_SHARE of the shape's height over the pattern (PM 1 Jan).
 *   - Parallel: the gap between the two lines changes by less than PARALLEL_MAX of the gap at the start.
 *   - Converging: the gap at the end is at most TRIANGLE_END_MAX (triangles, pennants) or WEDGE_END_MAX (wedges) of the gap at the start.
 *   - Height H: the pattern's widest height; a target is H from the entry.
 */

/** ATR period the rules are measured in. */
export const PATTERN_ATR_PERIOD = 14;
/** SWING SIZES (PM 1 Jan): the rules run once per swing size (findSwingPivots strength, candles each side), so a head and shoulders over 80 daily
 *  candles is seen at a size where the small swings inside it are not turning points. Duplicates across sizes are dropped after. 1w and 1M have
 *  fewer candles, so their sizes start smaller. */
export const PIVOT_STRENGTHS_SHORT = [3, 5, 8, 13];
export const PIVOT_STRENGTHS_LONG = [2, 3, 5, 8];
/** The longest span at the smallest size, and at the larger ones. */
export const MAX_SPAN_SMALL = 120;
export const MAX_SPAN_LARGE = 200;

export const TOUCH_ATR = 0.5;
/** Row 367: two trend lines of the same side that stay within this many ATR of each other from the later one's start to the chart's last candle are
 *  one line on the chart; the one with more touches is drawn. */
export const TWIN_LINE_ATR = 1;
/** Two such lines that CROSS over that part are one line too while their wider end stays within this many ATR (a crossing pair reads as one line
 *  drawn twice). */
export const TWIN_CROSS_ATR = 1.5;
export const PRIOR_LOOKBACK = 30;
export const PRIOR_MOVE_ATR = 3;
export const FLAT_ATR = 1;
export const FLAT_SHARE = 0.2;
export const PARALLEL_MAX = 0.25;
export const TRIANGLE_END_MAX = 0.6;
export const WEDGE_END_MAX = 0.7;

/** A pattern spans at least MIN_SPAN candles (at most MAX_SPAN_SMALL / MAX_SPAN_LARGE), and its last turning point is within RECENT_CANDLES of
 *  the last candle, or, once broken, the break is. */
export const MIN_SPAN = 10;
export const RECENT_CANDLES = 30;
/** Every two-line shape needs at least MIN_TURNS turning points in all, at least MIN_ON_ONE_LINE on one line and 2 on the other (PM 1 Jan: two
 *  points always fit a line perfectly). */
export const MIN_TURNS = 5;
export const MIN_ON_ONE_LINE = 3;
/** A turning point touches its line within the larger of T and LINE_TOUCH_SHARE of the shape's height (the same reasoning as the equal heights below:
 *  half an ATR is too tight for a large shape). */
export const LINE_TOUCH_SHARE = 0.1;
/** The first leg is the move before, not the shape: in a two-line shape the leg from the first to the second turning point is at most
 *  FIRST_LEG_MAX times the longest leg after it, and each line has two touches after the first turning point. */
export const FIRST_LEG_MAX = 1.5;
/** No turning point of a two-line shape lies more than TURN_OUTSIDE_ATR outside its line (a high above the upper line, a low below the lower). */
export const TURN_OUTSIDE_ATR = 1;

/** Double top / bottom: the two tops equal within the larger of DOUBLE_EQUAL_ATR and DOUBLE_EQUAL_SHARE of the pattern's height, both at least
 *  DOUBLE_DEPTH_ATR above the low between them, at least DOUBLE_MIN_GAP candles apart. */
export const DOUBLE_EQUAL_ATR = 0.5;
export const DOUBLE_EQUAL_SHARE = 0.1;
export const DOUBLE_DEPTH_ATR = 2;

/** A horizontal channel or a rectangle is at least RANGE_MIN_HEIGHT_ATR high, its lines that far apart at both ends (PM 1 Jan 2027): a band no wider
 *  than two average candles is the ordinary noise of a quiet market, not a shape a trader would draw. The same height the double top needs. Not for flags,
 *  pennants, wedges, triangles or sloping channels. */
export const RANGE_MIN_HEIGHT_ATR = DOUBLE_DEPTH_ATR;
export const DOUBLE_MIN_GAP = 5;
/** Head and shoulders: the head at least HS_HEAD_ATR above both shoulders; the shoulders equal within the larger of HS_SHOULDER_ATR and
 *  HS_SHOULDER_SHARE of the head's height over the neckline; the neckline moves less than the larger of HS_NECK_ATR and HS_NECK_SHARE of that height. */
export const HS_HEAD_ATR = 1;
export const HS_SHOULDER_ATR = 0.75;
export const HS_SHOULDER_SHARE = 0.25;
export const HS_NECK_ATR = 1;
export const HS_NECK_SHARE = 0.25;
/** The stop of a double top / bottom and a head and shoulders: this share of the way from the neckline back to the last top (picture 2). */
export const NECKLINE_STOP_SHARE = 0.5;

/** Pennant and flag: a pole of at least POLE_ATR within POLE_MAX_CANDLES, then the shape within SHORT_SHAPE_MAX candles. */
export const POLE_ATR = 4;
export const POLE_MAX_CANDLES = 10;
export const SHORT_SHAPE_MAX = 20;

/** Trend continuation (picture 1): six turning points, three lows and three highs in alternation, each higher than the one of its kind before
 *  (bullish), each lower (bearish). */
export const TREND_POINTS = 6;
/** Trend shapes: the longest leg between two turning points is at most TREND_LEG_RATIO times the shortest (no one giant leg). */
export const TREND_LEG_RATIO = 3;
/** Trend change: at least TREND_CHANGE_STEPS higher highs and higher lows, then a lower high and a close below the last higher low (mirrored). */
export const TREND_CHANGE_STEPS = 2;

/** A two-line shape without levels is over when a candle closes more than FAILED_ATR outside it. */
export const FAILED_ATR = 1;
/** After its break, a close back past the entry by more than T (before the target or the stop is reached) ends a shape: it is over, not finished. */

/** FINISHED SHAPES (PM 1 Jan): when fewer than MIN_CURRENT current shapes are found, up to FINISHED_MAX finished ones are shown too, paler and
 *  without levels, whose last turning point is within the last FINISHED_WITHIN candles. Finished = it broke and then reached its target or stop;
 *  a shape that failed or was over before that is never shown. */
export const MIN_CURRENT = 2;
export const FINISHED_MAX = 2;
export const FINISHED_WITHIN = 150;

/** At most MAX_SHAPES per chart. Ranked by touches above what the shape needs (double 3, head and shoulders 5, two-line 5, trend continuation 6,
 *  trend change 8), then specificity, then size, then fit. A shape that shares more than OVERLAP_MAX of its candles, or any turning
 *  point, with a kept one is left out; at equal touches above need the more specific name wins (SPECIFICITY, higher first). Levels are drawn for one shape
 *  only: the highest ranked that has them. */
export const MAX_SHAPES = 3;
/** A trend line or horizontal level: at least LINE_MIN_TOUCHES turning points within T, no close more than T through it between its first and last
 *  touch, its last touch within RECENT_CANDLES; a level is flat by the flat rule (less than FLAT_ATR over its touches). Only in places the shapes leave. */
export const LINE_MIN_TOUCHES = 3;
export const OVERLAP_MAX = 0.5;
export const SPECIFICITY: Record<string, number> = {
  head_shoulders: 9, inverse_head_shoulders: 9, pennant: 8, flag: 8, rectangle: 7, double_top: 6, double_bottom: 6,
  ascending_triangle: 5, descending_triangle: 5, symmetrical_triangle: 5, rising_wedge: 5, falling_wedge: 5,
  ascending_channel: 4, descending_channel: 4, horizontal_channel: 4, trend_change_up: 3, trend_change_down: 3,
  trend_continuation: 2, trend_line: 1, horizontal_level: 1,
};

/** The fewest candles a read needs per timeframe; fewer gives a plain sentence and no read. */
export const MIN_CANDLES: Record<string, number> = { '1h': 100, '2h': 100, '4h': 100, '1d': 100, '1w': 60, '1M': 36 };
