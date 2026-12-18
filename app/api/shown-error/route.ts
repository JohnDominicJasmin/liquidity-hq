import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { cleanShownError } from '@/lib/shownErrors';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { readJsonCapped } from '@/lib/requestBody';

export const dynamic = 'force-dynamic';

/* Records one error a customer SAW on screen, for the admin "Customer-facing errors, last 24 h" count (lib/shownErrors.ts).
 * Public on purpose: the person who sees the error may be signed out. So it is closed three ways: every field is checked
 * against a fixed list or pattern (nothing free-form is stored), one address may send 30 a minute (300 in all and 100 per area on top of that), and the answer is 204
 * whatever happened, so it cannot be used to probe anything. The caller's address is used for the limit and is not stored.
 * Old rows are pruned now and then by whichever request lands (about 1 in 50), so the table cannot grow without bound. */
const KEEP_DAYS = 30;
/* The whole body is six short fixed-list fields; 2 KB is far above that. */
const MAX_BODY_BYTES = 2_048;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!rateLimit(`shown-error:${ip}`, 30, 60_000)) return new NextResponse(null, { status: 204 });
  const { tooLarge, value: body } = await readJsonCapped(req, MAX_BODY_BYTES);
  if (tooLarge) return new NextResponse(null, { status: 204 });
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const e = cleanShownError(b.area, b.key, b);
  if (!e) return new NextResponse(null, { status: 204 });
  /* A global and a per-area ceiling on top of the per-address one, so a spread of addresses cannot swamp the admin count (security review 2026-12-17). Per server instance, which is enough for a count that is read by a person. */
  /* The narrow bucket is charged first and the global one only when it passes, so a flood into one area cannot use up the global budget and silence the others. */
  if (!rateLimit(`shown-error:area:${e.area}`, 100, 60_000)) return new NextResponse(null, { status: 204 });
  if (!rateLimit('shown-error:all', 300, 60_000)) return new NextResponse(null, { status: 204 });
  try {
    const admin = getSupabaseAdmin();
    await admin.from(T.shown_errors).insert({ area: e.area, error_key: e.key, coin: e.coin, tf: e.tf, source: e.source, status: e.status });
    if (Math.random() < 0.02) {
      await admin.from(T.shown_errors).delete().lt('created_at', new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
    }
  } catch { /* a missed count is not worth an error on the customer's screen */ }
  return new NextResponse(null, { status: 204 });
}
