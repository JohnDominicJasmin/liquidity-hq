import { NextResponse } from 'next/server';
// Atomic daily-cap gate for every AI route (grok, grok-chat, briefing, and the
// one-shot tools: thesis-check, strategy-research, shadow-account,
// behavioral-bias, pine-script, hypotheses/[id]/analyze).
//
// Calls the `increment_ai_usage` Postgres function (see
// supabase/migrations/20260804c_atomic_ai_usage_increment.sql) instead of the
// old read-count-then-upsert pattern - that was a TOCTOU race: two concurrent
// requests could both read the same under-limit count and both pass the
// check before either write landed, exceeding the daily cap. The DB function
// does the check-and-increment as a single atomic UPDATE ... WHERE <col> <
// limit, so Postgres's row lock serializes concurrent callers.
//
// REFUNDS EXIST NOW, and this comment said the opposite until 2026-11-06. It read "No refund on a
// failed xAI call after a successful increment", which was the design until 20261023a added
// `refund_ai_usage` and #1956/#1965/#1978 wired `refundUsageColumn` into the routes.
//
// The rule, so the next reader does not have to infer it from four call sites: a reservation is
// given back when the user paid and got NOTHING, and is NOT given back once xAI has answered 2xx
// and billed us - unless the answer itself is unusable, which is a deliberate product decision
// (an empty body or an unreadable verdict refunds; see the grok route's BAD_ANSWER paths).
// `refund_ai_usage_impl` caps it at 20 refunds per user per UTC day.
import { AI_LIMITS, type ExtraTool, type UsageTier } from '@/lib/limits';
import { T } from '@/lib/tables';
import { logId } from '@/lib/logId';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { spendCapBlock, spendCapLabelKey, type SpendReason } from '@/lib/aiSpendCap';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { shuttingDown, noteGivenBackAtShutdown } from '@/lib/shutdownSignal';
import labelDefaults from '@/lib/labelDefaults.en.json';

// The ONLY place "what day is it" gets decided for daily-cap bucketing.
// Every route that checks or increments a cap must call this - never
// `new Date()` inline - so there is exactly one place to audit for the abuse
// case this exists to prevent: a user changing their OS/browser timezone, or
// routing through a VPN in another region, to make the app think a new day
// has started and get a fresh quota mid-day.
//
// That attack cannot work against this function, for two independent reasons:
//   1. It runs on the SERVER. The client never supplies a date, a timezone,
//      or anything this function reads - it takes no arguments. Grep every
//      route in app/api that touches a usage cap; none destructure `date` or
//      `timezone` out of the request body, headers, or query string. There is
//      no wire from client input to this value - not a validated wire, no
//      wire at all.
//   2. `toISOString()` is specified by ECMA-262 to always render UTC,
//      regardless of the server process's own TZ. Even a misconfigured
//      container clock could not make this function disagree with itself
//      from one call to the next in a way a client could steer.
// A per-user local "day" (using user_settings.timezone, added for Telegram
// alert display - see components/TimezoneSync.tsx) must NEVER be substituted
// in here: that field is client-writable by design, and doing so would
// reopen exactly this hole - a user picks a favorable timezone, the day
// boundary moves for them specifically, quota resets on demand. It exists
// for one purpose (cosmetic display) and must stay confined to it.
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

// App-wide daily xAI ceiling - a circuit breaker on top of the per-user caps.
// Per-user caps stop one account looping; this stops a FLEET of farmed accounts
// each staying under its own cap from collectively blowing the budget. Once
// today's total xAI calls across ALL users hits this number, every route
// blocks. Unset/0/invalid => breaker disabled (per-user caps still apply).
// Tune in Render env without a redeploy of logic - just bump the number.
function globalDailyMax(): number | null {
  const raw = Number(process.env.AI_GLOBAL_DAILY_MAX);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : null;
}

/** The part of the daily call cap that free and trial calls may use. The rest is kept for Pro, so free accounts cannot use up what paying users need. */
export const FREE_TRIAL_GLOBAL_SHARE = 0.7;
export function globalCapFor(tier: UsageTier, max: number | null): number | null {
  if (max === null || tier === 'pro') return max;
  return Math.max(1, Math.floor(max * FREE_TRIAL_GLOBAL_SHARE));
}

