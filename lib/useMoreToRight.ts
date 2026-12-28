'use client';
/* WHETHER A SIDEWAYS-SCROLLING ROW HAS MORE TO ITS RIGHT, so the right-edge fade (.hscroll-fade, app/globals.css) shows only then (row 233).
 * Before, the fade stood at the end of every row, including rows where everything fits. Re-read when the row is scrolled, when its own size changes
 * and when its content changes (chips added or removed). In a right-to-left page the row starts at its right end, so "more to the right" means it
 * has been scrolled away from that end. One pixel of slack for sub-pixel widths. */
import { useEffect, useState } from 'react';

/* A CALLBACK REF, not a ref object: a row that appears later (the coin buzz row needs two coins, the chat's prompts need the panel open) is
   picked up when it mounts, and a row that goes away stops being watched. */
export function useMoreToRight<T extends HTMLElement>(): [(node: T | null) => void, boolean] {
  const [el, setEl] = useState<T | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!el) return;
    const read = () => {
      const rtl = getComputedStyle(el).direction === 'rtl';
      const room = el.scrollWidth - el.clientWidth;
      setMore(room > 1 && (rtl ? Math.abs(el.scrollLeft) > 1 : room - el.scrollLeft > 1));
    };
    /* No read here: a ResizeObserver calls back once as soon as it observes, which gives the first reading (and keeps setState out of the effect body). */
    const first = typeof ResizeObserver === 'undefined' ? requestAnimationFrame(read) : 0;
    el.addEventListener('scroll', read, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(read) : null;
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    return () => { if (first) cancelAnimationFrame(first); el.removeEventListener('scroll', read); ro?.disconnect(); mo?.disconnect(); };
  }, [el]);
  return [setEl, el ? more : false];
}
