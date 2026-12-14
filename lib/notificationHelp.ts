import type { LabelKey } from '@/lib/labelKeys';

/* Which "notifications are blocked" line fits this browser: the steps differ. Chromium browsers (Chrome, Edge, Brave, Opera) share one; Firefox and Safari have
 * their own; anything else gets the general line. Read from the user agent only to choose wording, never for anything else. */
export function notificationBlockedKey(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): LabelKey {
  if (/firefox|fxios/i.test(ua)) return 'NOTIFS_BLOCKED_FIREFOX';
  if (/chrome|chromium|crios|edg|opr\//i.test(ua)) return 'NOTIFS_BLOCKED_CHROMIUM';
  if (/safari/i.test(ua)) return 'NOTIFS_BLOCKED_SAFARI';
  return 'NOTIFS_BLOCKED_OTHER';
}