/* Tell the owner, without making the caller wait for it or fail with it. */
function noteCapTrip(kind: 'global_free' | 'global' | 'fuse' | 'free_monthly'): void {
  void import('@/lib/aiCapAlert').then((m) => m.alertAiCapTrip(kind)).catch(() => { /* alerting never changes an answer */ });
}

const EXTRA_TOOL_COLUMN: Record<ExtraTool, string> = {
  thesisCheck:       'thesis_check_count',
  strategyResearch:  'strategy_research_count',
  shadowAccount:     'shadow_account_count',
  behavioralBias:    'behavioral_bias_count',
  pineScript:        'pine_script_count',
  hypothesisAnalyze: 'hypothesis_analyze_count',
  tokenUnlock:       'token_unlock_count',
  smcSnapshot:       'smc_snapshot_count',
  dryPowder:         'dry_powder_count',
  macroContext:      'macro_context_count',
  onchain:           'onchain_count',
  drawStructure:     'draw_structure_count',
};

// blocked.reason distinguishes what actually blocked the caller - this user's
// own daily count for this one feature, the shared one-shot-tool pool, or the
// app-wide circuit breaker. Callers use it to give an accurate error message:
// every route used to say "your daily limit reached" even when a user's own
// count was nowhere near their cap and the real cause was the shared breaker
// tripping - confusing (the usage meter shows the real, unexhausted per-user
// count right next to that message) and simply wrong about the cause. `limit`
// is the number that was actually hit, so the message can't quote a different
// cap than the one that blocked the call.
// The dollar-cap reasons (SpendReason: pro_daily/pro_monthly/free_daily/fuse) are
// part of this union so a route passes `usageResult.reason` straight through to
// rateLimitMessage unchanged, and the message builder maps each to owner copy.
// `not_enabled` is the one reason that is OUR fault rather than the user's: the
// metering RPC refused the column, which on this schema means a tool's migration
// has not been applied yet (see 20261031a). It is separated from `user` because
// "daily limit reached" on a first-ever use reads as a broken product and sends
// someone to support for an answer the message could have given.
// `error` is an RPC failure we could not identify, and it is separate from `user`
// for the same reason `not_enabled` is. QA's point on #1818, and they are right:
// before this existed, a transient database error told a Pro user "daily limit
// reached" when they had spent nothing. A false statement to a paying customer is
// the same class of defect as the accessibility page claiming a touch size we fail
// (#1852) - the fact that it fails SAFE does not make it true.
//
// The asymmetry that matters is preserved: an unidentified error still never reads
// as "not available yet", so a real cap cannot hide behind our deployment state.
// It just no longer names a limit nobody hit.
export type UsageBlockReason =
  | 'user' | 'global' | 'pool' | 'disabled' | 'not_enabled' | 'error' | SpendReason;

/** A block that is OUR state, not the user's quota: a database failure in the increment, a migration not applied, or the admin kill switch. Answered 503 UNAVAILABLE, never 429 RATE_LIMIT (the rate-limit
 *  message names a reset time, so a database blip told a paying user they had used up an allowance they had not touched). Only /api/grok and draw-structure mapped it; every other AI route answered 429 (U8). */
export function isOurFaultBlock(reason: UsageBlockReason): boolean {
  return reason === 'error' || reason === 'not_enabled' || reason === 'disabled';
}

/** The answer for a blocked reservation, in one place: 503 UNAVAILABLE for our own state, 429 RATE_LIMIT for a real cap. `extra` is merged into the body (e.g. a route's usage object). */
export function blockedResponse(reason: UsageBlockReason, message: string, extra: Record<string, unknown> = {}): NextResponse {
  // Which cap, for the page to say it in the reader's language (lib/aiErrorText.ts). A header, so the body is unchanged.
  const headers = { 'x-ai-reason': reason };
  /* `charged: false` - the refusal comes BEFORE the reservation, so no use was taken and the page may say "Nothing was charged" (PM, next batch I). */
  if (isOurFaultBlock(reason)) return NextResponse.json({ error: message, ...extra, code: 'UNAVAILABLE', charged: false }, { status: 503, headers });
  return NextResponse.json({ error: message, ...extra, code: 'RATE_LIMIT' }, { status: 429, headers });
}

