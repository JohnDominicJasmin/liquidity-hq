/* WHICH WHOP PLAN A NEW PURCHASE OPENS, DECIDED ON THE SERVER (#1630, PM decision 2026-12-25).
 *
 * The four new plans' links are server-only environment values (never NEXT_PUBLIC_, never in the repository, so they are not in any page's
 * source until a checkout is opened for them):
 *   WHOP_CHECKOUT_FOUNDING_MONTHLY, WHOP_CHECKOUT_FOUNDING_ANNUAL, WHOP_CHECKOUT_STANDARD_MONTHLY, WHOP_CHECKOUT_STANDARD_ANNUAL
 * The founding plan is opened only while the server's own count says a founding place is free (lib/foundingSeats.ts quote.foundingOpen). An
 * unknown count, or a missing founding link, opens the standard plan, and the answer carries the price it opens at, so the button on the page
 * and the checkout always say the same number. A missing standard link opens nothing (null): the page then says Pro cannot be bought now. */
import { PRICES, planIdFor, type BillingPeriod, type PlanId, type PriceTier } from './pricing.ts';
import type { PriceQuote } from './foundingSeats.ts';

export interface CheckoutChoice {
  plan: PlanId;
  tier: PriceTier;
  period: BillingPeriod;
  usd: number;
  /** The Whop plan id the embed opens, read from the configured link. */
  whopPlanId: string;
  environment: 'production' | 'sandbox';
}

const ENV_KEY: Record<PriceTier, Record<BillingPeriod, string>> = {
  founding: { monthly: 'WHOP_CHECKOUT_FOUNDING_MONTHLY', annual: 'WHOP_CHECKOUT_FOUNDING_ANNUAL' },
  standard: { monthly: 'WHOP_CHECKOUT_STANDARD_MONTHLY', annual: 'WHOP_CHECKOUT_STANDARD_ANNUAL' },
};

/** The Whop plan behind a configured https link, or null when it is missing or not a Whop plan link. */
function whopPlanOf(raw: string | undefined): { whopPlanId: string; environment: 'production' | 'sandbox' } | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.hostname.startsWith('sandbox.')) return null;
    const id = u.pathname.match(/\/(plan_[A-Za-z0-9]+)(?:\/|$)/)?.[1];
    return id ? { whopPlanId: id, environment: u.hostname === 'sandbox.whop.com' ? 'sandbox' : 'production' } : null;
  } catch { return null; }
}

export function parseBillingPeriod(raw: string | null | undefined): BillingPeriod | null {
  return raw === 'monthly' || raw === 'annual' ? raw : null;
}

/** The plan a purchase of `period` opens now, or null when no plan can be opened. THE ONE DECISION (N1 of PM's review): /api/pricing shows the
 *  price this returns and /api/checkout/plan opens the plan it returns, so the button and the checkout can only differ by the age of the page.
 *  A running founding member (N2) gets the founding plan whatever the count says. */
export function checkoutChoiceFor(period: BillingPeriod, quote: PriceQuote, env: Record<string, string | undefined> = process.env, member: { foundingRunning?: boolean } = {}): CheckoutChoice | null {
  const pick = (tier: PriceTier): CheckoutChoice | null => {
    const w = whopPlanOf(env[ENV_KEY[tier][period]]);
    return w ? { plan: planIdFor(tier, period), tier, period, usd: PRICES[tier][period], ...w } : null;
  };
  return (quote.foundingOpen || member.foundingRunning ? pick('founding') : null) ?? pick('standard');
}

/** Whop plan id -> the plan it sells, for the payment webhook. Only the four configured new plans; the legacy ones are read as before. */
export function planOfWhopId(whopPlanId: string | null | undefined, env: Record<string, string | undefined> = process.env): PlanId | null {
  if (!whopPlanId) return null;
  for (const tier of ['founding', 'standard'] as const) {
    for (const period of ['monthly', 'annual'] as const) {
      if (whopPlanOf(env[ENV_KEY[tier][period]])?.whopPlanId === whopPlanId) return planIdFor(tier, period);
    }
  }
  return null;
}

/** True when a new plan's checkout link names a plan id that the payment unlock (WHOP_PLAN_ID_*) maps to that same plan, for lib/configured.ts:
 *  a link and an id that do not belong together means its buyers pay and are refused as an unknown plan. Booleans only, never the ids. */
export function newPlanLinkMatches(tier: PriceTier, period: BillingPeriod, unlockPlanOf: (whopPlanId: string) => string | null, env: Record<string, string | undefined> = process.env): boolean {
  const w = whopPlanOf(env[ENV_KEY[tier][period]]);
  return !!w && unlockPlanOf(w.whopPlanId) === planIdFor(tier, period);
}
