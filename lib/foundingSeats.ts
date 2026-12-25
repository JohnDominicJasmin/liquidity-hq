/* THE 50 FOUNDING PLACES, COUNTED ON THE SERVER (#1630, PM decision 2026-12-25).
 *
 * - "First 50" is the first 50 people who EVER paid a founding plan. founding_since is set once when such a payment is applied and never cleared
 *   (migration 20261226a), so a place does not open again when somebody leaves.
 * - Test and owner accounts are never counted: their ids come from PRICING_EXCLUDED_ACCOUNT_IDS (comma-separated, set on the service, never in
 *   the repository).
 * - A count that cannot be read is null. The page then shows the standard price (lib/pricing.ts tierFor) and the server refuses a founding
 *   checkout, so nobody sees one price and is charged another. */
import type { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { FOUNDING_SEATS, tierFor, foundingSeatsLeft, type PriceTier } from './pricing.ts';

type Admin = ReturnType<typeof getSupabaseAdmin>;

/** The account ids never counted (test and owner accounts), from the environment. */
export function excludedAccountIds(env: Record<string, string | undefined> = process.env): string[] {
  // Only well-formed account ids (UUIDs) are used: the list goes into a database filter, so nothing else may pass.
  return (env.PRICING_EXCLUDED_ACCOUNT_IDS ?? '').split(',').map(s => s.trim()).filter(s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s));
}

/** How many founding places are taken, or null when the count cannot be read. */
export async function foundingSeatsTaken(sb: Admin, env: Record<string, string | undefined> = process.env): Promise<number | null> {
  const excluded = excludedAccountIds(env);
  const base = sb.from(T.user_subscriptions).select('user_id', { count: 'exact', head: true }).not('founding_since', 'is', null);
  // One query either way; the second form leaves out the test and owner accounts.
  const { count, error } = (await (excluded.length ? base.not('user_id', 'in', `(${excluded.join(',')})`) : base)) as { count: number | null; error: unknown };
  if (error || typeof count !== 'number') return null;
  return count;
}

export interface PriceQuote {
  tier: PriceTier;
  /** Founding places still free; null when the count is unknown. */
  seatsLeft: number | null;
  /** The account may buy at the founding price now. False whenever the count is unknown. */
  foundingOpen: boolean;
}

/** What a new purchase costs right now, from the server's own count. */
export function quoteFrom(taken: number | null): PriceQuote {
  const tier = tierFor(taken);
  return { tier, seatsLeft: foundingSeatsLeft(taken), foundingOpen: taken !== null && taken < FOUNDING_SEATS };
}
