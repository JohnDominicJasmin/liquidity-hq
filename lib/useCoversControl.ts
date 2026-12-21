'use client';
import { useEffect, useState, type RefObject } from 'react';

/* A FLOATING ELEMENT THAT STEPS ASIDE FROM ANY CONTROL IT WOULD HIDE (#1651 page review, PM 2026-12-10; the Ask AI circle does the same in components/GrokChat.tsx).
 * True while the element's box covers a visible control that is small (72 px or less on both sides) or of which it hides at least a quarter. Tab bars and the mobile header are left out (they sit under
 * floating things by design). Checked at most once per 120 ms on scroll, resize and page changes. Pure browser measurement, nothing stored. */
const CONTROLS = 'a,button,input,select,textarea,[role="button"],[role="checkbox"],[role="switch"],[role="tab"],summary';
const SMALL = 72;
/* TEXT AND FIGURES TOO (owner pictures): the chip sat on a watchlist price and on a chart's explanation. Any real overlap with one of these counts. */
const CONTENT = 'p,td,th,.csb2-price,.csb2-chg,.frh-legend,.sotd-text,.ax-body,.ax-small,.ph-line,.s-text';

export function useCoversControl(ref: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [covering, setCovering] = useState(false);
  useEffect(() => {
    if (!active) { setCovering(false); return; }
    let raf = 0;
    let wait = 0;
    const check = () => {
      raf = 0;
      const el = ref.current;
      if (!el) { setCovering(false); return; }
      /* MEASURE THE BOX THE ELEMENT HAS WHEN IT IS SHOWN, NOT THE ONE IT HAS RIGHT NOW. The covering style shrinks it (scale 0.9), and getBoundingClientRect() follows the transform: shrunk, the box clears a control it overlapped by a few px, so the hook said "not covering", the element grew back, overlapped again, and it blinked about four times a second (the Setup chip, owner picture). offsetWidth/offsetHeight ignore transforms; a scale is about the centre, so the centre is the same either way. */
      const br = el.getBoundingClientRect();
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h) { setCovering(false); return; }
      const cx = br.left + br.width / 2, cy = br.top + br.height / 2;
      const r = { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
      let covers = false;
      for (const ctl of document.querySelectorAll<HTMLElement>(`${CONTROLS},${CONTENT}`)) {
        if (el.contains(ctl) || ctl.contains(el)) continue;
        const cr = ctl.getBoundingClientRect();
        if (!cr.width || !cr.height) continue;
        const ow = Math.min(r.right, cr.right) - Math.max(r.left, cr.left);
        const oh = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);
        if (ow <= 2 || oh <= 2) continue;
        if (ctl.closest('.tnav-tabs,.tnav-mhead,[hidden],[aria-hidden="true"]')) continue;
        const style = getComputedStyle(ctl);
        if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') continue;
        /* A FIELD IS COVERED BY ANY REAL OVERLAP (QA page 5, the same rule as the Ask AI circle): the chip hid the edge of a number box and a plan list, far under a quarter of a wide field. 8 px each way is a thumb's width of the field. */
        const isField = ctl.matches('input,select,textarea');
        if (ctl.matches(CONTENT) && ow >= 8 && oh >= 8) { covers = true; break; }
        if ((cr.width <= SMALL && cr.height <= SMALL) || (isField && ow >= 8 && oh >= 8) || (ow * oh) / (cr.width * cr.height) >= 0.25) { covers = true; break; }
      }
      setCovering(prev => (prev === covers ? prev : covers));
    };
    const schedule = () => { if (wait) return; wait = window.setTimeout(() => { wait = 0; if (!raf) raf = requestAnimationFrame(check); }, 120); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    schedule();
    return () => { window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); mo.disconnect(); if (raf) cancelAnimationFrame(raf); if (wait) clearTimeout(wait); };
  }, [ref, active]);
  return covering;
}
