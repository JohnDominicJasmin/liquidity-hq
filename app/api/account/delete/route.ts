import { NextRequest, NextResponse } from 'next/server';
import { logId } from '@/lib/logId';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { isBootstrapOwnerEmail } from '@/lib/admin-auth';
import { signedInRecently } from '@/lib/recentSignIn';
import { membershipsForAccount, paymentTraceInRecords, recordCancelState } from '@/lib/whopGrant';
import { billingWhopMembershipsByEmail, canCancelHere, setWhopCancelAtPeriodEnd, whopTestMode } from '@/lib/whopCancel';
import { planKindOfRow, PLAN_ROW_COLUMNS } from '@/lib/paidPeriod';
import { scrubAfterDeletion } from '@/lib/accountDeletionScrub';

export const dynamic = 'force-dynamic';

/** Every table that holds the account's id in `user_id`, children first. NOT here, on purpose: admin_audit_log (what staff did), the payment
 *  records, trial_claims (keyed by normalised email, to stop a repeat trial) and the cost log (detached above instead). */
const SWEEP = [
  'hypothesis_evidence', 'hypotheses', 'price_alerts', 'muted_alerts', 'push_subscriptions', 'telegram_link_codes',
  'journal_notes', 'pending_refunds', 'trades', 'grok_usage', 'user_onboarding', 'user_settings', 'user_status', 'user_subscriptions',
] as const;

