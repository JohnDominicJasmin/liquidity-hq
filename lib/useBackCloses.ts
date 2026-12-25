'use client';
/* THE PHONE'S BACK CLOSES WHAT IS OPEN ON THE CHART, NOT THE PAGE (picture 11, QA's button test on #1263, PM 2026-12-25): the chart's two lists and its own full-size view each add ONE
   history step while they are open. Back takes that step and closes them, and the Arena stays. Closing them any other way (a pick, a tap outside, Escape, the button) takes the step away
   again, so no extra Back is left behind. The step copies the page's own history state, so the router sees the same page on both sides of it. One mechanism for all three.
   The step is taken away a moment later, not in the effect's cleanup itself, and only if the same overlay has not opened again meanwhile: React may run an effect's cleanup and then the
   effect again at once (development mode does it on purpose), and that must reuse the step instead of removing it and closing what was just opened. */
import { useEffect, useRef } from 'react';

const generation = new Map<string, number>();

export function useBackCloses(open: boolean, close: () => void, id: string): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const mark = `lhq-back-${id}`;
    const ours = () => (window.history.state as { __lhqBack?: string } | null)?.__lhqBack === mark;
    if (!ours()) window.history.pushState({ ...((window.history.state ?? {}) as Record<string, unknown>), __lhqBack: mark }, '');
    const gen = (generation.get(id) ?? 0) + 1;
    generation.set(id, gen);
    let poppedByBack = false;
    const onPop = () => { poppedByBack = true; closeRef.current(); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (poppedByBack) return;
      window.setTimeout(() => { if (generation.get(id) === gen && ours()) window.history.back(); }, 0);
    };
  }, [open, id]);
}
