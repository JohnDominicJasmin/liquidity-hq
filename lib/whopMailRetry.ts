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
export type OwedMail = ({ kind: 'payment_failed'; account_id: string; attempts?: number } | { kind: 'pro_waiting'; email: string; why: 'no_account' | 'unconfirmed'; paymentId: string | null; attempts?: number }) & {
  /** When a retry run took this mail to send it (ISO). Another run leaves it alone for CLAIM_MS; any later mark replaces the mail without it. */
  claimed_at?: string;
};
/** How long a claim holds: longer than one run takes, shorter than the hour between runs, so a run that died lets the next one send. */
export const CLAIM_MS = 30 * 60_000;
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
    /* THE MAIL IS CLAIMED BEFORE IT IS SENT. The write lands only if the mail is still as this run read it, so of two runs at the same
       time one sends and the other moves on. */
    if (!(await claimOwed(sb, row.payload_hash as string, owed))) continue;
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
      const { claimed_at: _claim, ...unclaimed } = owed;   // the claim ends with the attempt
      void _claim;
      await markMailOwed(sb, row.payload_hash as string, { ...unclaimed, attempts } as OwedMail);
    }
  }
  return { checked: data?.length ?? 0, sent, failed, gaveUp };
}

/** Takes an owed mail for this run. False when another run holds a claim younger than CLAIM_MS, or when the row changed since it was read
 *  (the update is filtered on the mark, the attempt and the claim this run saw), or when the write failed: the mail then stays owed for a later run. */
async function claimOwed(sb: Admin, payloadHash: string, owed: OwedMail): Promise<boolean> {
  const seen = typeof owed.claimed_at === 'string' ? owed.claimed_at : null;
  if (seen && Date.now() - Date.parse(seen) < CLAIM_MS) return false;
  /* the body is read again just before the claim and written back from that read, not from the batch read, so a field written since the batch
     read (by the webhook) is kept; the filters below still require the mark as this run saw it */
  const { data: fresh, error: readErr } = await sb.from(T.whop_webhook_events).select('body').eq('payload_hash', payloadHash).maybeSingle();
  if (readErr || !fresh || typeof fresh.body !== 'object' || fresh.body === null) return false;
  const body = fresh.body as Record<string, unknown>;
  const now = body.mail_owed as OwedMail | null | undefined;
  if (!now || now.kind !== owed.kind || (now.attempts ?? null) !== (owed.attempts ?? null) || (now.claimed_at ?? null) !== seen) return false;
  const next = { ...body, mail_owed: { ...now, claimed_at: new Date().toISOString() } };
  /* still owed, still the same attempt, and still with the claim this run saw: a mail another run has sent (its mark removed) or counted since is not taken */
  let q = sb.from(T.whop_webhook_events).update({ body: next }).eq('payload_hash', payloadHash).not('body->mail_owed->>kind', 'is', null);
  q = typeof owed.attempts === 'number' ? q.eq('body->mail_owed->>attempts', String(owed.attempts)) : q.is('body->mail_owed->>attempts', null);
  q = seen ? q.eq('body->mail_owed->>claimed_at', seen) : q.is('body->mail_owed->>claimed_at', null);
  const { data, error } = await q.select('payload_hash');
  return !error && (data?.length ?? 0) === 1;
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
