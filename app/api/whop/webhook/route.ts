import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { verifyWhopWebhook } from '@/lib/whop';
import { readWhopPayment } from '@/lib/whopEntitlement';
import { applyWhopDelivery, applyWhopMembershipEvent, isSettingsRefusal, recordRetry, replayNeedsReprocess, noteWhopFailedPayment } from '@/lib/whopGrant';
import { sendPaymentFailedEmail, sendProWaitingEmail } from '@/lib/email';
import { paymentFailedReader } from '@/lib/emailCopy';
import { markMailOwed } from '@/lib/whopMailRetry';
import { readCappedText, MAX_API_BODY_BYTES } from '@/lib/requestBody';

/* Whop webhook (#1567). Phase 1 was a recording shell; Phase 3 (below the record) turns a verified, PAID payment for one of OUR plans
 * into Pro for the account whose email paid. The rules live in lib/whopEntitlement.ts (pure, tested there); this file is the wiring.
 *
 * WHAT GRANTS: a payment.succeeded whose body says paid, for a plan id in WHOP_PLAN_ID_MONTHLY / _ANNUAL / _FORTNIGHTLY (so the Whop
 * sandbox on qa and the live account on prod each use their own ids), charged above zero in USD, with a payer email that is a
 * CONFIRMED LiquidityHQ account. Nothing else grants: not membership.* (it can fire with no money), not a $0 or hand-added member, not an
 * unknown plan id, not the hidden $1 test plan.
 *
 * WHAT NEVER HAPPENS: THIS ROUTE NEVER REVOKES. Cancel, expiry, a failed payment, a refund, a dispute: recorded, and a refund or a
 * dispute is reported for a person. Owner rulings on #1567: all sales are final, paid time runs to its end, then the existing backstop
 * (lib/paidPeriod.ts, 48 h after current_period_end) demotes. The only role this file ever writes is 'pro'. Revoking on an event is how
 * #1422 happened.
 *
 * THE FIELD PATHS ARE FROM WHOP'S DOCUMENTATION, NOT FROM A RECORDED BODY (none existed when this was written; owner go-ahead
 * 2026-10-20). The reader is defensive - a missing or unexpected field is review, never a grant and never a crash - and the first real
 * body (the owner's $1 test purchase, hidden plan, record only) is the check on it. Sources are cited in lib/whopEntitlement.ts.
 *
 * STATUS CODES (Whop expects a 2xx within about 5 s and retries for about 71 hours):
 *   - 401  the request is not verifiably Whop's. Nothing is stored. One answer for every failure.
 *   - 400  verified, but the body is not a JSON object. Nothing to act on.
 *   - 500  verified, but it could NOT be written down, OR the grant write failed. A non-2xx keeps the delivery retryable on Whop's side.
 *          When the grant write fails the stored record is REMOVED first: left in place it is the replay guard, a retry would be
 *          answered "replay", and a paid customer would stay Free with no retry coming (the BoomFi route's failAndForget).
 *   - 200  written down (and acted on, or deliberately not - the body says which), or already written down on an earlier delivery.
 *
 * ONE PAYMENT IS COUNTED ONCE, however many deliveries and bodies it arrives in: the replay guard below is keyed on the bytes, which a
 * re-sent or re-signed event changes, so the grant has its own guard keyed on the PAYMENT ID (earliest recorded row wins), and since #1630 an
 * APPLIED MARKER per payment id that every path (this webhook, the sign-up claim, the hourly retry) must create before it grants.
 *
 * EVERYTHING AFTER THE RECORD lives in lib/whopGrant.ts (applyWhopDelivery) since #1630 GO-LIVE 3, so the hourly retry of a delivery refused for
 * a settings reason (unknown plan id, no payer email, company mismatch) runs exactly these rules again. This file records, answers and reports.
 */

const SECRET = process.env.WHOP_WEBHOOK_SECRET ?? '';

/** A text column's worth of a field that is a string. Anything else is left null rather than coerced: the whole body is stored beside
 *  it, so a surprise in the shape is visible instead of papered over. */
