/* A PRICE AS THE ALERT SAYS IT (first-hour bug hunt, PM 2026-12-11). The Telegram message wrote a small price in five significant digits, but the Alerts list used toLocaleString(), which stops
 * at three decimals: an alert on PEPE at 0.00001234 listed as "$0" and 0.0042 as "$0.004". One formatter now: from 1 up, the usual grouped number; below 1, five significant digits. */
export function fmtAlertPrice(n: number, loc?: string): string {   // row 308: `loc` = the page's language on screen (dateLocale); the server's messages leave it out
  if (!Number.isFinite(n)) return String(n);
  if (n >= 1) return n.toLocaleString(loc);
  return n.toLocaleString(loc, { maximumSignificantDigits: 3 });
}
