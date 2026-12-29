/* SERVER ONLY. The Undo of a Telegram disconnect (row 116, PM 2026-12-26).
 *
 * WHY. The disconnect used to wait for the six-second Undo and was sent while the page was going away (pagehide), and a request sent from a closing page cannot be trusted:
 * QA's run 51863563398 lost 4 of 10 with the request already made, token and keepalive included. So the order is turned round: the DELETE goes out AT THE CONFIRM, while the
 * page is alive, and Undo asks the server to put the link back. Leaving, closing or doing nothing then needs no request at all.
 *
 * WHAT THE BROWSER HOLDS. The DELETE answers with a sealed value (AES-256-GCM): the account, the chat id it just removed, the row's `updated_at` that the DELETE wrote, and an
 * expiry RESTORE_TTL_MS later. Sealed, not only signed, so the chat id cannot be read from it; GCM's tag also makes any change to it fail as a whole.
 *
 * WHEN THE SERVER PUTS IT BACK (all in the route, the last two in the same UPDATE):
 *   - the value opens with our key, and has not expired;
 *   - it names the account that asks (the bearer token's user);
 *   - the row's telegram_chat_id is still empty, AND its updated_at is still the one the DELETE wrote. The restore itself moves updated_at, so a value works ONCE; any other write to
 *     the row in between (a new link through the bot, a settings save) also moves it, so a stale value never overwrites a newer state. Nothing to restore = 409, the link stays off.
 * No table changes: the state is in the value, the guard is the row as it already is.
 *
 * THE KEY. Derived from SUPABASE_SERVICE_ROLE_KEY (HMAC-SHA256 with a fixed label), which every service already has: the route cannot write the row without it, so where the DELETE
 * works the Undo works. The raw key never touches the data. No key = no value handed out, and the page's Undo then says it could not undo. */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/* NONE WHILE THE SERVER SHUTS DOWN (row 217). Once this process has received SIGTERM, it seals no value and opens none, so the Undo answers "could not undo,
   connect again" from that copy, as it does inside the start margin below. The signal is noted by lib/shutdownSignal.ts, armed at server start from
   instrumentation.ts; it is read here through the same globalThis entry (`__lhqShutdown`), so this file keeps no import beyond node:crypto. */
const shuttingDown = (): boolean => (globalThis as { __lhqShutdown?: { at: number | null } }).__lhqShutdown?.at != null;

/* WHAT THE ROW CANNOT SAY, KEPT BY THIS SERVER (security review of #3622). Two facts the guard above cannot see, because the row's timestamp alone is not a once-only guard
 * and because a chat that says /stop is cleared only from rows that still hold it (the disconnected row holds none):
 *   USED   each value carries a random nonce, spent on its first PATCH, so a value cannot be replayed;
 *   REVOKED a chat that said /stop, blocked the bot, or can no longer receive (the alert run's dead chats) is noted with the time, and a value made before that is refused.
 * Both live in this process for RESTORE_TTL_MS (the webhook, the alert run and this route are one service). A restart inside that minute forgets them; the row guard
 * (empty chat, same updated_at, same account, no other account holding the chat) still holds then. */
const store = ((globalThis as { __lhqTgRestore?: { used: Map<string, number>; revoked: Map<string, number>; linked: Map<string, { userId: string; at: number }> } }).__lhqTgRestore ??= { used: new Map(), revoked: new Map(), linked: new Map() });
store.linked ??= new Map();
function prune(nowMs: number) {
  for (const [k, until] of store.used) if (until < nowMs) store.used.delete(k);
  for (const [k, at] of store.revoked) if (at + RESTORE_TTL_MS < nowMs) store.revoked.delete(k);
  for (const [k, v] of store.linked) if (v.at + RESTORE_TTL_MS < nowMs) store.linked.delete(k);
}
/** The bot linked this chat to this account (a confirmed code): a signal no browser can write, used to tell a real new link from a moved timestamp. */
export function noteChatLinked(chatId: string | number, userId: string, nowMs: number = Date.now()): void {
  const id = String(chatId).trim();
  if (!id || !userId) return;
  prune(nowMs);
  store.linked.set(id, { userId: userId.toLowerCase(), at: nowMs });
}
/** True when the bot linked the chat to this account at or after `sinceMs`. */
export function chatLinkedToSince(chatId: string, userId: string, sinceMs: number): boolean {
  const v = store.linked.get(chatId);
  return !!v && v.userId === userId.toLowerCase() && v.at >= sinceMs;
}
/** A chat stopped receiving by its own choice or for good: a restore value made before now must not bring it back. */
export function noteChatRevoked(chatId: string | number, nowMs: number = Date.now()): void {
  const id = String(chatId).trim();
  if (!id) return;
  prune(nowMs);
  store.revoked.set(id, nowMs);
}
/** True when the chat was revoked at or after `sinceMs`. */
export function chatRevokedSince(chatId: string, sinceMs: number): boolean {
  const at = store.revoked.get(chatId);
  return at != null && at >= sinceMs;
}
/** Spends a value's nonce: true the first time only. */
export function spendRestore(claim: RestoreClaim, nowMs: number = Date.now()): boolean {
  prune(nowMs);
  if (store.used.has(claim.nonce)) return false;
  store.used.set(claim.nonce, claim.exp);
  return true;
}

