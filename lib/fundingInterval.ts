/* A FUNDING RATE IS PER THE CONTRACT'S OWN INTERVAL, NOT PER 8 HOURS (data-integrity hunt, PM 2026-12-11). Bybit lists 8-hour, 4-hour and a few 1-hour contracts (fundingIntervalHour on its tickers; measured on the live
 * tickers: 504 at 8 h, 414 at 4 h, 5 at 1 h) and Binance lists 8-hour contracts plus the ones it has moved to 4 h or 1 h (GET /fapi/v1/fundingInfo names exactly those). Every threshold in the app (the bands, the squeeze score, the alerts) is
 * calibrated for an 8-hour rate, so every rate is turned into its 8-hour equivalent here, in ONE place. Pure and client-safe: the page, the alert job and /api/funding all import this file. */

/** The factor that turns a rate quoted per `intervalHour` hours into its per-8-hours equivalent: 8 / hours. 1 when the interval is missing, invalid or already 8. */
export function fundingScaleTo8h(intervalHour: string | number | null | undefined): number {
  const h = typeof intervalHour === 'number' ? intervalHour : parseFloat(intervalHour ?? '');
  return Number.isFinite(h) && h > 0 && h !== 8 ? 8 / h : 1;
}

/** Binance's fundingInfo rows to { SYMBOL: hours }. Only symbols with a non-default interval are listed by Binance; every other perpetual is 8 hours. A row without a usable interval is left out. */
export function parseBinanceFundingInfo(rows: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(rows)) return out;
  for (const r of rows as Array<{ symbol?: unknown; fundingIntervalHours?: unknown }>) {
    const h = typeof r?.fundingIntervalHours === 'number' ? r.fundingIntervalHours : parseFloat(String(r?.fundingIntervalHours ?? ''));
    if (typeof r?.symbol === 'string' && Number.isFinite(h) && h > 0) out[r.symbol] = h;
  }
  return out;
}
