/* SERVER ONLY. A short-lived sealed value that lets an Undo put back a row the server has already deleted (PM, 2026-12-26).
 *
 * WHY. An Undo used to hold the delete back for six seconds and send it as the page closed (pagehide), and a request sent from a closing page cannot be trusted
 * (QA run 51863563398 lost 4 of 10). So the delete is sent at the confirm, while the page is alive, and the Undo asks the server to put the row back. For a row the
 * server removes for good (Research evidence), the delete answers with the row SEALED here: AES-256-GCM, so the browser can neither read nor change it, with a purpose
 * label (a value made for one kind of row never opens as another) and an expiry UNDO_TTL_MS later. The route that puts it back still checks the account and the parent row.
 *
 * THE KEY. Derived from SUPABASE_SERVICE_ROLE_KEY (HMAC-SHA256 with the purpose label), which every service already has: the routes cannot write without it.
 * No key = no value handed out, and the page's Undo then says it could not undo. */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** How long an Undo can put a row back: the toast is six seconds (it pauses while pointed at), so a minute is room for a slow answer and nothing more. */
export const UNDO_TTL_MS = 60_000;

function key(purpose: string, env: Env): Buffer | null {
  const secret = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return secret && purpose ? createHmac('sha256', secret).update(`lhq-undo-v1:${purpose}`, 'utf8').digest() : null;
}

/** The sealed value for one deleted row, or null when the server has no key. */
export function sealUndo(purpose: string, row: Record<string, unknown>, env: Env = process.env, nowMs: number = Date.now()): string | null {
  const k = key(purpose, env);
  if (!k || !row || typeof row !== 'object') return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify({ r: row, e: nowMs + UNDO_TTL_MS }), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64url');
}

/** The row a sealed value holds, only when it opens with this purpose's key and has not expired; otherwise null. The caller still checks the account and the parent. */
export function openUndo(purpose: string, value: unknown, env: Env = process.env, nowMs: number = Date.now()): Record<string, unknown> | null {
  const k = key(purpose, env);
  if (!k || typeof value !== 'string' || value.length > 32_768 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const raw = Buffer.from(value, 'base64url');
  if (raw.length < 12 + 16 + 2) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const body = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as { r?: unknown; e?: unknown };
    if (typeof body.e !== 'number' || !Number.isFinite(body.e) || nowMs > body.e) return null;
    if (!body.r || typeof body.r !== 'object' || Array.isArray(body.r)) return null;
    return body.r as Record<string, unknown>;
  } catch {
    return null;   // wrong key or purpose, changed bytes, or not ours
  }
}