export type UsageIncrementResult =
  | { blocked: false; count: number }
  | { blocked: true; reason: UsageBlockReason; limit: number };

// Called with the SERVICE-ROLE client, never the caller's own token, and the
// RPC's EXECUTE is revoked from `authenticated` to match. Every argument here
// is a cap the server decides, and a browser that could call the RPC directly
// could decide them instead: pass a huge p_limit to sail past its own daily
// cap, or a huge p_global_limit to inflate lhq_global_ai_usage past the real
// AI_GLOBAL_DAILY_MAX and trip the app-wide breaker, locking every user out of
// AI for the rest of the UTC day. `userId` is safe to pass because all 15
// callers derive it from a verified token server-side, never from the body.
export async function incrementUsageColumn(
  userId: string, tier: UsageTier, column: string, limit: number,
  poolLimit: number | null = null,
  /** The caller's plan could not be read and `tier` is the generous one it is being served under (POST /api/grok, #2412): the dollar cap then fails CLOSED on an unreadable ledger. */
  unknownPlan: boolean = false,
  /** The UTC day to write the reservation on: the caller's own `reservedOn`, so the reservation and any refund of it name the SAME day row even when the call straddles 00:00 UTC (#1631 U12). Omitted, it is today. */
  reservedOn: string = todayUtc(),
): Promise<UsageIncrementResult> {
  // Single choke point for all 15 AI routes (see this file's header comment) -
  // checking here instead of per-route means the admin kill switch
  // (/ops/config) covers every one of them, including the 12 one-shot tools
  // that have no other Grok-specific gate of their own.
  /* A READ THAT ARRIVES AFTER SIGTERM IS REFUSED BEFORE ITS USE IS RESERVED (PM, item P): this server is about to stop, so nothing is taken and the answer
     is our own 503 (the "nothing was charged" line where the page has it); the next try reaches the new server. No health row: a deploy is not a fault. */
  if (shuttingDown()) return { blocked: true, reason: 'error', limit: 0 };
  if (!(await isFeatureEnabled('grok'))) return { blocked: true, reason: 'disabled', limit };

  // Dollar caps (#1399 part 2) - checked here, at the same choke point as the
  // count reserve and before the xAI call, so all 15 routes get them. Reads the
  // ledger's measured cost_usd (lib/aiSpendCap.ts); Pro fails OPEN on a read
  // error, free/trial fail CLOSED. `capKey` is the owner-approved message.
  const dollar = await spendCapBlock(tier, userId, undefined, unknownPlan);
  if (dollar.blocked) {
    // Our own failure, not a limit the account reached: reported as `error` so the caller answers a retryable 503 and never names a cap nobody hit.
    if (dollar.reason === 'ledger_unreadable') return { blocked: true, reason: 'error', limit: 0 };
    if (dollar.reason === 'fuse') noteCapTrip('fuse');
    if (dollar.reason === 'free_monthly') noteCapTrip('free_monthly');
    return { blocked: true, reason: dollar.reason, limit: 0 };
  }

  const { data, error } = await getSupabaseAdmin().rpc('increment_ai_usage', {
    p_user_id: userId, p_date: reservedOn, p_column: column, p_limit: limit,
    p_global_limit: globalCapFor(tier, globalDailyMax()),
    p_pool_limit: poolLimit,
  });
  if (error) {
    console.error(`[aiUsage] increment_ai_usage failed for ${column}:`, error.message);
    /* A failed reserve is reported on its own health row (#1631, PM): until now it was only this console line, and it answers the user with a refusal reason, so a broken write looked like a quiet day. */
    reportHealth('ai:usage-increment', 'ai', false, healthError(error.message));
    // The RPC is an `elsif p_column = '<name>_count'` chain ending in
    // `raise exception 'increment_ai_usage: invalid column %'`, so an unknown column
    // is the DB telling us this tool's migration has not been applied. Matching on
    // the text is the only signal available - a bare `raise` carries SQLSTATE P0001,
    // which every other `raise` in this schema also carries. Anything we cannot
    // identify still falls through to `user`, so a real cap is never reported as
    // not-enabled.
    if (error.message.includes('invalid column')) {
      return { blocked: true, reason: 'not_enabled', limit: 0 };
    }
    return { blocked: true, reason: 'error', limit };
  }
  reportHealth('ai:usage-increment', 'ai', true, 'ok');   // the RPC answered (a refusal below is a cap, not a failed write)
  // -1 / -2 are the DB sentinels for the two shared caps (distinct from null =
  // this column's own per-user cap). Any increment already made was rolled
  // back in-txn before the sentinel was returned.
  if (data === -1) {
    console.error(`[aiUsage] GLOBAL daily xAI cap hit (AI_GLOBAL_DAILY_MAX) - blocked ${column} for account ${logId(userId)}`);
    noteCapTrip(tier === 'pro' ? 'global' : 'global_free');
    return { blocked: true, reason: 'global', limit };
  }
  if (data === -2) {
    return { blocked: true, reason: 'pool', limit: poolLimit ?? limit };
  }
  if (data === null) {
    return { blocked: true, reason: 'user', limit };
  }
  return { blocked: false, count: data as number };
}

