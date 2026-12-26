/* THE LAST GOOD BYBIT CANDLES, WHEN BYBIT REFUSES (row 208). PURE: no network, no clock but the one passed in.
 *
 * At :00, :15 and :30 Bybit refuses this server for some seconds (retCode 10006), and /api/market/klines?source=bybit answered 502 to the visitor.
 * The route now answers a latest-N, live (not closed=1) read with the last good answer it holds for exactly that key, when that answer still
 * describes the market now. This function decides what of the kept answer may be served.
 *
 * THE RULE. A kept answer can hold a candle that was still forming when it was read and has closed since. Served as is, its half-finished values look
 * like a closed candle, and a reader that picks closed candles by time would compute a false signal from it. So every row whose candle has ended by
 * now but was read before it ended is removed. If the newest row left is then older than the candle that just closed, there is nothing good to give
 * (the route answers 502 as before). A forming row that is still the current candle may stay: it is what a fresh live read returns too.
 *
 * `fetchedAt` is when the kept answer was stored. The upstream read happened up to READ_SLACK_MS before that, so a row counts as "read before it
 * ended" when its end is later than fetchedAt - READ_SLACK_MS: a row that may have been read while forming is always removed. */

/** How long before it was stored the kept answer may have been read: the exchange call's own time limit (lib/exchangeGuard.ts DEFAULT_TIMEOUT_MS). */
export const READ_SLACK_MS = 15_000;

/** Bybit's klines body: `{ retCode, result: { list } }`, newest first, each row starting with its open time in ms (as a string). */
type BybitBody = { result?: { list?: unknown[] } } & Record<string, unknown>;

/** The part of a kept Bybit answer that may be served now, as the same body shape; null when nothing good is left. */
export function keptBybitCandles(body: unknown, fetchedAt: number, intervalMs: number, now: number): BybitBody | null {
  if (!(intervalMs > 0) || !Number.isFinite(fetchedAt) || !Number.isFinite(now)) return null;
  const b = body as BybitBody | null;
  const list = b?.result?.list;
  if (!Array.isArray(list) || list.length === 0) return null;
  const readBy = fetchedAt - READ_SLACK_MS;
  const kept = list.filter((row) => {
    const open = Number(Array.isArray(row) ? row[0] : NaN);
    if (!Number.isFinite(open)) return false;
    const end = open + intervalMs;
    const endedByNow = end <= now;
    const readBeforeEnd = readBy < end;
    return !(endedByNow && readBeforeEnd);
  });
  if (kept.length === 0) return null;
  /* NO HOLE IN THE SERIES: only the newest rows may go. A removed row with a kept row on each side (a read within READ_SLACK_MS after a close keeps the
     new forming row and drops the one that just closed) would leave a candle missing in the middle, which no reader expects: nothing is served then. */
  const firstKept = list.indexOf(kept[0]);
  if (kept.length !== list.length - firstKept) return null;
  const newestOpen = Number((kept[0] as unknown[])[0]);
  const justClosedOpen = Math.floor(now / intervalMs) * intervalMs - intervalMs;
  if (!(newestOpen >= justClosedOpen)) return null;
  return { ...b, result: { ...b!.result, list: kept } };
}
