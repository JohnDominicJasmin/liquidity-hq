/* THE PERSON IS PRESENT (account hunt S4, PM 2026-12-10). Steps that must not be done by a stale or borrowed session (deleting the account, changing the sign-in email, setting a first password) ask the SERVER
 * whether the person signed in within the last few minutes. The sign-in time is the token's own `amr` claim (the time of each authentication method, which a token refresh does not move); a token that carries none
 * falls back to Auth's `last_sign_in_at`. Self-contained on purpose: it is added unchanged on every branch that needs it. */
import { fetchAuthUser } from '@/lib/authUser';

export const RECENT_SIGN_IN_MS = 10 * 60_000;

function claimsOf(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1] ?? '';
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as Record<string, unknown>;
  } catch { return null; }
}

/** When the person last authenticated with this token's session, in ms since epoch (newest `amr` entry), or null when the token carries none. */
export function authTimeMs(token: string): number | null {
  const amr = claimsOf(token)?.amr;
  if (!Array.isArray(amr)) return null;
  let best = 0;
  for (const e of amr) {
    const ts = (e as { timestamp?: unknown } | null)?.timestamp;
    if (typeof ts === 'number' && ts > best) best = ts;
  }
  return best > 0 ? best * 1000 : null;
}

/** Did the person sign in within the last `maxAgeMs` (default 10 minutes)? */
export async function signedInRecently(token: string, maxAgeMs: number = RECENT_SIGN_IN_MS, nowMs: number = Date.now()): Promise<boolean> {
  const fromToken = authTimeMs(token);
  if (fromToken != null) return nowMs - fromToken <= maxAgeMs;
  const user = await fetchAuthUser(token);
  const last = user?.last_sign_in_at ? Date.parse(user.last_sign_in_at) : NaN;
  return Number.isFinite(last) && nowMs - last <= maxAgeMs;
}