/* POST /api/account/delete { "confirm": true }: the signed-in account deletes ITSELF (OWNER-RULES 30).
 *
 * WHO: only the account named by the verified token, never an id from the request. Admin accounts are refused (they are managed in /ops).
 *
 * A SUBSCRIPTION IS STOPPED FIRST. If the account holds a Whop subscription it is set to cancel at the end of the paid period (the same call
 * as /api/subscription/cancel) BEFORE anything is deleted, and if that cannot be done nothing is deleted: a deleted account must not go on
 * being billed. An account with any trace of a payment is also looked up at Whop by its confirmed email, and every membership still billing is
 * stopped; an account with none is not looked up. 409 `cancel_first` when that search fails, when nothing is found for a paying Whop account with no
 * stored link, or when this host cannot cancel; 502 `cancel_failed` when a stored one is refused. All are reported, so a person follows up.
 *
 * WHAT GOES: the auth user (every table with a foreign key to it deletes its rows with it: migration 20261208i and the older ones), then a
 * sweep of every table that holds the account id, key or no key. The cost log keeps its rows without the account id. WHAT STAYS: payment
 * records (ours and Whop's), the admin audit trail, and the trial claim (keyed by a normalised email, so a repeat trial is not handed out). */
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`account-delete:${user.id}`, 3, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    /* THE PERSON MUST BE PRESENT (account hunt S4, PM 2026-12-10): deleting is for good, so a session that signed in more than 10 minutes ago is asked to sign in again first. Checked here from the token's own sign-in time. */
    if (!(await signedInRecently(token))) return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });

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
    // The customer is told we know, so every refusal for a subscription is reported (ids only).
    const notStopped = (why: string, code: 'cancel_first' | 'cancel_failed' = 'cancel_first') => {
      apiError('account/delete', new Error(`PAID PLAN NOT STOPPED, account ${logId(user.id)} not deleted: ${why}`));
      return NextResponse.json({ error: code }, { status: code === 'cancel_first' ? 409 : 502 });
    };

    /* The stored links are not the whole story: a purchase may never have been linked. A paying account's memberships are also looked up at Whop by its email, before anything
       is changed. Test mode has no Whop to ask, so there the links stand alone (and an account without one is refused). */
    const { data: sub, error: subErr } = await db.from(T.user_subscriptions)
      .select(`${PLAN_ROW_COLUMNS}, billing_provider`).eq('user_id', user.id).maybeSingle();
    if (subErr) return apiError('account/delete', subErr);
    let found: { membershipId: string; cancelAtPeriodEnd: boolean }[] = [];
    /* Asked for a Whop row inside its paid period, and for one past it that still has a membership not cancelled (a renewal Whop may still be
       charging): the account reading Free is not the same as nothing being billed. */
    const paying = planKindOfRow(sub, Date.now()) === 'pro';
    const openLink = memberships.some((m) => !m.cancelAtPeriodEnd);
    /* X5: with billing switched on (a Whop key on this host), Whop is searched by the confirmed email whenever the account has ANY trace of a payment,
       whatever its state today: a Whop plan row, a stored membership link (open or closed), a paid period now or in the past, or a payment or waiting
       claim for this account or this address in our own records (an unread record counts as one). So a membership still billing is stopped even when
       the account reads Free and its links are marked cancelling. Without a trace Whop is not asked: nobody's address goes to Whop at deletion for
       nothing. With a trace a failed search blocks the deletion, as before. */
    const billingOn = canCancelHere() && !whopTestMode();
    const asBefore = (paying || openLink) && sub?.billing_provider === 'whop' && !(whopTestMode() && memberships.length > 0);
    const paymentTrace = asBefore || (billingOn && (sub?.billing_provider === 'whop' || memberships.length > 0 || !!sub?.current_period_end
      || await paymentTraceInRecords(db, user.id, user.email_confirmed_at ? user.email : null)));   // the address only once confirmed: a typed, unconfirmed one may be somebody else's
    if (paymentTrace && (billingOn || asBefore)) {
      // Only a confirmed email may be used to find a subscription: an unconfirmed one could be somebody else's.
      const search = user.email && user.email_confirmed_at ? await billingWhopMembershipsByEmail(user.email) : null;
      if (!search) return notStopped('Whop could not be searched by email');
      if (paying && sub?.billing_provider === 'whop' && search.length === 0 && memberships.length === 0) return notStopped('no stored link and no membership found by email');
      found = search;
    }

    const linked = new Set(memberships.map((m) => m.membershipId));
    const billing = new Set(found.filter((f) => !f.cancelAtPeriodEnd).map((f) => f.membershipId));
    const targets = new Set([...memberships.filter((m) => !m.cancelAtPeriodEnd).map((m) => m.membershipId), ...billing]);
    if (targets.size > 0 && !canCancelHere()) return notStopped('this host cannot cancel');
    for (const id of targets) {
      const r = await setWhopCancelAtPeriodEnd(id, true);
      // "Already over" excuses a stored link only: one that Whop just listed as billing must stop.
      if (!r.ok && (billing.has(id) || !r.ended)) return notStopped(`membership ${id} refused, status ${r.status ?? 'none'}`, linked.has(id) ? 'cancel_failed' : 'cancel_first');
      if (r.ok && linked.has(id) && !(await recordCancelState(db, id, true))) console.error(`[account/delete] cancel state not recorded: membership=${id}`);
    }

    // 2. The cost log keeps its rows (it is the spend record) without the account id.
    const { error: logErr } = await db.from(T.ai_call_log).update({ user_id: null }).eq('user_id', user.id);
    if (logErr) console.error(`[account/delete] cost log not detached: ${logErr.message}`);

    // 3. The account itself. Everything that references it goes with it.
    const { error: delErr } = await db.auth.admin.deleteUser(user.id);
    if (delErr) return apiError('account/delete', delErr, 502, 'Could not delete the account');
    console.log(`[account/delete] deleted account ${logId(user.id)}`);

    /* 4. THE SWEEP. Tables with a foreign key to the account went with it. This clears every table that holds the account id, FK or not, so a
       table that lost its key (or never had one) cannot keep personal data behind. Child rows first. A failure here is REPORTED with the table
       name, because the account is already gone and the leftover rows need a person; the customer is not told it failed. */
    for (const table of SWEEP) {
      const { error } = await db.from(T[table]).delete().eq('user_id', user.id);
      if (error) apiError('account/delete', new Error(`left behind: ${table} for deleted account ${logId(user.id)}: ${error.message}`));
    }
    /* THE COST LOG HAS NO FOREIGN KEY, SO IT IS DETACHED A SECOND TIME NOW (path 140, PM 2026-12-12): step 2 above ran before the account went, and a call still in flight could have logged a row with the
       id after it. The spend rows stay; no id links back to the deleted person. */
    const { error: logErr2 } = await db.from(T.ai_call_log).update({ user_id: null }).eq('user_id', user.id);
    if (logErr2) apiError('account/delete', new Error(`cost log still names deleted account ${logId(user.id)}: ${logErr2.message}`));
    /* 5. THE PAYMENT RECORD AND THE TRIAL FINGERPRINT'S HASH STAY (PM order 31 Dec, item 4): the trial fingerprint, the staff audit rows and the membership links stop naming the account (lib/accountDeletionScrub.ts).
       Reported like the sweep: the account is already gone. */
    for (const step of await scrubAfterDeletion(db, user.id, user.email)) apiError('account/delete', new Error(`left behind: ${step} for deleted account ${logId(user.id)}`));
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return apiError('account/delete', e);
  }
}
