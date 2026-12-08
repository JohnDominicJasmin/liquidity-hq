import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { T } from '@/lib/tables';
import { anonServerClient } from '@/lib/supabase-user';
import { readJsonCapped } from '@/lib/requestBody';

export const dynamic = 'force-dynamic';

function isBannedError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'user_banned' || /banned/i.test(error.message ?? '');
}

const userIdByEmailFn = process.env.NEXT_PUBLIC_APP_ENV === 'dev'
  ? 'lhq_dev_user_id_by_email'
  : 'lhq_user_id_by_email';

// POST /api/auth/ban-reason { email, password, captchaToken? }
// Re-verifies the password server-side before ever looking at ban_reason -
// this is the ownership proof. A bare client-supplied email with no proof
// would let anyone probe whether an arbitrary address is banned and why;
// only calls that fail signInWithPassword with a genuine ban error (i.e.
// the password was right) get a reason back. Anything else - wrong
// password, no such account, not actually banned - returns null, same
// shape either way, so the response itself never distinguishes them.
export async function POST(req: NextRequest) {
  // This route runs a REAL signInWithPassword per call - unlike the public
  // data routes (20/min per IP is fine for a price lookup), a caller here is
  // trying a live credential, so the same limit would make this a
  // credential-stuffing endpoint. Tighter than those, in line with the other
  // auth-adjacent routes (telegram/test, telegram/link-code) at 5/min.
  if (!rateLimit(`ban-reason:${getClientIp(req)}`, 5, 60_000)) {
    return NextResponse.json({ reason: null }, { status: 429 });
  }

  const body = ((await readJsonCapped(req, 16_384)).value ?? {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) return NextResponse.json({ reason: null });
  // And per address, whichever network the tries come from.
  if (!rateLimit(`ban-reason-email:${email.toLowerCase()}`, 5, 15 * 60_000)) {
    return NextResponse.json({ reason: null }, { status: 429 });
  }
  // The Turnstile token goes to the sign-in, where the auth service checks it when its CAPTCHA protection is on.
  const captchaToken = typeof body.captchaToken === 'string' && body.captchaToken ? body.captchaToken : undefined;

  const sb = anonServerClient();
  const { error } = await sb.auth.signInWithPassword({ email, password, ...(captchaToken ? { options: { captchaToken } } : {}) });
  if (!isBannedError(error)) return NextResponse.json({ reason: null });

  try {
    const admin = getSupabaseAdmin();
    const { data: userId, error: idErr } = await admin.rpc(userIdByEmailFn, { p_email: email });
    if (idErr || !userId) return NextResponse.json({ reason: null });

    const { data: sub } = await admin
      .from(T.user_subscriptions)
      .select('ban_reason')
      .eq('user_id', userId)
      .maybeSingle();

    return NextResponse.json({ reason: sub?.ban_reason ?? null });
  } catch (e) {
    return apiError('auth/ban-reason', e);
  }
}
