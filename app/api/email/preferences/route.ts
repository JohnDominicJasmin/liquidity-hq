import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { emailFingerprint, isOptedOut, setOptedOut } from '@/lib/emailOptOut';
import { apiError } from '@/lib/apiError';

export const dynamic = 'force-dynamic';

/* The signed-in account's own choice about product emails (Settings). Only the address on the verified token is ever used; the answer is
 * { available, productEmails }. `available` is false where the opt-out key cannot be read (migration not applied), and Settings then shows nothing. */

export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.email || !(await emailFingerprint(user.email))) return NextResponse.json({ available: false, productEmails: true });
    const out = await isOptedOut(user.email);
    if (out === null) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    return NextResponse.json({ available: true, productEmails: !out });
  } catch (e) {
    return apiError('email/preferences', e);
  }
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`email-prefs:${user.id}`, 20, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    const capped = await readJsonCapped(req, 1_024);
    const want = (capped.value as { productEmails?: unknown } | null)?.productEmails;
    if (capped.tooLarge || typeof want !== 'boolean') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
    const fp = user.email ? await emailFingerprint(user.email) : null;
    if (!fp) return NextResponse.json({ error: 'not_available' }, { status: 409 });
    if (!(await setOptedOut(fp, !want))) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    return NextResponse.json({ available: true, productEmails: want });
  } catch (e) {
    return apiError('email/preferences', e);
  }
}
