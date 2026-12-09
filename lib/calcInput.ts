// Shared input guards for the calculators (math hunt #1651, PM 2026-12-10).

/** Keep a typed number inside [min, max]: a value above max becomes max, below min becomes min. Empty text, a lone minus and anything that is not a number are left as typed,
 *  so a trader can still type "1" on the way to "15". The number input's own min and max attributes are only hints; they do not stop a typed value. */
export function capInput(value: string, max: number, min = 0): string {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return value;
  if (n > max) return String(max);
  if (n < min) return String(min);
  return value;
}
