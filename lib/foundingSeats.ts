/* THE 50 FOUNDING PLACES, COUNTED ON THE SERVER (#1630, PM decision 2026-12-25).
 *
 * - "First 50" is the first 50 people who EVER paid a founding plan. Each place is one row of an append-only table with no link to the account
 *   (migration 20261225l, founding_places), so neither leaving nor deleting the account gives a place back.
 * - Test and owner accounts are never counted: their places are written with excluded = true, from PRICING_EXCLUDED_ACCOUNT_IDS (comma-separated,
 *   set on the service, never in the repository).
 * - A count that cannot be read is null. The page then shows the standard price (lib/pricing.ts tierFor) and the server refuses a founding
 *   checkout, so nobody sees one price and is charged another. */
import { createHash } from 'node:crypto';
import type { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { FOUNDING_SEATS, tierFor, foundingSeatsLeft, type PriceTier } from './pricing.ts';

type Admin = ReturnType<typeof getSupabaseAdmin>;

/** The account ids never counted (test and owner accounts), from the environment. */
export function excludedAccountIds(env: Record<string, string | undefined> = process.env): string[] {
  // Only well-formed account ids (UUIDs) count as excluded.
  return (env.PRICING_EXCLUDED_ACCOUNT_IDS ?? '').split(',').map(s => s.trim()).filter(s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s));
}

/** How many founding places are taken, or null when the count cannot be read. */
export async function foundingSeatsTaken(sb: Admin): Promise<number | null> {
  const { count, error } = (await sb.from(T.founding_places).select('place_key', { count: 'exact', head: true }).eq('excluded', false)) as { count: number | null; error: unknown };
  if (error || typeof count !== 'number') return null;
  return count;
}

/** Takes the founding place of one PERSON (the payment grant calls it when a founding payment is applied; N3 of PM's review). The key is a
 *  one-way hash of the account id: the row holds no account id and has no link to the account, so deleting the account does not free it, and
 *  the same person can never hold two places - a switch to yearly, a renewal and a webhook that arrives twice all find the same row and
 *  change nothing. Test and owner accounts are marked excluded when the place is written, since the count cannot tell them apart later. */
export async function takeFoundingPlace(sb: Admin, accountId: string, env: Record<string, string | undefined> = process.env): Promise<'new' | 'held' | 'error'> {
  const placeKey = createHash('sha256').update(`founding-place:${accountId}`).digest('hex');
  const { error } = await sb.from(T.founding_places).insert({ place_key: placeKey, excluded: excludedAccountIds(env).includes(accountId) });
  if (!error) return 'new';
  // The same person's row already there (a renewal, a switch, a repeated delivery): their one place, nothing added.
  return (error as { code?: string }).code === '23505' ? 'held' : 'error';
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

/** True while the account is a founding member whose subscription is running (N2); null when the plan cannot be read: Pro, on a founding plan, paid time not over. Such a member
 *  switching between monthly and yearly keeps the founding price whatever the count says, and uses no second place. */
export async function isRunningFoundingMember(sb: Admin, accountId: string, now: number = Date.now()): Promise<boolean | null> {
  const { data, error } = await sb.from(T.user_subscriptions).select('role, plan, current_period_end').eq('user_id', accountId).maybeSingle();
  // An unreadable plan is UNKNOWN, never "not founding": the checkout then opens nothing rather than offer a founding member the standard price.
  if (error) return null;
  if (!data) return false;
  const row = data as { role?: string | null; plan?: string | null; current_period_end?: string | null };
  const end = row.current_period_end ? Date.parse(row.current_period_end) : NaN;
  return row.role === 'pro' && typeof row.plan === 'string' && row.plan.startsWith('founding_') && Number.isFinite(end) && end > now;
}
