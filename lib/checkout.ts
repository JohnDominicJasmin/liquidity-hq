/* The checkout links: Whop only.
 *
 * ONE definition per question, so /upgrade, the upsell modal, the trial-ending email and /api/version cannot disagree (#282).
 * Each value is read as a literal `process.env.NEXT_PUBLIC_*` at module scope (#243): Next inlines only that form into the client
 * bundle. The optional `env` argument is for server callers; omitting it uses the build-time value. */

/** Can Pro be bought on this host? ONE answer for /upgrade, the trial-ending email and /api/version: the monthly Whop link is set.
 *  The other plans only render alongside the monthly one. A display switch only; it grants nothing. */
export function isProBuyable(env?: Record<string, string | undefined>): boolean {
  return isWhopCheckoutConfigured(env);
}

/* ── Pay with Whop (#1567, Phase 2) ───────────────────────────────────────────
 *
 * ONE button on /upgrade, to the plan's Whop checkout URL (owner decision 2026-10-17: Whop only). '#' and empty mean unset, only an https URL counts as set, no plan ever
 * falls back to another plan's link, and the other two plans only render alongside the monthly one.
 *
 * THE ACCOUNT EMAIL IS APPENDED, and only that (#1606). Whop's checkout links accept `email` (fills the field) and `email.disabled=1` (locks it);
 * source: https://docs.whop.com/manage-your-business/payment-processing/checkout-branding, and PM checked both on our real monthly link on
 * 2026-10-20 (field showed the address, input was disabled, nothing was bought). The unlock matches the payment to an account BY that email
 * (app/api/whop/webhook), so a typo or a second address at checkout used to mean a paid customer with no Pro. `email.hidden` is NOT used:
 * the buyer should see which email is used. Signed out: nothing is appended. NOT VERIFIED: what Whop does when the buyer is already signed in
 * to Whop under a different email, and the percent-encoded form (`%40`) that URLSearchParams produces (PM's check used a raw `@`).
 */
const INLINED_WHOP_MONTHLY = process.env.NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY;
const INLINED_WHOP_ANNUAL = process.env.NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL;
const INLINED_WHOP_FORTNIGHTLY = process.env.NEXT_PUBLIC_WHOP_CHECKOUT_FORTNIGHTLY;

function whopUrl(raw: string | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s || s === '#') return null;
  try { return new URL(s).protocol === 'https:' ? s : null; } catch { return null; }
}

export function whopCheckoutBase(plan: CheckoutPlan, env?: Record<string, string | undefined>): string | null {
  if (plan === 'annual') return whopUrl(env ? env.NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL : INLINED_WHOP_ANNUAL);
  if (plan === 'fortnightly') return whopUrl(env ? env.NEXT_PUBLIC_WHOP_CHECKOUT_FORTNIGHTLY : INLINED_WHOP_FORTNIGHTLY);
  return whopUrl(env ? env.NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY : INLINED_WHOP_MONTHLY);
}

export function isWhopCheckoutConfigured(env?: Record<string, string | undefined>): boolean {
  return whopCheckoutBase('monthly', env) !== null;
}
export function isWhopCheckoutConfiguredAnnual(env?: Record<string, string | undefined>): boolean {
  return whopCheckoutBase('annual', env) !== null;
}
export function isWhopCheckoutConfiguredFortnightly(env?: Record<string, string | undefined>): boolean {
  return whopCheckoutBase('fortnightly', env) !== null;
}

/** The Whop link for a plan, or null when that plan's link is not set. Given the signed-in account's email, the link also carries `email` and
 *  `email.disabled=1` so the checkout field is filled and locked (#1606); parameters already on the link are kept. No email (signed out, or
 *  something that is not an address) = the link exactly as configured. */
export function getWhopCheckoutUrl(plan: CheckoutPlan, email?: string | null): string | null {
  const base = whopCheckoutBase(plan);
  if (!base) return null;
  const e = (email ?? '').trim();
  if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return base;
  const u = new URL(base);
  u.searchParams.set('email', e);
  u.searchParams.set('email.disabled', '1');
  return u.toString();
}

