/* SERVER ONLY. Who asked not to get our product emails, kept WITHOUT the address (OWNER-RULES 30, 142aj).
 *
 * The list holds a fingerprint: HMAC-SHA256 of the lowercased address with a key that lives IN THE DATABASE (lhq_email_optout_key: made once by the
 * migration, readable only through the service role, never rotated). Nobody without the key can turn an address into its fingerprint, and the
 * fingerprint cannot be turned back into an address. The unsubscribe link carries the fingerprint, so it needs no account, no login and no address
 * in the URL. It works for a payer who has no account too. Nothing to set on any service.
 *
 * If the key row cannot be read (migration not applied, database down) no link is made and nothing is looked up for the link; callers decide what
 * that means (see isOptedOut). NEVER ROTATE THE KEY: every opt-out would stop matching. */
import { createHmac } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

type Env = Record<string, string | undefined>;
const FINGERPRINT = /^[0-9a-f]{64}$/;

export const isFingerprint = (s: unknown): s is string => typeof s === 'string' && FINGERPRINT.test(s);

/* The key never changes, so it is read once per process. Only a successful read is kept. */
const cache = ((globalThis as { __lhqOptOutKey?: { key: Buffer | null } }).__lhqOptOutKey ??= { key: null });

async function optOutKey(): Promise<Buffer | null> {
  if (cache.key) return cache.key;
  const { data, error } = await getSupabaseAdmin().from(T.email_optout_key).select('key').eq('id', 1).maybeSingle();
  if (error || !data || typeof data.key !== 'string') return null;
  // PostgREST sends bytea as '\x' + hex.
  const hex = data.key.replace(/^\\x/, '');
  if (!/^[0-9a-f]{32,}$/i.test(hex)) return null;
  cache.key = Buffer.from(hex, 'hex');
  return cache.key;
}

export async function emailFingerprint(email: string): Promise<string | null> {
  const clean = email.trim().toLowerCase();
  const key = clean ? await optOutKey().catch(() => null) : null;
  return key ? createHmac('sha256', key).update(clean).digest('hex') : null;
}

export async function unsubscribeUrl(email: string, env: Env = process.env, locale?: string | null): Promise<string | null> {
  const fp = await emailFingerprint(email);
  if (!fp) return null;
  const base = (env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '') || 'https://liquidity-hq.com';
  /* row 312: the mail's language rides along as `l` (ko, zh or ru only), so the page answers in it; English mails carry none, as before */
  const l = locale === 'ko' || locale === 'zh' || locale === 'ru' ? `&l=${locale}` : '';
  return `${base}/api/email/unsubscribe?f=${fp}${l}`;
}

/** true / false, or null when it could not be read (callers that must not send to somebody who opted out treat null as "do not send"). */
export async function isOptedOut(email: string): Promise<boolean | null> {
  const fp = await emailFingerprint(email);
  if (!fp) return null;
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