// Convenience wrapper for the 12 one-shot tool routes (keyed by lib/limits.ts's
// ExtraTool union instead of a raw column string). Takes the caller's tier
// rather than a pre-looked-up number so the per-tool cap and the shared pool
// can never be sourced from different places - passing one without the other
// is what would silently disable the pool for a route.
// `tier` is a UsageTier, NOT the paid role - it must come from getUsageTier()
// so a trial user bills against the trial row rather than the free one. Passing
// a role here is what previously made a trial user share the free limits.
export async function incrementToolUsage(
  userId: string, tool: ExtraTool, tier: UsageTier,
  /** See incrementUsageColumn: the day the caller will refund against, if it refunds (#1631 U12). */
  reservedOn: string = todayUtc(),
): Promise<UsageIncrementResult> {
  return incrementUsageColumn(
    userId, tier, EXTRA_TOOL_COLUMN[tool],
    AI_LIMITS[tier][tool], AI_LIMITS[tier].toolPool,
    false, reservedOn,
  );
}

// Shared message builder so all 15 call sites word this identically. Unchanged
// signature: routes still pass (reason, limit, label). The dollar-cap reasons are
// handled here by mapping to owner-approved copy, single-sourced from the en
// defaults (the lhq_labels migration seeds the same keys for client localization).
const SPEND_REASONS: UsageBlockReason[] = ['pro_daily', 'pro_monthly', 'free_daily', 'fuse'];
export function rateLimitMessage(
  reason: UsageBlockReason, limit: number, label: string,
): string {
  if (SPEND_REASONS.includes(reason)) {
    const defaults = labelDefaults as Record<string, string>;
    /* The server does not know the customer's zone, so its sentence makes no reset claim: the old default said "midnight UTC" (OWNER-RULES 27). The page says the reset in the customer's own clock (lib/aiErrorText.ts). */
    return (defaults[spendCapLabelKey(reason as SpendReason)] || 'You have reached your AI usage limit for now.').replace(/\s*It resets at midnight UTC\.?/i, '');
  }
  if (reason === 'disabled') {
    return 'AI features are temporarily disabled.';
  }
  // Says what is true today and nothing about when that changes - the owner's
  // standing rule on copy. No "coming soon": a date we have not committed to is a
  // promise, and this one depends on a migration only the owner can approve.
  if (reason === 'not_enabled') {
    return `${label} is not available yet.`;
  }
  // True and unhelpful, which is the right trade when we do not know what happened.
  // Naming a cause we have not established is how a log line becomes a wrong answer
  // in the user's hands.
  if (reason === 'error') {
    return 'Something went wrong. Try again.';
  }
  if (reason === 'global') {
    return `AI Arena is at capacity right now across all users - try again shortly.`;
  }
  if (reason === 'pool') {
    // "one-shot tool" is our internal name for these routes - a user has no
    // idea what it means, so say what they'd actually observe instead.
    return `Daily limit of ${limit} AI tool runs reached. All the AI analysis tools share one daily budget.`;
  }
  return `Daily limit of ${limit} ${label} reached.`;
}

