import { NextRequest, NextResponse } from 'next/server';
import { bearerToken } from '@/lib/bearerToken';
import { getUserCompat } from '@/lib/authUser';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { bindingEnabled, bindingFor } from '@/lib/whopAccountBinding';

export const dynamic = 'force-dynamic';

/* POST /api/whop/binding (#1630 item 37, 142y). Called by /upgrade when a signed-in buyer opens the embedded checkout. Answers the signed metadata that ties the payment to THIS account
 * (lib/whopAccountBinding.ts). The id comes from the verified token, never from the request, so a caller can only ask for their own. `{ metadata: null }` means "no binding": the page opens the
 * checkout without it and the payment is matched by the payer's email, as before. Nothing is written and no one else is told. */
export async function POST(req: NextRequest) {
  /* DORMANT UNLESS WHOP_ACCOUNT_BINDING IS ON (lib/whopAccountBinding.ts): no work, no auth read, no metadata. */
  if (!bindingEnabled()) return NextResponse.json({ metadata: null });
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: { user } } = await getUserCompat(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`whop-binding:${user.id}:${getClientIp(req)}`, 20, 60_000)) return NextResponse.json({ metadata: null }, { status: 429 });
  return NextResponse.json({ metadata: bindingFor(user.id) });
}
