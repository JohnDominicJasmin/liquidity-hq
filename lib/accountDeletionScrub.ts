import type { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { WHOP_CLAIM_DAYS, WHOP_MEMBERSHIP_EVENT, WHOP_PENDING_CLAIM_EVENT } from '@/lib/whopGrant';

type Admin = ReturnType<typeof getSupabaseAdmin>;

/* WHAT A DELETION ALSO CLEARS, AND WHAT THE HOURLY JOB AGES OUT (PM order 31 Dec, item 4).
 *
 * After an account is deleted, the payment record (with the email address used to pay) and the trial fingerprint's hash stay. These are the rows that held the person
 * without being the payment record:
 *   - the trial fingerprint keeps its keyed hash (the owner decides about the hash itself) but no longer names the deleted account;
 *   - the staff audit rows about the account keep what staff did, with the account's email address taken out of their detail;
 *   - the membership links keep the membership, its plan and its state (the payment's side) but no longer name the account, unless a stop of
 *     that membership is still owed (lib/whopRenewalCheck.ts retryOwedStops needs it; a deletion stops every billing membership first, so
 *     this is the rare case of a stop Whop has not confirmed yet).
 * The hourly job removes sign-up IP rows older than 24 hours (the sign-up limit reads only the last 24 hours) and pending payment claims past
 * their claim window (WHOP_CLAIM_DAYS), which nobody can claim any more. The delivery of the payment itself is a separate row and stays. */

const FINGERPRINTS = T.user_subscriptions.replace(/user_subscriptions$/, 'trial_fingerprints');
/* The sign-up IP log is written by the auth hook under one name on every project (migration 20260725p). */
const SIGNUP_IP_LOG = 'lhq_signup_ip_log';
const IP_KEEP_MS = 24 * 60 * 60 * 1000;
const EMAIL_IN_AUDIT = '[deleted account]';

/** The account's email taken out of a stored value, matched without regard to case. Pure. */
export function withoutEmail(value: unknown, email: string): { value: unknown; changed: boolean } {
  if (!email) return { value, changed: false };
  const text = JSON.stringify(value ?? null);
  const esc = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const next = text.replace(new RegExp(esc, 'gi'), EMAIL_IN_AUDIT);
  return next === text ? { value, changed: false } : { value: JSON.parse(next), changed: true };
}

/** Runs after the account and its own rows are gone. Returns the names of the steps that failed (reported by the caller); never throws. */
export async function scrubAfterDeletion(db: Admin, userId: string, email: string | null | undefined): Promise<string[]> {
  const failed: string[] = [];
  try {
    const { error } = await db.from(FINGERPRINTS).update({ first_user_id: null }).eq('first_user_id', userId);
    if (error) failed.push(`trial fingerprint (${error.message})`);
  } catch (e) { failed.push(`trial fingerprint (${e instanceof Error ? e.message : String(e)})`); }

  if (email) {
    try {
      const { data, error } = await db.from(T.admin_audit_log).select('id, detail').eq('target_user_id', userId);
      if (error) failed.push(`audit read (${error.message})`);
      for (const row of data ?? []) {
        const r = withoutEmail((row as { detail?: unknown }).detail, email);
        if (!r.changed) continue;
        const { error: upErr } = await db.from(T.admin_audit_log).update({ detail: r.value }).eq('id', (row as { id: unknown }).id);
        if (upErr) failed.push(`audit row (${upErr.message})`);
      }
    } catch (e) { failed.push(`audit (${e instanceof Error ? e.message : String(e)})`); }
  }

  try {
    const { data, error } = await db.from(T.whop_webhook_events).select('payload_hash, body').eq('event', WHOP_MEMBERSHIP_EVENT).eq('body->>account_id', userId);
    if (error) failed.push(`membership links read (${error.message})`);
    for (const row of data ?? []) {
      const body = (row as { body?: Record<string, unknown> | null }).body ?? {};
      /* A stop Whop has not confirmed yet needs the account id until it is done: the link is only MARKED, and the hourly job (ageOutPersonalRows) clears the id once the stop is no longer owed. */
      const { account_id: _gone, ...rest } = body;
      const next = body.stop_owed ? { ...body, account_deleted: true } : { ...rest, account_id: null };
      const { error: upErr } = await db.from(T.whop_webhook_events).update({ body: next })
        .eq('payload_hash', (row as { payload_hash: unknown }).payload_hash).eq('body->>account_id', userId);
      if (upErr) failed.push(`membership link (${upErr.message})`);
    }
  } catch (e) { failed.push(`membership links (${e instanceof Error ? e.message : String(e)})`); }
  return failed;
}

/** The hourly ageing: sign-up IP rows past 24 hours, pending claims past their window, and the account id on a deleted account's link once its owed stop is done. Returns how many of each, or null for a step that failed. */
export async function ageOutPersonalRows(db: Admin, now: Date = new Date()): Promise<{ ipRows: number | null; staleClaims: number | null; links: number | null }> {
  const out = { ipRows: null as number | null, staleClaims: null as number | null, links: null as number | null };
  try {
    const { data, error } = await db.from(T.whop_webhook_events).select('payload_hash, body').eq('event', WHOP_MEMBERSHIP_EVENT).eq('body->>account_deleted', 'true').is('body->>stop_owed', null);
    if (error) console.error(`[age-out] deleted accounts' links: ${error.message}`);
    else {
      let n = 0;
      for (const row of data ?? []) {
        const { account_deleted: _m, account_id: _id, ...rest } = ((row as { body?: Record<string, unknown> | null }).body ?? {});
        const { error: upErr } = await db.from(T.whop_webhook_events).update({ body: { ...rest, account_id: null } }).eq('payload_hash', (row as { payload_hash: unknown }).payload_hash).is('body->>stop_owed', null);
        if (!upErr) n++;
      }
      out.links = n;
    }
  } catch (e) { console.error(`[age-out] deleted accounts' links: ${e instanceof Error ? e.message : String(e)}`); }
  try {
    const { data, error } = await db.from(SIGNUP_IP_LOG).delete().lt('created_at', new Date(now.getTime() - IP_KEEP_MS).toISOString()).select('id');
    if (!error) out.ipRows = (data ?? []).length;
    else console.error(`[age-out] sign-up IP log: ${error.message}`);
  } catch (e) { console.error(`[age-out] sign-up IP log: ${e instanceof Error ? e.message : String(e)}`); }
  try {
    const cutoff = new Date(now.getTime() - WHOP_CLAIM_DAYS * 86_400_000).toISOString();
    const { data, error } = await db.from(T.whop_webhook_events).delete().eq('event', WHOP_PENDING_CLAIM_EVENT).lt('received_at', cutoff).select('payload_hash');
    if (!error) out.staleClaims = (data ?? []).length;
    else console.error(`[age-out] pending claims: ${error.message}`);
  } catch (e) { console.error(`[age-out] pending claims: ${e instanceof Error ? e.message : String(e)}`); }
  return out;
}
