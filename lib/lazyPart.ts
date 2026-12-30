/* A PART OF THE PAGE THAT LOADS ITS OWN FILE NEVER TAKES THE PAGE WITH IT, AND NEVER STAYS ON "LOADING" (PM, Z4 and Z5). The chart library, the AI chat
 * and the checkout each fetch their own file when they start. That load fails for two reasons:
 *   - the connection dropped at that moment: a later try can succeed (the bundler's loader forgets a failed file and fetches it again);
 *   - the page was left open over a deploy and asks for a file the new build no longer has: no try can succeed; only a reload brings the new files.
 * One rule for the three: after a failure the part says so and is tried again. From the second failure in a row the page is reloaded, but only when our
 * own server answers (the file is then really gone), and only once per tab session per part. When the server does not answer, the connection is the
 * problem: no reload (it would replace a page that still shows its figures with the browser's offline page), and the once-per-session mark stays unused.
 * The chart tries again by itself; the chat and the checkout only when the customer taps, so those two never reload by themselves. */

const failures = new Map<string, number>();
const markKey = (part: string) => `lhq_part_reload_${part}_v1`;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function sessionStore(): Store | null {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
}

/** Does our own server answer? One request, no cache, a short deadline. */
export async function serverAnswers(timeoutMs = 4000): Promise<boolean> {
  try {
    const res = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

/** The rule itself: reload only from the second failure in a row, only when the server answers, only once per tab session. */
export function decideReload(failuresInARow: number, alreadyReloaded: boolean, serverOk: boolean): boolean {
  return failuresInARow >= 2 && !alreadyReloaded && serverOk;
}

/** After a failed load of `part`: 'reload' (the caller reloads the page) or 'retry'. Counts the failures in a row; uses the mark only when it reloads. */
export async function afterPartFailure(part: string, ask: () => Promise<boolean> = serverAnswers, store: Store | null = sessionStore()): Promise<'reload' | 'retry'> {
  const n = (failures.get(part) ?? 0) + 1;
  failures.set(part, n);
  if (n < 2 || !store) return 'retry';
  let marked: boolean;
  try { marked = !!store.getItem(markKey(part)); } catch { return 'retry'; }   // storage blocked: no way to stop a reload loop, so no reload
  if (marked) return 'retry';
  if (!decideReload(n, marked, await ask())) return 'retry';
  try { store.setItem(markKey(part), '1'); } catch { return 'retry'; }
  return 'reload';
}

/** `part` loaded: the count starts again, and a later failure in this tab may reload again. */
export function partLoaded(part: string, store: Store | null = sessionStore()): void {
  failures.delete(part);
  try { store?.removeItem(markKey(part)); } catch { /* storage blocked */ }
}
