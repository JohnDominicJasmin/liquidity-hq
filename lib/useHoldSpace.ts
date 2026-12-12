'use client';
import { useEffect, useState } from 'react';

/* TRUE FOR THE FIRST `ms` AFTER THE PAGE APPEARS, THEN FALSE (#2902, layout jumps on /funding and /correlation).
 *
 * A block that is left out until its data arrives (the funding regime overview, the macro strip) is inserted ABOVE content that is already on screen, and pushes it down by the block's
 * whole height when it lands (QA #115: CLS 0.35 on /funding, 0.22 on /correlation). While this is true the caller draws a placeholder of the block's size in its place, so nothing moves
 * when the data lands. When the time is up and there is still nothing to show, the placeholder goes: that is one move, only when the data never came, where it used to be one move
 * on every visit. Server and first client render both start true, so the server HTML carries the placeholder and hydration matches. */
export function useHoldSpace(ms: number): boolean {
  const [holding, setHolding] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setHolding(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return holding;
}
