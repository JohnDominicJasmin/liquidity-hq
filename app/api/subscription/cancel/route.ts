import { NextRequest, NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { planKindOfRow, PLAN_ROW_COLUMNS } from '@/lib/paidPeriod';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { membershipsForAccount, recordCancelState, setLinkField } from '@/lib/whopGrant';
import { canCancelHere, setWhopCancelAtPeriodEnd, whopMembershipBillingState, whopTestMode } from '@/lib/whopCancel';

export const dynamic = 'force-dynamic';

/* POST /api/subscription/cancel: the signed-in account stops its own subscription at the end of the paid period; `{ "resume": true }`
 * undoes that. Nothing else is read from the request: the membership comes from the link written when Pro was granted (lib/whopGrant.ts).
 *
 * It changes no role and no period end. Whop's own `membership.updated` notice stays the record; the state written here only keeps the
 * panel right until that notice arrives.
 *
 * Auth is asked (not only the token's signature), because this changes what somebody is billed. */
export async function POST(req: NextRequest) {
  const startedAt = new Date();   // the state recorded below is dated from here, before Whop is called (hunt P1)
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`subscription-cancel:${user.id}`, 6, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    // An unreadable or over-size body does nothing: it must not be taken for a cancel.
    const capped = await readJsonCapped(req, 1_024);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    const body = capped.value as { resume?: unknown } | null;
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
    const cancel = body.resume !== true;
    if (!canCancelHere()) return NextResponse.json({ error: 'not_available' }, { status: 409 });

    const db = getSupabaseAdmin();
    const { data: row, error } = await db.from(T.user_subscriptions)
      .select(`${PLAN_ROW_COLUMNS}, billing_provider`).eq('user_id', user.id).maybeSingle();
    if (error) return apiError('subscription/cancel', error);
    if (row?.billing_provider !== 'whop') return NextResponse.json({ error: 'not_available' }, { status: 409 });
    /* The question is whether a membership is still open, not whether the account reads Pro today: a renewal Whop is still trying to charge
       leaves the account Free after the grace time while the membership goes on. Undo stays for an account inside its paid period. */
    const paying = planKindOfRow(row, Date.now()) === 'pro';
    if (!paying && !cancel) return NextResponse.json({ error: 'not_available' }, { status: 409 });

    // Newest first: the first is the subscription that paid most recently.
    const memberships = await membershipsForAccount(db, user.id);
    if (!memberships) return apiError('subscription/cancel', new Error('membership link read failed'));
    if (memberships.length === 0) return NextResponse.json({ error: 'not_available' }, { status: 409 });
    if (!paying && !memberships.some((m) => !m.cancelAtPeriodEnd)) return NextResponse.json({ error: 'not_available' }, { status: 409 });

    /* Cancel covers every membership not already cancelled, so "you won't be charged again" holds for somebody who bought twice. A 4xx answer (`ended`) is
       only a status code, so Whop is asked for that membership: when it says it can no longer charge it, it is recorded as stopped and the next one is tried;
       otherwise nothing is recorded, it is reported, and the request does not answer success. The request also fails when no membership took the change.
       Undo brings back the newest only. */
    const targets = cancel ? memberships.filter((m, i) => (paying && i === 0) || !m.cancelAtPeriodEnd) : memberships.slice(0, 1);
    let changed = 0;
    let lastEnded: { membershipId: string; status: number | null } | null = null;
    const unresolved: string[] = [];
    for (const m of targets) {
      const r = await setWhopCancelAtPeriodEnd(m.membershipId, cancel);
      if (!r.ok) {
        if (r.ended) {
          const state = cancel ? await whopMembershipBillingState(m.membershipId) : 'unknown';
          if (state !== 'over') {
            unresolved.push(`${m.membershipId} (status ${r.status ?? 'none'}, Whop says ${state})`);
            continue;
          }
          // Whop says it can no longer charge it: recorded as stopped, so the panel stops offering it.
          await recordCancelState(db, m.membershipId, true, new Date(), startedAt);
          lastEnded = { membershipId: m.membershipId, status: r.status };
          continue;
        }
        /* REPORTED TO THE TEAM, NOT ONLY LOGGED (OWNER-RULES 30): the page tells the customer "we're told and will cancel it for you", so this has to reach the error tracker (apiError logs and captures). The body stays { error: 'whop_failed' }. */
        return apiError('subscription/cancel', new Error(`Whop refused: status=${r.status ?? 'none'} membership=${m.membershipId} cancel=${cancel}`), 502, 'whop_failed');
      }
      changed += 1;
      const wrote = await recordCancelState(db, m.membershipId, cancel, new Date(), startedAt);
      /* The customer's own Resume, kept on the link, so a stop the hourly job still owes on this membership is never made after it. */
      if (!cancel && !(await setLinkField(db, m.membershipId, 'resumed_at', startedAt.toISOString()))) console.error(`[subscription/cancel] resume not marked: membership=${m.membershipId}`);
      // Whop has already taken the change; its notice writes the same state, so this is reported, not turned into a failure.
      if (!wrote) {
        console.error(`[subscription/cancel] state not recorded: membership=${m.membershipId}`);
        Sentry.captureException(new Error(`state not recorded: membership=${m.membershipId}`), { tags: { route: 'subscription/cancel' } });
      }
    }
    if (unresolved.length > 0) {
      return apiError('subscription/cancel', new Error(`Whop refused and may still charge: ${unresolved.join(', ')} cancel=${cancel}`), 502, 'whop_failed');
    }
    if (changed === 0) {
      return apiError('subscription/cancel', new Error(`Whop took the change on no membership: last status=${lastEnded?.status ?? 'none'} membership=${lastEnded?.membershipId ?? 'none'} cancel=${cancel}`), 502, 'whop_failed');
    }

    return NextResponse.json({ cancelAtPeriodEnd: cancel, currentPeriodEnd: (row?.current_period_end as string | null) ?? null, testMode: whopTestMode() });
  } catch (e) {
    return apiError('subscription/cancel', e);
  }
}
