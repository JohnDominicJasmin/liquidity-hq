/* Rows for lhq_dev_muted_alerts that make fixture account A look like an account that has already
 * visited /alerts once, the way the cloud dev account is.
 *
 * WHY (qa/e2e/alert-prefs-load-failure.spec.ts): on a successful read of /api/alert-prefs the alerts
 * page seeds the defaults for an account that has no marker rows: one POST per default-muted coin and
 * per EMA timeframe (54 in total) and then the two marker rows below (app/(main)/alerts/page.tsx,
 * SEEDED_COINS and SEEDED_EMA_TFS). That is correct for a brand-new user. The spec asserts ZERO POSTs
 * after a failed-then-retried read, which is only true for an account that is already seeded, so on an
 * empty local database the spec measured the seeding itself (received 54) instead of the re-seeding bug.
 *
 * USE (QA wires it into seed.mjs, after A is created):
 *   import { mutedAlertRows } from './seed/muted-alerts.mjs';
 *   for (const row of mutedAlertRows(ids.A)) await insert('lhq_dev_muted_alerts', row);
 *
 * Only the two markers are written, not the muted keys: with the markers present the page does not seed,
 * and an account with no muted keys is a valid state (everything on). Keys must stay in step with the
 * constants in the page. */
export const SEEDED_MARKER_KEYS = ['seeded:coins', 'seeded:ema_signal_tfs'];

export function mutedAlertRows(userId) {
  if (!userId) throw new Error('mutedAlertRows needs the fixture account id');
  return SEEDED_MARKER_KEYS.map((key) => ({ user_id: userId, key }));
}
