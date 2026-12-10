import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { rateLimit } from '@/lib/rateLimit';
import { userFromToken } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { createWhopCheckoutConfiguration } from '@/lib/whopCheckoutConfig';

export const dynamic = 'force-dynamic';

/* POST /api/whop/checkout { planId, returnUrl }: the signed-in account asks for its own Whop checkout (#1630 item 37).
 *
 * The answer is `{ configurationId }` (a `ch_` id the embedded checkout opens) or `{ configurationId: null }` when this host cannot make one (no key, no company id,
 * Whop refused, or the plan is not one this host sells). `null` is not an error: the page opens the plain plan checkout and the payer's email matches the payment, as
 * before. The account id comes from the verified token and nowhere in the request, so nobody can name another account here. The token is checked
 * locally (userFromToken), as on the other routes that do not spend or write: a banned or deleted account that still holds a token can only start a checkout, and the grant
 * itself re-reads the account (lib/whopGrant.ts) before any plan is given. */
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await userFromToken(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`whop-checkout:${user.id}`, 20, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    const capped = await readJsonCapped(req, 2_048);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    const body = capped.value as { planId?: unknown; returnUrl?: unknown } | null;
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
    const planId = typeof body.planId === 'string' ? body.planId : '';
    const returnUrl = typeof body.returnUrl === 'string' ? body.returnUrl : '';
    // Whop sends the buyer back to this address: it must be a page of this site (https, or http on localhost) and nothing else.
    let ok = false;
    try {
      const u = new URL(returnUrl);
      // The browser names the page it is on in `Origin`; behind Render's proxy the request's own URL is not the public address, so that is what is compared.
      const origin = req.headers.get('origin') ?? '';
      ok = origin !== '' && u.origin === origin && (u.protocol === 'https:' || u.hostname === 'localhost');
    } catch { ok = false; }
    if (!/^plan_[A-Za-z0-9]+$/.test(planId) || !ok) return NextResponse.json({ error: 'bad_request' }, { status: 400 });

    const made = await createWhopCheckoutConfiguration({ planId, accountId: user.id, redirectUrl: returnUrl });
    return NextResponse.json({ configurationId: made?.configurationId ?? null });
  } catch (e) {
    return apiError('whop/checkout', e);
  }
}
