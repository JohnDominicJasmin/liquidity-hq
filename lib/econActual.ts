/* The "actual" a released economic event shows, read from FRED (St. Louis Fed).
 *
 * THREE WRONG-NUMBER DEFECTS FIXED HERE (PM audit, 2026-11-16):
 *  1. PREVIOUS PRINT AS THE ACTUAL. FRED dates a monthly row at the first of its REFERENCE month and publishes it hours to days after the
 *     agency. The old code took the newest row at or before the event time, so on release day, before FRED updated, the previous month's
 *     figure came back as the new release's actual - and was then cached and handed to the Arena prompt as "RELEASED ... ACTUAL". A row is
 *     now accepted only when it is the row for the release's own reference period; otherwise there is no actual yet.
 *  2. WRONG SERIES. GDP was NOMINAL GDP annualised (about 4-6% against a headline real figure near 2%), PCE was nominal consumption spending
 *     rather than the price index, and PPI was "all commodities" rather than final demand. They are now A191RL1Q225SBEA (real GDP growth,
 *     already an annualised percent), PCEPI and PPIFIS.
 *  3. IMPACT. Every event was labelled 'high'. */

export type FredFmt = 'rate' | 'mom_change' | 'mom_pct' | 'level_pct';

export const FRED_CFG: Record<string, { id: string; fmt: FredFmt; period: 'daily' | 'month' | 'quarter' }> = {
  FOMC:   { id: 'DFEDTARU',        fmt: 'rate',       period: 'daily' },    // Fed Funds target upper bound
  NFP:    { id: 'PAYEMS',          fmt: 'mom_change', period: 'month' },    // Nonfarm payrolls level (thousands)
  CPI:    { id: 'CPIAUCSL',        fmt: 'mom_pct',    period: 'month' },    // CPI, seasonally adjusted
  PPI:    { id: 'PPIFIS',          fmt: 'mom_pct',    period: 'month' },    // PPI final demand (the headline)
  PCE:    { id: 'PCEPI',           fmt: 'mom_pct',    period: 'month' },    // PCE price index
  GDP:    { id: 'A191RL1Q225SBEA', fmt: 'level_pct',  period: 'quarter' },  // real GDP growth, annualised percent
  RETAIL: { id: 'RSAFS',           fmt: 'mom_pct',    period: 'month' },    // Retail sales
};

/** UTC ms of the first day of the period a release published at `eventTs` reports on, or null for a daily series. */
export function referencePeriodStart(period: 'daily' | 'month' | 'quarter', eventTs: number): number | null {
  const d = new Date(eventTs);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (period === 'month') return Date.UTC(y, m - 1, 1);
  if (period === 'quarter') {
    let q = Math.floor(m / 3) - 1, yy = y;
    if (q < 0) { q = 3; yy = y - 1; }
    return Date.UTC(yy, q * 3, 1);
  }
  return null;
}

const signed = (n: number, digits: number) => (n >= 0 ? '+' : '') + n.toFixed(digits);

/** The formatted actual, or undefined when FRED does not (yet) hold the row for this release's own period, or the event has not happened.
 *
 * DAILY SERIES (FOMC). The old code took the newest row at or before the event time, and the calendar reads events up to 6 hours ahead,
 * so for six hours before a decision the row shown as "Actual" was the OLD rate, and the AI prompt was handed it as the released result.
 * Assumption, from FRED's documented dating of DFEDTARU: an observation is dated on the day the target is in effect, and a decision
 * announced on day D takes effect on D+1, so every row dated on or before the decision day carries the old target. The actual is the
 * first row dated after the event's UTC day; until FRED holds one, there is no actual. */
