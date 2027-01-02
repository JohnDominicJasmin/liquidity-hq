/* Per-recipient-independent alert cooldown ledger for
 * app/api/telegram/alert/route.ts (#1227).
 *
 * Moved out of the route rather than exported from it: Next's App Router
 * route-segment validation only allows a fixed set of named exports from a
 * route file (GET, POST, dynamic, revalidate, ...) - anything else fails the
 * build with "... is not a valid Route export field". lib/apiHealth.ts's
 * shouldWrite/lastWrite is the same shape: a module-level Map plus exported
 * functions operating on it, moved here so QA can test the cooldown logic
 * directly rather than only through a live alert run.
 */

import { markAllowed } from './alertPassDeadline.ts';

const lastSent = new Map<string, number>();

/* STAGED MARKS (B2). A cooldown used to be consumed the moment an alert was QUEUED, before anything was sent, so a Telegram 429/5xx, an outage or the /ops send pause lost the alert for its whole cooldown (4 h for a signal, 23 h for
 * Fear & Greed). While a run is staging, markSent writes to a side map that onCooldown also reads (so two checks in one run still dedupe); the route then COMMITS it into the ledger once something was actually delivered, or
 * DISCARDS it when the run delivered nothing and sends failed or were paused, so the next tick tries again. Outside a run (staging null) markSent writes straight to the ledger, exactly as before. */
let staging: Map<string, number> | null = null;

/** Starts a run's staging. Any marks left by a run that never finished are dropped. */
export function beginStagedMarks(): void { staging = new Map(); }
/** Writes the staged marks into the ledger and stops staging. */
export function commitStagedMarks(): void {
  if (staging) for (const [k, v] of staging) lastSent.set(k, v);
  staging = null;
}
/** Drops the staged marks (nothing was delivered) and stops staging. Returns how many were dropped. */
export function discardStagedMarks(): number {
  const n = staging?.size ?? 0;
  staging = null;
  return n;
}

/** True if `key` fired within the last `ms` milliseconds. */
export function onCooldown(key: string, ms: number): boolean {
  const t = staging?.get(key) ?? lastSent.get(key);
  return t !== undefined && Date.now() - t < ms;
}

/** When `key` last fired (epoch ms), staged marks included; undefined if never. For a check that is not a fixed-length cooldown (the
 *  daily summary judges "already sent today" on the user's local date, lib/dailySummaryPrefs.ts summaryDueNow). */
export function lastSentAt(key: string): number | undefined {
  return staging?.get(key) ?? lastSent.get(key);
}

/** Records `key` as having fired just now. */
export function markSent(key: string): void {
  /* row 354: a check of an alert pass that has ended (lib/alertPassDeadline.ts) answers late; its marks are not kept */
  if (!markAllowed()) return;
  (staging ?? lastSent).set(key, Date.now());
}

/** How long a mark can still be read by anything: the longest cooldown (23 h, Fear & Greed), the push window of a 1d signal (4 candles, 4 days) and the
 *  daily summary's "sent today" (a day), with room to spare. An older mark answers "not on cooldown" to every reader either way, so it is dropped when the
 *  ledger is saved or loaded: without that the ledger only grew (one key per headline, one per person per pushed signal) and was saved whole each run. */
export const COOLDOWN_KEEP_MS = 8 * 86_400_000;

/** Clears the cooldown ledger. Exported for tests only (#1227) - a real
 *  caller has no reason to ever reset this; a key older than COOLDOWN_KEEP_MS is dropped when the ledger is saved. */
export function _resetAlertCooldownState(): void {
  lastSent.clear();
}

/** Serializes the ledger for persistence (#1278) - the route layer decides
 *  where it's stored; this module only knows how to save/restore its own
 *  state, the same separation apiHealth.ts's Map keeps from its callers. */
export function exportCooldownState(nowMs: number = Date.now()): Record<string, number> {
  for (const [k, v] of lastSent) if (!(nowMs - v <= COOLDOWN_KEEP_MS)) lastSent.delete(k);
  return Object.fromEntries(lastSent);
}

/** Restores the ledger from a persisted snapshot (#1278). Merges rather than
 *  overwrites - keeps the LATER of the two timestamps per key, so restoring
 *  can never shorten a cooldown that's already running in this process
 *  (it would only ever run before any check has fired in a fresh process
 *  anyway, but merging is the same cost as replacing and strictly safer). */
export function importCooldownState(saved: Record<string, number>, nowMs: number = Date.now()): void {
  for (const [k, v] of Object.entries(saved)) {
    if (!(nowMs - v <= COOLDOWN_KEEP_MS)) continue;   // too old for any reader
    const existing = lastSent.get(k);
    if (existing === undefined || v > existing) lastSent.set(k, v);
  }
}
