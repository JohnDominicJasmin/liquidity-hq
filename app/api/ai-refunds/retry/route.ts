import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { reportHealth } from '@/lib/apiHealth';
import { refundUsageColumnOnce } from '@/lib/aiUsage';
import { retryOwedMails } from '@/lib/whopMailRetry';
import { sendPaymentFailedEmail, sendProWaitingEmail } from '@/lib/email';
import { paymentFailedReader } from '@/lib/emailCopy';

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

export async function POST(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = getSupabaseAdmin();
  const { data, error } = await db.from(T.pending_refunds).select('id, user_id, usage_column, reserved_on, attempts').lt('attempts', MAX_ATTEMPTS).order('id', { ascending: true }).limit(BATCH);
  if (error) {
    reportHealth('ai-refunds-retry', 'market', false, 'queue read failed');
    console.error(`[ai-refunds] queue read failed: ${error.message}`);
    return NextResponse.json({ error: 'read_failed' }, { status: 502 });
  }
  let done = 0, failed = 0, stuck = 0;
  for (const row of data ?? []) {
    const r = await refundUsageColumnOnce(row.user_id as string, row.usage_column as string, row.reserved_on as string);
    if (r.kind === 'done') {
      const { error: delErr } = await db.from(T.pending_refunds).delete().eq('id', row.id);
      if (delErr) console.error(`[ai-refunds] refunded but the queue row ${row.id} could not be removed: ${delErr.message}`);
      done++;
      continue;
    }
    const attempts = (row.attempts as number) + 1;
    await db.from(T.pending_refunds).update({ attempts, last_attempt_at: new Date().toISOString() }).eq('id', row.id);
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
  return NextResponse.json({ checked: data?.length ?? 0, refunded: done, failed, gaveUp: stuck });
}