export function fredActual(rows: [number, number][], eventTs: number, type: string, nowMs: number = Date.now()): string | undefined {
  const cfg = FRED_CFG[type];
  if (!cfg || rows.length < 1) return undefined;
  if (eventTs > nowMs) return undefined;

  if (cfg.period === 'daily') {
    const d = new Date(eventTs);
    const nextDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    const row = rows.find(r => r[0] >= nextDay);
    return row ? row[1].toFixed(2) + '%' : undefined;
  }

  /* ROW 319: A GDP SECOND OR THIRD ESTIMATE reports a quarter whose row FRED already holds, with the earlier estimate in it until FRED updates it. The
     CSV this reads carries no time of that update, so on the release day there is no actual; from the next UTC day the row is read as the new one. */
  if (cfg.period === 'quarter' && !isFirstEstimate(eventTs)) {
    const d = new Date(eventTs);
    if (nowMs <= Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)) return undefined;
  }
  const want = referencePeriodStart(cfg.period, eventTs);
  const i = rows.findIndex(r => r[0] === want);
  if (i < 0) return undefined;
  return formatRow(rows, i, cfg.fmt);
}

/** Row `i` in the release's own unit: a level, or the change from the row before it. Undefined when that change has no row before it. */
function formatRow(rows: [number, number][], i: number, fmt: FredFmt): string | undefined {
  const cur = rows[i][1];
  if (fmt === 'rate') return cur.toFixed(2) + '%';
  if (fmt === 'level_pct') return signed(cur, 1) + '%';
  if (i < 1) return undefined;
  const prev = rows[i - 1][1];
  if (fmt === 'mom_change') return signed(Math.round(cur - prev), 0) + 'K';
  if (!prev) return undefined;
  return signed(((cur - prev) / prev) * 100, 1) + '%';
}

/** The first day of the period before the one starting at `start` (a month or a quarter earlier). */
function periodBefore(period: 'month' | 'quarter', start: number): number {
  const d = new Date(start);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (period === 'quarter' ? 3 : 1), 1);
}

/** THE PREVIOUS NUMBER, from the same FRED rows the actual comes from (#1185, PM next batch E), in the same unit as its Actual.
 *
 *  Monthly and quarterly releases, past AND coming: the row for the period directly before the one the release reports, or undefined when FRED does
 *  not hold that exact period. A coming release is not given the last row FRED has: that row is the previous only for the next release of its kind,
 *  and only once FRED has published it (QA 31 Dec: the January, February and March NFP rows all showed the same -6K; February's previous is January's
 *  number, which nobody has yet). A release whose own number is late leaves the next one without a previous, for the same reason.
 *  GDP: only the first (advance) estimate of a quarter has a certain previous, the last quarter. The second and third estimates report the same
 *  quarter again, and FRED keeps only the latest number for it, so their previous is left out.
 *  FOMC: the rate in effect before the decision (the last row dated on or before its day; the Actual is the row after it). For a coming meeting only
 *  when it is the next one (`nextOfType`); a later meeting's previous is a decision nobody has made yet. */
export function fredPrevious(rows: [number, number][], eventTs: number, type: string, nowMs: number = Date.now(), nextOfType = false): string | undefined {
  const cfg = FRED_CFG[type];
  if (!cfg || rows.length < 1) return undefined;
  if (cfg.period === 'quarter' && !isFirstEstimate(eventTs)) return undefined;
  if (cfg.period === 'daily' && eventTs > nowMs) return nextOfType ? formatRow(rows, rows.length - 1, cfg.fmt) : undefined;
  if (cfg.period === 'daily') {
    const d = new Date(eventTs);
    const nextDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    let at = -1;
    for (let k = 0; k < rows.length && rows[k][0] < nextDay; k++) at = k;
    return at < 0 ? undefined : formatRow(rows, at, cfg.fmt);
  }
  const want = referencePeriodStart(cfg.period, eventTs);
  if (want == null) return undefined;
  const before = periodBefore(cfg.period === 'quarter' ? 'quarter' : 'month', want);
  const i = rows.findIndex(r => r[0] === before);
  return i < 0 ? undefined : formatRow(rows, i, cfg.fmt);
}

/** A quarterly release in the first month after its quarter (January, April, July, October) is the quarter's first estimate. */
function isFirstEstimate(eventTs: number): boolean {
  return new Date(eventTs).getUTCMonth() % 3 === 0;
}

/** Market impact per event type. FOMC, CPI and NFP move markets; the rest are scheduled data of lower weight. */
export function scheduledImpact(type: string): 'high' | 'med' {
  return type === 'FOMC' || type === 'CPI' || type === 'NFP' ? 'high' : 'med';
}
