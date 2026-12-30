'use client';
import { useEffect, useState, type ComponentType } from 'react';
import { afterPartFailure, partLoaded } from '@/lib/lazyPart';

/** A component that loads its own file (lib/lazyPart.ts), for the chat and the checkout. `attempt` is the caller's try counter: a new value tries again
 *  (the customer's tap); null loads nothing yet (the part is not shown). Loaded once, the component stays. The first render, on the server too, is the
 *  loading state. */
export function useLazyPart<P extends object>(part: string, load: () => Promise<{ default: ComponentType<P> }>, attempt: number | null): { Comp: ComponentType<P> | null; failed: boolean; everFailed: boolean } {
  const [state, setState] = useState<{ attempt: number; Comp: ComponentType<P> | null; failed: boolean; everFailed: boolean }>({ attempt: -1, Comp: null, failed: false, everFailed: false });
  useEffect(() => {
    if (state.Comp || attempt === null) return;
    let alive = true;
    load().then(
      (m) => { if (!alive) return; partLoaded(part); setState({ attempt, Comp: m.default, failed: false, everFailed: false }); },
      async () => {
        if (!alive) return;
        if ((await afterPartFailure(part)) !== 'reload') { window.location.reload(); return; }
        if (alive) setState({ attempt, Comp: null, failed: true, everFailed: true });
      },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  /* everFailed: a load of this part has failed and it is not there yet (a try may be running now). */
  return { Comp: state.Comp, failed: !state.Comp && state.failed && state.attempt === attempt, everFailed: !state.Comp && state.everFailed };
}
