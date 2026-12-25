/**
 * F2 (PM's review, 2026-12-25): a "payment failed" or "Pro is waiting" email counts as told only once it was sent.
 *
 * The webhook records the state before it sends (the claim keeps a second delivery from sending twice). When the sender refuses, the
 * mail is marked OWED on the stored row it belongs to (`body.mail_owed`), and the hourly retry job sends it again until it goes out or
 * has been tried MAX_ATTEMPTS times. No new table and no migration: the mark lives in the row's own JSON body, and clearing it is an
 * update, never a delete.
 */
import type { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { paymentFailureOpen } from './paymentFailed.ts';
import { appliedHash, pendingClaimHash } from './whopGrant.ts';

type Admin = ReturnType<typeof getSupabaseAdmin>;
export type OwedMail = { kind: 'payment_failed'; account_id: string; attempts?: number } | { kind: 'pro_waiting'; email: string; why: 'no_account' | 'unconfirmed'; paymentId: string | null; attempts?: number };
export const MAIL_MAX_ATTEMPTS = 24;

/** Marks (or, with null, clears) the mail owed on one stored row. Returns false when the row could not be read or written. */
export async function markMailOwed(sb: Admin, payloadHash: string, owed: OwedMail | null): Promise<boolean> {
  const { data, error } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', payloadHash).maybeSingle();
  if (error || !data || typeof data.body !== 'object' || data.body === null) return false;
  // Clearing removes the key (a JSON null would still match a key-exists filter and be read again every hour).
  const { mail_owed: _drop, ...rest } = data.body as Record<string, unknown>;
  void _drop;
  const { error: writeErr } = await sb.from(T.whop_webhook_events).update({ body: owed ? { ...rest, mail_owed: owed } : rest }).eq('payload_hash', payloadHash);
  return !writeErr;
}

export interface MailRetryDeps {
  sendPaymentFailed: (accountId: string) => Promise<boolean>;
  sendProWaiting: (email: string, why: 'no_account' | 'unconfirmed') => Promise<boolean>;
}

/** Sends every owed mail once. Null = the owed rows could not be read. */
export async function retryOwedMails(sb: Admin, deps: MailRetryDeps): Promise<{ checked: number; sent: number; failed: number; gaveUp: number } | null> {
  const { data, error } = await sb.from(T.whop_webhook_events).select('payload_hash, body').not('body->mail_owed->>kind', 'is', null)
    .order('received_at', { ascending: true }).order('payload_hash', { ascending: true }).limit(50);
  if (error) return null;
  let sent = 0, failed = 0, gaveUp = 0;
  for (const row of data ?? []) {
    const owed = (row.body as { mail_owed?: OwedMail | null } | null)?.mail_owed;
    if (!owed || typeof owed !== 'object') continue;
    /* The state is read again before every resend: a mail that is no longer true is cleared, not sent. */
    const still = await stillTrue(sb, owed, row.body as Record<string, unknown>);
    if (still === null) continue;   // the check could not be read: try again next hour, the attempt is not counted
    if (!still) { await markMailOwed(sb, row.payload_hash as string, null); continue; }
    let ok = false;
    try {
      ok = owed.kind === 'payment_failed' ? await deps.sendPaymentFailed(owed.account_id)
        : owed.kind === 'pro_waiting' ? await deps.sendProWaiting(owed.email, owed.why) : false;
    } catch { ok = false; }
    if (ok) { await markMailOwed(sb, row.payload_hash as string, null); sent++; continue; }
    const attempts = (owed.attempts ?? 0) + 1;
    failed++;
    if (attempts >= MAIL_MAX_ATTEMPTS) {
      gaveUp++;
      console.error(`[whop-mail] MAIL STILL OWED after ${attempts} tries: kind=${owed.kind} row=${row.payload_hash as string}`);
      await markMailOwed(sb, row.payload_hash as string, null);
    } else {
      await markMailOwed(sb, row.payload_hash as string, { ...owed, attempts });
    }
  }
  return { checked: data?.length ?? 0, sent, failed, gaveUp };
}

/** True while the owed mail still says something true; null when that could not be read. */
async function stillTrue(sb: Admin, owed: OwedMail, body: Record<string, unknown>): Promise<boolean | null> {
  if (owed.kind === 'payment_failed') {
    // Paid since (the period moved ahead) or the failure is no longer open: "payment failed" would be false now.
    const { data, error } = await sb.from(T.user_subscriptions).select('current_period_end').eq('user_id', owed.account_id).maybeSingle();
    if (error) return null;
    return paymentFailureOpen(body.payment_failed_at as string | null | undefined, (data?.current_period_end as string | null) ?? null);
  }
  // "Pro is waiting" is true while the pending claim for that payment exists and nothing has been granted from it.
  if (!owed.paymentId) return false;
  const { data, error } = await sb.from(T.whop_webhook_events).select('payload_hash').in('payload_hash', [pendingClaimHash(owed.paymentId), appliedHash(owed.paymentId)]);
  if (error) return null;
  const hashes = new Set((data ?? []).map((r) => r.payload_hash as string));
  return hashes.has(pendingClaimHash(owed.paymentId)) && !hashes.has(appliedHash(owed.paymentId));
}
