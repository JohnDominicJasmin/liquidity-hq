'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/* THE TOP NOTICE ROWS AND THEIR HEIGHT (PM, 31 Dec). The rows (payment failed, trial ended, paid ended, no trial, the trial countdown) sit in
 * the page flow above the content. Their real height is written to --notice-h on <html>, so a layout sized from the window (the Arena's chart,
 * app/globals.css) can take it off and still fit one screen. Measured in a layout effect, which runs before the browser paints: the frame a row
 * appears in is the frame the chart is shorter. A row that closes or wraps to more lines is a size change, and the observer writes the new
 * height (0 when no row shows, also after a sign-out, when every row goes). With no row the wrapper is empty and takes no room (globals.css,
 * .notice-rows:empty). */
export default function NoticeRows({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) return;
    /* Whole pixels rounded up, written only when the height changed, so the chart's resize and this observer cannot set each other off. */
    let last = -1;
    const set = () => {
      const h = Math.floor(el.getBoundingClientRect().height);
      if (h === last) return;
      last = h;
      root.style.setProperty('--notice-h', `${h}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.setProperty('--notice-h', '0px'); };
  }, []);
  return <div ref={ref} className="notice-rows">{children}</div>;
}
