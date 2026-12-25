'use client';
/* THE PRICE A NEW PURCHASE GETS, FOR THE PAGE (#1630). Reads GET /api/pricing (the same decision the checkout opens, lib/checkoutPlan.ts).
 *
 * - No amount is shown until the server has answered (PM U2): the page keeps the space, so nothing jumps from one price to another. The
 *   standard price shows only when the server says so.
 * - The read has a deadline and one retry; after that the status is 'failed' and the page says the prices could not load, with a way to try
 *   again (U1). A dead button with no reason is never left on screen.
 * - When the checkout answers another price than the page shows, the page asks for the whole quote again (U6): a change of tier changes both
 *   periods and the first-50 line, so the rows, the button and that line always agree. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PRICES, type BillingPeriod, type PriceTier } from './pricing.ts';

export interface PeriodQuote { tier: PriceTier; usd: number }

export interface PageQuote {
  status: 'loading' | 'ready' | 'failed';
  /** The price of each period; null until ready, and null for a period no plan can be opened for. */
  monthly: PeriodQuote | null;
  annual: PeriodQuote | null;
  /** Founding places still free; null when not known. */
  seatsLeft: number | null;
}

const LOADING: PageQuote = { status: 'loading', monthly: null, annual: null, seatsLeft: null };
const DEADLINE_MS = 8_000;

function readPeriod(v: unknown, period: BillingPeriod): PeriodQuote | null {
  const o = v as { tier?: unknown; usd?: unknown } | null;
  if (!o || (o.tier !== 'founding' && o.tier !== 'standard')) return null;
  // Only a price this build knows for that tier is shown: an answer that disagrees with lib/pricing.ts is ignored.
  return o.usd === PRICES[o.tier][period] ? { tier: o.tier, usd: o.usd } : null;
}

async function fetchQuote(): Promise<PageQuote | null> {
  const r = await fetch('/api/pricing', { cache: 'no-store', signal: AbortSignal.timeout(DEADLINE_MS) });
  if (!r.ok) return null;
  const j = (await r.json().catch(() => null)) as { monthly?: unknown; annual?: unknown; seatsLeft?: unknown } | null;
  if (!j || typeof j !== 'object') return null;
  return {
    status: 'ready',
    monthly: readPeriod(j.monthly, 'monthly'),
    annual: readPeriod(j.annual, 'annual'),
    seatsLeft: typeof j.seatsLeft === 'number' ? j.seatsLeft : null,
  };
}

/** The page's quote, and `reload` to ask the server again (after a failure, or after the checkout answered another price). */
export function usePriceQuote(): PageQuote & { reload: () => void } {
  const [quote, setQuote] = useState<PageQuote>(LOADING);
  const [nonce, setNonce] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    let alive = true;
    // A reload keeps the prices on screen until the new answer is in (no blank flash); only the first read starts empty.
    if (!first.current) setQuote(q => (q.status === 'failed' ? LOADING : q));
    first.current = false;
    (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const q = await fetchQuote();
          if (q) { if (alive) setQuote(q); return; }
        } catch { /* timed out or offline: one retry */ }
      }
      if (alive) setQuote(q => (q.status === 'ready' ? q : { ...LOADING, status: 'failed' }));
    })();
    return () => { alive = false; };
  }, [nonce]);
  const reload = useCallback(() => setNonce(n => n + 1), []);
  return { ...quote, reload };
}
