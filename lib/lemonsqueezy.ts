/* THE PAYER MUST BE THE ACCOUNT HOLDER, used by the Whop unlock (lib/whopGrant.ts). The file keeps its old name: the Lemon Squeezy
   webhook it was written for was removed with the other switched-off payment routes. */

/** Does the payer own the account the checkout named?
 *
 *  THE SIGNATURE PROVES LEMONSQUEEZY SENT THIS. IT NEVER PROVES THE PAYER OWNS
 *  THE ACCOUNT THEY NAMED. `custom_data.user_id` is written into a CLIENT-SIDE
 *  checkout URL by lib/checkout.ts, so the payer chooses it: edit the id in
 *  your own browser, make one genuine purchase, and Pro lands on any account
 *  you like. This comparison is the only thing between that and a working
 *  attack.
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
