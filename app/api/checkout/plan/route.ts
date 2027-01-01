import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { foundingSeatsTaken, isRunningFoundingMember, quoteFrom } from '@/lib/foundingSeats';
import { checkoutChoiceFor, parseBillingPeriod } from '@/lib/checkoutPlan';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { bearerToken } from '@/lib/bearerToken';
import { getUserCompat } from '@/lib/authUser';

export const dynamic = 'force-dynamic';

/* The checkout a purchase opens now (#1630): the server counts the founding places at the moment of the request and answers the plan, its tier
 * and its price (lib/checkoutPlan.ts checkoutChoiceFor, the same decision /api/pricing shows). A signed-in founding member whose subscription is
 * running keeps the founding plan (N2). Never cached, so the 51st buyer is not sent a founding plan from a stale answer. The page opens the
 * checkout only when this price equals the one on its button (N1). Limited per address like the other public routes (N5). */
export async function GET(req: NextRequest) {
  if (!rateLimit(`checkout-plan:${getClientIp(req)}`, 3000, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
  const period = parseBillingPeriod(req.nextUrl.searchParams.get('period'));
  if (!period) return NextResponse.json({ error: 'period must be monthly or annual' }, { status: 400 });
  const sb = getSupabaseAdmin({ deadline: true });
  let taken: number | null = null;
  try { taken = await foundingSeatsTaken(sb); } catch { taken = null; }
  let foundingRunning: boolean | null = false;
  const token = bearerToken(req.headers);
  if (token) {
    try {
      const { data: { user } } = await getUserCompat(token);
      // A token sent but not matched to a user (expired, signed out elsewhere) is unknown, never "signed out": nothing opens (401, the page renews the sign-in).
      if (!user) return NextResponse.json({ error: 'sign in again', code: 'SIGN_IN_AGAIN' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
      foundingRunning = await isRunningFoundingMember(sb, user.id);
    } catch { foundingRunning = null; }
  }
  // A signed-in person whose plan cannot be read: unknown, so nothing opens (a founding member must not be offered the standard price).
  if (foundingRunning === null) return NextResponse.json({ error: 'try again', code: 'PLAN_UNKNOWN' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const choice = checkoutChoiceFor(period, quoteFrom(taken), process.env, { foundingRunning });
  if (!choice) return NextResponse.json({ error: 'checkout unavailable', code: 'UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json(
    { plan: choice.plan, tier: choice.tier, period: choice.period, usd: choice.usd, whopPlanId: choice.whopPlanId, environment: choice.environment },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
