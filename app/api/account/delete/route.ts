import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { isBootstrapOwnerEmail } from '@/lib/admin-auth';
import { membershipsForAccount, recordCancelState } from '@/lib/whopGrant';
import { canCancelHere, setWhopCancelAtPeriodEnd } from '@/lib/whopCancel';

export const dynamic = 'force-dynamic';

/* POST /api/account/delete { "confirm": true }: the signed-in account deletes ITSELF (OWNER-RULES 30).
 *
 * WHO: only the account named by the verified token, never an id from the request. Admin accounts are refused (they are managed in /ops).
 *
 * A SUBSCRIPTION IS STOPPED FIRST. If the account holds a Whop subscription it is set to cancel at the end of the paid period (the same call
 * as /api/subscription/cancel) BEFORE anything is deleted, and if that cannot be done nothing is deleted: a deleted account must not go on
 * being billed. 409 `cancel_first` when this host cannot cancel at all.
 *
 * WHAT GOES: the auth user. Every table that references it deletes its rows with it (migration 20261208i and the older ones). The cost
 * log keeps its rows without the account id. WHAT STAYS: payment records (ours and Whop's) and the admin audit trail, which are records of
 * money and of what staff did. */
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`account-delete:${user.id}`, 3, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    const capped = await readJsonCapped(req, 1_024);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    if ((capped.value as { confirm?: unknown } | null)?.confirm !== true) return NextResponse.json({ error: 'bad_request' }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: adminRow, error: adminErr } = await db.from(T.admin_users).select('user_id').eq('user_id', user.id).maybeSingle();
    if (adminErr) return apiError('account/delete', adminErr);
    if (adminRow || isBootstrapOwnerEmail(user.email)) return NextResponse.json({ error: 'not_available' }, { status: 409 });

    // 1. Stop any Whop subscription. Memberships that Whop says are already over are fine.
    const memberships = await membershipsForAccount(db, user.id);
    if (!memberships) return apiError('account/delete', new Error('membership link read failed'));
    const open = memberships.filter((m) => !m.cancelAtPeriodEnd);
    if (open.length > 0) {
      if (!canCancelHere()) return NextResponse.json({ error: 'cancel_first' }, { status: 409 });
      for (const m of open) {
        const r = await setWhopCancelAtPeriodEnd(m.membershipId, true);
        if (!r.ok && !r.ended) {
          console.error(`[account/delete] subscription not cancelled, nothing deleted: status=${r.status ?? 'none'} membership=${m.membershipId}`);
          return NextResponse.json({ error: 'cancel_failed' }, { status: 502 });
        }
        if (r.ok && !(await recordCancelState(db, m.membershipId, true))) console.error(`[account/delete] cancel state not recorded: membership=${m.membershipId}`);
      }
    }

    // 2. The cost log keeps its rows (it is the spend record) without the account id.
    const { error: logErr } = await db.from(T.ai_call_log).update({ user_id: null }).eq('user_id', user.id);
    if (logErr) console.error(`[account/delete] cost log not detached: ${logErr.message}`);

    // 3. The account itself. Everything that references it goes with it.
    const { error: delErr } = await db.auth.admin.deleteUser(user.id);
    if (delErr) return apiError('account/delete', delErr, 502, 'Could not delete the account');
    console.log(`[account/delete] deleted account ${user.id}`);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return apiError('account/delete', e);
  }
}
