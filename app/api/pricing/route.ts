import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { foundingSeatsTaken, quoteFrom } from '@/lib/foundingSeats';
import { PRICES } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

/* The price a new purchase gets right now (#1630): the tier from the server's count of founding places, the two prices of that tier, and the
 * places left. Public and read-only: it returns no account and no id. A count that cannot be read answers the standard price, never a guess.
 * Cached briefly at the edge so a busy page does not count on every view. */
export async function GET() {
  let taken: number | null = null;
  try { taken = await foundingSeatsTaken(getSupabaseAdmin({ deadline: true })); } catch { taken = null; }
  const quote = quoteFrom(taken);
  return NextResponse.json(
    { tier: quote.tier, prices: PRICES[quote.tier], seatsLeft: quote.seatsLeft },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' } },
  );
}