const text = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export async function POST(req: NextRequest) {
  // The RAW body, read once. The signature is over these exact bytes; parsing and re-serialising first would change them.
  const rawBody = await readCappedText(req, MAX_API_BODY_BYTES);
  if (rawBody === null) return NextResponse.json({ error: 'Request too large' }, { status: 413 });

  const webhookId = req.headers.get('webhook-id');
  const verdict = verifyWhopWebhook({
    rawBody,
    id: webhookId,
    timestamp: req.headers.get('webhook-timestamp'),
    signature: req.headers.get('webhook-signature'),
    secret: SECRET,
  });
  // One answer for every failure. Which check refused is not the caller's business; /api/version's `whopWebhook` flag says whether the
  // secret is set.
  if (!verdict.ok) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Body is not JSON' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Body is not a JSON object' }, { status: 400 });
  }
  const event = body as Record<string, unknown>;
  const data = typeof event.data === 'object' && event.data !== null && !Array.isArray(event.data) ? (event.data as Record<string, unknown>) : null;
  // Read once, used for the searchable hints below and for the decision. Never throws; null = no event type at all.
  const payment = readWhopPayment(event);

  // ── Record, and let the same write be the replay guard ───────────────────
  // A retry of one message carries the same bytes and the same webhook-id; the hash of the raw body is the key. Different bytes with a
  // repeated webhook-id are still recorded (the evidence is kept), and the index on webhook_id makes them findable.
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  let sb: ReturnType<typeof getSupabaseAdmin>;
  try {
    sb = getSupabaseAdmin();
  } catch (e) {
    return apiError('whop/webhook', e);
  }
  const eventName = payment?.eventName ?? text(event.type) ?? text(event.event) ?? text(event.action);
  const { data: firstSeen, error: recordErr } = await sb
    .from(T.whop_webhook_events)
    .insert({
      payload_hash: payloadHash,
      webhook_id: text(webhookId),
      // Searchable hints only; `body` has the truth. For a payment the resource id is the PAYMENT id, which is what the grant guard keys on.
      event: eventName,
      resource_id: payment?.paymentId ?? text(data?.id) ?? text(event.id),
      body: event,
    })
    .select('payload_hash')
    .maybeSingle();

  // A duplicate key is the expected "already recorded" path, not a failure.
  if (recordErr && recordErr.code !== '23505') return apiError('whop/webhook', recordErr);
  let replayedReceivedAt: unknown = undefined;
  if (!firstSeen) {
    /* A REPLAY IS ANSWERED "replay" ONLY WHEN THE PAYMENT IS CARRIED FORWARD. The row recorded above is the replay guard, but a first delivery that died between the record and the grant (a failed cleanup delete, a timeout, a
       kill) left it behind with nothing applied, so Whop's retry was told "replay" for ever and a paid account stayed Free. If a payment event has no applied marker, no pending claim and no retry row, it is processed again from
       the stored record's receipt time; the applied marker still guarantees it grants once. */
    if (!payment?.paymentId || (eventName && eventName.startsWith('membership.'))) return NextResponse.json({ received: true, ignored: 'replay' });
    const needs = await replayNeedsReprocess(sb, payment.paymentId);
    if (needs === null) return apiError('whop/webhook', new Error('replay check read failed'));
    if (!needs) return NextResponse.json({ received: true, ignored: 'replay' });
    const { data: stored } = await sb.from(T.whop_webhook_events).select('received_at').eq('payload_hash', payloadHash).maybeSingle();
    replayedReceivedAt = stored?.received_at;
  }

  /* ── MEMBERSHIP EVENTS: the cancel STATE, and never access (#1630 Step 1) ──
   * A cancellation arrives as `membership.updated` - Whop publishes no cancel-specific event - and is recorded against the membership
   * link row. This path writes no role, no period end and no plan: `decideWhopPayment` still answers
   * `membership_event_never_grants_or_revokes` for the access question and that is unchanged. It is answered 200 either way; there is
   * nothing a Whop retry could improve. */
  if (eventName && eventName.startsWith('membership.')) {
    const m = await applyWhopMembershipEvent(sb, { event }, process.env);
    if (m.kind === 'error') return failAndForget(sb, payloadHash, m.what, m.err);
    if (m.kind === 'review') return reviewResponse(eventName, m.membershipId, m.reason);
    if (m.kind === 'ignored') return NextResponse.json({ received: true, recorded: true, ignored: m.reason });
    return NextResponse.json({ received: true, recorded: true, membership: m.membershipId, cancel_at_period_end: m.cancelAtPeriodEnd });
  }

  // ── The decision and the grant (lib/whopGrant.ts applyWhopDelivery; rules in lib/whopEntitlement.ts) ──
  // Every refusal is REPORTED (GlitchTip) and answered 200 with the reason, never dropped and never guessed at: a payment that will never
  // match is not helped by a Whop retry. Only a failed READ or WRITE answers 500, because that one a retry can fix.
  const outcome = await applyWhopDelivery(sb, { event, payloadHash, eventName }, process.env, new Date(), replayedReceivedAt);
  if (outcome.kind === 'ignored') {
    // A failed renewal keeps paid time (that is the decision above) and the customer is told. First delivery only: a replay is old news.
    if (firstSeen && eventName === 'payment.failed') await tellFailedPayment(sb, event);
    return NextResponse.json({ received: true, recorded: true, ignored: outcome.reason });
  }
  if (outcome.kind === 'error') return failAndForget(sb, payloadHash, outcome.what, outcome.err);
  if (outcome.kind === 'review') {
    if (outcome.claimError) apiError('whop/webhook', new Error(`could not leave a pending claim for payment ${outcome.paymentId}: ${(outcome.claimError as { message?: string })?.message ?? String(outcome.claimError)}`));
    // A SETTINGS refusal (the plan id table, the company id, the payer email) can turn into a grant once the setting is fixed, but Whop will not
    // send this delivery again (it got a 200). Leave a retry row: the hourly job re-runs it through the same pipeline for 7 days (#1630 GO-LIVE 3).
    if (outcome.paymentId && isSettingsRefusal(outcome.reason)) {
      const r = await recordRetry(sb, { paymentId: outcome.paymentId, deliveryHash: payloadHash, reason: outcome.reason });
      if (!r.ok) apiError('whop/webhook', new Error(`could not leave a retry row for payment ${outcome.paymentId}: ${(r.error as { message?: string })?.message ?? String(r.error)}`));
    }
    /* The payer paid and nobody can be given Pro yet: say so once, with the one thing to do (OWNER-RULES 30). Only the delivery that made the claim sends it. */
    if (outcome.tellPayer && firstSeen) {
      // F2: a refused mail is marked owed on this delivery's row; the hourly retry job sends it (lib/whopMailRetry.ts).
      let told = false;
      try { told = await sendProWaitingEmail({ to: outcome.tellPayer.email, why: outcome.tellPayer.why }); }
      catch (e) { apiError('whop/webhook', e); }
      if (!told && !(await markMailOwed(sb, payloadHash, { kind: 'pro_waiting', email: outcome.tellPayer.email, why: outcome.tellPayer.why, paymentId: outcome.paymentId }))) console.warn('[whop/webhook] waiting-for-account email was not sent and could not be marked owed');
    }
    return reviewResponse(eventName, outcome.paymentId, outcome.reason);
  }
  return NextResponse.json({ received: true, recorded: true, granted: outcome.plan, period_end: outcome.periodEnd.toISOString() });
}

