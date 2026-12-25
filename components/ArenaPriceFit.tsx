'use client';
/* THE PHONE HEADER'S PRICE LINE FITS BY MEASUREMENT (picture 12, PM 2026-12-25). Beside the coin logo the header shows the name and its arrow over the price and the 24 h change, and the text
   must keep 6 px from the first tap box. A fixed breakpoint cannot hold that: the room grows one pixel for every pixel of screen, and a price like 0.00000388 needs 30 px more than 126,198.
   So the header takes the first of three steps that fits, measured on the real text:
     ''       the approved picture (price 15 px, change 12 px, logo 24 px)
     'small'  price 13 px, change 11 px, logo 20 px
     'nologo' as small, without the logo (the name already says which coin it is; the daily change is the number traders read, PM)
     'nochg'  as small with the logo, without the change in the header (it stays in the coin list and the Market tab)
   The step is decided when the coin, its first price or the screen width changes, never on a live tick, so the line never jumps while the price moves; one digit of room is kept for a tick that
   adds a digit. Up to 980 px only; from 981 px the attribute is removed and the desktop header is unchanged. */
import { useLayoutEffect } from 'react';

const STEPS = ['', 'small', 'nologo', 'nochg'] as const;
const FREE_PX = 6;

function textRight(el: Element): number {
  const r = document.createRange();
  r.selectNodeContents(el);
  return Math.max(0, ...Array.from(r.getClientRects(), x => x.right));
}

export function useArenaPriceFit(coin: string, hasPrice: boolean): void {
  useLayoutEffect(() => {
    const trigger = document.querySelector<HTMLElement>('.arena-head > [data-testid="scanner-trigger"]');
    if (!trigger) return;
    let lastWidth = -1;
    const set = (step: string) => { if (step) trigger.setAttribute('data-pfit', step); else trigger.removeAttribute('data-pfit'); };
    const fit = (force = false) => {
      const width = window.innerWidth;
      if (!force && width === lastWidth) return;
      lastWidth = width;
      const tap = document.querySelector<HTMLElement>('.arena-term-wrap .arena-run-row > button');
      const price = trigger.querySelector<HTMLElement>('.arena-head-price');
      if (!window.matchMedia('(max-width: 980px)').matches || !tap || !price) { set(''); return; }
      for (const step of STEPS) {
        set(step);
        const chg = trigger.querySelector<HTMLElement>('.arena-head-chg');
        const chgRight = chg && getComputedStyle(chg).display !== 'none' ? textRight(chg) : 0;
        const digit = (parseFloat(getComputedStyle(price).fontSize) || 15) * 0.6;
        const free = tap.getBoundingClientRect().left - Math.max(textRight(price) + (chgRight ? 0 : digit), chgRight + (chgRight ? digit : 0));
        if (free >= FREE_PX) return;
      }
    };
    fit(true);
    const onResize = () => fit();
    window.addEventListener('resize', onResize);
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) fit(true); }).catch(() => { /* the fit made with the fallback font stands */ });
    return () => { alive = false; window.removeEventListener('resize', onResize); };
  }, [coin, hasPrice]);
}
