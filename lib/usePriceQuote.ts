'use client';
/* THE PRICE A NEW PURCHASE GETS, FOR THE PAGE (#1630). Reads GET /api/pricing (the same decision the checkout opens, lib/checkoutPlan.ts) once
 * per page view. Until it answers, and whenever it cannot, the STANDARD price is shown: a founding price is only shown once the server has
 * said a founding place is free, never guessed. The checkout itself checks the price again when it opens (N1). */
import { useEffect, useState } from 'react';
import { PRICES, type BillingPeriod, type PriceTier } from './pricing.ts';

export interface PageQuote {
  monthly: { tier: PriceTier; usd: number };
  annual: { tier: PriceTier; usd: number };
  /** Founding places still free; null until known. */
  seatsLeft: number | null;
  /** True once the server answered. */
  known: boolean;
  /** Whether a plan can be opened for each period: null until the server answered (#1630: the checkout links are server-only, so the page learns
   *  from the server whether Pro can be bought, instead of reading a public link). */
  buyable: { monthly: boolean; annual: boolean } | null;
}

const STANDARD: PageQuote = {
  monthly: { tier: 'standard', usd: PRICES.standard.monthly },
  annual: { tier: 'standard', usd: PRICES.standard.annual },
  seatsLeft: null,
  known: false,
  buyable: null,
};

function readPeriod(v: unknown, period: BillingPeriod): { tier: PriceTier; usd: number } | null {
  const o = v as { tier?: unknown; usd?: unknown } | null;
  if (!o || (o.tier !== 'founding' && o.tier !== 'standard')) return null;
  // Only a price this build knows for that tier is shown: an answer that disagrees with lib/pricing.ts is ignored.
  return o.usd === PRICES[o.tier][period] ? { tier: o.tier, usd: o.usd } : null;
}

/** The page's quote, and a way to replace one period's price with what the checkout answered (N1: the button then shows the new price). */
export function usePriceQuote(): PageQuote & { correct: (period: BillingPeriod, tier: PriceTier, usd: number) => void } {
  const [quote, setQuote] = useState<PageQuote>(STANDARD);
  const correct = (period: BillingPeriod, tier: PriceTier, usd: number) => setQuote(q => ({ ...q, [period]: { tier, usd } }));
  useEffect(() => {
    let alive = true;
    fetch('/api/pricing', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((j: { monthly?: unknown; annual?: unknown; seatsLeft?: unknown } | null) => {
        if (!alive || !j) return;
        const monthly = readPeriod(j.monthly, 'monthly');
        const annual = readPeriod(j.annual, 'annual');
        const buyable = { monthly: !!monthly, annual: !!annual };
        setQuote({
          monthly: monthly ?? STANDARD.monthly,
          annual: annual ?? STANDARD.annual,
          seatsLeft: typeof j.seatsLeft === 'number' ? j.seatsLeft : null,
          known: true,
          buyable,
        });
      })
      .catch(() => { /* the standard price stays */ });
    return () => { alive = false; };
  }, []);
  return { ...quote, correct };
}