/** Records a failed renewal and emails the account once. Best effort: it never changes the answer to Whop, and never access. */
async function tellFailedPayment(sb: ReturnType<typeof getSupabaseAdmin>, event: Record<string, unknown>): Promise<void> {
  try {
    const r = await noteWhopFailedPayment(sb, { event }, process.env);
    if (r.kind === 'error') { apiError('whop/webhook', new Error(`failed payment not recorded: ${(r.err as { message?: string })?.message ?? String(r.err)}`)); return; }
    if (r.kind !== 'recorded' || !r.tell) return;
    const { data } = await sb.auth.admin.getUserById(r.accountId);
    const to = data?.user?.email;
    // F2: told only once sent; a refused (or unaddressable) mail is marked owed on the membership link and the hourly retry job sends it.
    if (!to || !(await sendPaymentFailedEmail({ to, ...(await paymentFailedReader(r.accountId)) }))) {   // X3: with the date Pro ends if it stays unpaid
      if (!(await markMailOwed(sb, r.key, { kind: 'payment_failed', account_id: r.accountId }))) console.warn('[whop/webhook] failed-payment email was not sent and could not be marked owed');
    }
  } catch (e) {
    apiError('whop/webhook', e);
  }
}

/** A payment or event that cannot be applied safely, and needs a person. Reported with the payment id so it can be found in the
 *  stored row; answered 200 so Whop does not retry for a reason a retry will not change. No email, name or secret is put in the report. */
function reviewResponse(eventName: string | null, id: string | null, reason: string) {
  apiError('whop/webhook', new Error(`NEEDS MANUAL REVIEW, nothing granted - event=${eventName ?? '(none)'} id=${id ?? '(none)'} reason=${reason}`));
  return NextResponse.json({ received: true, recorded: true, review: reason });
}

/** The read or write that would have granted Pro failed. The row recorded at the top is the replay guard, so it is removed again: with
 *  it left in place a Whop retry would be answered "replay" and a paid account would stay Free. 500 so the delivery stays retryable. */
async function failAndForget(sb: ReturnType<typeof getSupabaseAdmin>, payloadHash: string, what: string, err: unknown) {
  const { error: delErr } = await sb.from(T.whop_webhook_events).delete().eq('payload_hash', payloadHash);
  /* If this delete fails too the record stays; a Whop retry is then recognised by replayNeedsReprocess (nothing applied) and processed again rather than answered "replay". Reported so it is visible. */
  if (delErr) apiError('whop/webhook', new Error(`could not remove the stored record for a failed payment delivery (${(delErr as { message?: string }).message ?? 'error'}); the retry will be processed again`));
  return apiError('whop/webhook', new Error(`${what} failed after a verified payment - nothing granted, delivery left replayable: ${(err as { message?: string })?.message ?? String(err)}`));
}
