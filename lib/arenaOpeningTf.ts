/* THE ARENA OPENS ONCE, ON ITS FINAL TIMEFRAME (PM, item U). The page used to draw 15m first, then a plan clamp (30m), then the saved default, then the clamp again:
 * up to four charts and six candle reads for timeframes that were left. Now the page holds the chart (its empty frame, no candles read) until it can decide,
 * decides here once, and sets the timeframe one time.
 *
 * Precedence: a timeframe picked by the reader's own hand, then the link's, then this visit's last one, then the saved default, then 1h. A fast timeframe
 * (1m, 5m, 15m) needs a plan that allows it: without one (Free, signed out, or a plan that could not be read in time) the chart opens on 30m and stays there.
 * The reader's own click never needs this: the toolbar's gate already refuses a locked timeframe. */
import { GATED_TFS, FREE_FALLBACK_TF } from './limits.ts';

export type OpeningPlan = 'entitled' | 'not_entitled' | 'unknown';

/** How long the page waits for the plan (and the settings) before it opens on what it knows: on a slow phone a paying reader's plan arrives late, and a short
 *  wait would land them on 30m for good. */
export const OPENING_PLAN_WAIT_MS = 3_000;

export function decideOpeningTf<T extends string>(a: { handTf: T | null; linkTf: T | null; visitTf: T | null; savedTf: T | null; plan: OpeningPlan }): T {
  if (a.handTf) return a.handTf;
  const want = (a.linkTf ?? a.visitTf ?? a.savedTf ?? '1h') as T;
  return (GATED_TFS as readonly string[]).includes(want) && a.plan !== 'entitled' ? (FREE_FALLBACK_TF as T) : want;
}

/* THE PLAN THIS BROWSER SAW LAST FOR THIS ACCOUNT, so a returning reader's chart opens at once. It only ever picks a timeframe: what a plan unlocks (signals, fast
   timeframes) is still decided by the real plan read, and a wrong memory is corrected by the page's clamp when that read arrives. */
const MEMO_KEY = 'lhq_arena_plan_memo';

export function readPlanMemo(uid: string): Exclude<OpeningPlan, 'unknown'> | null {
  try {
    const v = JSON.parse(localStorage.getItem(MEMO_KEY) ?? 'null') as { uid?: unknown; plan?: unknown } | null;
    return v && v.uid === uid && (v.plan === 'entitled' || v.plan === 'not_entitled') ? v.plan : null;
  } catch { return null; }
}

export function writePlanMemo(uid: string, plan: Exclude<OpeningPlan, 'unknown'>): void {
  try { localStorage.setItem(MEMO_KEY, JSON.stringify({ uid, plan })); } catch { /* storage blocked: the page waits for the plan read instead */ }
}
