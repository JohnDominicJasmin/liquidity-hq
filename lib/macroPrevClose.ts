/* THE PREVIOUS CLOSE OF A MACRO QUOTE (PM, 2 Jan 2027). Yahoo's daily bars carry an empty bar for a market holiday or for today before it closes, so the close
 * before the last bar can be the SAME session as the price: on Friday 2 Jan the VIX answer was closes [..., 17.69, null] with the price of Thursday, and the card
 * said -0.00% where Thursday was +5.2%. The previous close is the close of the last bar whose market day (New York) is STRICTLY before the market day of the
 * quote's own time. A missing close there is unknown (the caller then takes Yahoo's previousClose, then its own change, #1665), never the session before that. */
import { MACRO_MARKET_TZ } from './macroStamp.ts';

/** The market day (YYYY-MM-DD, New York) of an instant. */
export function marketDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: MACRO_MARKET_TZ });
}

/** `timestampsSec`: each bar's time (Unix seconds); `closes`: each bar's close; `quoteMs`: the quote's own time (the last bar's when Yahoo sent none). */
export function previousSessionClose(timestampsSec: ReadonlyArray<number | null> | undefined, closes: ReadonlyArray<number | null> | undefined, quoteMs: number | null): number | null {
  if (!closes) return null;
  /* No bar times (or not one per close): the market day cannot be read, so the bar before the last, as before. Yahoo's chart answer carries them. */
  if (!timestampsSec || timestampsSec.length !== closes.length) {
    const c = closes.length >= 2 ? closes[closes.length - 2] : null;
    return typeof c === 'number' && Number.isFinite(c) && c > 0 ? c : null;
  }
  const n = closes.length;
  let q = quoteMs;
  if (q == null) { for (let i = n - 1; i >= 0; i--) { const t = timestampsSec[i]; if (typeof t === 'number') { q = t * 1000; break; } } }
  if (q == null) return null;
  const quoteDay = marketDay(q);
  for (let i = n - 1; i >= 0; i--) {
    const t = timestampsSec[i];
    if (typeof t !== 'number' || marketDay(t * 1000) >= quoteDay) continue;   // the quote's own session, or a bar after it
    const c = closes[i];
    return typeof c === 'number' && Number.isFinite(c) && c > 0 ? c : null;
  }
  return null;
}
