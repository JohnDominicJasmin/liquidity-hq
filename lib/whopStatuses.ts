/* Whop membership statuses, in one place (row 362): lib/whopCancel.ts and lib/whopEntitlement.ts both read them, and this module imports
 * nothing, so neither gains an import of the other. */

/** Statuses in which Whop can still take money for a membership. */
export const BILLING_STATUSES: readonly string[] = ['trialing', 'active', 'past_due', 'scheduled', 'unresolved'];
/** Known statuses of a membership that is over: Whop cannot bill it any more. An unknown string is neither list. */
export const ENDED_STATUSES: readonly string[] = ['canceled', 'completed', 'expired'];
