import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { reportHealth } from '@/lib/apiHealth';
import { refundUsageColumnOnce } from '@/lib/aiUsage';
import { retryOwedMails } from '@/lib/whopMailRetry';
import { sendPaymentFailedEmail, sendProWaitingEmail } from '@/lib/email';
import { paymentFailedReader } from '@/lib/emailCopy';
import { checkLapsedRenewals, realBillingDeps, retryOwedStops } from '@/lib/whopRenewalCheck';
import { ageOutPersonalRows } from '@/lib/accountDeletionScrub';

export const dynamic = 'force-dynamic';

/* Finishes the refunds a restart or an outage left undone (142p2, follow-up to #2964).
 *
 * lib/aiUsage.ts refundUsageColumn asks again by itself at once and then queues what still did not land in `lhq_pending_refunds`, so a server restart cannot drop it. This route
 * takes the queue: each row is tried again; a refund that lands deletes its row; one that fails stays with its attempt count; after MAX_ATTEMPTS it is left for a person and
 * REPORTED (the log line is the report), never silently dropped. A missing refund function is not retried here either way.
 *
 * SCHEDULING: no code in this repo schedules it; cron-job.org hourly, POST with an `x-cron-secret` header (docs/INFRASTRUCTURE.md). An hour is long enough that the quick retries
 * and the in-memory ones are over, short enough that the customer's read is back the same day. */

const BATCH = 100;
const MAX_ATTEMPTS = 24;
/** How long a claim holds: longer than one run takes, shorter than the hour between runs. A row tried less than this long ago is another run's. */
const CLAIM_MS = 30 * 60_000;

