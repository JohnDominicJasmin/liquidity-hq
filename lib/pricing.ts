/* THE ONE PLACE THAT HOLDS THE PRICES (#1630, owner decision 2026-12-25). Every page, label, e-mail, search-engine snippet and /ops figure
 * reads its number from here, so no two places can say different prices.
 *
 * The new prices: the first FOUNDING_SEATS paying members (monthly and yearly together, test and owner accounts not counted) pay the founding
 * price and keep it while they stay; everyone after them pays the standard price. No two-week plan and no lifetime pass.
 *
 * The LEGACY plans are the ones sold before this change ($49 a month, $490 a year, $20 every two weeks). They are no longer offered, but a
 * member who already pays on one keeps it, so Settings, the webhook and the /ops revenue figures still need their prices.
 *
 * The Whop plan ids are not here: they live in the environment (never in the repository). This file only says what each plan costs. */

/** How many paying members get the founding price. */
export const FOUNDING_SEATS = 50;

/** The tier a new purchase is priced at: founding until FOUNDING_SEATS members pay, standard after. */
export type PriceTier = 'founding' | 'standard';

/** The two billing periods on sale. */
export type BillingPeriod = 'monthly' | 'annual';

/** Price in whole US dollars, per billing period, for each tier on sale. */
export const PRICES: Readonly<Record<PriceTier, Readonly<Record<BillingPeriod, number>>>> = {
  founding: { monthly: 19, annual: 190 },
  standard: { monthly: 29, annual: 290 },
};

/** Plans sold before #1630. Not on sale; kept for the members who still pay on them. */
export const LEGACY_PRICES = { monthly: 49, annual: 490, fortnightly: 20 } as const;

/** Every plan a subscription row can record (lhq_user_subscriptions.plan). The first three are the legacy names, unchanged, so existing
 *  rows keep their meaning; the four new ones say tier and period. */
export type PlanId = 'monthly' | 'annual' | 'fortnightly' | 'founding_monthly' | 'founding_annual' | 'standard_monthly' | 'standard_annual';

export const PLAN_IDS: readonly PlanId[] = ['monthly', 'annual', 'fortnightly', 'founding_monthly', 'founding_annual', 'standard_monthly', 'standard_annual'];

/** The plan a purchase of `period` at `tier` is recorded as. */
export function planIdFor(tier: PriceTier, period: BillingPeriod): PlanId {
  return `${tier}_${period}` as PlanId;
}

/** What a plan costs per billing period, and the period. */
export function planPrice(plan: PlanId): { usd: number; period: BillingPeriod | 'fortnightly' } {
  switch (plan) {
    case 'monthly':          return { usd: LEGACY_PRICES.monthly, period: 'monthly' };
    case 'annual':           return { usd: LEGACY_PRICES.annual, period: 'annual' };
    case 'fortnightly':      return { usd: LEGACY_PRICES.fortnightly, period: 'fortnightly' };
    case 'founding_monthly': return { usd: PRICES.founding.monthly, period: 'monthly' };
    case 'founding_annual':  return { usd: PRICES.founding.annual, period: 'annual' };
    case 'standard_monthly': return { usd: PRICES.standard.monthly, period: 'monthly' };
    case 'standard_annual':  return { usd: PRICES.standard.annual, period: 'annual' };
  }
}

/** What a plan brings in per month, for the /ops margin figures. Two weeks: 26 payments a year. */
export function planUsdPerMonth(plan: PlanId): number {
  const { usd, period } = planPrice(plan);
  return period === 'monthly' ? usd : period === 'annual' ? usd / 12 : (usd * 26) / 12;
}

/** The tier a new purchase gets, from the real count of paying members (read on the server). An unknown count is never "founding":
 *  a founding place is only promised when it is known to be free. */
export function tierFor(payingMembers: number | null | undefined): PriceTier {
  return typeof payingMembers === 'number' && Number.isFinite(payingMembers) && payingMembers >= 0 && payingMembers < FOUNDING_SEATS ? 'founding' : 'standard';
}

/** Founding places still free, or null when the count is unknown. */
export function foundingSeatsLeft(payingMembers: number | null | undefined): number | null {
  if (typeof payingMembers !== 'number' || !Number.isFinite(payingMembers) || payingMembers < 0) return null;
  return Math.max(0, FOUNDING_SEATS - Math.floor(payingMembers));
}

/** "$19". Whole dollars only: every price here is a whole number. */
export function usd(n: number): string {
  return `$${n}`;
}

/** True for every yearly plan: the legacy one and the two new ones. A plan name nobody knows is neither. */
export function isYearlyPlan(plan: string | null | undefined): boolean {
  return plan === 'annual' || plan === 'founding_annual' || plan === 'standard_annual';
}
/** True for every monthly plan: the legacy one and the two new ones. */
export function isMonthlyPlan(plan: string | null | undefined): boolean {
  return plan === 'monthly' || plan === 'founding_monthly' || plan === 'standard_monthly';
}
