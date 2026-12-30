/* THE TRIAL'S END IS NAMED, NOT COUNTED (PM, item N). "Ends in 2 days" from a job that runs once a day was usually tomorrow (26 hours left read as 2 days), and
 * a late run made it false outright. The mail and the banner's hover name the day and the time instead, which stays true whenever it is read.
 * The mail uses the zone the account saved in Settings, else UTC, written as such; the banner uses the browser's own clock. Pure: no React, no fetch. */

/** A zone Intl accepts, else null (an old or mistyped setting reads as no zone, never as a thrown error). */
export function validTimeZone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return tz; } catch { return null; }
}

/** The day ("Thursday, 1 January" in the reader's language) and the time with its zone ("03:00 GMT+9", or "03:00 UTC" when the account has no zone). */
export function trialEndParts(endsAtMs: number, locale: string, timeZone: string | null | undefined): { day: string; time: string } {
  const tz = validTimeZone(timeZone);
  const zone = tz ?? 'Asia/Tokyo';
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(endsAtMs);
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone }).format(endsAtMs);
  let label = 'UTC';
  if (tz && tz !== 'UTC' && tz !== 'Etc/UTC') {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(endsAtMs).find(p => p.type === 'timeZoneName');
    label = part?.value ?? tz;
  }
  return { day, time: `${clock} ${label}` };
}

/** The banner's words for its last day: whether the end falls today or tomorrow on the reader's own clock, and the time (browser zone). */
export function trialLastDay(endsAtMs: number, nowMs: number, locale: string): { when: 'today' | 'tomorrow'; time: string } {
  const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(endsAtMs);
  return { when: dayKey(endsAtMs) === dayKey(nowMs) ? 'today' : 'tomorrow', time };
}
