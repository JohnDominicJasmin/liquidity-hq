'use client';
import { createContext } from 'react';

/* ROW 188: THE SERVER'S CLOCK AT THE REQUEST, for the session card's first frame. /briefing renders per request (its layout reads the language cookie),
   so the card's first render draws the RUNNING card from this time (its session, timers and holiday row, all worked out in UTC) instead of a held copy
   sized with the widest name and timer, which was taller than the running card (QA run 51956407705: 33 px in en, 77.5 px in ru at 390). The browser's
   first render uses the same time, so React sees the same HTML; the card then moves to the browser's own clock before the first paint (a layout reused
   from the router's cache can carry an old time). Null (no provider, e.g. /hours, which is static): the card keeps its held copy, as before. */
export const ServerClockContext = createContext<number | null>(null);

export default function ServerClock({ now, children }: { now: number; children: React.ReactNode }) {
  return <ServerClockContext.Provider value={now}>{children}</ServerClockContext.Provider>;
}
