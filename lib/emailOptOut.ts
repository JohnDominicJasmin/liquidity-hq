/* SERVER ONLY. Who asked not to get our product emails, kept WITHOUT the address (OWNER-RULES 30, 142aj).
 *
 * The list holds a fingerprint: HMAC-SHA256 of the lowercased address with EMAIL_OPTOUT_SECRET. Nobody without the secret can turn an
 * address into its fingerprint, and the fingerprint cannot be turned back into an address. The unsubscribe link carries the fingerprint, so
 * it needs no account, no login and no address in the URL. It works for a payer who has no account too.
 *
 * Without the secret nothing here can sign, so no link is made and nothing is looked up: emails go out as before, without the link.
 * NEVER ROTATE THE SECRET: every opt-out would stop matching. */
import { createHmac } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

type Env = Record<string, string | undefined>;
const FINGERPRINT = /^[0-9a-f]{64}$/;

export const isFingerprint = (s: unknown): s is string => typeof s === 'string' && FINGERPRINT.test(s);

export function optOutSecret(env: Env = process.env): string | null {
  return env.EMAIL_OPTOUT_SECRET?.trim() || null;
}

export function emailFingerprint(email: string, env: Env = process.env): string | null {
  const secret = optOutSecret(env);
  const clean = email.trim().toLowerCase();
  if (!secret || !clean) return null;
  return createHmac('sha256', secret).update(clean).digest('hex');
}

export function unsubscribeUrl(email: string, env: Env = process.env): string | null {
  const fp = emailFingerprint(email, env);
  if (!fp) return null;
  const base = (env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '') || 'https://liquidity-hq.com';
  return `${base}/api/email/unsubscribe?f=${fp}`;
}

/** true / false, or null when it could not be read (callers that must not send to somebody who opted out treat null as "do not send"). */
export async function isOptedOut(email: string, env: Env = process.env): Promise<boolean | null> {
  const fp = emailFingerprint(email, env);
  if (!fp) return false; // nothing can have been recorded without the secret
  const { data, error } = await getSupabaseAdmin().from(T.email_optouts).select('fingerprint').eq('fingerprint', fp).maybeSingle();
  if (error) return null;
  return data != null;
}

export async function setOptedOut(fingerprint: string, optedOut: boolean): Promise<boolean> {
  if (!isFingerprint(fingerprint)) return false;
  const db = getSupabaseAdmin();
  const { error } = optedOut
    ? await db.from(T.email_optouts).upsert({ fingerprint }, { onConflict: 'fingerprint', ignoreDuplicates: true })
    : await db.from(T.email_optouts).delete().eq('fingerprint', fingerprint);
  return !error;
}
