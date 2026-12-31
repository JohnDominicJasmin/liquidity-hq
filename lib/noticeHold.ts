/* ROW 348 (PM, 31 Dec; QA dump 52977581342 at 360: the Free notice row mounted about 1.1 s after load and moved the page 67 px, layout shift 0.105).
 * The rows wait for the restored session and the plan read, so they cannot be drawn earlier. Instead this device remembers, per account, how tall the
 * rows were the last time they were decided, at which window width and in which language; the head script (components/RootDocument.tsx) holds that room,
 * and sets --notice-h, from the first paint when all four still fit; components/NoticeRows.tsx gives it back as soon as the rows are decided, the plan
 * read failed, or 5 s have passed. Only empty room is held, never a row.
 * Plain module (no React), so the server's head script and the client wrapper read the same lists. */

/** localStorage key of the remembered rows: JSON { uid, h, w, lang } (h in whole px, w = window.innerWidth, lang = the page's language). */
export const NOTICE_HOLD_KEY = 'lhq_notice_hold';

/** The hold always ends this long after the page starts, whatever the plan read is doing. */
export const NOTICE_HOLD_MAX_MS = 60_000;

/** Pages that never hold the room: public pages (no account rows; the same list as AppShell's DATA_FREE_ROUTES), the sign-in screens
 *  (AppShell's AUTH_ROUTES), /upgrade (its trial rows are left out there) and the landing pages ("/" and the one-segment locale paths). */
export const NOTICE_HOLD_SKIP_PATHS: readonly string[] = [
  '/upgrade',
  '/login', '/forgot-password', '/reset-password', '/auth/callback',
  '/about', '/faq', '/privacy', '/terms', '/changelog', '/help', '/learn', '/contact', '/disclaimer', '/refund', '/security', '/accessibility', '/status', '/offline', '/hours',
];

/* TWO ROWS READ ON THEIR OWN (PM's check of row 348): the payment-failed row (components/PaymentFailedBanner.tsx, for a paying account) and the paid-ended
 * row (components/PaidEndedNotice.tsx, after a paid plan lapsed) each ask /api/subscription after the plan read, so they mount a request later. NoticeRows
 * keeps the room until the reads it is waiting for have ended (or NOTICE_HOLD_MAX_MS), so the room is not given back and taken again. Each row marks its
 * read done in the same task as it sets its own state, so React renders both in one commit. Keys: 'pf:<user id>' and 'pe:<user id>'. */
const readsDone = new Set<string>();
const readListeners = new Set<() => void>();
export const noticeReadKey = (row: 'pf' | 'pe', userId: string) => `${row}:${userId}`;
export function markNoticeReadDone(key: string): void { readsDone.add(key); for (const l of [...readListeners]) l(); }
export function noticeReadDone(key: string): boolean { return readsDone.has(key); }
export function onNoticeReadDone(l: () => void): () => void { readListeners.add(l); return () => { readListeners.delete(l); }; }

/** True where the room is never held or remembered (the same test the head script runs). */
export function noticeHoldSkipped(pathname: string, landingLocales: readonly string[]): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (p === '/' || p === '' || p.startsWith('/ops')) return true;
  const seg = p.split('/').filter(Boolean);
  if (seg.length === 1 && landingLocales.includes(seg[0])) return true;
  return NOTICE_HOLD_SKIP_PATHS.includes(p);
}
