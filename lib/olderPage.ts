/* A REFUSED OLDER PAGE IS NOT THE END OF THE HISTORY (code review, PM 2 Jan 2027). The chart's scroll-back took any empty answer as "no
 * older candles" and said `forward: false`, so one refused read (a short pause, a rate limit, a Bybit error reply) switched older-history
 * loading off for the rest of that coin and timeframe. Only an answer the venue actually gave with no rows ends the history. */

/** After a refusal the chart waits this long before it asks for that page again (it asks on every re-layout at the left edge, a live tick included). */
export const OLDER_REFUSED_WAIT_MS = 10_000;

/** `null` = the read was refused or unreadable; an array (possibly empty) = the venue's real answer. */
export type PageRead<T> = T[] | null;

/** The read once more after a refusal, never more: a refusal that stays is reported as refused, and the next scroll asks again. */
export async function readOnceMore<T>(read: () => Promise<PageRead<T>>, stale: () => boolean): Promise<PageRead<T>> {
  const first = await read();
  if (first !== null || stale()) return first;
  return read();
}

/** What the chart is told: a real page or a refusal keep the door open; only a real empty answer closes it. */
export function olderPageForward(bars: readonly unknown[], refused: boolean): boolean {
  return refused || bars.length > 0;
}
