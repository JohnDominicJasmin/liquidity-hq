/* SERVER ONLY. Two billing steps run from the hourly app/api/ai-refunds/retry route, in small batches with a deadline. Every
 * Whop call and the alert are injectable, for tests on a fake client.
 *
 * checkLapsedRenewals: Pro accounts whose stored paid end passed within PAID_GRACE_MS. For each, the newest linked, not-cancelled
 * memberships are read from Whop; one that meets the conditions in the loop below sets a new stored end and a renewal_seen mark on its link
 * (read by lib/whopGrant.ts grantOnce). Otherwise nothing is written. An account with no answer is reported to the operations recipients once,
 * near the end of PAID_GRACE_MS.
 *
 * retryOwedStops: memberships whose link carries stop_owed (written by lib/whopGrant.ts stopSupersededMemberships) are set to cancel at
 * period end, subject to the checks in the loop. The operations recipients are told at the second refusal and when a stop is dropped. */
import type { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { logId } from './logId.ts';
import { PAID_GRACE_MS } from './paidPeriod.ts';
import { extendedPeriodEnd } from './subscriptionPeriod.ts';
import { whopPlanTable, whopTestPlanIds } from './whopEntitlement.ts';
import { WHOP_MEMBERSHIP_EVENT, recordCancelState, setLinkField, type MembershipLinkBody, type RenewalSeen, type StopOwed } from './whopGrant.ts';
import { setWhopCancelAtPeriodEnd, whopApiKey, whopMembershipBillingState, whopMembershipNow, whopTestMode, type WhopCancelResult, type WhopMembershipNow } from './whopCancel.ts';

type Admin = ReturnType<typeof getSupabaseAdmin>;
type Env = Record<string, string | undefined>;

export interface BillingCheckDeps {
  membershipNow: (membershipId: string) => Promise<WhopMembershipNow | null>;
  cancelAtPeriodEnd: (membershipId: string) => Promise<WhopCancelResult>;
  billingState: (membershipId: string) => Promise<'over' | 'billing' | 'unknown'>;
  alert: (subject: string, lines: string[]) => Promise<boolean>;
}

export function realBillingDeps(env: Env = process.env): BillingCheckDeps {
  return {
    /* 5 s a Whop call here (15 s elsewhere): this runs inside an hourly route that must answer within the host's 30 s, and a slow answer is simply asked again next hour. */
    membershipNow: (id) => whopMembershipNow(id, env, CALL_TIMEOUT_MS),
    cancelAtPeriodEnd: (id) => setWhopCancelAtPeriodEnd(id, true, env, CALL_TIMEOUT_MS),
    billingState: (id) => whopMembershipBillingState(id, env, CALL_TIMEOUT_MS),
    alert: async (subject, lines) => (await import('./email.ts')).sendBillingOpsAlertEmail({ subject, lines }),
  };
}

/** Accounts read per run, accounts asked of Whop per run (in turn, least recently asked first), and how near the 48 h end an unanswered check is
 *  reported and asked first (the job runs hourly, so the last two runs). */
export const RENEWAL_READ = 200;
export const RENEWAL_ASK = 10;
const LINK_GROUP = 50;
export const RENEWAL_ALERT_LEAD_MS = 2 * 60 * 60 * 1000;
export const STOP_BATCH = 10;
const CALL_TIMEOUT_MS = 5_000;
/** Slack on "Whop's end at most one period later": Whop's period end and ours can differ by the hours a renewal was charged early or late. */
const PERIOD_SLACK_MS = 7 * 86_400_000;

export type RenewalCheckResult = { read: number; asked: number; recorded: number; ended: number; unanswered: number; alerted: number; skipped?: 'no_whop' };

type LinkRow = { membershipId: string; body: MembershipLinkBody; receivedAt: string };

/** `deadline` is an epoch ms after which no new account is started. */
export async function checkLapsedRenewals(sb: Admin, deps: BillingCheckDeps, now: Date, deadline: number, env: Env = process.env): Promise<RenewalCheckResult | null> {
  const out: RenewalCheckResult = { read: 0, asked: 0, recorded: 0, ended: 0, unanswered: 0, alerted: 0 };
  if (!whopApiKey(env) || whopTestMode(env)) return { ...out, skipped: 'no_whop' };
  const nowMs = now.getTime();
  const { data, error } = await sb.from(T.user_subscriptions)
    .select('user_id, current_period_end')
    .eq('role', 'pro').eq('billing_provider', 'whop')
    .lt('current_period_end', now.toISOString())
    .gt('current_period_end', new Date(nowMs - PAID_GRACE_MS).toISOString())
    .order('current_period_end', { ascending: true })
    .limit(RENEWAL_READ);
  if (error) return null;
  const subs = (data ?? []).filter(r => typeof r.user_id === 'string' && r.user_id && Number.isFinite(Date.parse(r.current_period_end as string)));
  out.read = subs.length;
  if (subs.length === 0) return out;
  /* The links of these accounts, newest first per account; accounts without a not-cancelled link are not asked. */
  /* In groups of LINK_GROUP ids, so the request address stays short. */
  const ids = subs.map(r => r.user_id as string);
  const linkData: Array<{ resource_id: unknown; body: unknown; received_at: unknown }> = [];
  for (let i = 0; i < ids.length; i += LINK_GROUP) {
    const { data: part, error: linkErr } = await sb.from(T.whop_webhook_events).select('resource_id, body, received_at')
      .eq('event', WHOP_MEMBERSHIP_EVENT).in('body->>account_id', ids.slice(i, i + LINK_GROUP))
      .order('received_at', { ascending: false }).order('payload_hash', { ascending: false });
    if (linkErr) return null;
    linkData.push(...(part ?? []));
  }
  linkData.sort((x, y) => String(y.received_at).localeCompare(String(x.received_at)));
  const byAccount = new Map<string, LinkRow[]>();
  for (const r of linkData) {
    const body = r.body as MembershipLinkBody | null;
    if (typeof r.resource_id !== 'string' || !r.resource_id || !body?.account_id || body.cancel_at_period_end === true) continue;
    const list = byAccount.get(body.account_id) ?? [];
    list.push({ membershipId: r.resource_id, body, receivedAt: r.received_at as string });
    byAccount.set(body.account_id, list);
  }
  const askedAt = (l: LinkRow[]) => { const t = Date.parse(l[0].body.renewal_asked_at ?? ''); return Number.isFinite(t) ? t : 0; };
  const candidates = subs
    .map(r => ({ accountId: r.user_id as string, storedEnd: r.current_period_end as string, storedMs: Date.parse(r.current_period_end as string), open: (byAccount.get(r.user_id as string) ?? []).slice(0, 2) }))
    .filter(c => c.open.length > 0);
  out.ended += subs.length - candidates.length;
  /* IN TURN: the ones in their last two hours first (they may get the alert), then the least recently asked, then the oldest end. */
  const late = (c: { storedMs: number }) => nowMs >= c.storedMs + PAID_GRACE_MS - RENEWAL_ALERT_LEAD_MS;
  candidates.sort((x, y) => Number(late(y)) - Number(late(x)) || askedAt(x.open) - askedAt(y.open) || x.storedMs - y.storedMs);
  const table = whopPlanTable(env), testIds = new Set(whopTestPlanIds(env));
  for (const c of candidates.slice(0, RENEWAL_ASK)) {
    if (Date.now() > deadline) break;
    const { accountId, storedEnd, storedMs, open } = c;
    out.asked++;
    await setLinkField(sb, open[0].membershipId, 'renewal_asked_at', now.toISOString());
    let answered = false, recorded = false;
    for (const m of open) {
      const w = await deps.membershipNow(m.membershipId);
      if (!w) continue;
      answered = true;
      if (w.status !== 'active' || !w.renewalPeriodEnd) continue;
      /* Whop's plan id must be in the plan table, not a test plan, and the same plan as the link. */
      if (!w.planId || testIds.has(w.planId) || !Object.prototype.hasOwnProperty.call(table, w.planId) || table[w.planId].plan !== m.body.plan) continue;
      const add = table[w.planId].add;
      const periodMs = extendedPeriodEnd(storedEnd, new Date(storedMs), add).getTime() - storedMs;
      const whopEndMs = Date.parse(w.renewalPeriodEnd);
      /* Whop's end must be more than half a period and at most one period plus PERIOD_SLACK_MS past the stored end. */
      if (!(whopEndMs - storedMs > periodMs / 2 && whopEndMs <= storedMs + periodMs + PERIOD_SLACK_MS)) continue;
      /* New end: the later of the stored end and Whop's period start (else Whop's end minus one period), plus one period of the plan, as
         lhq_extend_subscription computes it, and lhq_extend_subscription_keep_trial too: that one adds trial time only to a payment made while the trial
         runs and no paid period is running, and a renewal has a paid period behind it and a trial that ended at the first payment, so for a renewal the two give the same end. */
      const whopStartMs = w.renewalPeriodStart ? Date.parse(w.renewalPeriodStart) : NaN;
      const whopStart = Number.isFinite(whopStartMs) ? new Date(whopStartMs) : new Date(whopEndMs - periodMs);
      const from = new Date(Math.max(storedMs, whopStart.getTime()));
      const toMs = extendedPeriodEnd(from.toISOString(), from, add).getTime();
      if (!(toMs > nowMs)) continue;
      const to = new Date(toMs).toISOString();
      /* The renewal_seen mark is written before the end, and removed again when the end is not moved. */
      const seen = await setLinkField(sb, m.membershipId, 'renewal_seen', { from: storedEnd, to, plan: m.body.plan ?? null, whop_start: whopStart.toISOString(), whop_end: new Date(whopEndMs).toISOString(), recorded_at: now.toISOString(), consumed_by: null } satisfies RenewalSeen);
      if (!seen) { console.error(`[whop-renewal] account ${logId(accountId)}, membership ${m.membershipId}: the renewal mark could not be written; next run tries again`); recorded = true; break; }
      /* Conditional on the stored end read above. */
      const { data: moved, error: moveErr } = await sb.from(T.user_subscriptions)
        .update({ current_period_end: to, updated_at: now.toISOString() })
        .eq('user_id', accountId).eq('current_period_end', storedEnd).eq('role', 'pro')
        .select('user_id');
      if (moveErr || !moved || moved.length === 0) {
        if (moveErr) console.error(`[whop-renewal] account ${logId(accountId)}: the paid end could not be written (${moveErr.message}); next run tries again`);
        await setLinkField(sb, m.membershipId, 'renewal_seen', null);
        recorded = true;
        break;
      }
      out.recorded++;
      recorded = true;
      break;
    }
    if (recorded) continue;
    if (answered) { out.ended++; continue; }   // Whop answered and nothing renewed: the plan ends as today
    out.unanswered++;
    /* Still unanswered in the last two hours before the 48 h end: told once for this paid end (the mark is on the newest open link). */
    if (late(c)) {
      if (open[0].body.renewal_alerted_for === storedEnd) continue;
      const sent = await deps.alert('a paid plan ends with Whop unanswered', [
        `Account ${logId(accountId)}: its paid time ended at ${storedEnd} and no renewal has been recorded. Whop did not answer the check for its memberships (${open.map(o => o.membershipId).join(', ')}).`,
        'Pro ends for this account at the end of the 48 hours unless a renewal arrives. Look the memberships up in Whop; if one renewed, its payment can be applied again from the ops page.',
      ]);
      if (sent) { await setLinkField(sb, open[0].membershipId, 'renewal_alerted_for', storedEnd); out.alerted++; }
    }
  }
  return out;
}

export type StopRetryResult = { checked: number; stopped: number; dropped: number; failed: number; alerted: number; skipped?: 'no_whop' };

/** The owed stops (see the header). */
export async function retryOwedStops(sb: Admin, deps: BillingCheckDeps, now: Date, deadline: number, env: Env = process.env): Promise<StopRetryResult | null> {
  const out: StopRetryResult = { checked: 0, stopped: 0, dropped: 0, failed: 0, alerted: 0 };
  if (!whopApiKey(env) || whopTestMode(env)) return { ...out, skipped: 'no_whop' };
  const { data, error } = await sb.from(T.whop_webhook_events).select('resource_id, body')
    .not('body->stop_owed->>paying_membership_id', 'is', null)
    .order('received_at', { ascending: true }).order('payload_hash', { ascending: true })
    .limit(STOP_BATCH);
  if (error) return null;
  for (const row of data ?? []) {
    if (Date.now() > deadline) break;
    const membershipId = row.resource_id as string;
    const body = row.body as MembershipLinkBody | null;
    const owed = body?.stop_owed as StopOwed | undefined;
    if (!membershipId || !body || !owed) continue;
    out.checked++;
    const clear = () => setLinkField(sb, membershipId, 'stop_owed', null);
    /* Cleared when the membership is already set to cancel, or after a Resume marked later than the stop (resumed_at). */
    if (body.cancel_at_period_end === true) { await clear(); out.dropped++; continue; }
    const resumedAt = Date.parse(body.resumed_at ?? '');
    if (Number.isFinite(resumedAt) && resumedAt > Date.parse(owed.since)) {
      await clear();
      out.dropped++;
      await deps.alert('an older plan was resumed by its customer', [`Account ${logId(owed.account_id)}: membership ${membershipId} was resumed by the customer after the plan ${owed.paying_membership_id} replaced it, so it was not stopped. Both may now bill.`]);
      continue;
    }
    /* The replacing membership must be one Whop still bills; 'over' drops the stop with an alert, 'unknown' waits for the next run. */
    const replacing = await deps.billingState(owed.paying_membership_id);
    if (replacing === 'unknown') continue;
    if (replacing === 'over') {
      await clear();
      out.dropped++;
      await deps.alert('an older plan was left running', [
        `Account ${logId(owed.account_id)}: the plan that replaced membership ${membershipId} (${owed.paying_membership_id}) can no longer be billed, so the older one was NOT stopped. Check both in Whop.`,
      ]);
      continue;
    }
    const r = await deps.cancelAtPeriodEnd(membershipId);
    if (r.ok) { await recordCancelState(sb, membershipId, true, now); await clear(); out.stopped++; continue; }
    if (r.ended && (await deps.billingState(membershipId)) === 'over') { await recordCancelState(sb, membershipId, true, now); await clear(); out.stopped++; continue; }
    const attempts = (owed.attempts ?? 1) + 1;
    out.failed++;
    let alerted = owed.alerted === true;
    if (attempts >= 2 && !alerted) {
      alerted = await deps.alert('an older plan could not be stopped', [
        `Account ${logId(owed.account_id)}: Whop refused, ${attempts} times, to stop membership ${membershipId} (last status ${r.status ?? 'none'}) after the plan ${owed.paying_membership_id} replaced it. It may bill again.`,
        'The hourly job keeps trying. To end it now, set that membership to cancel at the end of its period in Whop.',
      ]);
      if (alerted) out.alerted++;
    }
    await setLinkField(sb, membershipId, 'stop_owed', { ...owed, attempts, alerted, last_status: r.status ?? null } satisfies StopOwed);
  }
  return out;
}
