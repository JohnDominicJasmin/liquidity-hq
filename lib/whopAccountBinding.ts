/* SERVER ONLY. Ties a Whop payment made on /upgrade to the LiquidityHQ ACCOUNT that opened the checkout (#1630 item 37, 142y), so the payment is matched by account and not by the address
 * the payer typed.
 *
 * HOW. When a signed-in buyer opens the embedded checkout, the page asks /api/whop/binding for two metadata values and gives them to Whop's checkout (`metadata`, "your own key/value pairs to
 * record against the order and read back on the payment"). They come back on the payment webhook in `data.metadata`:
 *   lhq_uid  the account id
 *   lhq_sig  HMAC-SHA256 of the id, keyed with WHOP_WEBHOOK_SECRET (a secret only this server and Whop's webhook signing share)
 * The webhook trusts `lhq_uid` ONLY when `lhq_sig` verifies. A buyer cannot make a signature for another account, so a changed or invented `lhq_uid` verifies as nothing and the payment falls back
 * to the email rule exactly as before. The best a buyer can do is replay the pair this server gave THEM, which names their own account.
 *
 * WHAT IT DOES NOT COVER. A buyer who pays on Whop's marketplace, or on the hosted fallback link, has no binding: those stay on the payer-email rule (and the pending claim).
 * No Whop API call is made here, so no Whop key or scope is needed and it behaves the same on the sandbox. */
import { createHmac, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

export const BINDING_UID = 'lhq_uid';
export const BINDING_SIG = 'lhq_sig';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(uid: string, secret: string): string {
  return createHmac('sha256', secret).update(`lhq-whop-account:${uid.toLowerCase()}`).digest('hex');
}

/** The two metadata values for this account, or null when the server has no signing secret (then nothing is bound and the email rule decides). */
export function bindingFor(userId: string, env: Env = process.env): Record<string, string> | null {
  const secret = env.WHOP_WEBHOOK_SECRET?.trim();
  if (!secret || !UUID.test(userId)) return null;
  return { [BINDING_UID]: userId.toLowerCase(), [BINDING_SIG]: sign(userId, secret) };
}

/** The account id a payment's metadata names, only when its signature is ours; otherwise null. */
export function verifiedBinding(metadata: unknown, env: Env = process.env): string | null {
  const secret = env.WHOP_WEBHOOK_SECRET?.trim();
  if (!secret || typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const m = metadata as Record<string, unknown>;
  const uid = m[BINDING_UID];
  const sig = m[BINDING_SIG];
  if (typeof uid !== 'string' || typeof sig !== 'string' || !UUID.test(uid) || !/^[0-9a-f]{64}$/i.test(sig)) return null;
  const want = Buffer.from(sign(uid, secret), 'hex');
  const got = Buffer.from(sig.toLowerCase(), 'hex');
  return got.length === want.length && timingSafeEqual(got, want) ? uid.toLowerCase() : null;
}