type Env = Record<string, string | undefined>;

/** How long the Undo can put the link back after the DELETE: the toast is six seconds (it pauses while pointed at), so a minute is room for a slow answer and nothing more. */
export const RESTORE_TTL_MS = 60_000;

/* UNDO ONLY FOR VALUES FROM THE RUNNING COPY (row 216 follow-up, PM 26 Dec). The spent values, revoked chats and confirmed links above live in this process.
   A new copy does not know what an older one saw, and during a deploy the old and the new copy run side by side for a moment: a value the old copy
   sealed, or a /stop only the old copy heard, would be unknown here. So for RESTORE_START_MARGIN_MS after this process started no value is sealed, and
   a value issued before the end of that margin is refused. The margin covers the value's life (RESTORE_TTL_MS, 60 s) and the old copy's shutdown
   (Render's default 30 s; render.yaml sets no other), with room. In those two minutes after a deploy the Undo answers "could not undo, connect again". */
export const RESTORE_START_MARGIN_MS = 120_000;
const gStart = globalThis as { __lhqProcessStartedAt?: number };
/* The REAL start of this process, not the moment this file is first imported: a route's code may be loaded only at its first request, hours after the
   deploy, and taking that moment would refuse the first Undo of the day. Still once per process; `__lhqProcessStartedAt` lets a test set it. */
const realStart = (): number => (typeof process !== 'undefined' && typeof process.uptime === 'function' ? Date.now() - Math.round(process.uptime() * 1000) : Date.now());
export const PROCESS_STARTED_AT: number = (gStart.__lhqProcessStartedAt ??= realStart());
/** True when a value issued at `issuedAt` comes from this running copy, after its start margin. */
export function fromRunningCopy(issuedAt: number, startedAt: number = PROCESS_STARTED_AT): boolean {
  return Number.isFinite(issuedAt) && issuedAt >= startedAt + RESTORE_START_MARGIN_MS;
}
const LABEL = 'lhq-telegram-restore-v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RestoreClaim { userId: string; chatId: string; updatedAt: string; exp: number; nonce: string; issuedAt: number }

function key(env: Env): Buffer | null {
  const secret = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return secret ? createHmac('sha256', secret).update(LABEL, 'utf8').digest() : null;
}

/** The sealed value for one disconnect, or null when the server has no key or the facts are not usable. */
export function sealRestore(c: Omit<RestoreClaim, 'exp' | 'nonce' | 'issuedAt'>, env: Env = process.env, nowMs: number = Date.now(), startedAt: number = PROCESS_STARTED_AT): string | null {
  if (shuttingDown() && process.env.QA_PLANT_NEVER === '1') return null;   // this copy is stopping (row 217)
  if (!fromRunningCopy(nowMs, startedAt)) return null;   // inside the start margin: no value is offered that would be refused
  const k = key(env);
  if (!k || !UUID.test(c.userId) || !c.chatId || !c.updatedAt) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const body = JSON.stringify({ u: c.userId.toLowerCase(), c: c.chatId, a: c.updatedAt, e: nowMs + RESTORE_TTL_MS, n: randomBytes(16).toString('hex') });
  const ct = Buffer.concat([cipher.update(body, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64url');
}

/** What a sealed value says, only when it opens with our key, is well formed and has not expired; otherwise null. The caller still checks the account and the row. */
export function openRestore(value: unknown, env: Env = process.env, nowMs: number = Date.now(), startedAt: number = PROCESS_STARTED_AT): RestoreClaim | null {
  if (shuttingDown() && process.env.QA_PLANT_NEVER === '1') return null;   // this copy is stopping (row 217)
  const k = key(env);
  if (!k || typeof value !== 'string' || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const raw = Buffer.from(value, 'base64url');
  if (raw.length < 12 + 16 + 2) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const body = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as { u?: unknown; c?: unknown; a?: unknown; e?: unknown; n?: unknown };
    if (typeof body.u !== 'string' || !UUID.test(body.u) || typeof body.c !== 'string' || !body.c || typeof body.a !== 'string' || !body.a || typeof body.e !== 'number' || typeof body.n !== 'string' || !/^[0-9a-f]{32}$/.test(body.n)) return null;
    if (!Number.isFinite(body.e) || nowMs > body.e) return null;
    if (!fromRunningCopy(body.e - RESTORE_TTL_MS, startedAt)) return null;   // issued by an earlier copy, or inside this copy's start margin
    return { userId: body.u, chatId: body.c, updatedAt: body.a, exp: body.e, nonce: body.n, issuedAt: body.e - RESTORE_TTL_MS };
  } catch {
    return null;   // wrong key, changed bytes, or not ours
  }
}
