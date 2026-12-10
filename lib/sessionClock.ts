/* THE CLOCKS OF THE TWO MARKETS THE SESSION WINDOWS ARE NAMED AFTER (PM ruling 2026-12-10, #1651 time hunt): New York and London keep their own daylight saving, so
 * "New York opens at 09:30" is 13:30 UTC in the US summer and 14:30 UTC in the US winter, and London's 08:00 is 07:00 UTC in the UK summer and 08:00 UTC in winter.
 * ONE place holds that rule: lib/session.ts (every window and holiday), lib/marketHours.ts (US cash session), lib/strategies/nyOpenBreakout.ts and the Telegram stamp read it.
 *
 * PURE, ARITHMETIC AND CHEAP, deliberately not `Intl`: the countdowns scan forward a minute at a time (about 11,500 steps) once a second, and a formatter per step would
 * cost a quarter of a second. The rules are the statutory ones, checked against `Intl` for every hour of 2026 to 2032 (QA's pin):
 *   United States  summer time from the second Sunday of March 02:00 (07:00 UTC) to the first Sunday of November 02:00 summer time (06:00 UTC). UTC-4 / UTC-5.
 *   United Kingdom summer time from the last Sunday of March 01:00 UTC to the last Sunday of October 01:00 UTC. UTC+1 / UTC+0.
 * A year outside 1970-2099 is not a case: the rules above have held since 2007 (US) and 1996 (UK) and the app does not look further than 2027. */

const HOUR = 3_600_000;

interface YearRules { usStart: number; usEnd: number; ukStart: number; ukEnd: number }
const cache = new Map<number, YearRules>();

/** The day of month of the `nth` Sunday (1-based) of a month, or the LAST Sunday when nth is 0. */
function sundayOf(year: number, month: number, nth: number): number {
  if (nth === 0) {
    const lastDay = new Date(Date.UTC(year, month + 1, 0));
    return lastDay.getUTCDate() - lastDay.getUTCDay();
  }
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (nth - 1) * 7;
}

function rules(year: number): YearRules {
  let r = cache.get(year);
  if (!r) {
    r = {
      usStart: Date.UTC(year, 2, sundayOf(year, 2, 2), 7),
      usEnd: Date.UTC(year, 10, sundayOf(year, 10, 1), 6),
      ukStart: Date.UTC(year, 2, sundayOf(year, 2, 0), 1),
      ukEnd: Date.UTC(year, 9, sundayOf(year, 9, 0), 1),
    };
    cache.set(year, r);
  }
  return r;
}

/** New York's offset from UTC in minutes at an instant: -240 in US summer time, -300 in winter. */
export function nyOffsetMin(ms: number): number {
  const r = rules(new Date(ms).getUTCFullYear());
  return ms >= r.usStart && ms < r.usEnd ? -240 : -300;
}

/** London's offset from UTC in minutes at an instant: 60 in UK summer time, 0 in winter. */
export function londonOffsetMin(ms: number): number {
  const r = rules(new Date(ms).getUTCFullYear());
  return ms >= r.ukStart && ms < r.ukEnd ? 60 : 0;
}

/** Minutes after midnight on New York's wall clock (and the weekday there, 0 = Sunday) at an instant. */
export function nyWall(ms: number): { day: number; min: number } {
  const local = new Date(ms + nyOffsetMin(ms) * 60_000);
  return { day: local.getUTCDay(), min: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** The UTC minute of the day at which a New York wall-clock minute falls, for the day containing `ms` (09:30 = 570 gives 810 in summer, 870 in winter). */
export function nyToUtcMin(localMin: number, ms: number): number {
  return localMin - nyOffsetMin(ms);
}

/** Same for London. */
export function londonToUtcMin(localMin: number, ms: number): number {
  return localMin - londonOffsetMin(ms);
}

/** New York wall-clock minutes the app's windows are written in. */
export const NY_MIN = { preOpen: 8 * 60, open: 9 * 60 + 30, sessionEnd: 14 * 60, afternoonEnd: 17 * 60, cashClose: 16 * 60 } as const;
/** London wall-clock minutes. */
export const LONDON_MIN = { open: 8 * 60, end: 11 * 60 } as const;

/** The UTC milliseconds of 09:30 New York on the UTC day containing `ms`, or null on a Saturday or Sunday there. (Holidays are not modelled here, as before.) */
export function nyOpenUtcMs(ms: number): number | null {
  const d = new Date(ms);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const open = dayStart + nyToUtcMin(NY_MIN.open, dayStart + 12 * HOUR) * 60_000;
  const wd = new Date(open).getUTCDay();
  return wd === 0 || wd === 6 ? null : open;
}
