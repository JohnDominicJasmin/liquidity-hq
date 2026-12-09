/* THE PAYER MUST BE THE ACCOUNT HOLDER, used by the Whop unlock (lib/whopGrant.ts). */

/** Does the payer own the account the checkout named?
 *
 *  A SIGNATURE PROVES THE PAYMENT PROVIDER SENT THE NOTICE, NEVER THAT THE PAYER OWNS THE ACCOUNT IT NAMES. This comparison is
 *  what stops one genuine purchase from landing Pro on somebody else's account.
 *
 *  Empty on either side is a refusal, not a pass. An account with no email and
 *  a payer with no email are not "the same"; that is the shape where a missing
 *  lookup silently authorises everything. */
export function payerOwnsAccount(payerEmail: string | null | undefined, accountEmail: string | null | undefined): boolean {
  const payer = String(payerEmail ?? '').trim().toLowerCase();
  const account = String(accountEmail ?? '').trim().toLowerCase();
  if (!payer || !account) return false;
  return payer === account;
}
