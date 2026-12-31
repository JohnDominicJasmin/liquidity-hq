/* WHOLE DAYS LEFT OF A TRIAL, ROUNDED UP, WITH A LITTLE ROOM FOR A CLOCK THAT RUNS BEHIND (QA new-user recording, 2026-12-09: a brand-new account read "15 days left" on a 14-day trial).
 * The trial ends exactly 14 days after sign-up by the server's clock. A browser whose clock is even a few seconds behind sees 14 days and a few seconds left, and rounding up made it 15.
 * The first CLOCK_ROOM_MS of every day are not counted, so a clock up to ten minutes behind still reads 14 on day 0; the last day is never shown as 0 while time is left. */
export const CLOCK_ROOM_MS = 10 * 60 * 1000;
const DAY_MS = 86_400_000;
export function trialDaysLeft(msLeft: number): number {
  if (!(msLeft > 0)) return 0;
  return Math.max(1, Math.floor((msLeft - CLOCK_ROOM_MS) / DAY_MS));
}
