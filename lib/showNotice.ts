/* A NOTIFICATION THE PAGE RAISES ITSELF, SAFE ON EVERY BROWSER (code review, PM 2 Jan 2027). Android Chrome throws on `new Notification()` once the
 * permission is granted ("use ServiceWorkerRegistration.showNotification() instead"), and a throw inside a React effect takes the whole app to the
 * error screen. So the service worker shows it first (public/sw.js opens `url` on a tap), and the constructor is only the fallback for a browser
 * with no service worker. Each step is in its own try, and this never throws or rejects: a notification that cannot be shown is left out. */
export interface NoticeOptions {
  body: string;
  /** Where a tap takes the reader, an app path such as '/news'. */
  url: string;
  tag?: string;
  requireInteraction?: boolean;
}

export async function showNotice(title: string, o: NoticeOptions): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  } catch { return; }
  /* getRegistration, not `ready`: `ready` never settles on a page with no service worker, and the fallback would never run. */
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      await reg.showNotification(title, { body: o.body, icon: '/icons/icon-192.png', tag: o.tag, requireInteraction: o.requireInteraction, data: { url: o.url } });
      return;
    }
  } catch { /* fall back to the constructor below */ }
  try {
    const shown = new Notification(title, { body: o.body, tag: o.tag, requireInteraction: o.requireInteraction });
    shown.onclick = () => {
      window.focus();
      if (window.location.pathname + window.location.search !== o.url) window.location.assign(o.url);
      shown.close();
    };
  } catch { /* no way to show it on this browser: the alert stays in the app's own list */ }
}
