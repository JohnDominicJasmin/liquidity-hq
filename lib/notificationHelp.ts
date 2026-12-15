import type { LabelKey } from '@/lib/labelKeys';

/* Which "notifications are blocked" line fits this browser: the steps differ. Phones first (the steps are the device's); then Chromium browsers (Chrome, Edge, Brave, Opera) share one; Firefox and Safari have
 * their own; anything else gets the general line. Read from the user agent only to choose wording, never for anything else. */
export function notificationBlockedKey(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): LabelKey {
  /* A phone has no lock icon beside an address bar the same way: Android points at the lock or the menu, iPhone and iPad at the device Settings (iPadOS can report itself as a Mac, so a Mac with touch is a tablet). */
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'NOTIFS_BLOCKED_IOS';
  if (/android/i.test(ua)) return 'NOTIFS_BLOCKED_ANDROID';
  if (/firefox|fxios/i.test(ua)) return 'NOTIFS_BLOCKED_FIREFOX';
  if (/chrome|chromium|crios|edg|opr\//i.test(ua)) return 'NOTIFS_BLOCKED_CHROMIUM';
  if (/safari/i.test(ua)) return 'NOTIFS_BLOCKED_SAFARI';
  return 'NOTIFS_BLOCKED_OTHER';
}
