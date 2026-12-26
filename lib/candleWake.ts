/* A READ THAT WAITS FOR THE NEXT CANDLE CLOSE ON ONE LONG TIMER IS WOKEN WHEN THAT TIMER WAS FROZEN (row 216).
 *
 * The strategy call (lib/useStrategySignal.ts), the EMA ribbon signal (lib/useEMAStrategy.ts) and the 4h market structure (components/MarketStructure.tsx)
 * each read again by ONE setTimeout to the next candle close. Where timers stand still (a phone, a frozen tab, a laptop that slept with the tab visible)
 * that timer fires late, and the old call, box and marks stayed on screen as current for up to one timeframe (4 h on 4h, a day on 1d); the chart itself
 * had already caught up. Each reader now records WHEN its timer was due (`dueAt`), and this helper checks that time on page resume, when the network
 * comes back, and every WAKE_CHECK_MS by the wall clock (no event fires for a laptop that woke with the tab in front). It calls back only when the due time
 * has passed by more than WAKE_GRACE_MS, which means a candle has closed since the last read: a short tab switch causes no request. PURE helpers plus one
 * small wiring function; the readers keep their own one-read-at-a-time guard. */
import { onPageResume } from './socketResume.ts';
import { onBackOnline } from './reconnectDelay.ts';
import { CLOSE_SKEW_MS } from './candles.ts';

/** How often the wall clock is compared with the due time while nothing else happens. */
export const WAKE_CHECK_MS = 30_000;
/** How late a timer may be before it counts as frozen: a busy page can delay a timer by a few seconds, which is not a sleep. */
export const WAKE_GRACE_MS = 15_000;

/** True when a timer that was due at `dueAt` has not run and the wall clock is past it by more than the grace. False with no due time. */
export function timerOverdue(dueAt: number | null | undefined, now: number, graceMs: number = WAKE_GRACE_MS): boolean {
  return dueAt != null && Number.isFinite(dueAt) && now - dueAt > graceMs;
}

/** True when a candle newer than the newest closed one of the last read (`lastClosedOpen`, its open time) has closed and its closed copy is
 *  served (CLOSE_SKEW_MS after the boundary): that read's call no longer belongs to the newest closed candle. False with no read yet. */
export function newerCandleClosed(lastClosedOpen: number | null | undefined, tfMs: number, now: number): boolean {
  if (lastClosedOpen == null || !Number.isFinite(lastClosedOpen) || !(tfMs > 0)) return false;
  const justClosedOpen = Math.floor((now - CLOSE_SKEW_MS) / tfMs) * tfMs - tfMs;
  return justClosedOpen > lastClosedOpen;
}

/** Calls `onOverdue` on resume, on network back, and every WAKE_CHECK_MS, whenever `dueAt()` is overdue. Returns the cleanup. */
export function wakeWhenOverdue(dueAt: () => number | null, onOverdue: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};   // no page (server render, a bare test scope): nothing to wake
  const check = () => { if (timerOverdue(dueAt(), Date.now())) onOverdue(); };
  const offResume = onPageResume(check);
  const offOnline = onBackOnline(check);
  const every = setInterval(check, WAKE_CHECK_MS);
  return () => { offResume(); offOnline(); clearInterval(every); };
}
