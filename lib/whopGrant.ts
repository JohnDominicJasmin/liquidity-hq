import { logId } from '@/lib/logId';
import crypto from 'crypto';
import type { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { decideWhopEvent, decideWhopMembership, extendedPeriodEnd, paymentRenews, paymentRenewsAt, readWhopMembership, readWhopPayment, whopCompanyMatches } from '@/lib/whopEntitlement';
import { payerOwnsAccount } from '@/lib/payerOwnsAccount';
import { bindingEnabled, verifiedBinding } from '@/lib/whopAccountBinding';
import { paymentFailureOpen } from '@/lib/paymentFailed';
import { setWhopCancelAtPeriodEnd, whopMembershipBillingState } from '@/lib/whopCancel';
import { apiError } from '@/lib/apiError';
import { excludedAccountIds, foundingSeatsTaken, takeFoundingPlace } from '@/lib/foundingSeats';
import { FOUNDING_SEATS } from '@/lib/pricing';
import { extendSubscription } from '@/lib/extendSubscription';

/* The two things the Whop webhook and the sign-up claim both do, in one place so they cannot drift (#1567, recovery for a payer with no
 * account yet).
 *
 *   grantToAccount()  writes Pro for one ACCOUNT from one decided payment. Everything the route used to do after it had found the account:
 *                     the admin-grant refusal, the later-of(stored end, now) extension, the optional `plan` column.
 *   a PENDING CLAIM   is what the webhook leaves behind when a PAID payment for one of our plans could not be given to an account yet (no
 *                     account for that email, or the account's email is not confirmed). It is one small row in whop_webhook_events (event
 *                     'lhq.pending_claim', key = a hash of the PAYMENT ID, so a payment has at most one) that points at the stored delivery.
 *                     When that email later signs up or signs in, claimPendingForAccount() re-decides the stored delivery with the SAME rules
 *                     and grants. No manual step, no new table, no migration.
 *
 * WHY IT CANNOT DOUBLE-GRANT. A claim is taken by DELETING its pending row, and a delete removes the row for exactly one caller, so two
 * tabs, two sign-ins or a retry race to a single winner. If the grant then fails or is refused, the winner puts the row back, so nothing is
 * lost. A later re-delivery of the same payment with different bytes is still answered `payment_already_counted` by the webhook (the
 * earliest recorded row for that payment id is the original one), whether or not this claim has run. And the claim only ever touches the
 * account whose CONFIRMED email equals the payer's email.
 *
 * #1630 GO-LIVE 3 ADDS TWO MORE SMALL ROWS, the same pattern (same table, no migration):
 *   an APPLIED MARKER  (event 'lhq.applied', key = a hash of the PAYMENT ID) is written BEFORE every grant, by every path (webhook, sign-up
 *                      claim, hourly retry). Its primary key makes "this payment has been applied" a database fact that exactly one writer can
 *                      establish, so ONE PAYMENT CAN NEVER GRANT TWICE, whichever path runs, however often, in whatever order. If the grant then
 *                      fails or is refused, the marker is removed again so the payment is not lost.
 *   a RETRY ROW        (event 'lhq.retry', key = a hash of the PAYMENT ID) is left when a paid delivery is refused for a SETTINGS reason
 *                      (unknown plan id, no payer email, company mismatch): a reason a fixed setting can change, which a Whop retry never will
 *                      (the webhook answered 200). The hourly job (app/api/econ-calendar/ingest) re-runs the stored delivery through the SAME
 *                      pipeline for 7 days (retryRefusedWhopDeliveries). Automatic: no person presses anything (owner rule). */

type Admin = ReturnType<typeof getSupabaseAdmin>;

export const WHOP_APPLIED_EVENT = 'lhq.applied';
export const WHOP_RETRY_EVENT = 'lhq.retry';
/** How long a settings-refused delivery is retried before it is given up and reported. */
export const WHOP_RETRY_DAYS = 7;
const RETRY_BATCH = 25;

export function appliedHash(paymentId: string): string {
  return crypto.createHash('sha256').update(`whop-applied:${paymentId}`).digest('hex');
}
export function retryHash(paymentId: string): string {
  return crypto.createHash('sha256').update(`whop-retry:${paymentId}`).digest('hex');
}

/** A refusal that a fixed SETTING can turn into a grant: the plan id table (WHOP_PLAN_ID_*) or the company id (WHOP_COMPANY_ID).
 *  `no_payer_email` is deliberately NOT one: the retry re-runs the STORED body, which lacks the email and cannot gain it, so retrying it for 7 days could never
 *  succeed. It is reported for support instead (the webhook's review answer), and a corrected re-send of the payment that carries the email can grant (see
 *  applyWhopDelivery). */
export function isSettingsRefusal(reason: string): boolean {
  return reason.startsWith('unknown_plan:') || reason === 'company_does_not_match';
}

/* THE MEMBERSHIP LINK (#1630 Step 1, the cancel flow). ONE MORE SMALL ROW, the same pattern as the three above: same table, no
 * migration, primary key = a hash of the MEMBERSHIP id.
 *
 * It exists because a cancellation arrives as `membership.updated`, which names the MEMBERSHIP and nothing else - not the payment, not
 * the account, and the email in it is a Whop profile address that need not be the LiquidityHQ one. Without a recorded link there is
 * nothing to attach a cancellation to, so the state path matches on this row's key and never on an email. That also keeps the whole
 * cancel path clear of Whop's `member:email:read` permission, which the GRANT path depends on and which has already produced refusals.
 *
 * The row's body carries { account_id, plan, cancel_at_period_end, canceled_at }. It is written at grant time, and the cancel fields
 * are set and CLEARED by membership.updated. Nothing in it decides access.
 *
 * A payment whose body carried no membership id simply has no row: the cancel state is then unavailable for that account and the
 * Settings panel falls back to the provider-managed view, which still links out to Whop. Degraded, never wrong. */
export const WHOP_MEMBERSHIP_EVENT = 'lhq.membership';

export function membershipHash(membershipId: string): string {
  return crypto.createHash('sha256').update(`whop-membership:${membershipId}`).digest('hex');
}

/** An older membership the app must still stop (Whop refused when the new renewing plan was granted). Kept on that membership's own link row. */
export interface StopOwed { paying_membership_id: string; account_id: string; since: string; attempts: number; alerted?: boolean; last_status?: number | null }
/** Written by lib/whopRenewalCheck.ts: the stored end before (`from`) and after (`to`), the plan, Whop's period (`whop_start`, `whop_end`),
 *  and `consumed_by`, the payment id grantOnce matched to it. */
export interface RenewalSeen { from: string; to: string; plan?: string | null; whop_start?: string; whop_end?: string; recorded_at: string; consumed_by?: string | null }

/** Writes (or, with null, removes) one key of a membership's link row body. False when the row could not be read or written. An update, never a delete. */
export async function setLinkField(sb: Admin, membershipId: string, field: 'stop_owed' | 'renewal_seen' | 'renewal_alerted_for' | 'renewal_asked_at' | 'resumed_at', value: unknown): Promise<boolean> {
  const key = membershipHash(membershipId);
  const { data, error } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', key).maybeSingle();
  if (error || !data || typeof data.body !== 'object' || data.body === null) return false;
  const { [field]: _drop, ...rest } = data.body as Record<string, unknown>;
  void _drop;
  const { error: writeErr } = await sb.from(T.whop_webhook_events).update({ body: value === null ? rest : { ...rest, [field]: value } }).eq('payload_hash', key);
  return !writeErr;
}

/** True when renewal_seen is not consumed and `paidAtMs` lies from 3 days before Whop's period start (else `from`) to the middle of that period.
 *  False without a paid time. */
export function renewalCoversPayment(seen: RenewalSeen | null | undefined, paidAtMs: number | null | undefined): boolean {
  if (!seen || seen.consumed_by || typeof paidAtMs !== 'number' || !Number.isFinite(paidAtMs)) return false;
  const from = Date.parse(seen.whop_start ?? seen.from), to = Date.parse(seen.whop_end ?? seen.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return false;
  return paidAtMs >= from - 3 * 86_400_000 && paidAtMs < from + (to - from) / 2;
}

export interface MembershipLinkBody { account_id: string; plan?: string | null; cancel_at_period_end?: boolean; canceled_at?: string | null; payment_failed_at?: string | null; /** when the recorded cancel state was true: the event's own time (hunt P1) */ state_at?: string | null; /** Whop's next charge date for this membership, display only */ renews_at?: string | null; /** a stop of this membership Whop refused, tried again hourly (lib/whopRenewalCheck.ts) */ stop_owed?: StopOwed; /** a renewal the hourly check recorded from Whop before its payment arrived */ renewal_seen?: RenewalSeen; /** the paid end an unanswered-check alert was sent for */ renewal_alerted_for?: string; /** when the hourly check last asked Whop about this account (turns) */ renewal_asked_at?: string; /** when the customer pressed Resume on this membership (app/api/subscription/cancel) */ resumed_at?: string }

/** Links a membership to the account it granted Pro to. Best effort: a failure here costs the cancel STATE, never the grant, so it is
 *  swallowed by the caller. A second payment on the same membership (a renewal) is a harmless duplicate key. */
export async function recordMembershipLink(sb: Admin, i: { membershipId: string; accountId: string; plan?: string | null }): Promise<{ ok: boolean; error?: unknown }> {
  const body: MembershipLinkBody = { account_id: i.accountId, plan: i.plan ?? null, cancel_at_period_end: false, canceled_at: null };
  const { error } = await sb.from(T.whop_webhook_events).insert({
    payload_hash: membershipHash(i.membershipId),
    webhook_id: null,
    event: WHOP_MEMBERSHIP_EVENT,
    resource_id: i.membershipId,
    body,
  });
  if (error && error.code !== '23505') return { ok: false, error };
  /* THE MEMBERSHIP STATE IS READ WHEN THE LINK IS MADE (code review, PM 2 Jan 2027). A membership event that arrived before this link was ignored (there was nothing to
     attach it to), and the link was then written as the default state, so that state was lost. A new link now takes the membership events already received for this
     membership, in the order they came, through the same handler a new event goes through (its own company and event-time checks). Best effort like the link itself. */
  if (!error) {
    try {
      const { data: earlier } = await sb.from(T.whop_webhook_events).select('body').eq('resource_id', i.membershipId).like('event', 'membership.%').order('received_at', { ascending: false }).limit(20);
      for (const row of [...(earlier ?? [])].reverse()) {   // the newest 20, applied oldest first
        const ev = (row as { body?: unknown }).body;
        if (ev && typeof ev === 'object' && !Array.isArray(ev)) await applyWhopMembershipEvent(sb, { event: ev as Record<string, unknown> });
      }
    } catch { /* the link stands; the next membership event sets the state */ }
  }
  return { ok: true };
}

export type MembershipOutcome =
  | { kind: 'recorded'; membershipId: string; cancelAtPeriodEnd: boolean }
  | { kind: 'ignored'; reason: string }
  | { kind: 'review'; reason: string; membershipId: string | null }
  | { kind: 'error'; what: string; err: unknown };

/** A verified `membership.*` event, applied to the CANCEL STATE and to nothing else.
 *
 *  It writes no role, moves no period end, grants nothing and revokes nothing - `decideWhopPayment` still answers
 *  `membership_event_never_grants_or_revokes` for the access question, unchanged. The only write is to this membership's own link row.
 *
 *  Both directions: `cancel_at_period_end` true records "will not renew", false CLEARS it. The clearing path is what keeps a
 *  cancellation from being permanent - a customer who cancels and resubscribes would otherwise buy a period that then ends with no
 *  grace, because the flag the demotion reads would still be set. */
export async function applyWhopMembershipEvent(
  sb: Admin,
  i: { event: Record<string, unknown> },
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
): Promise<MembershipOutcome> {
  const decision = decideWhopMembership(i.event);
  if (decision.kind === 'ignore') return { kind: 'ignored', reason: decision.reason };
  if (decision.kind === 'review') return { kind: 'review', reason: decision.reason, membershipId: null };

  const state = readWhopMembership(i.event);
  if (state && !whopCompanyMatches({ companyId: state.companyId }, env.WHOP_COMPANY_ID)) {
    return { kind: 'review', reason: 'company_does_not_match', membershipId: decision.membershipId };
  }

  const key = membershipHash(decision.membershipId);
  const { data: link, error: readErr } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', key).maybeSingle();
  if (readErr) return { kind: 'error', what: 'membership link read', err: readErr };
  // No link: this membership never granted Pro here (a payment before Step 1 shipped, a body with no membership id, or somebody else's
  // membership entirely). The delivery is already recorded; there is nothing to attach and nothing to guess at.
  if (!link || typeof link.body !== 'object' || link.body === null) return { kind: 'ignored', reason: 'membership_not_linked_to_an_account' };

  const current = link.body as MembershipLinkBody;
  const cancelled = decision.kind === 'cancelled';
  /* THE EVENT'S OWN TIME DECIDES, NOT THE ORDER OF DELIVERY (hunt P1). Whop retries a failed delivery for about 71 hours, so an older membership.updated can arrive after a newer one
     (cancel, then resume, then the retry of the cancel): the last delivery used to win and a customer who had resumed showed as cancelled. An event older than the one the recorded
     state came from is ignored. An event with no time of its own is applied as before, and does not move the recorded time. */
  const eventAt = state?.eventAt ?? null;
  if (eventAt && current.state_at && Date.parse(eventAt) < Date.parse(current.state_at)) {
    return { kind: 'ignored', reason: 'older_than_recorded_state' };
  }
  const next: MembershipLinkBody = {
    ...current,
    cancel_at_period_end: cancelled,
    canceled_at: cancelled ? (decision.canceledAt ?? now.toISOString()) : null,
    state_at: eventAt ?? current.state_at ?? null,
    renews_at: state?.renewsAt ?? current.renews_at ?? null,
  };
  const { error: writeErr } = await sb.from(T.whop_webhook_events).update({ body: next }).eq('payload_hash', key);
  if (writeErr) return { kind: 'error', what: 'membership cancel-state write', err: writeErr };
  if (typeof next.account_id === 'string' && next.account_id) await syncCancelMark(sb, next.account_id);   // BB1: the plan row follows the links
  return { kind: 'recorded', membershipId: decision.membershipId, cancelAtPeriodEnd: cancelled };
}

/** The cancel state for one ACCOUNT, for the Settings panel. Null when this account has no linked Whop membership, which is every
 *  account that paid before Step 1 shipped - the panel then shows the provider-managed view rather than inventing a state.
 *
 *  THE NEWEST LINK WINS, AND THE ORDERING IS THE WHOLE CORRECTNESS OF THIS FUNCTION. One account can hold SEVERAL link rows: the key
 *  is a hash of the MEMBERSHIP id, so somebody who cancels and later buys again has one row per membership. The clearing path only
 *  touches the row its own event names, so the old membership's row keeps `cancel_at_period_end: true` for ever - correctly, it was
 *  cancelled. Without an order this read could return that row and tell a RENEWING, PAYING customer that their access ends on a date.
 *  Their access would be fine (that comes from `current_period_end`); the product would simply be lying to them, which is the same
 *  class of defect as the "Managed by support" panel this work exists to replace.
 *
 *  `received_at` is written at GRANT time, so the newest link row is the membership that paid most recently - the best available
 *  signal for "the live one", since no membership carries its own period here. `payload_hash` breaks a tie deterministically, the
 *  same pair applyWhopDelivery uses to pick the earliest delivery for a payment. */
export async function membershipStateForAccount(sb: Admin, accountId: string): Promise<{ cancelAtPeriodEnd: boolean; canceledAt: string | null; plan: string | null; paymentFailedAt?: string; renewsAt?: string } | null> {
  const { data, error } = await sb
    .from(T.whop_webhook_events)
    .select('body')
    .eq('event', WHOP_MEMBERSHIP_EVENT)
    .eq('body->>account_id', accountId)
    .order('received_at', { ascending: false })
    .order('payload_hash', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || typeof data.body !== 'object' || data.body === null) return null;
  const b = data.body as MembershipLinkBody;
  return {
    cancelAtPeriodEnd: b.cancel_at_period_end === true,
    canceledAt: typeof b.canceled_at === 'string' ? b.canceled_at : null,
    plan: typeof b.plan === 'string' ? b.plan : null,
    ...(typeof b.payment_failed_at === 'string' ? { paymentFailedAt: b.payment_failed_at } : {}),
    ...(typeof b.renews_at === 'string' ? { renewsAt: b.renews_at } : {}),
  };
}

/** A `payment.failed` notice, recorded on the membership's own link row. Changes NO access: no role, no period end.
 *
 *  Only a membership that has granted Pro here has a row, so a first purchase that fails records nothing. `tell` is true once per
 *  paid period: the account is told the first time, not on each of Whop's retries. */
export async function noteWhopFailedPayment(
  sb: Admin,
  i: { event: Record<string, unknown> },
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
): Promise<{ kind: 'recorded'; accountId: string; tell: boolean; key: string } | { kind: 'ignored'; reason: string } | { kind: 'error'; err: unknown }> {
  const payment = readWhopPayment(i.event);
  if (!payment || payment.kind !== 'payment_failed' || !payment.membershipId) return { kind: 'ignored', reason: 'no_membership' };
  if (!whopCompanyMatches(payment, env.WHOP_COMPANY_ID)) return { kind: 'ignored', reason: 'company_does_not_match' };

  const key = membershipHash(payment.membershipId);
  const { data: link, error } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', key).maybeSingle();
  if (error) return { kind: 'error', err: error };
  if (!link || typeof link.body !== 'object' || link.body === null) return { kind: 'ignored', reason: 'membership_not_linked_to_an_account' };
  const body = link.body as MembershipLinkBody;

  const { data: row, error: rowErr } = await sb.from(T.user_subscriptions).select('current_period_end').eq('user_id', body.account_id).maybeSingle();
  if (rowErr) return { kind: 'error', err: rowErr };
  const periodEnd = (row?.current_period_end as string | null) ?? null;
  // A notice that arrives while the account is already paid well ahead is old news.
  if (!paymentFailureOpen(now.toISOString(), periodEnd)) return { kind: 'ignored', reason: 'paid_ahead' };

  const tell = !paymentFailureOpen(body.payment_failed_at, periodEnd);
  const { error: writeErr } = await sb.from(T.whop_webhook_events)
    .update({ body: { ...body, payment_failed_at: now.toISOString() } }).eq('payload_hash', key);
  if (writeErr) return { kind: 'error', err: writeErr };
  return { kind: 'recorded', accountId: body.account_id, tell, key };
}

/** Every membership linked to an account, newest first (the same order as above), with the state recorded on each link. Null = the read failed. */
export async function membershipsForAccount(sb: Admin, accountId: string): Promise<{ membershipId: string; cancelAtPeriodEnd: boolean; plan: string | null; canceledAt?: string | null; paymentFailedAt?: string | null; renewsAt?: string | null }[] | null> {
  const { data, error } = await sb
    .from(T.whop_webhook_events)
    .select('resource_id, body')
    .eq('event', WHOP_MEMBERSHIP_EVENT)
    .eq('body->>account_id', accountId)
    .order('received_at', { ascending: false })
    .order('payload_hash', { ascending: false })
    .limit(10);
  if (error || !data) return null;
  return data
    .filter((r) => typeof r.resource_id === 'string' && r.resource_id)
    .map((r) => ({
      membershipId: r.resource_id as string,
      cancelAtPeriodEnd: (r.body as MembershipLinkBody | null)?.cancel_at_period_end === true,
      plan: typeof (r.body as MembershipLinkBody | null)?.plan === 'string' ? ((r.body as MembershipLinkBody).plan as string) : null,
      canceledAt: typeof (r.body as MembershipLinkBody | null)?.canceled_at === 'string' ? ((r.body as MembershipLinkBody).canceled_at as string) : null,
      paymentFailedAt: typeof (r.body as MembershipLinkBody | null)?.payment_failed_at === 'string' ? ((r.body as MembershipLinkBody).payment_failed_at as string) : null,
      renewsAt: typeof (r.body as MembershipLinkBody | null)?.renews_at === 'string' ? ((r.body as MembershipLinkBody).renews_at as string) : null,
    }));
}

/** A NEW RENEWING PURCHASE REPLACES THE OLDER SUBSCRIPTIONS (142ag, extended to every plan): once a payment of a renewing plan is granted, every membership
 *  linked to the account BEFORE the paying one, and not already cancelled, is set to stop at the end of its paid period - the app does it, the customer does not.
 *  The paying membership is found by its own id, never by "the newest link": a renewal of an older membership writes no new link. Paid time is never shortened
 *  (the cancel is at period end, and the grant counts from the later of now and the stored end). A payment with no membership id stops nothing: which one is new
 *  cannot be told, so open ones are reported. A subscription Whop says is over is fine; one that cannot be stopped is REPORTED. */
export async function stopSupersededMemberships(sb: Admin, accountId: string, payingMembershipId: string | null, env: Record<string, string | undefined> = process.env): Promise<void> {
  const all = await membershipsForAccount(sb, accountId);
  if (!all) { apiError('whop/grant', new Error(`RENEWING PLAN GRANTED BUT THE MEMBERSHIP LIST COULD NOT BE READ for account ${logId(accountId)}: an older plan may still renew`)); return; }
  const others = all.filter((m) => m.membershipId !== payingMembershipId && !m.cancelAtPeriodEnd);
  if (!payingMembershipId) {
    if (others.length > 0) apiError('whop/grant', new Error(`RENEWING PLAN GRANTED WITH NO MEMBERSHIP ID for account ${logId(accountId)}: ${others.length} other membership(s) still open, check by hand`));
    return;
  }
  // Newest first: everything listed after the paying membership was linked before it. Not listed (its link failed): every linked one is older.
  const at = all.findIndex((m) => m.membershipId === payingMembershipId);
  const old = (at < 0 ? all : all.slice(at + 1)).filter((m) => m.membershipId !== payingMembershipId && !m.cancelAtPeriodEnd);
  for (const m of old) {
    const r = await setWhopCancelAtPeriodEnd(m.membershipId, true, env);
    if (r.ok) { await recordCancelState(sb, m.membershipId, true); continue; }
    /* A 4xx is only a status code: Whop is asked whether it can still charge the membership. Over: recorded as stopped. Otherwise it is reported below. */
    if (r.ended && (await whopMembershipBillingState(m.membershipId, env)) === 'over') { await recordCancelState(sb, m.membershipId, true); continue; }
    /* Kept on the old membership's link and tried again by the hourly job (lib/whopRenewalCheck.ts retryOwedStops) until Whop confirms. */
    const kept = await setLinkField(sb, m.membershipId, 'stop_owed', { paying_membership_id: payingMembershipId, account_id: accountId, since: new Date().toISOString(), attempts: 1, last_status: r.status ?? null } satisfies StopOwed);
    apiError('whop/grant', new Error(`NEW PLAN GRANTED BUT THE OLD PLAN WAS NOT STOPPED for account ${logId(accountId)}, membership ${m.membershipId} (status ${r.status ?? 'none'}): it may bill again; ${kept ? 'the hourly job tries again' : 'it could not be queued, cancel it by hand'}`));
  }
}

/** A CHARGE ON A MEMBERSHIP ALREADY REPLACED (row 362). The payment is granted as any other (paid time is never taken); this only REPORTS it once, so a
 *  person can look at it. It fires only when all three hold, so the ordinary orders of events stay quiet:
 *    - the membership's link is recorded as stopped (cancel_at_period_end true); a resumed one is not;
 *    - a NEWER membership is linked to the same account, so it was replaced by a later purchase; a customer who cancelled their only
 *      subscription, and whose charge already under way then arrives, has none;
 *    - the payment was made at least STOPPED_CHARGE_GRACE_MS after the stop was recorded; a charge already under way when the stop was set is not.
 *  Called after the grant, which happens once per payment id, so it reports once. Never throws; a failed read reports nothing. */
const STOPPED_CHARGE_GRACE_MS = 60 * 60_000;
export async function reportChargeOnReplacedMembership(sb: Admin, accountId: string, membershipId: string | null | undefined, paidAtMs: number): Promise<void> {
  if (!membershipId) return;
  try {
    const all = await membershipsForAccount(sb, accountId);
    if (!all) return;
    const at = all.findIndex((m) => m.membershipId === membershipId);
    const m = at > 0 ? all[at] : null;   // at 0 it is the newest link: nothing replaced it
    const stoppedAt = m?.canceledAt ? Date.parse(m.canceledAt) : NaN;
    if (!m || !m.cancelAtPeriodEnd || !Number.isFinite(stoppedAt) || !(paidAtMs >= stoppedAt + STOPPED_CHARGE_GRACE_MS)) return;
    apiError('whop/grant', new Error(`PAYMENT ON A MEMBERSHIP ALREADY REPLACED by a newer one, granted as usual: account ${logId(accountId)}, membership ${membershipId}; check it by hand`));
  } catch (e) {
    apiError('whop/grant', e);
  }
}

/** Keeps Whop's next charge date on a membership's link row. Display only; a failure leaves Settings without a renewal date. */
async function recordRenewsAt(sb: Admin, membershipId: string, renewsAt: string): Promise<void> {
  const key = membershipHash(membershipId);
  const { data, error } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', key).maybeSingle();
  if (error || !data || typeof data.body !== 'object' || data.body === null) return;
  await sb.from(T.whop_webhook_events).update({ body: { ...(data.body as MembershipLinkBody), renews_at: renewsAt } }).eq('payload_hash', key);
}

/** Writes the cancel state onto a membership's link row after Whop has accepted the change; its own notice writes the same fields. */
/** THE CANCEL MARK ON THE PLAN ROW (BB1), written here only. True only when the account has membership links and every one is set to cancel at its
 *  period end; false with no link (crypto, hand-given Pro) or when one still renews. Links that cannot be read write false: an unread mark keeps the
 *  48 h, never less. Never throws; a failed write is reported. */
export async function syncCancelMark(sb: Admin, accountId: string): Promise<void> {
  const links = await membershipsForAccount(sb, accountId);
  await writeCancelMark(sb, accountId, !!links && links.length > 0 && links.every(l => l.cancelAtPeriodEnd));
}
async function writeCancelMark(sb: Admin, accountId: string, mark: boolean): Promise<void> {
  try {
    const { error } = await sb.from(T.user_subscriptions).update({ cancel_at_period_end: mark }).eq('user_id', accountId);
    if (error) console.error(`[whop/grant] cancel mark not written for account ${logId(accountId)}: ${error.message}`);
  } catch (e) {
    console.error(`[whop/grant] cancel mark not written: ${e instanceof Error ? e.message : 'unknown'}`);
  }
}

export async function recordCancelState(sb: Admin, membershipId: string, cancel: boolean, now: Date = new Date(), stateAt: Date = now): Promise<boolean> {
  const key = membershipHash(membershipId);
  const { data, error } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', key).maybeSingle();
  if (error || !data || typeof data.body !== 'object' || data.body === null) return false;
  /* `state_at` is when the customer's request STARTED (before Whop was called): a late webhook older than it is ignored (applyWhopMembershipEvent), while Whop's own echo of this change, which
     happens after the request began, is applied and says the same thing. Hunt P1. */
  const next = { ...(data.body as MembershipLinkBody), cancel_at_period_end: cancel, canceled_at: cancel ? now.toISOString() : null, state_at: stateAt.toISOString() };
  const { error: writeErr } = await sb.from(T.whop_webhook_events).update({ body: next }).eq('payload_hash', key);
  if (!writeErr && typeof next.account_id === 'string' && next.account_id) await syncCancelMark(sb, next.account_id);   // BB1: the plan row follows
  return !writeErr;
}

export const WHOP_PENDING_CLAIM_EVENT = 'lhq.pending_claim';
/** A pending claim is open for WHOP_CLAIM_DAYS after the payment was received, then it expires. An open-ended claim is held against an email address for ever: a mistyped address leaves a claim nobody legitimate
 *  can use, and whoever later registers and confirms that address would receive someone else's paid Pro. After the window the delivery stays stored (findable by payment id) and support handles it. */
export const WHOP_CLAIM_DAYS = 365;
/** The database filter: the claim window plus a day of slack. Each claim's exact end is then applied in claimPendingForAccount (claimWindowEnd). */
export const WHOP_CLAIM_MAX_DAYS = WHOP_CLAIM_DAYS + 1;
const claimCutoff = (now: Date): string => new Date(now.getTime() - WHOP_CLAIM_MAX_DAYS * 86_400_000).toISOString();

/** WHEN A PENDING CLAIM STOPS BEING OPEN: 365 days after the payment was received, for EVERY plan (PM, 2026-11-17). PAID TIME IS NEVER FORFEITED (owner rule): a buyer whose period fully elapsed before they claimed
 *  still gets one full period from the claim (paidAt), so a window shorter than a year would have taken a paid month away from a monthly buyer who claimed on day 40. */
/** `_add` is accepted and ignored: the window no longer depends on the plan (kept so callers and pins that still pass it compile). */
export function claimWindowEnd(receivedAt: unknown, _add?: { months?: number; days?: number }): Date {
  const t = typeof receivedAt === 'string' ? Date.parse(receivedAt) : NaN;
  return new Date((Number.isFinite(t) ? t : 0) + WHOP_CLAIM_DAYS * 86_400_000);
}

/** One pending claim per payment id. The key is the table's primary key, so a second insert for the same payment is a harmless duplicate. */
export function pendingClaimHash(paymentId: string): string {
  return crypto.createHash('sha256').update(`whop-pending-claim:${paymentId}`).digest('hex');
}

/** Leaves a pending claim for a paid payment that could not be given to an account yet. Best effort: the delivery itself is already
 *  recorded, so a failure here is reported and swallowed, never turned into a failed webhook. */
export async function recordPendingClaim(sb: Admin, i: { paymentId: string; deliveryHash: string; payerEmail: string; reason: string }): Promise<{ ok: boolean; error?: unknown; /** true only when THIS call made the claim (not a repeat of one already on record) */ created?: boolean }> {
  const { error } = await sb.from(T.whop_webhook_events).insert({
    payload_hash: pendingClaimHash(i.paymentId),
    webhook_id: null,
    event: WHOP_PENDING_CLAIM_EVENT,
    resource_id: i.paymentId,
    body: { delivery_hash: i.deliveryHash, payer_email: i.payerEmail.trim().toLowerCase(), reason: i.reason },
  });
  if (error && error.code !== '23505') return { ok: false, error };
  return { ok: true, created: !error };
}

/** THE CLOCK A DELAYED GRANT COUNTS FROM: when the payment was RECEIVED, not when it was finally applied. A claim at sign-up or the hourly retry used to count the period from "now", so a buyer who paid
 *  on day 0 and signed up on day 20 got a full period from day 20 (up to a free period). The period runs from the delivery's own received_at (never later than now, never an unparseable value).
 *  BUT PAID TIME IS NEVER FORFEITED (owner rule): if the period that started at received_at has ALREADY FULLY ELAPSED by now, the buyer paid and never had access, so one full period is granted from now instead.
 *  A partly elapsed period counts from received_at. `add` is the plan's length. */
export function paidAt(receivedAt: unknown, now: Date, add?: { months?: number; days?: number }): Date {
  const t = typeof receivedAt === 'string' ? Date.parse(receivedAt) : NaN;
  if (!(Number.isFinite(t) && t <= now.getTime())) return now;
  const received = new Date(t);
  if (add && extendedPeriodEnd(null, received, add).getTime() <= now.getTime()) return now;
  return received;
}

/** For a delivery the route has already RECORDED once (a 23505 on the hash): true when nothing exists that would carry the payment forward - no applied marker, no pending claim, no retry row. Then the
 *  first delivery died between the record and the grant (a failed cleanup delete, a timeout, a kill) and the replay must be processed, not answered "replay". null = the read failed (answer 500, stay retryable). */
export async function replayNeedsReprocess(sb: Admin, paymentId: string): Promise<boolean | null> {
  const { data, error } = await sb.from(T.whop_webhook_events).select('payload_hash, body')
    .in('payload_hash', [appliedHash(paymentId), pendingClaimHash(paymentId), retryHash(paymentId)]).limit(3);
  if (error) return null;
  /* An applied marker stamped state 'failed' says the grant did NOT happen (A1c): it does not carry the payment, so it does not make a replay a replay. */
  const carrying = (data ?? []).filter(r => !(r.payload_hash === appliedHash(paymentId) && typeof r.body === 'object' && r.body !== null && (r.body as { state?: unknown }).state === 'failed'));
  return carrying.length === 0;
}

export type GrantResult =
  | { kind: 'granted'; plan: string; periodEnd: Date }
  | { kind: 'review'; reason: string }
  | { kind: 'error'; what: string; err: unknown };

/** Pro for one account from one decided payment. */
export async function grantToAccount(sb: Admin, accountId: string, d: { plan: string; add: { months?: number; days?: number } }, now: Date = new Date()): Promise<GrantResult> {
  /* ATOMIC FIRST (#1413): one statement under the row lock, so two different payments for one account both count. Where the function is not on this database yet, fall through
     to the read-compute-write below rather than fail a paid grant. */
  const atomic = await extendSubscription(sb, { userId: accountId, add: d.add, plan: d.plan, provider: 'whop', now });
  /* BB1: a new period (renewal or new payment) always clears the cancel mark: it renews, so it keeps the 48 h. */
  if (atomic.kind === 'granted') { await writeCancelMark(sb, accountId, false); return { kind: 'granted', plan: d.plan, periodEnd: atomic.periodEnd }; }
  if (atomic.kind === 'admin_grant') return { kind: 'review', reason: 'account_has_admin_grant' };
  if (atomic.kind === 'error') return { kind: 'error', what: 'subscription extend', err: atomic.err };
  const { data: stored, error: storedErr } = await sb
    .from(T.user_subscriptions)
    .select('role, current_period_end, billing_provider')
    .eq('user_id', accountId)
    .maybeSingle();
  if (storedErr) return { kind: 'error', what: 'stored-subscription read', err: storedErr };
  // An admin grant (Pro with no end date, no processor) is not time-limited. A payment must not turn it into one.
  if (stored?.role === 'pro' && !stored.current_period_end && !stored.billing_provider) return { kind: 'review', reason: 'account_has_admin_grant' };

  // Counted from the later of now and the stored end: a renewal never loses days already paid for, and a lapsed account counts from now.
  // An end date that is already later than this one is therefore never shortened.
  const periodEnd = extendedPeriodEnd(stored?.current_period_end as string | null | undefined, now, d.add);
  const row = {
    user_id: accountId,
    role: 'pro',
    current_period_end: periodEnd.toISOString(),
    billing_provider: 'whop',
    updated_at: now.toISOString(),
  };
  let { error: writeErr } = await sb.from(T.user_subscriptions).upsert({ ...row, plan: d.plan }, { onConflict: 'user_id' });
  // `plan` is the one OPTIONAL column (migration 20261001h). If the database does not have it yet, the grant must still succeed with the
  // plan simply not recorded - "paid and not Pro" is the failure to avoid. Only a complaint about THAT column triggers the retry.
  if (writeErr && /plan/.test(writeErr.message ?? '') && /column|PGRST204|schema cache/i.test(`${writeErr.code ?? ''} ${writeErr.message ?? ''}`)) {
    ({ error: writeErr } = await sb.from(T.user_subscriptions).upsert(row, { onConflict: 'user_id' }));
  }
  if (writeErr) return { kind: 'error', what: 'subscription write', err: writeErr };
  await writeCancelMark(sb, accountId, false);   // BB1: a new period clears the cancel mark
  return { kind: 'granted', plan: d.plan, periodEnd };
}

/** grantToAccount behind the APPLIED MARKER: the marker is written first, and only the writer that creates it may grant. A duplicate means
 *  this payment was already applied (by any path); nothing is written. If the grant does not happen, the marker is removed again. */
/** A marker whose cleanup failed is stamped `state: 'failed'` (see grantOnce): it records "this payment was NOT granted", so the next attempt may take it over. Only a marker in that state is ever taken over; a marker without it
 *  (every grant that succeeded, and every row written before this change) still means "applied". The takeover deletes the failed marker WITH THE STATE IN THE FILTER and then runs the normal insert, so the unique key still
 *  decides which of two racing retries grants: the other gets "already applied". */
async function takeOverFailedMarker(sb: Admin, marker: string): Promise<void> {
  const { data } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', marker).maybeSingle();
  const state = data && typeof data.body === 'object' && data.body !== null ? (data.body as { state?: unknown }).state : undefined;
  if (state !== 'failed') return;
  await sb.from(T.whop_webhook_events).delete().eq('payload_hash', marker).eq('body->>state', 'failed');
}

export async function grantOnce(sb: Admin, paymentId: string, accountId: string, d: { plan: string; add: { months?: number; days?: number }; membershipId?: string | null; renewsAt?: string | null; paidAtMs?: number | null }, now: Date = new Date()): Promise<GrantResult | { kind: 'already_applied' }> {
  const marker = appliedHash(paymentId);
  const writeMarker = () => sb.from(T.whop_webhook_events).insert({
    payload_hash: marker,
    webhook_id: null,
    event: WHOP_APPLIED_EVENT,
    resource_id: paymentId,
    body: { account_id: accountId, plan: d.plan, applied_at: now.toISOString() },
  });
  let { error: lockErr } = await writeMarker();
  if (lockErr && lockErr.code === '23505') {
    /* A marker from an earlier attempt whose grant failed AND whose cleanup failed carries state 'failed': clear it and try the insert once more. Any other marker means applied. */
    await takeOverFailedMarker(sb, marker);
    ({ error: lockErr } = await writeMarker());
  }
  if (lockErr) {
    if (lockErr.code === '23505') return { kind: 'already_applied' };
    return { kind: 'error', what: 'applied-marker write', err: lockErr };
  }
  /* A payment matched to the link's renewal_seen (same account and plan, renewalCoversPayment, stored end at least `to`) writes its
     applied marker and consumes the mark without extending the period. */
  if (d.membershipId && d.paidAtMs != null) {
    const { data: linkRow } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', membershipHash(d.membershipId)).maybeSingle();
    const link = linkRow?.body as MembershipLinkBody | null | undefined;
    if (link?.account_id === accountId && link.renewal_seen?.plan === d.plan && renewalCoversPayment(link.renewal_seen, d.paidAtMs)) {
      const { data: sub } = await sb.from(T.user_subscriptions).select('role, current_period_end').eq('user_id', accountId).maybeSingle();
      const end = Date.parse((sub?.current_period_end as string | null | undefined) ?? '');
      if (sub?.role === 'pro' && Number.isFinite(end) && end >= Date.parse(link.renewal_seen.to) - 60_000) {
        /* The mark is written once more if the first write did not take, then reported; the grant result is the same either way. */
        const mark = { ...link.renewal_seen, consumed_by: paymentId };
        if (!(await setLinkField(sb, d.membershipId, 'renewal_seen', mark)) && !(await setLinkField(sb, d.membershipId, 'renewal_seen', mark))) {
          apiError('whop/grant', new Error(`renewal mark not written after a payment for account ${logId(accountId)}`));
        }
        if (d.renewsAt) await recordRenewsAt(sb, d.membershipId, d.renewsAt);
        return { kind: 'granted', plan: d.plan, periodEnd: new Date(end) };
      }
    }
  }
  const res = await grantToAccount(sb, accountId, d, now);
  if (res.kind !== 'granted') {
    let { error: unlockErr } = await sb.from(T.whop_webhook_events).delete().eq('payload_hash', marker);
    if (unlockErr) ({ error: unlockErr } = await sb.from(T.whop_webhook_events).delete().eq('payload_hash', marker));   // one more try
    if (unlockErr) {
      /* THE DELETE FAILED TWICE: say on the marker itself that this payment was NOT granted, so the next retry (Whop's, the hourly one, the sign-up claim) can take it over instead of being told "already applied" for ever (A1c). */
      const { error: stampErr } = await sb.from(T.whop_webhook_events).update({ body: { account_id: accountId, plan: d.plan, applied_at: now.toISOString(), state: 'failed' } }).eq('payload_hash', marker);
      if (!stampErr) unlockErr = null;
    }
    /* QA on #1643: if this delete fails too, the marker stays and every later attempt (a Whop retry, the hourly retry, the sign-up claim) is
       answered "already applied" while the buyer has no Pro. That cannot fix itself, so it is reported for a person with the payment id. */
    if (unlockErr) apiError('whop/grant', new Error(`NEEDS MANUAL REVIEW: payment ${paymentId} was NOT granted (${res.kind}) and its applied marker could not be removed - every retry will now say "already applied". Delete the lhq.applied row for this payment after checking: ${unlockErr.message}`));
    return res;
  }
  /* The membership link (#1630 Step 1), written only after a grant actually happened and only for a body that carried a membership id.
     Best effort BY DESIGN: this row buys the cancel STATE, and a paid customer with no cancel state is a worse product than a paid
     customer with one - but a paid customer with no PRO is the failure that matters, and that has already succeeded by this line. So a
     failure here is reported and swallowed; it never turns a successful grant into an error. */
  if (d.membershipId) {
    const link = await recordMembershipLink(sb, { membershipId: d.membershipId, accountId, plan: d.plan });
    if (!link.ok) apiError('whop/grant', new Error(`payment ${paymentId} granted, but its membership ${d.membershipId} could not be linked - the cancel state will be unavailable for this account: ${(link.error as { message?: string })?.message ?? String(link.error)}`));
    // Whop's next charge date, when the payment body carries it: kept on the link for Settings ("Renews ..."). Best effort, display only.
    else if (d.renewsAt) await recordRenewsAt(sb, d.membershipId, d.renewsAt);
  }
  /* #1630: A FOUNDING PAYMENT TAKES ITS PERSON'S FOUNDING PLACE, in the step that grants it (security review of 2026-12-25: the cap was never
     written). One place per person, whatever the plan switches, renewals or repeated deliveries (lib/foundingSeats.ts takeFoundingPlace). A
     buyer is never refused after paying: past place 50 the payment still grants and keeps its price, and the alert below asks for the two
     founding plans to be closed on Whop (N4). Best effort like the link above: the grant has already succeeded. */
  if (d.plan.startsWith('founding_')) {
    const place = await takeFoundingPlace(sb, accountId);
    if (place === 'error') apiError('whop/grant', new Error(`payment ${paymentId} granted on a founding plan, but its founding place could not be written: the count is now one short`));
    /* N4: on every NEW place at or past FOUNDING_SEATS (two payments at the same moment can both read 51, so not "exactly 50"; a renewal or a
       switch writes no new place and says nothing): hide the two founding plans on Whop, and tell the operations recipients either way. A new
       place past 50 is a stranger with a saved founding checkout: accepted (they keep what they paid), and each one sends this email again. */
    /* A test or owner account's place is written excluded and counts for nothing, so it never sends the "places full" email or hides the plans (PM, 26 Dec). */
    const excluded = excludedAccountIds().includes(accountId);
    const taken = place === 'new' && !excluded ? await foundingSeatsTaken(sb) : null;
    // A count that cannot be read after a new place is reported too: it may be the one that fills the places.
    if (place === 'new' && !excluded && taken === null) apiError('whop/grant', new Error(`payment ${paymentId}: a new founding place was written but the count could not be read - check whether the founding places are full`));
    if (taken !== null && taken >= FOUNDING_SEATS) {
      // Loaded here, only on this rare path, so the grant's own imports stay as they were.
      const [{ hideFoundingPlans }, { sendFoundingPlacesAlertEmail }] = await Promise.all([import('@/lib/whopCancel'), import('@/lib/email')]);
      const hidden = await hideFoundingPlans();
      apiError('whop/grant', new Error(`FOUNDING PLACES FULL (${taken} of ${FOUNDING_SEATS}): the founding plans were ${hidden ? 'hidden on Whop' : 'NOT hidden on Whop - hide them by hand now'}`));
      await sendFoundingPlacesAlertEmail({ taken, seats: FOUNDING_SEATS, hidden });
    }
  }
  return res;
}

export type ApplyOutcome =
  | { kind: 'granted'; plan: string; periodEnd: Date }
  | { kind: 'ignored'; reason: string }
  | { kind: 'review'; reason: string; paymentId: string | null; claimError?: unknown; /** The payer is to be told once that Pro is waiting (set only when this delivery made the pending claim). */ tellPayer?: { email: string; why: 'no_account' | 'unconfirmed' } }
  | { kind: 'error'; what: string; err: unknown };

/** Everything after a delivery is RECORDED, in one place for the webhook and the hourly retry, so the two can never apply different rules.
 *  The order of reads and writes is the webhook's own, unchanged: decision, company, earliest delivery for this payment, account by email,
 *  account read, email match, confirmed email, then the grant behind the applied marker. Returns what happened; the caller answers and reports. */
export async function applyWhopDelivery(
  sb: Admin,
  i: { event: Record<string, unknown>; payloadHash: string; eventName: string | null },
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
  /** The stored delivery's received_at for a LATE application (a replay of a delivery that died, the hourly retry): the period counts from it (see paidAt). Omitted for a live delivery. */
  receivedAt?: unknown,
): Promise<ApplyOutcome> {
  const payment = readWhopPayment(i.event);
  const decision = decideWhopEvent(i.event, env, () => payment);
  if (decision.kind === 'ignore') return { kind: 'ignored', reason: decision.reason };
  if (decision.kind === 'review') return { kind: 'review', reason: decision.reason, paymentId: payment?.paymentId ?? null };

  const paymentId = decision.paymentId;
  if (payment && !whopCompanyMatches(payment, env.WHOP_COMPANY_ID)) return { kind: 'review', reason: 'company_does_not_match', paymentId };

  // One payment is counted once, even if Whop sends it again with a different body: the EARLIEST recorded row for this payment id and event is
  // the one that may grant; every other is a repeat. Two deliveries racing agree on which is earliest.
  const { data: earliest, error: earliestErr } = await sb
    .from(T.whop_webhook_events)
    .select('payload_hash')
    .eq('event', i.eventName ?? '').eq('resource_id', paymentId)
    .order('received_at', { ascending: true }).order('payload_hash', { ascending: true })
    .limit(1).maybeSingle();
  if (earliestErr) return { kind: 'error', what: 'earliest-payment read', err: earliestErr };
  if (earliest && earliest.payload_hash !== i.payloadHash) {
    /* A different body for a payment that is already on record. It is a repeat ONLY if the payment was actually applied. If the earliest delivery was refused (no payer email, a plan the table did not know yet, a
       $0 first read) and nothing granted, a corrected re-send must be allowed to try: the applied marker, not the earliest row, is what keeps one payment from granting twice (grantOnce below). */
    const { data: applied, error: appliedErr } = await sb.from(T.whop_webhook_events).select('payload_hash').eq('payload_hash', appliedHash(paymentId)).maybeSingle();
    if (appliedErr) return { kind: 'error', what: 'applied-marker read', err: appliedErr };
    if (applied) return { kind: 'ignored', reason: 'payment_already_counted' };
  }

  /* A RENEWAL FOLLOWS THE MEMBERSHIP, NOT THE ADDRESS (money and access hunt, PM 2026-12-11). The first payment is matched to its account by the payer's email; from then on the membership link written at that grant
     says whose subscription this is. A customer who changed the sign-in email since (Change email), or whose account differs from the address typed at checkout, used to have the next renewal find nobody: a pending claim
     and a "Pro is waiting" email while Pro lapsed after the period they had paid for. Now a payment whose membership has a link row goes to that account when it still exists and is confirmed; with no link, or a link
     to an account that is gone or unconfirmed, the email lookup below decides exactly as before. */
  let accountId: string | null = null;
  let acct: Awaited<ReturnType<Admin['auth']['admin']['getUserById']>>['data'] | null = null;
  let viaLink = false;
  if (decision.membershipId) {
    const { data: linkRow, error: linkErr } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', membershipHash(decision.membershipId)).maybeSingle();
    if (linkErr) return { kind: 'error', what: 'membership link read', err: linkErr };
    const linkedId = (linkRow?.body as MembershipLinkBody | null | undefined)?.account_id;
    if (typeof linkedId === 'string' && linkedId) {
      const { data: linkedUser, error: linkedUserErr } = await sb.auth.admin.getUserById(linkedId);
      if (linkedUserErr && !/not found/i.test(linkedUserErr.message ?? '')) return { kind: 'error', what: 'linked account read', err: linkedUserErr };
      if (linkedUser?.user && linkedUser.user.email_confirmed_at) { accountId = linkedId; acct = linkedUser; viaLink = true; }
    }
  }
  /* A PAYMENT MADE ON /upgrade NAMES ITS ACCOUNT (#1630 item 37, 142y). The checkout carried the account id and a signature only this server can make (lib/whopAccountBinding.ts); with a valid one the payment goes
     to that account, whatever address the payer typed or was signed in to Whop with. A missing, wrong or forged signature is simply no binding, and the email rule below decides exactly as before. The account must
     still exist and have a confirmed address, the same bar as the other two routes in. */
  if (!accountId && bindingEnabled(env)) {   // dormant unless WHOP_ACCOUNT_BINDING is on: any lhq_* metadata is ignored and the email rule decides
    const paidMs = payment?.paidAt ? Date.parse(payment.paidAt) : NaN;
    const boundId = verifiedBinding(payment?.metadata, Number.isFinite(paidMs) ? paidMs : now.getTime(), env);
    if (boundId) {
      const { data: boundUser, error: boundErr } = await sb.auth.admin.getUserById(boundId);
      if (boundErr && !/not found/i.test(boundErr.message ?? '')) return { kind: 'error', what: 'bound account read', err: boundErr };
      if (boundUser?.user && boundUser.user.email_confirmed_at) { accountId = boundId; acct = boundUser; viaLink = true; }
    }
  }
  if (!accountId) {
    // Same prefix switch as lib/tables.ts: the function that exists on prod is not the one that exists on dev (qa uses the dev database).
    const fn = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_user_id_by_email' : 'lhq_user_id_by_email';
    const { data: idByEmail, error: idErr } = await sb.rpc(fn, { p_email: decision.payerEmail });
    if (idErr) return { kind: 'error', what: 'account lookup by email', err: idErr };
    if (typeof idByEmail !== 'string' || !idByEmail) {
      // Paid, for one of our plans, and nobody to give it to YET: leave a pending claim (claimed at sign-up / sign-in by the same rules).
      const r = await recordPendingClaim(sb, { paymentId, deliveryHash: i.payloadHash, payerEmail: decision.payerEmail, reason: 'no_account_for_payer_email' });
      return { kind: 'review', reason: 'no_account_for_payer_email', paymentId, claimError: r.ok ? undefined : r.error, ...(r.created ? { tellPayer: { email: decision.payerEmail, why: 'no_account' as const } } : {}) };
    }
    accountId = idByEmail;
    const { data: byEmailUser, error: acctErr } = await sb.auth.admin.getUserById(accountId);
    if (acctErr && !/not found/i.test(acctErr.message ?? '')) return { kind: 'error', what: 'account read', err: acctErr };
    acct = byEmailUser;
  }
  if (!acct?.user) return { kind: 'review', reason: 'account_not_found', paymentId };
  if (!viaLink && !payerOwnsAccount(decision.payerEmail, acct.user.email)) return { kind: 'review', reason: 'payer_email_does_not_match_account', paymentId };
  // Only a confirmed address can receive a payment's Pro (an unconfirmed sign-up could be someone squatting the address).
  if (!acct.user.email_confirmed_at) {
    const r = await recordPendingClaim(sb, { paymentId, deliveryHash: i.payloadHash, payerEmail: decision.payerEmail, reason: 'account_email_not_confirmed' });
    return { kind: 'review', reason: 'account_email_not_confirmed', paymentId, claimError: r.ok ? undefined : r.error, ...(r.created ? { tellPayer: { email: decision.payerEmail, why: 'unconfirmed' as const } } : {}) };
  }

  /* THE PERIOD COUNTS FROM THE PAYMENT, NOT FROM THE DELIVERY (same hunt): Whop retries a failed delivery for up to 71 hours, and a renewal delivered late used to count from the day it arrived, so the customer lost
     those hours at the end of the period they paid for. The payment's own paid time is used when the body carries one and it is not in the future; paidAt() still never forfeits paid time (a period that has fully elapsed
     counts from now), and a replay counts from the payment's time, else from the stored receipt, as before. */
  const countFrom = paidAt(payment?.paidAt ?? receivedAt, now, decision.add);
  const paidMsForCheck = payment?.paidAt ? Date.parse(payment.paidAt) : NaN;
  const res = await grantOnce(sb, paymentId, accountId, { ...decision, renewsAt: paymentRenewsAt(i.event), paidAtMs: Number.isFinite(paidMsForCheck) ? paidMsForCheck : null }, countFrom);
  if (res.kind === 'granted') {
    await reportChargeOnReplacedMembership(sb, accountId, decision.membershipId, Number.isFinite(paidMsForCheck) ? paidMsForCheck : now.getTime());
    if (paymentRenews(i.event, env) === true) await stopSupersededMemberships(sb, accountId, decision.membershipId, env).catch((e) => apiError('whop/grant', e));
    return { kind: 'granted', plan: res.plan, periodEnd: res.periodEnd };
  }
  if (res.kind === 'already_applied') return { kind: 'ignored', reason: 'payment_already_applied' };
  if (res.kind === 'review') return { kind: 'review', reason: res.reason, paymentId };
  return { kind: 'error', what: res.what, err: res.err };
}

/** Leaves (or keeps) the retry row for a paid delivery refused for a settings reason. Best effort, like a pending claim: the delivery itself is
 *  already recorded. A second refusal of the same payment is a harmless duplicate. */
export async function recordRetry(sb: Admin, i: { paymentId: string; deliveryHash: string; reason: string; firstRefusedAt?: string; attempts?: number }, now: Date = new Date()): Promise<{ ok: boolean; error?: unknown }> {
  const { error } = await sb.from(T.whop_webhook_events).insert({
    payload_hash: retryHash(i.paymentId),
    webhook_id: null,
    event: WHOP_RETRY_EVENT,
    resource_id: i.paymentId,
    body: { delivery_hash: i.deliveryHash, reason: i.reason, first_refused_at: i.firstRefusedAt ?? now.toISOString(), attempts: i.attempts ?? 0, last_tried_at: i.attempts ? now.toISOString() : null },
  });
  if (error && error.code !== '23505') return { ok: false, error };
  return { ok: true };
}

export interface RetrySummary {
  checked: number; granted: number; stillRefused: number; gaveUp: number; handedOff: number; errors: number;
  /** One line per payment that needs a person (handed off, given up) or failed. Payment ids and reasons only: never an email. */
  notes: string[];
}

/** The hourly retry (#1630 GO-LIVE 3). Each retry row is TAKEN by deleting it (one winner if two runs overlap), the stored delivery is run
 *  through applyWhopDelivery, and then:
 *    granted                              done (the row stays deleted)
 *    refused again for a settings reason  the row is put back with attempts + 1, until WHOP_RETRY_DAYS after the first refusal
 *    refused for any other reason         handed off: reported, not retried (e.g. no account yet: the pending claim takes it from here)
 *    a read or write failed               the row is put back unchanged, so the next hour tries again
 *  Past WHOP_RETRY_DAYS the row is dropped and reported ("gave up"). */
export async function retryRefusedWhopDeliveries(sb: Admin, env: Record<string, string | undefined> = process.env, now: Date = new Date()): Promise<RetrySummary> {
  const out: RetrySummary = { checked: 0, granted: 0, stillRefused: 0, gaveUp: 0, handedOff: 0, errors: 0, notes: [] };
  const { data: rows, error } = await sb
    .from(T.whop_webhook_events)
    .select('payload_hash, resource_id, body, received_at')
    .eq('event', WHOP_RETRY_EVENT)
    .order('received_at', { ascending: true })
    .limit(RETRY_BATCH);
  if (error) { out.errors++; out.notes.push('retry list read failed'); return out; }

  for (const row of rows ?? []) {
    out.checked++;
    const hash = String(row.payload_hash);
    const paymentId = typeof row.resource_id === 'string' ? row.resource_id : '';
    const rb = (typeof row.body === 'object' && row.body !== null ? row.body : {}) as { delivery_hash?: unknown; reason?: unknown; first_refused_at?: unknown; attempts?: unknown };
    const deliveryHash = typeof rb.delivery_hash === 'string' ? rb.delivery_hash : '';
    const firstRefusedAt = typeof rb.first_refused_at === 'string' ? rb.first_refused_at : String(row.received_at ?? now.toISOString());
    const attempts = typeof rb.attempts === 'number' && Number.isFinite(rb.attempts) ? rb.attempts : 0;
    const lastReason = typeof rb.reason === 'string' ? rb.reason : 'unknown';

    // Take the row. Only the run whose delete removes it goes on.
    const { data: removed, error: delErr } = await sb.from(T.whop_webhook_events).delete().eq('payload_hash', hash).select('payload_hash');
    if (delErr) { out.errors++; out.notes.push(`payment ${paymentId}: retry row could not be taken`); continue; }
    if (!removed || removed.length === 0) continue;
    const putBack = (reason: string, nextAttempts: number) =>
      paymentId && deliveryHash ? recordRetry(sb, { paymentId, deliveryHash, reason, firstRefusedAt, attempts: nextAttempts }, now) : Promise.resolve({ ok: false });

    const first = Date.parse(firstRefusedAt);
    if (Number.isFinite(first) && now.getTime() - first > WHOP_RETRY_DAYS * 86_400_000) {
      out.gaveUp++; out.notes.push(`payment ${paymentId}: gave up after ${WHOP_RETRY_DAYS} days, still ${lastReason}`);
      continue;
    }
    if (!paymentId || !deliveryHash) { out.errors++; out.notes.push(`payment ${paymentId || '(none)'}: retry row has no delivery`); continue; }

    const { data: delivery, error: readErr } = await sb.from(T.whop_webhook_events).select('payload_hash, event, body, received_at').eq('payload_hash', deliveryHash).maybeSingle();
    if (readErr) { await putBack(lastReason, attempts); out.errors++; out.notes.push(`payment ${paymentId}: stored delivery read failed`); continue; }
    if (!delivery || typeof delivery.body !== 'object' || delivery.body === null) { out.errors++; out.notes.push(`payment ${paymentId}: stored delivery missing`); continue; }

    const outcome = await applyWhopDelivery(sb, { event: delivery.body as Record<string, unknown>, payloadHash: String(delivery.payload_hash), eventName: typeof delivery.event === 'string' ? delivery.event : null }, env, now, delivery.received_at);
    if (outcome.kind === 'granted') { out.granted++; out.notes.push(`payment ${paymentId}: granted ${outcome.plan} on retry ${attempts + 1}`); continue; }
    if (outcome.kind === 'error') { await putBack(lastReason, attempts); out.errors++; out.notes.push(`payment ${paymentId}: ${outcome.what} failed, will retry`); continue; }
    if (outcome.kind === 'review' && isSettingsRefusal(outcome.reason)) { await putBack(outcome.reason, attempts + 1); out.stillRefused++; continue; }
    out.handedOff++;
    out.notes.push(`payment ${paymentId}: ${outcome.kind === 'review' ? 'needs review, ' : ''}${outcome.reason}`);
  }
  return out;
}

export interface ClaimResult { granted: number; refused: string[]; error?: unknown }

/** Called for a signed-in account with a CONFIRMED email. Grants every pending paid Whop payment for that email, once each. */
/** ANY TRACE OF A PAYMENT IN OUR OWN RECORDS (account deletion, X5): a payment applied to this account, a claim waiting for this address (of any age),
 *  or a stored Whop delivery that names this address as the payer (data.customer_email or data.user.email, as lib/whopEntitlement.ts reads them).
 *  true when one exists, false when none does, and true when a read fails: an unread record counts as a trace. */
export async function paymentTraceInRecords(sb: Admin, accountId: string, email: string | null | undefined): Promise<boolean> {
  try {
    const one = async (q: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<boolean> => { const { data, error } = await q; return !!error || (data ?? []).length > 0; };
    const ev = () => sb.from(T.whop_webhook_events).select('payload_hash');
    if (await one(ev().eq('event', WHOP_APPLIED_EVENT).eq('body->>account_id', accountId).limit(1))) return true;
    const raw = (email ?? '').trim();
    if (!raw) return false;
    /* Whop's bodies keep the address as typed: compared without regard to case, the pattern's own wildcards escaped so "a_b" matches only "a_b". */
    const exact = raw.replace(/[\\%_]/g, (c) => `\\${c}`);
    if (await one(ev().eq('event', WHOP_PENDING_CLAIM_EVENT).eq('body->>payer_email', raw.toLowerCase()).limit(1))) return true;
    if (await one(ev().ilike('body->data->>customer_email', exact).limit(1))) return true;
    return await one(ev().ilike('body->data->user->>email', exact).limit(1));
  } catch {
    return true;
  }
}

/** Whether any pending claim is waiting for this email: true / false, or null when the read failed (the caller then takes the full path).
 *  Lets /api/whop/claim skip asking Auth on the page loads where there is nothing to claim, which is nearly all of them (#1397). */
export async function hasPendingClaim(sb: Admin, email: string): Promise<boolean | null> {
  const e = email.trim().toLowerCase();
  if (!e) return false;
  const { data, error } = await sb
    .from(T.whop_webhook_events)
    .select('payload_hash')
    .eq('event', WHOP_PENDING_CLAIM_EVENT)
    .eq('body->>payer_email', e)
    .gte('received_at', claimCutoff(new Date()))
    .limit(1);
  if (error) return null;
  return (data ?? []).length > 0;
}

export async function claimPendingForAccount(
  sb: Admin,
  i: { userId: string; email: string },
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
): Promise<ClaimResult> {
  const email = i.email.trim().toLowerCase();
  const out: ClaimResult = { granted: 0, refused: [] };
  if (!email) return out;

  const { data: pending, error } = await sb
    .from(T.whop_webhook_events)
    .select('payload_hash, resource_id, body')
    .eq('event', WHOP_PENDING_CLAIM_EVENT)
    .eq('body->>payer_email', email)
    .gte('received_at', claimCutoff(now))
    .limit(10);
  if (error) return { ...out, error };

  for (const p of pending ?? []) {
    /* THE CLAIM'S OWN WINDOW, BEFORE THE ROW IS TAKEN: the plan's paid period (min 30 days) from the payment's received time. An expired claim is left exactly as it is (not deleted, not granted). */
    {
      const pbEarly = (typeof p.body === 'object' && p.body !== null ? p.body : {}) as { delivery_hash?: unknown };
      let windowEnd: Date | null = null;   // unknown (delivery unreadable, or no valid received_at): not judged here, the checks below answer as before
      if (typeof pbEarly.delivery_hash === 'string') {
        const { data: o } = await sb.from(T.whop_webhook_events).select('body, received_at').eq('payload_hash', pbEarly.delivery_hash).maybeSingle();
        if (o && typeof o.body === 'object' && o.body !== null) {
          if (typeof o.received_at === 'string' && Number.isFinite(Date.parse(o.received_at))) windowEnd = claimWindowEnd(o.received_at);
        }
      }
      if (windowEnd && now.getTime() > windowEnd.getTime()) { out.refused.push('claim_window_closed'); continue; }
    }
    const hash = String(p.payload_hash);
    const paymentId = typeof p.resource_id === 'string' ? p.resource_id : '';
    const pb = (typeof p.body === 'object' && p.body !== null ? p.body : {}) as { delivery_hash?: unknown; payer_email?: unknown; reason?: unknown };
    // Put back EXACTLY as it was found: under the row's OWN payer email, never the caller's. If a claim is ever read for the wrong account
    // (the email filter above is relaxed by mistake), restoring it under the caller's address would hand someone else's payment to them.
    const ownEmail = typeof pb.payer_email === 'string' ? pb.payer_email : '';
    const put = async (reason: string) => { if (paymentId && ownEmail && typeof pb.delivery_hash === 'string') await recordPendingClaim(sb, { paymentId, deliveryHash: pb.delivery_hash, payerEmail: ownEmail, reason }); };

    // Take the claim. Only the caller whose delete removes the row goes on. KNOWN LIMIT: the delete is the lock, so a crash between this delete
    // and the grant below (the process dying, not an error, which puts the row back) loses the claim. Rare and bounded to one payment;
    // the delivery itself stays stored, so it can be found by payment id.
    const { data: removed, error: delErr } = await sb.from(T.whop_webhook_events).delete().eq('payload_hash', hash).select('payload_hash');
    if (delErr) { out.error = delErr; continue; }
    if (!removed || removed.length === 0) continue;

    if (typeof pb.delivery_hash !== 'string') { out.refused.push('pending_claim_has_no_delivery'); continue; }
    const { data: orig, error: origErr } = await sb.from(T.whop_webhook_events).select('body, received_at').eq('payload_hash', pb.delivery_hash).maybeSingle();
    if (origErr || !orig || typeof orig.body !== 'object' || orig.body === null) { await put(String(pb.reason ?? 'unknown')); out.refused.push('delivery_not_readable'); continue; }
    const event = orig.body as Record<string, unknown>;

    // The SAME rules as the webhook, applied to the stored delivery now (plan table, paid, amount above zero, USD, company).
    const decision = decideWhopEvent(event, env);
    const payment = readWhopPayment(event);
    if (decision.kind !== 'grant' || (payment && !whopCompanyMatches(payment, env.WHOP_COMPANY_ID))) {
      await put(String(pb.reason ?? 'unknown'));
      out.refused.push(decision.kind === 'grant' ? 'company_does_not_match' : decision.reason);
      continue;
    }
    // The pending row is found by email, but the delivery is the authority: it must name THIS account's email.
    if (decision.payerEmail !== email) { await put(String(pb.reason ?? 'unknown')); out.refused.push('payer_email_changed'); continue; }

    const res = await grantOnce(sb, decision.paymentId, i.userId, { ...decision, renewsAt: paymentRenewsAt(event) }, paidAt(orig.received_at, now, decision.add));
    if (res.kind === 'granted') {
      out.granted++;
      const paidMs = payment?.paidAt ? Date.parse(payment.paidAt) : NaN;
      await reportChargeOnReplacedMembership(sb, i.userId, decision.membershipId, Number.isFinite(paidMs) ? paidMs : now.getTime());
      // The same step as the webhook path (applyWhopDelivery): a renewing plan stops the account's older open memberships at their period end.
      if (paymentRenews(event, env) === true) await stopSupersededMemberships(sb, i.userId, decision.membershipId, env).catch((e) => apiError('whop/grant', e));
      continue;
    }
    // Already applied by another path (the webhook or the hourly retry): the claim is spent, so it is NOT put back.
    if (res.kind === 'already_applied') continue;
    await put(String(pb.reason ?? 'unknown')); // nothing was granted: keep the claim so it is not lost
    if (res.kind === 'review') out.refused.push(res.reason); else out.error = res.err;
  }
  return out;
}
