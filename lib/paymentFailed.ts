/* Is a recorded failed renewal still open? Pure, so it can be tested alone.
 *
 * A renewal is charged around the end of the paid period. A payment that later goes through moves that end at least two weeks on,
 * so "the period still ends near (or before) the failure" means nobody has paid since: no separate clearing step can be missed. */

export const PAYMENT_FAILED_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function paymentFailureOpen(failedAt: string | null | undefined, periodEnd: string | null | undefined): boolean {
  const failed = failedAt ? Date.parse(failedAt) : NaN;
  const end = periodEnd ? Date.parse(periodEnd) : NaN;
  if (!Number.isFinite(failed) || !Number.isFinite(end)) return false;
  return end <= failed + PAYMENT_FAILED_WINDOW_MS;
}
