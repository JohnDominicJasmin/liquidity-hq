'use client';
import { useEffect, useLayoutEffect, useReducer, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { AVAILABLE_LOCALES } from '@/lib/locales';
import { NOTICE_HOLD_KEY, NOTICE_HOLD_MAX_MS, noticeHoldSkipped, noticeReadDone, noticeReadKey, onNoticeReadDone } from '@/lib/noticeHold';

/* THE TOP NOTICE ROWS AND THEIR HEIGHT (PM, 31 Dec). The rows (payment failed, trial ended, paid ended, no trial, the trial countdown) sit in
 * the page flow above the content. Their real height is written to --notice-h on <html>, so a layout sized from the window (the Arena's chart,
 * app/globals.css) can take it off and still fit one screen. Measured in a layout effect, which runs before the browser paints: the frame a row
 * appears in is the frame the chart is shorter. A row that closes or wraps to more lines is a size change, and the observer writes the new
 * height (0 when no row shows, also after a sign-out, when every row goes). With no row the wrapper is empty and takes no room (globals.css,
 * .notice-rows:empty).
 *
 * ROW 348: the room the rows had last time is HELD from the first paint (lib/noticeHold.ts; the head script in components/RootDocument.tsx sets
 * html[data-notice-hold], --notice-hold and --notice-h when this device's account, width and language still match), so the page does not move when
 * the rows arrive about a second later. The hold ends, in the same frame as the real height is written, as soon as the rows are decided (session
 * known, plan read answered or failed) and after NOTICE_HOLD_MAX_MS at the latest. Once decided, the rows' height is remembered for the next load
 * (and forgotten when it is 0: closed with its x, or no row any more). */
export default function NoticeRows({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { user, loading, entitlementsLoading, isPro, paidLapsed } = useAuth();
  const { locale } = useLabels();
  const pathname = usePathname() ?? '';
  /* the rows that read on their own (lib/noticeHold.ts): the payment-failed row for a paying account, the paid-ended row after a lapse; decided only when
     their reads have ended too, so a row that mounts a request later does not make the room go and come back */
  const [, readsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onNoticeReadDone(readsChanged), []);
  const ownReads = user ? [...(isPro || paidLapsed ? [noticeReadKey('pf', user.id)] : []), ...(paidLapsed ? [noticeReadKey('pe', user.id)] : [])] : [];
  const decided = !loading && (!user || (!entitlementsLoading && ownReads.every(noticeReadDone)));
  /* what the observer needs to remember the height: read through a ref, so the observer set up once always sees the current values */
  const memo = useRef({ decided, uid: user?.id ?? null, locale, skipped: noticeHoldSkipped(pathname, AVAILABLE_LOCALES) });
  memo.current = { decided, uid: user?.id ?? null, locale, skipped: noticeHoldSkipped(pathname, AVAILABLE_LOCALES) };
  const lastH = useRef(-1);

  const remember = (h: number) => {
    const m = memo.current;
    if (!m.decided || !m.uid || m.skipped) return;
    try {
      if (h > 0) window.localStorage.setItem(NOTICE_HOLD_KEY, JSON.stringify({ uid: m.uid, h, w: window.innerWidth, lang: m.locale }));
      else window.localStorage.removeItem(NOTICE_HOLD_KEY);
    } catch { /* storage blocked: nothing is held next time */ }
  };
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    /* Whole pixels rounded up, written only when the height changed, so the chart's resize and this observer cannot set each other off. */
    const h = Math.ceil(el.getBoundingClientRect().height);
    if (h !== lastH.current) {
      lastH.current = h;
      document.documentElement.style.setProperty('--notice-h', `${h}px`);
    }
    /* while the room is held, the measured height is the held one, not the rows': nothing to remember yet */
    if (!document.documentElement.hasAttribute('data-notice-hold')) remember(h);
  };
  /* Ends the hold and writes the real height in the same frame (a layout effect or a timer callback, before the next paint). */
  const release = () => {
    const root = document.documentElement;
    if (root.hasAttribute('data-notice-hold')) {
      root.removeAttribute('data-notice-hold');
      root.style.removeProperty('--notice-hold');
    }
    measure();
  };

  useLayoutEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const cap = setTimeout(() => undefined, NOTICE_HOLD_MAX_MS);
    return () => { ro.disconnect(); clearTimeout(cap); root.removeAttribute('data-notice-hold'); root.style.removeProperty('--notice-hold'); root.style.setProperty('--notice-h', '0px'); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* the rows are decided (React has rendered them, or nothing, in this same commit): the hold ends now */
  useLayoutEffect(() => { if (decided) release(); }, [decided]); // eslint-disable-line react-hooks/exhaustive-deps
  /* another page or language: the remembered height follows the rows as they are now */
  useEffect(() => { if (decided && !document.documentElement.hasAttribute('data-notice-hold')) remember(lastH.current); }, [decided, pathname, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className="notice-rows">{children}</div>;
}
