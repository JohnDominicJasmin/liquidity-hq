/* ONE COMPACT-DOLLAR FORMATTER (data-integrity hunt, PM 2026-12-11). Volume, open interest, liquidation and GEX figures were each rounded by their own copy of this ladder, and every copy rounded INSIDE its unit: 999,960 printed as
 * "$1000.0K" and 999.96 million as "$1000.0M", which is the next unit up written the wrong way (and two copies disagreed on K precision). Here the figure is rounded, and when the rounded figure reaches the next unit it is written in that
 * unit ("$1.0M", "$1.0B"). Pure, no sign and no "$": the callers keep their own sign style and decimals, so nothing changes except at the edge. */
export interface UsdDigits {
  /** Decimals for billions and millions. */
  b: number; m: number;
  /** Decimals for thousands, or null for "no K tier": a figure under a million is then written in whole dollars. */
  k: number | null;
}

const TIERS: Array<[div: number, suffix: string, key: keyof UsdDigits]> = [[1e9, 'B', 'b'], [1e6, 'M', 'm'], [1e3, 'K', 'k']];

/** The magnitude `abs` (>= 0) as "1.2B", "34.5M", "678K" or "950". A non-finite value is written as the number itself ("NaN"), as the old copies did; callers guard unknowns before they format. */
export function fmtUsdCompactBody(abs: number, d: UsdDigits): string {
  if (!Number.isFinite(abs)) return String(abs);
  for (const [div, suffix, key] of TIERS) {
    const dec = d[key];
    if (dec === null || abs < div) continue;
    const s = (abs / div).toFixed(dec);
    const n = parseFloat(s) * div;
    return n >= div * 1000 && div !== 1e9 ? fmtUsdCompactBody(n, d) : s + suffix;
  }
  const s = abs.toFixed(0);
  const n = parseFloat(s);
  if (n >= 1e6 && d.m !== null) return fmtUsdCompactBody(n, d);
  if (n >= 1e3 && d.k !== null) return fmtUsdCompactBody(n, d);
  return s;
}