// Global-only check for call sites with no natural per-user attribution - a
// single shared commentary call in a cron fanning out to many recipients at
// once (app/api/telegram/alert/route.ts's checkEMASignal), not one user's own
// request. increment_ai_usage() needs a real per-user row in lhq_grok_usage,
// which doesn't fit here; this touches only lhq_global_ai_usage, via the
// service-role client since the caller is a cron, not a signed-in user.
// Fail-open on a Supabase error (matches every other Supabase-unreachable
// path in the alert cron) - a DB hiccup should never silently kill AI
// commentary that would otherwise be within budget.
export async function incrementGlobalUsage(): Promise<boolean> {
  if (!(await isFeatureEnabled('grok'))) return false;
  const limit = globalDailyMax();
  if (limit === null) return true; // breaker disabled
  const today = todayUtc();
  const { data, error } = await getSupabaseAdmin().rpc('increment_global_ai_usage', {
    p_date: today, p_global_limit: limit,
  });
  if (error) {
    console.error('[aiUsage] increment_global_ai_usage failed:', error.message);
    return true;
  }
  if (data === -1) {
    console.error('[aiUsage] GLOBAL daily xAI cap hit (AI_GLOBAL_DAILY_MAX) - blocked checkEMASignal commentary');
    noteCapTrip('global');
    return false;
  }
  return true;
}

/* Give back a reservation when the answer never reached the user (#1631, PM's finding 2026-10-22).
 *
 * The count is reserved BEFORE the xAI call, which is correct - it closes the TOCTOU race between concurrent requests. But a Deep
 * read refused as BAD_ANSWER returned nothing and still cost the customer the read: two 502s took deep_used 1 -> 2. Billing after
 * the answer would reopen the race, so the reservation is returned instead.
 *
 * TOLERATES THE MIGRATION NOT BEING APPLIED. 20261023a is written and held - production writes need the owner's word - so until it
 * runs, the function does not exist and PostgREST answers PGRST202 / 42883. That is logged once and swallowed: a refund that fails
 * must never turn a refused answer into a failed request, which would be a worse bug than the one it fixes.
 *
 * Never throws. Returns the new count when the refund landed, null otherwise.
 */
/** A refund that did not land is asked again, so a read the customer was charged for after a failed answer comes back without them doing anything
 *  (OWNER-RULES 30): twice more at once, then in the background after 10 s, 60 s and 5 min. A missing function is final and is not retried.
 *  A refund that still fails after all of that is REPORTED, not left silent. Known limit: a refund whose answer was lost after it landed
 *  could be asked twice; the refund itself is capped per user per day (migration 20261023a), which bounds it. */
const REFUND_QUICK_RETRY_MS = [400, 1_200];
const REFUND_LATE_RETRY_MS = [10_000, 60_000, 300_000];

export async function refundUsageColumn(userId: string, column: string, reservedOn: string): Promise<number | null> {
  const o = await refundUsageOutcome(userId, column, reservedOn);
  return o.state === 'given' ? o.count : null;
}

/** ROW 215: WHICH OF THREE THINGS HAPPENED TO A REFUND, so a page never promises one that will not come.
 *   given    the database gave the use back now; `count` is the corrected counter
 *   queued   it did not land yet and is written down to be finished later (the pending-refunds queue, or the in-memory retries): the use WILL come back
 *   refused  the database answered without a refund (no usage row, or the daily refund cap of 20 is reached; refund_ai_usage returns null), or the
 *            refund function is not deployed: nothing was queued and nothing will come back
 *  refundUsageColumn above keeps its old answer (the count when given, else null) for every route that only needs that. */
export type RefundOutcome = { state: 'given'; count: number } | { state: 'queued' } | { state: 'refused' };

export async function refundUsageOutcome(userId: string, column: string, reservedOn: string): Promise<RefundOutcome> {
  const out = await refundUsageOutcomeInner(userId, column, reservedOn);
  if (out.state === 'given') noteGivenBackAtShutdown();   // for the closing shutdown line only; nothing is counted before SIGTERM
  return out;
}
async function refundUsageOutcomeInner(userId: string, column: string, reservedOn: string): Promise<RefundOutcome> {
  let r = await refundUsageColumnOnce(userId, column, reservedOn);
  for (const wait of REFUND_QUICK_RETRY_MS) {
    if (r.kind !== 'failed') break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    r = await refundUsageColumnOnce(userId, column, reservedOn);
  }
  // Still not landed: queue it in the database so a restart cannot lose it (app/api/ai-refunds/retry finishes it). If even the queue write fails, the in-memory tries are the fallback.
  if (r.kind === 'failed') {
    if (!(await queuePendingRefund(userId, column, reservedOn))) scheduleLateRefunds(userId, column, reservedOn, 0);
    return { state: 'queued' };
  }
  if (r.kind === 'done' && typeof r.count === 'number') return { state: 'given', count: r.count };
  return { state: 'refused' };
}

