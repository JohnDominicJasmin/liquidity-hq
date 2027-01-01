/* HOW A SIGNAL'S TIME IS WRITTEN (row 373). On 1d, 1w and 1M a candle is a day or longer, so the time of its signal is its day: day, month and year, no
   clock ("Nov 1, 2025"), and on a monthly chart a signal of last year says so. On shorter timeframes: day, month and the clock, as before. Written in the
   reader's own clock, the one the chart's axis uses for that candle (the chart is not given a time zone, so it uses the device's). The top row's
   Strategy cell and the strategy's call box both write it from here, and the top row's reserved width is measured with longestSignalTime. */

/** Day, month and clock: the shorter timeframes. */
export const SIGNAL_TIME_OPTS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', year: 'numeric' };
/** Day, month and year, no clock: 1d, 1w and 1M. */
export const SIGNAL_DATE_OPTS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

/** True for the timeframes whose candle is a day or longer. */
export function isDayOrLongerTf(tf: string | null | undefined): boolean {
  return tf === '1d' || tf === '1w' || tf === '1M';
}

/** A signal's time in the reader's language `loc` for timeframe `tf`. */
export function signalTimeText(ms: number, loc: string | undefined, tf: string | null | undefined): string {
  const d = new Date(ms);
  return isDayOrLongerTf(tf) ? d.toLocaleDateString(loc, SIGNAL_DATE_OPTS) : d.toLocaleString(loc, SIGNAL_TIME_OPTS);
}

/** The longest time this reader's language can write in EITHER format (day 28, 22:55, every month): the top row's fit measures with it, so the width
 *  it keeps fits both the clock and the year, in every language. */
export function longestSignalTime(loc: string | undefined): string {
  let best = '';
  for (let m = 0; m < 12; m++) {
    for (const s of [new Date(2026, m, 28, 22, 55).toLocaleString(loc, SIGNAL_TIME_OPTS), new Date(2026, m, 28).toLocaleDateString(loc, SIGNAL_DATE_OPTS)]) if (s.length > best.length) best = s;
  }
  return best;
}