export async function POST(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const started = Date.now();
  const db = getSupabaseAdmin();
  const cutoff = new Date(Date.now() - CLAIM_MS).toISOString();
  const notHeld = `last_attempt_at.is.null,last_attempt_at.lt.${cutoff}`;   // not tried in the last 30 minutes, so no other run holds it
  const { data, error } = await db.from(T.pending_refunds).select('id, user_id, usage_column, reserved_on, attempts').lt('attempts', MAX_ATTEMPTS).or(notHeld).order('id', { ascending: true }).limit(BATCH);
  if (error) {
    reportHealth('ai-refunds-retry', 'market', false, 'queue read failed');
    console.error(`[ai-refunds] queue read failed: ${error.message}`);
    return NextResponse.json({ error: 'read_failed' }, { status: 502 });
  }
  let done = 0, failed = 0, stuck = 0;
  for (const row of data ?? []) {
    /* THE ROW IS CLAIMED BEFORE THE REFUND IS ASKED FOR. The attempt is counted first, on the count this run read; only the run whose count
       lands goes on, so two runs at the same time (a slow run and the next one, or a repeated call) refund a row once. A run that dies after the claim
       leaves the row queued with one attempt more, and the first run after the 30 minutes asks again. The claim holds for CLAIM_MS: a run that reads
       the queue while another run is between its claim and its refund sees the row as tried just now and leaves it. */
    const before = row.attempts as number;
    const attempts = before + 1;
    const { data: claimed, error: claimErr } = await db.from(T.pending_refunds).update({ attempts, last_attempt_at: new Date().toISOString() }).eq('id', row.id).eq('attempts', before).or(notHeld).select('id');
    if (claimErr || !claimed?.length) continue;   // another run has it, or the claim could not be written: the row stays for the next run
    const r = await refundUsageColumnOnce(row.user_id as string, row.usage_column as string, row.reserved_on as string);
    if (r.kind === 'done') {
      const { error: delErr } = await db.from(T.pending_refunds).delete().eq('id', row.id);
      if (delErr) {
        /* the refund landed: the row is set past the last attempt so no later run asks for it again, and the line below says so */
        const { data: parked, error: parkErr } = await db.from(T.pending_refunds).update({ attempts: MAX_ATTEMPTS }).eq('id', row.id).select('id');
        if (parkErr || !parked?.length) console.error(`[ai-refunds] REFUNDED BUT STILL QUEUED: row ${row.id} could not be removed (${delErr.message}) or parked (${parkErr?.message ?? 'no row'}); it may be refunded again after ${CLAIM_MS / 60_000} minutes`);
        else console.error(`[ai-refunds] refunded but the queue row ${row.id} could not be removed (${delErr.message}); set to ${MAX_ATTEMPTS} attempts so it is not refunded again`);
      }
      done++;
      continue;
    }
    failed++;
    if (attempts >= MAX_ATTEMPTS) { stuck++; console.error(`[ai-refunds] REFUND STILL OWED after ${attempts} tries: row=${row.id} column=${row.usage_column} reservedOn=${row.reserved_on}`); }
  }
  /* A HEARTBEAT AT EVERY RUN, also with an empty queue (lib/scheduledJobs.json). */
  reportHealth('ai-refunds-retry', 'market', true, `queue ${data?.length ?? 0}, ${done} refunded, ${failed} failed`, data?.length ?? 0);   /* ok = the queue was read and worked through; a refund that failed stays queued and its count is in the detail */
  console.log(`[ai-refunds] queue=${data?.length ?? 0} refunded=${done} failed=${failed} gave_up=${stuck}`);
  /* F2 (PM's review, 2026-12-25): the same hourly job sends the payment emails a refusing sender left owed. */
  const mails = await retryOwedMails(db, {
    sendPaymentFailed: async (accountId) => {
      const { data: u } = await db.auth.admin.getUserById(accountId);
      const to = u?.user?.email;
      return !!to && sendPaymentFailedEmail({ to, ...(await paymentFailedReader(accountId)) });   // X3: with the date Pro ends if it stays unpaid
    },
    sendProWaiting: (email, why) => sendProWaitingEmail({ to: email, why }),
  });
  if (mails === null) console.error('[whop-mail] owed mails could not be read');
  else if (mails.checked) console.log(`[whop-mail] owed=${mails.checked} sent=${mails.sent} failed=${mails.failed} gave_up=${mails.gaveUp}`);
  /* THE TWO BILLING CHECKS (lib/whopRenewalCheck.ts): a paid end that passed with no renewal recorded is asked of Whop, and an older plan Whop refused to stop is
     tried again. No item starts after 10 s; an item takes at most two or three 5 s Whop calls and one mail (8 s), so the route answers inside the host's 30 s. */
  const startBefore = started + 100_000;
  const deps = realBillingDeps();
  const renewals = await checkLapsedRenewals(db, deps, new Date(), startBefore).catch((e) => { console.error(`[whop-renewal] ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (renewals === null) console.error('[whop-renewal] the accounts past their paid end could not be read');
  else if (!renewals.skipped && renewals.read) console.log(`[whop-renewal] read=${renewals.read} asked=${renewals.asked} recorded=${renewals.recorded} ended=${renewals.ended} unanswered=${renewals.unanswered} alerted=${renewals.alerted}`);
  const stops = await retryOwedStops(db, deps, new Date(), startBefore).catch((e) => { console.error(`[whop-stop] ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (stops === null) console.error('[whop-stop] the owed stops could not be read');
  else if (!stops.skipped && stops.checked) console.log(`[whop-stop] checked=${stops.checked} stopped=${stops.stopped} dropped=${stops.dropped} failed=${stops.failed} alerted=${stops.alerted}`);
  /* PM order 31 Dec, item 4: sign-up IP rows past 24 hours and pending claims past their window go (lib/accountDeletionScrub.ts). Two quick deletes, last, inside the same deadline. */
  if (Date.now() < startBefore) {
    const aged = await ageOutPersonalRows(db, new Date(0));
    if (aged.ipRows || aged.staleClaims || aged.links) console.log(`[age-out] ipRows=${aged.ipRows ?? 'failed'} staleClaims=${aged.staleClaims ?? 'failed'} links=${aged.links ?? 'failed'}`);
  }
  return NextResponse.json({ checked: data?.length ?? 0, refunded: done + 1, failed, gaveUp: stuck });
}
