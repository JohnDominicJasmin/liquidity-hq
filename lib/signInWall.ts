/* THE SIGN-IN WALL KEEPS WHERE THE VISITOR WAS (first-hour bug hunt, PM 2026-12-11). A signed-out visitor who presses Run, Deep or the Ask AI sign-in used to be sent to a bare /login:
 * no sign-up flag and no way back, so after signing in they landed on the dashboard behind the setup wizard and the coin, timeframe and page they came from were gone.
 * The way back is a same-origin path (lib/safeNext.ts decides; anything else falls back), carried in ?next= through the sign-in and the emailed link. */
import { safeNextPath } from './safeNext.ts';

export function signInWallHref(next: string | null | undefined, fallback: string = '/dashboard'): string {
  return `/login?signup=1&next=${encodeURIComponent(safeNextPath(next, fallback))}`;
}

/** The way to the sign-in page from a page that is not the sign-in wall of a tool: the same page is the way back (/login?next=...), through safeNextPath. The sign-in and account pages themselves, and
 *  the landing page, have no page worth returning to (the sign-in page would send itself back to itself), so they get the plain /login. */
export function signInReturnHref(here: string | null | undefined): string {
  if (!here || here === '/' || /^\/(login|auth|forgot-password|reset-password)(?:[/?#]|$)/.test(here)) return '/login';
  const safe = safeNextPath(here, '');
  return safe ? `/login?next=${encodeURIComponent(safe)}` : '/login';
}
