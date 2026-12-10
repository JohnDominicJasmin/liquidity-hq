/* SERVER ONLY. A Whop checkout made by OUR server for one signed-in account (#1630 item 37).
 *
 * WHY. Until now the checkout was opened from the plan id with the account's email filled and locked, and the payment was matched to an account by the payer's
 * email. A buyer already signed in to Whop under another address, or one who typed another, paid and got no Pro. Here the server creates a checkout
 * configuration for the plan and writes the account's id into its metadata (Whop: "custom key-value metadata copied to payments and memberships"); the payment
 * then arrives with that id (readWhopPayment -> accountRef) and the grant goes to the named account. The email match stays as the fallback for every checkout this
 * does not make (a plain link, an older page, Whop refusing the call).
 *
 *   POST {api}/checkout_configurations   { account_id: <WHOP_COMPANY_ID, biz_...>, variant_id: <plan_...>, metadata: { lhq_account_id }, redirect_url }
 *   scope checkout_configuration:create; the answer carries `id` (ch_...), which the embedded checkout takes as `checkoutConfiguration`.
 * (https://docs.whop.com/api-reference/checkout-configurations/create-a-checkout-configuration.md, checked 2026-12-10 against the published OpenAPI file.)
 *
 * It needs the same WHOP_API_KEY as the in-app cancel, plus WHOP_COMPANY_ID. With either missing, on any refusal, or on an answer that does not name the account, it
 * returns null and the page opens the plain plan checkout. It never throws. The sandbox host follows the configured checkout link, as for the cancel. */
import { getWhopEmbed, type CheckoutPlan } from './checkout.ts';
import { API_VERSION_DATE, whopApiBase, whopApiKey } from './whopCancel.ts';
import { WHOP_ACCOUNT_METADATA_KEY } from './whopEntitlement.ts';

const TIMEOUT_MS = 12_000;
type Env = Record<string, string | undefined>;

/** The plan ids this host sells, from its own checkout links. A plan id that is not one of them is never sent to Whop. */
export function sellablePlanIds(env: Env = process.env): string[] {
  const plans: CheckoutPlan[] = ['monthly', 'annual', 'fortnightly'];
  return plans.map((p) => getWhopEmbed(p, env)?.planId).filter((x): x is string => typeof x === 'string');
}

export async function createWhopCheckoutConfiguration(
  i: { planId: string; accountId: string; redirectUrl: string },
  env: Env = process.env,
): Promise<{ configurationId: string } | null> {
  const key = whopApiKey(env);
  const company = (env.WHOP_COMPANY_ID ?? '').trim();
  if (!key || !/^biz_[A-Za-z0-9]+$/.test(company)) return null;
  if (!sellablePlanIds(env).includes(i.planId)) return null;
  try {
    const res = await fetch(`${whopApiBase(env)}/checkout_configurations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Api-Version-Date': API_VERSION_DATE },
      body: JSON.stringify({
        account_id: company,
        variant_id: i.planId,
        metadata: { [WHOP_ACCOUNT_METADATA_KEY]: i.accountId },
        redirect_url: i.redirectUrl,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[whop/checkout] Whop refused the checkout configuration: status ${res.status}`);
      return null;
    }
    const body = (await res.json().catch(() => null)) as { id?: unknown; metadata?: Record<string, unknown> | null } | null;
    const id = typeof body?.id === 'string' ? body.id : '';
    if (!/^ch_[A-Za-z0-9]+$/.test(id)) return null;
    // An answer that does not carry the account id back is not used: a checkout that would pay without naming the account is the old one.
    if (body?.metadata?.[WHOP_ACCOUNT_METADATA_KEY] !== i.accountId) {
      console.warn('[whop/checkout] Whop answered without the account id in the metadata; the plain checkout is used');
      return null;
    }
    return { configurationId: id };
  } catch {
    return null;
  }
}
