'use client';
/* ONE USD/JPY READ FOR THE WHOLE TAB. The Arena, the briefing and the macro strip each read /api/forex/jpy every 5 minutes on their own, hidden tab
 * included. Now one read serves every component on the page: it runs when the first one subscribes, every 5 minutes while the tab is visible (a hidden tab
 * reads nothing), and at once when the tab comes back if the last read is older than that. The answer is the route's own (jpy, asOf, source). */
import { onPageResume } from '@/lib/socketResume';

export interface JpyQuote { jpy: number; asOf: number | null; source: string | null }

export const JPY_REFRESH_MS = 5 * 60_000;
let quote: JpyQuote | null = null;
let lastReadAt = 0;
let inflight = false;
const subs = new Set<(q: JpyQuote) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let offResume: (() => void) | null = null;

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function read(): void {
  if (inflight) return;
  inflight = true;
  fetch('/api/forex/jpy')
    .then(r => r.json())
    .then((d: { jpy?: number; asOf?: number; source?: string } | null) => {
      if (!d?.jpy) return;
      quote = { jpy: d.jpy, asOf: typeof d.asOf === 'number' && d.asOf > 0 ? d.asOf : null, source: typeof d.source === 'string' ? d.source : null };
      for (const f of subs) f(quote);
    })
    .catch(() => { /* the next tick tries again */ })
    .finally(() => { inflight = false; lastReadAt = Date.now(); });
}
const readIfDue = () => { if (!hidden() && Date.now() - lastReadAt >= JPY_REFRESH_MS - 1_000) read(); };

/** Calls `fn` with the current quote now (when there is one) and with every new one; returns the unsubscribe. The last one to leave stops the reads. */
export function subscribeJpy(fn: (q: JpyQuote) => void): () => void {
  subs.add(fn);
  if (quote) fn(quote);
  if (!timer) {
    readIfDue();
    timer = setInterval(readIfDue, JPY_REFRESH_MS);
    offResume = onPageResume(readIfDue);
  }
  return () => {
    subs.delete(fn);
    if (subs.size === 0) {
      if (timer) clearInterval(timer);
      timer = null;
      offResume?.();
      offResume = null;
    }
  };
}
