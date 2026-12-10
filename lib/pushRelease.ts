/* THE BROWSER'S PUSH SUBSCRIPTION LEAVES WITH THE ACCOUNT (alerts hunt, PM 2026-12-11). Signing out used to leave this browser subscribed and its row on the account, so the device kept receiving that
 * account's alerts, and the next person to sign in here saw "Push active" for a row that was not theirs. On a deliberate or idle sign-out this removes the row (while the session can still say who is asking) and
 * unsubscribes the browser. Best effort and bounded: signing out never waits on it for long and never fails because of it. */
export async function releasePushOnThisBrowser(getToken: () => Promise<string | null>, timeoutMs: number = 3000): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    const work = (async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) return;
      const token = await getToken();
      if (token) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => null);
      }
      await sub.unsubscribe().catch(() => false);
    })();
    await Promise.race([work, new Promise<void>(resolve => setTimeout(resolve, timeoutMs))]);
  } catch { /* nothing to release, or blocked: the sign-out goes on */ }
}