function scheduleLateRefunds(userId: string, column: string, reservedOn: string, attempt: number): void {
  if (attempt >= REFUND_LATE_RETRY_MS.length) {
    console.error(`[aiUsage] REFUND NEVER LANDED after all retries: column=${column} account=${logId(userId)} reservedOn=${reservedOn}`);
    return;
  }
  const timer = setTimeout(() => {
    void refundUsageColumnOnce(userId, column, reservedOn).then((r) => {
      if (r.kind === 'failed') scheduleLateRefunds(userId, column, reservedOn, attempt + 1);
    });
  }, REFUND_LATE_RETRY_MS[attempt]);
  (timer as { unref?: () => void }).unref?.();
}

export type RefundOnce = { kind: 'done'; count: number | null } | { kind: 'failed' } | { kind: 'missing' };

/** A refund that has not landed, written down. true when the row is stored. */
async function queuePendingRefund(userId: string, column: string, reservedOn: string): Promise<boolean> {
  try {
    const { error } = await getSupabaseAdmin().from(T.pending_refunds).insert({ user_id: userId, usage_column: column, reserved_on: reservedOn });
    if (error) { console.warn(`[aiUsage] pending refund not queued: ${error.message}`); return false; }
    return true;
  } catch (e) {
    console.warn('[aiUsage] pending refund not queued:', e instanceof Error ? e.message : e);
    return false;
  }
}

export async function refundUsageColumnOnce(userId: string, column: string, reservedOn: string): Promise<RefundOnce> {
  try {
    /* `reservedOn` is the date the RESERVATION was written, passed in rather than recomputed. A Deep call can outlive UTC midnight -
       they take tens of seconds - and calling todayUtc() again here would decrement the NEXT day's row, which never paid for
       anything: quota minted on one day, a charge left standing on the other. Flagged by the automated security review. */
    const { data, error } = await getSupabaseAdmin().rpc('refund_ai_usage', {
      p_user_id: userId, p_date: reservedOn, p_column: column,
    });
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883';
      console.warn(`[aiUsage] refund of ${column} did not land${missing ? ' (refund_ai_usage not deployed yet - migration 20261023a)' : ''}: ${error.message}`);
      return missing ? { kind: 'missing' } : { kind: 'failed' };
    }
    return { kind: 'done', count: typeof data === 'number' ? data : null };
  } catch (e) {
    console.warn('[aiUsage] refund threw:', e instanceof Error ? e.message : e);
    return { kind: 'failed' };
  }
}

/** The refund half of `incrementToolUsage`, for a one-shot tool whose reservation bought nothing.
 *
 *  WHY THIS EXISTS RATHER THAN EXPORTING `EXTRA_TOOL_COLUMN`. A caller that knew the column name
 *  would be free to refund a column it never reserved, and the mapping from tool to column is the
 *  one thing those routes should not be able to get wrong - `incrementToolUsage` already keeps it
 *  private for the same reason. Taking the tool and resolving the column here means the reserve
 *  and the refund cannot disagree about which counter they are talking about.
 *
 *  `reservedOn` IS PASSED IN, NOT RECOMPUTED, and that is the lesson `refundUsageColumn` records
 *  above: an AI call can outlive UTC midnight, so `todayUtc()` at refund time would credit the
 *  next day's row - quota minted on one day against a charge left standing on the other. A tool
 *  route must capture the date beside its reservation and hand it back here. */
export async function refundToolUsage(
  userId: string, tool: ExtraTool, reservedOn: string,
): Promise<number | null> {
  return refundUsageColumn(userId, EXTRA_TOOL_COLUMN[tool], reservedOn);
}
