// The maintenance margin rate read from one Bybit risk-limit tier (app/api/market/maintenance-margin/route.ts). A route file may export only route handlers and config, so the reader lives here.

export interface Tier { riskLimitValue?: string; maintenanceMargin?: string | number; initialMargin?: string | number; maxLeverage?: string | number; isLowestRisk?: number | string }

/** A percent (0.5 means 0.5 %), or null when the tier cannot be read with confidence. */
export function tierMaintenancePct(tier: Tier): number | null {
  const mm = Number(tier.maintenanceMargin);
  const im = Number(tier.initialMargin);
  const lev = Number(tier.maxLeverage);
  if (![mm, im, lev].every(Number.isFinite) || mm <= 0 || im <= 0 || lev <= 0) return null;
  const asFraction = Math.abs(im * lev - 1) < 0.05;
  const asPercent = Math.abs(im * lev - 100) < 5;
  const pct = asFraction ? mm * 100 : asPercent ? mm : null;
  return pct != null && pct > 0 && pct < 20 ? Number(pct.toPrecision(4)) : null;
}