/** What the embedded Whop checkout (Whop Elements, #1606) needs for a plan: its `plan_` id and whether it is the Whop SANDBOX. Both are read from the
 *  Whop link already configured for that plan (https://whop.com/checkout/plan_XXX, or https://sandbox.whop.com/checkout/plan_XXX on qa), so there is no
 *  second setting to keep in step with it. null when the plan has no link or the link carries no plan id: the page then shows the hosted link. */
export function getWhopEmbed(plan: CheckoutPlan, env?: Record<string, string | undefined>): { planId: string; environment: 'production' | 'sandbox' } | null {
  const base = whopCheckoutBase(plan, env);
  if (!base) return null;
  const u = new URL(base);
  const planId = u.pathname.match(/\/(plan_[A-Za-z0-9]+)(?:\/|$)/)?.[1];
  if (!planId) return null;
  return { planId, environment: u.hostname === 'sandbox.whop.com' ? 'sandbox' : 'production' };
}

export type CheckoutPlan = 'monthly' | 'annual' | 'fortnightly';

/** A plan named in an address (?plan=): one of the three plans or null. Nothing else is ever carried into a link or a checkout. */
export function parseCheckoutPlan(raw: string | null | undefined): CheckoutPlan | null {
  return raw === 'monthly' || raw === 'annual' || raw === 'fortnightly' ? raw : null;
}

/** Where a Whop customer cancels or manages their own subscription (#1630 Step 1).
 *
 *  Whop's documented self-serve path: sign in at whop.com, Profile -> Orders, pick the subscription, "Cancel membership"
 *  (https://docs.whop.com/memberships-and-access/cancellations-and-refunds/cancel-a-subscription.md). Whop's own wording for what
 *  happens next is "After you cancel, you'll still have access until the period you already paid for ends", which is exactly what
 *  the Terms promise - so linking out keeps the promise without a Whop API key, which the product does not have.
 *
 *  A constant rather than a label row: it is a URL, not copy, and a mistyped one is a dead end for somebody trying to stop paying.
 *  NOT the sandbox equivalent on qa - a test purchase there is managed from the same real account page. */
export const WHOP_MANAGE_URL = 'https://whop.com/@me/settings/orders/';

/* #1630: THE PLAN A CHECKOUT OPENS, ASKED OF THE SERVER (app/api/checkout/plan). The page never reads a plan link: the server decides the plan
   and its price from the founding count and the account (a running founding member keeps the founding plan). */
export interface ServerCheckoutChoice { plan: string; tier: 'founding' | 'standard'; period: 'monthly' | 'annual'; usd: number; whopPlanId: string; environment: 'production' | 'sandbox' }
export type ServerCheckoutAnswer = { kind: 'ok'; choice: ServerCheckoutChoice } | { kind: 'sign-in' } | { kind: 'unavailable' };

export async function askCheckoutPlan(period: 'monthly' | 'annual', token: string | null): Promise<ServerCheckoutAnswer> {
  try {
    const r = await fetch(`/api/checkout/plan?period=${period}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (r.status === 401) return { kind: 'sign-in' };
    const j = r.ok ? ((await r.json().catch(() => null)) as ServerCheckoutChoice | null) : null;
    if (j && j.period === period && typeof j.usd === 'number' && /^plan_[A-Za-z0-9]+$/.test(j.whopPlanId ?? '') && (j.environment === 'production' || j.environment === 'sandbox')) return { kind: 'ok', choice: j };
    return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** The hosted Whop checkout for a plan, the fallback when the embedded one cannot load. The signed-in email goes along, filled and locked. */
export function hostedCheckoutUrlFor(c: { whopPlanId: string; environment: 'production' | 'sandbox' }, email: string | null): string {
  const u = new URL(`https://${c.environment === 'sandbox' ? 'sandbox.whop.com' : 'whop.com'}/checkout/${c.whopPlanId}`);
  const e = (email ?? '').trim();
  if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { u.searchParams.set('email', e); u.searchParams.set('email.disabled', '1'); }
  return u.toString();
}
