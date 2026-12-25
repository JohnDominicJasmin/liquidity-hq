import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { foundingSeatsTaken, quoteFrom } from '@/lib/foundingSeats';
import { checkoutChoiceFor, parseBillingPeriod } from '@/lib/checkoutPlan';

export const dynamic = 'force-dynamic';

/* The checkout a purchase opens now (#1630): the server counts the founding places at the moment of the request and answers the plan, its tier
 * and its price. Never cached, so the 51st buyer is not sent a founding plan from a stale answer. 503 when no plan can be opened. */
export async function GET(req: NextRequest) {
  const period = parseBillingPeriod(req.nextUrl.searchParams.get('period'));
  if (!period) return NextResponse.json({ error: 'period must be monthly or annual' }, { status: 400 });
  let taken: number | null = null;
  try { taken = await foundingSeatsTaken(getSupabaseAdmin({ deadline: true })); } catch { taken = null; }
  const choice = checkoutChoiceFor(period, quoteFrom(taken));
  if (!choice) return NextResponse.json({ error: 'checkout unavailable', code: 'UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json(
    { plan: choice.plan, tier: choice.tier, period: choice.period, usd: choice.usd, whopPlanId: choice.whopPlanId, environment: choice.environment },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
