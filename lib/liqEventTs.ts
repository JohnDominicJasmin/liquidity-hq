/* THE TIME A LIQUIDATION IS STAMPED WITH, ONE RULE FOR THE SERVER COLLECTOR AND THE BROWSER FEED.
 *
 * The collector (lib/liqCollector.ts) stores each row at the exchange's own event time. The browser feed (components/LiqFeed.tsx) used to stamp its live events with the
 * time they arrived, so the same liquidation had two different times: the feed's duplicate check never matched it against the stored row, and after a reload or a coin
 * switch both copies were summed. Both now take the time from here. */

/** The exchange's own event time when it sent a sane one (within an hour of the receipt time), else the receipt time. */
export function liqEventTs(raw: unknown, receivedAt: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && Math.abs(n - receivedAt) < 60 * 60 * 1000 ? Math.round(n) : receivedAt;
}
