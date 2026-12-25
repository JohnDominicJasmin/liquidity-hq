'use client';
/* THE PHONE'S BACK CLOSES WHAT IS OPEN ON THE CHART, NOT THE PAGE (picture 11, QA's button test on #1263, PM 2026-12-25): the chart's two lists and its own full-size view each add ONE
   history step while they are open. Back takes that step and closes them, and the Arena stays. Closing them any other way (a pick, a tap outside, Escape, the button) takes the step away
   again, so no extra Back is left behind. The step copies the page's own history state, so the router sees the same page on both sides of it. One mechanism for all three.
   The step is taken away a moment later, not in the effect's cleanup itself, and only if the same overlay has not opened again meanwhile: React may run an effect's cleanup and then the
   effect again at once (development mode does it on purpose), and that must reuse the step instead of removing it and closing what was just opened.

   WHOSE STEP WAS TAKEN (PM's review, 2026-12-25): the full-size view and a list can be open together, each with its own step. Back, or closing the list, takes only the list's step; the
   full-size view's step is then the current one again, so it stays open (it used to close as well). And the address: the Arena writes the coin and timeframe into the current entry
   (`replaceState`), keeping this step's mark, so a timeframe picked from the list or changed in the full-size view no longer erases the mark and leaves a dead step behind. The entry under
   the step still holds the old address, so once the step is gone the page is told (BACK_STEP_GONE) and writes the current address again. */
import { useEffect, useRef, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { isPlainClick } from './navClick.ts';

const generation = new Map<string, number>();
/* The overlays whose close has called history.back() and whose popstate has not arrived yet (PM's review, 2026-12-25). A list opened again in that gap would
   be shut by that popstate, which is the close's own step going, not a Back. */
const backInFlight = new Set<string>();

/** Fired on window after one of these steps has been taken away (by Back or by closing); the Arena then writes its current coin and timeframe into the entry that is now current. */
export const BACK_STEP_GONE = 'lhq-back-step-gone';

/** The mark of the step that is current now, if it is one of ours. Keep it when replacing the entry's address, or the overlay that owns the step cannot find it again. */
export function currentBackMark(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window.history.state as { __lhqBack?: string } | null)?.__lhqBack;
}

/** `container`: the window's own element. Only links INSIDE it are handled as a window closed by its link (P3); without one, links are left alone and the
 *  window keeps its step (the upgrade checkout, whose refund-policy link must come back to it: P2). */
export function useBackCloses(open: boolean, close: () => void, id: string, opts?: { container?: RefObject<HTMLElement | null> }): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  const openRef = useRef(open);
  openRef.current = open;
  const containerRef = opts?.container;
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const mark = `lhq-back-${id}`;
    const ours = () => currentBackMark() === mark;
    const pushStep = () => window.history.pushState({ ...((window.history.state ?? {}) as Record<string, unknown>), __lhqBack: mark }, '');
    // Opened again while the last close's step is still being taken: that step is going, so a new one is pushed when its popstate arrives (onPop below).
    let awaitingOwnPop = backInFlight.has(mark);
    if (!awaitingOwnPop && !ours()) pushStep();
    const gen = (generation.get(id) ?? 0) + 1;
    generation.set(id, gen);
    let poppedByBack = false;
    /* A WINDOW CLOSED BY THE LINK IT HOLDS (PM's review of #3590, N1): a plain click on a same-site link while this window's step is the current entry closes
       the window WITHOUT taking its step back (a Back taken a moment after the navigation started could cancel it) and replaces that step with the new
       page, so Back from there returns to the page under the window and no dead step is left. Modified clicks, other sites and new-tab links are the browser's. */
    let leaving = false;
    const onLinkClick = (e: MouseEvent) => {
      if (e.defaultPrevented || !isPlainClick(e) || !ours()) return;
      const box = containerRef?.current;
      if (!box || !(e.target instanceof Node) || !box.contains(e.target)) return;   // P3: only a link inside this window
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const to = url.pathname + url.search + url.hash;
      if (url.pathname + url.search === window.location.pathname + window.location.search) return;
      if (url.pathname === window.location.pathname && !url.search) return;   // P1: a link to the page already open (its own guard keeps the address)
      e.preventDefault();
      leaving = true;
      closeRef.current();
      routerRef.current.replace(to);
    };
    document.addEventListener('click', onLinkClick, true);
    const onPop = () => {
      if (awaitingOwnPop) { awaitingOwnPop = false; if (!ours()) pushStep(); return; }   // the close's own step went: not a Back, the list stays open
      /* another overlay's step was taken (a list closed inside the full-size view): this one's step is current again, so it stays open */
      if (ours()) return;
      poppedByBack = true;
      closeRef.current();
      /* P4: a window that does not close (busy: a deletion or a payment running) gets its step back, so a second Back does not leave the page under it. */
      window.setTimeout(() => {
        if (!openRef.current || ours()) { if (!openRef.current) window.dispatchEvent(new Event(BACK_STEP_GONE)); return; }
        window.history.pushState({ ...((window.history.state ?? {}) as Record<string, unknown>), __lhqBack: mark }, '');
        poppedByBack = false;
      }, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('click', onLinkClick, true);
      if (poppedByBack || leaving) return;
      window.setTimeout(() => {
        if (generation.get(id) !== gen || !ours()) return;
        const done = () => { window.removeEventListener('popstate', done); backInFlight.delete(mark); window.dispatchEvent(new Event(BACK_STEP_GONE)); };
        window.addEventListener('popstate', done);
        backInFlight.add(mark);
        window.history.back();
      }, 0);
    };
  }, [open, id]);
}
