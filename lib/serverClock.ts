/* THE SERVER'S CLOCK, NOT THE DEVICE'S, JUDGES A SESSION AND A PLAN.
 *
 * A device whose clock is ahead (a phone set by hand, a laptop that drifted) made the sign-in library think every token had already expired: the token's expiry is a SERVER time, the library
 * compared it with the device's. Result, measured on a Pro account with the clock 2 hours ahead: 27 token refreshes in 12 seconds, each one rotating the refresh token, and on the next page
 * load the stored refresh token was refused, the session was removed, and the person was signed out (the Arena then moved a Pro account from 15m to 30m as it does for any signed-out visitor).
 *
 * This keeps ONE number, the device clock minus the server clock, measured from the server's own answers (the Date header of a database read, or a token response's expires_at minus expires_in,
 * both taken at the moment the answer arrives). It is kept in memory only and measured again on every page load and on every answer after it, so a person who corrects the clock is right again on
 * the next answer. Under SKEW_IGNORE_MS it counts as zero: a device with a correct clock behaves exactly as before. */

export const SKEW_IGNORE_MS = 60_000;

let skewMs = 0;

/** Record what the server's clock said at the moment the answer arrived (ms since 1970). */
export function noteServerTime(serverMs: number, deviceMs: number = Date.now()): void {
  if (!Number.isFinite(serverMs) || !Number.isFinite(deviceMs)) return;
  const s = deviceMs - serverMs;
  skewMs = Math.abs(s) < SKEW_IGNORE_MS ? 0 : s;
}

/** The same, from an HTTP Date header. A missing or unreadable header changes nothing. */
export function noteServerDateHeader(header: string | null | undefined, deviceMs: number = Date.now()): void {
  if (!header) return;
  const t = Date.parse(header);
  if (Number.isFinite(t)) noteServerTime(t, deviceMs);
}

/** Device clock minus server clock, in ms (0 while it is unknown or small). */
export function clockSkewMs(): number { return skewMs; }

/** Now, by the server's clock. Use it wherever a stored server time (a paid period, a trial end, a token expiry) is compared with the present. */
export function serverNow(deviceMs: number = Date.now()): number { return deviceMs - skewMs; }

/** For tests: forget the measurement. */
export function resetServerClock(): void { skewMs = 0; }

function jwtExpSeconds(jwt: unknown): number | null {
  if (typeof jwt !== 'string') return null;
  const part = jwt.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
  } catch { return null; }
}

/** The stored session as the sign-in library should see it: its `expires_at` is the access token's own `exp` (a server time) moved onto the device's clock by the measured skew, so the library's
 *  comparison with Date.now() means "is it expired by the SERVER's clock". Computed from the token's exp on every read, never from the stored expires_at, so nothing is shifted twice even if
 *  the library writes the object back. No skew, or anything that is not a session object, is returned untouched. */
export function shiftSessionForClock(raw: string | null, skew: number): string | null {
  if (raw === null || skew === 0) return raw;
  try {
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') return raw;
    const exp = jwtExpSeconds(s.access_token);
    if (exp === null) return raw;
    return JSON.stringify({ ...s, expires_at: Math.round(exp + skew / 1000) });
  } catch { return raw; }
}

/** Is this the stored session key (and not the code verifier or the user copy)? supabase-js default: `sb-<project>-auth-token`. */
export function isSessionStorageKey(key: string): boolean { return /^sb-.+-auth-token$/.test(key); }
