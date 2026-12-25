import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { foundingSeatsTaken, quoteFrom } from '@/lib/foundingSeats';
import { checkoutChoiceFor } from '@/lib/checkoutPlan';
import { rateLimit, getClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

/* The price a new purchase gets right now (#1630), per period: the SAME decision the checkout opens (lib/checkoutPlan.ts checkoutChoiceFor; N1
 * of PM's review), so a founding price is shown only when the founding plan would really open. Public and read-only: no account, no plan id.
 * null for a period no plan can be opened for. A count that cannot be read answers the standard price. Never cached (U9); the page checks
 * the price again when the checkout opens. Limited per address (N5). */
export async function GET(req: NextRequest) {
  if (!rateLimit(`pricing:${getClientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  let taken: number | null = null;
  try { taken = await foundingSeatsTaken(getSupabaseAdmin({ deadline: true })); } catch { taken = null; }
  const quote = quoteFrom(taken);
  const at = (period: 'monthly' | 'annual') => {
    const c = checkoutChoiceFor(period, quote);
    return c ? { tier: c.tier, usd: c.usd } : null;
  };
  return NextResponse.json(
    { monthly: at('monthly'), annual: at('annual'), seatsLeft: quote.seatsLeft },
    // U9: never cached anywhere, so a re-read after a price change always gets the new price.
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
