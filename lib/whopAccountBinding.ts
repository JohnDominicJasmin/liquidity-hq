/* SERVER ONLY. Ties a Whop payment made on /upgrade to the LiquidityHQ ACCOUNT that opened the checkout (#1630 item 37, 142y), so the payment is matched by account and not by the address
 * the payer typed.
 *
 * HOW. When a signed-in buyer opens the embedded checkout, the page asks /api/whop/binding for two metadata values and gives them to Whop's checkout (`metadata`, "your own key/value pairs to
 * record against the order and read back on the payment"). They come back on the payment webhook in `data.metadata`:
 *   lhq_uid  the account id
 *   lhq_exp  when the binding stops being valid (seconds since epoch, BINDING_TTL_S after it was made)
 *   lhq_sig  HMAC-SHA256 of the id AND the expiry, keyed with WHOP_WEBHOOK_SECRET (a secret only this server and Whop's webhook signing share)
 * The webhook trusts `lhq_uid` ONLY when `lhq_sig` verifies AND the payment was paid no later than `lhq_exp`. A buyer cannot make a signature for another account, so a changed or invented `lhq_uid`
 * verifies as nothing and the payment falls back to the email rule exactly as before. Changing `lhq_exp` breaks the signature too. A binding captured from a past checkout cannot be replayed onto a
 * checkout opened after it expired; within its life it can only name the account it was made for. The expiry is compared with the PAYMENT's own paid time, not with the clock at the webhook, because
 * Whop retries a delivery for up to 71 hours and a late delivery of an in-time payment must still match.
 *
 * WHAT IT DOES NOT COVER. A buyer who pays on Whop's marketplace, or on the hosted fallback link, has no binding: those stay on the payer-email rule (and the pending claim).
 * No Whop API call is made here, so no Whop key or scope is needed and it behaves the same on the sandbox. */
import { createHmac, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** THE SWITCH (PM and owner, 2026-12-21). The binding ships DORMANT: it is used only when WHOP_ACCOUNT_BINDING is `1` or `true` on the service. Off (unset, or anything else): /api/whop/binding hands out no
 *  metadata, so the checkout carries none, and the webhook ignores any lhq_* metadata it is sent, so the payer's email decides exactly as before. It is turned on after the 24 Dec sandbox proof that Whop echoes
 *  `data.metadata`. The signing and checking functions below do not read it: the two callers do, so a test can still exercise them directly. */
export function bindingEnabled(env: Env = process.env): boolean {
  const v = env.WHOP_ACCOUNT_BINDING?.trim().toLowerCase();
  return v === '1' || v === 'true';
}

export const BINDING_UID = 'lhq_uid';
export const BINDING_EXP = 'lhq_exp';
export const BINDING_SIG = 'lhq_sig';
/** How long a binding is good for after it is made. 12 hours (PM, 2026-12-21): Whop takes metadata at create only, so a binding that ran out while a buyer still had the checkout open would drop them silently to email matching, and reopening a checkout clears what they typed. Replaying a captured binding only ever pays FOR the account it names, never grants anyone else access, so the longer life costs little. The paid-time-before-expiry check below is unchanged. */
export const BINDING_TTL_S = 12 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(uid: string, exp: number, secret: string): string {
  return createHmac('sha256', secret).update(`lhq-whop-account:${uid.toLowerCase()}:${exp}`).digest('hex');
}

/** The two metadata values for this account, or null when the server has no signing secret (then nothing is bound and the email rule decides). */
export function bindingFor(userId: string, env: Env = process.env, nowMs: number = Date.now()): Record<string, string> | null {
  const secret = env.WHOP_WEBHOOK_SECRET?.trim();
  if (!secret || !UUID.test(userId)) return null;
  const exp = Math.floor(nowMs / 1000) + BINDING_TTL_S;
  return { [BINDING_UID]: userId.toLowerCase(), [BINDING_EXP]: String(exp), [BINDING_SIG]: sign(userId, exp, secret) };
}

/** The account id a payment's metadata names, only when its signature is ours and the payment was paid (`paidAtMs`) no later than the binding's expiry; otherwise null. */
export function verifiedBinding(metadata: unknown, paidAtMs: number, env: Env = process.env): string | null {
  const secret = env.WHOP_WEBHOOK_SECRET?.trim();
  if (!secret || typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const m = metadata as Record<string, unknown>;
  const uid = m[BINDING_UID];
  const sig = m[BINDING_SIG];
  const expRaw = m[BINDING_EXP];
  if (typeof uid !== 'string' || typeof sig !== 'string' || typeof expRaw !== 'string' || !UUID.test(uid) || !/^[0-9a-f]{64}$/i.test(sig) || !/^\d{9,11}$/.test(expRaw)) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(paidAtMs) || paidAtMs > exp * 1000) return null;
  const want = Buffer.from(sign(uid, exp, secret), 'hex');
  const got = Buffer.from(sig.toLowerCase(), 'hex');
  return got.length === want.length && timingSafeEqual(got, want) ? uid.toLowerCase() : null;
}
