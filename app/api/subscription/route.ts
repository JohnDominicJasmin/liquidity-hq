import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { planKindOfRow, PLAN_ROW_COLUMNS } from '@/lib/paidPeriod';
import { membershipsForAccount, recordCancelState } from '@/lib/whopGrant';
import { canCancelHere, whopMembershipBillingState, whopTestMode } from '@/lib/whopCancel';
import { paymentFailureOpen } from '@/lib/paymentFailed';
import { getUserCompat } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';

export const dynamic = 'force-dynamic';

/* The caller's OWN subscription state, for the settings "Subscription" panel
 * (#1396). The client (components/AuthProvider.tsx) deliberately reads only
 * role/trial_ends_at; the cancel panel additionally needs ls_status and
 * current_period_end, so it reads them here rather than widening that context
 * for every page. Auth + user_id filter as in app/api/alert-prefs/route.ts.
 *
 * Never returns the raw ls_subscription_id or ls_customer_id - the browser has
 * no use for them and they should not leave the server. `canCancel` is computed
 * HERE (server-side) so the button's presence and the route's guard agree. */

async function getAuthedUserId(req: NextRequest): Promise<string | null> {
  const token = bearerToken(req.headers);
  if (!token) return null;
  // #1397: verified locally (lib/authUser.ts), no Auth round trip per request.
  const { data } = await getUserCompat(token);
  return data.user?.id ?? null;
}

export async function GET(req: NextRequest) {
  const userId = await getAuthedUserId(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from(T.user_subscriptions)
      .select(`${PLAN_ROW_COLUMNS}, ls_status, ls_subscription_id, billing_provider`)
      .eq('user_id', userId)
      .maybeSingle();
    // Fail closed: 503 lets the panel show a neutral "couldn't load" rather than a wrong state.
    if (error) { console.error('[subscription] GET:', error.message); return NextResponse.json({ error: 'Failed to load' }, { status: 503 }); }

    /* #1630 GO-LIVE 1: the role the account is on NOW. A stored 'pro' whose paid period (+48 h) has lapsed is reported as free, like everywhere else. */
    const role = planKindOfRow(data, Date.now()) === 'pro' ? 'pro' : 'free';
    const lsStatus = (data?.ls_status as string) ?? null;
    const currentPeriodEnd = (data?.current_period_end as string) ?? null;
    /* The trial time left that the first payment added (migration 20261231j). Read on its own, so a database without the column still
       answers the rest; any failure means no line. */
    let trialAddedSeconds: number | null = null;
    if (role === 'pro') {
      const { data: ta, error: taErr } = await db.from(T.user_subscriptions).select('trial_added_seconds').eq('user_id', userId).maybeSingle();
      if (!taErr && typeof (ta as { trial_added_seconds?: unknown } | null)?.trial_added_seconds === 'number') trialAddedSeconds = (ta as { trial_added_seconds: number }).trial_added_seconds;
    }
    const hasSubscription = Boolean(data?.ls_subscription_id);
    /* In-app cancel (Whop): only where this host can (the API key, or test mode on a test site) and a membership is linked to this
       account; set below. Otherwise the panel keeps the link to Whop. `canResume` is the undo of a pending cancellation. */
    let canCancel = false;
    let canResume = false;
    let plan: string | null = null;

    /* #1630 Step 1: which processor the row is on, and whether it is set to stop renewing.
     *
     * The cancel state is read only for a live Whop Pro - one lookup keyed on this account, skipped for everybody else, which is
     * nearly every caller. Null (no linked membership: paid before Step 1, or a payment body that carried no membership id) reads as
     * "not cancelled", so the panel shows the renewing view and the link out to Whop rather than inventing a state. */
    const provider = (data?.billing_provider as string) ?? null;
    let cancelAtPeriodEnd = false;
    let canceledAt: string | null = null;
    let paymentFailed = false;
    let renewsAt: string | null = null;
    /* A Whop row whose stored role is Pro but whose paid period (+48 h) is over is read too: the newest membership may still be open at Whop, with
       a renewal it is still trying to charge. That account is offered Cancel and the card update while that membership is not cancelled; its
       access stays Free. */
    const lapsedPaid = role !== 'pro' && data?.role === 'pro';
    if ((role === 'pro' || lapsedPaid) && provider === 'whop') {
      /* FAILS TO "NOT CANCELLED", NEVER TO A FAILED PANEL. This is a second table, so it is a second thing that can be down - and the
       * subscription panel must not disappear because the cancel STATE could not be read. The reader already turns a returned error
       * into null; this catch covers the read throwing, which is a different failure and the one that would otherwise reach the 503
       * below and blank a working panel. Degrading to the renewing view costs a cancelling customer a sentence; a 503 costs every Pro
       * their whole panel. */
      try {
        /* EVERY LINKED MEMBERSHIP, in one read, newest first. Cancel is offered while ANY of them is not cancelled (somebody who bought twice can still
           stop the other one); the panel says "cancelled" only when ALL of them are. Plan, renewal and failure come from the newest open one, else the
           newest. A failed read is null: the renewing view, as before. */
        const all = await membershipsForAccount(db, userId);
        let open = (all ?? []).filter((m) => !m.cancelAtPeriodEnd);
        /* A LAPSED ACCOUNT WITH AN UNPAID RENEWAL ASKS WHOP ONCE (row 362): Whop retries a declined renewal for a few days and then ends the
           membership itself, and nothing tells us. So only in this state, and for the one membership the notice is about, Whop is asked whether it
           can still charge it (a short timeout). Over: recorded as stopped, and the panel no longer says the subscription is still open. Billing
           or no answer: as before. */
        if (lapsedPaid && open[0] && paymentFailureOpen(open[0].paymentFailedAt, currentPeriodEnd)
          && (await whopMembershipBillingState(open[0].membershipId, process.env, 2_500)) !== 'unknown') {
          const closed = open[0];
          await recordCancelState(db, closed.membershipId, true);
          closed.cancelAtPeriodEnd = true;
          open = open.slice(1);
        }
        const state = all && all.length > 0 ? (open[0] ?? all[0]) : null;
        cancelAtPeriodEnd = state !== null && open.length === 0;
        canceledAt = cancelAtPeriodEnd ? state?.canceledAt ?? null : null;
        plan = state?.plan ?? null;
        /* "Renews" is Whop's own next charge date when a membership or payment body gave it (it can be earlier than the paid-until date, e.g.
           after a switch to yearly); in the future only. Without it the panel shows the paid-until date and no renewal date. */
        const r = state?.renewsAt ? Date.parse(state.renewsAt) : NaN;
        renewsAt = Number.isFinite(r) && r > Date.now() && !cancelAtPeriodEnd ? new Date(r).toISOString() : null;
        const linked = state !== null && canCancelHere();
        paymentFailed = !cancelAtPeriodEnd && paymentFailureOpen(state?.paymentFailedAt, currentPeriodEnd);
        canCancel = linked && open.length > 0;
        if (!lapsedPaid) canResume = linked && cancelAtPeriodEnd;
      } catch (e) {
        console.error('[subscription] cancel state:', e instanceof Error ? e.message : String(e));
      }
    }

    return NextResponse.json({ role, lsStatus, currentPeriodEnd, trialAddedSeconds, hasSubscription, canCancel, canResume, provider, cancelAtPeriodEnd, canceledAt, plan, testMode: whopTestMode(), paymentFailed, renewsAt });
  } catch (e) {
    console.error('[subscription] GET exception:', e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: 'Failed to load' }, { status: 503 });
  }
}
