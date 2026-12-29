/* A CHART WHOSE LIBRARY FAILED TO LOAD NEVER STAYS ON "LOADING" (PM, Z4). The chart library is its own file, fetched when the chart starts. Its load fails
 * for two reasons: the connection dropped at that moment (a later try can succeed: the bundler's loader forgets a failed file and fetches it again), or
 * the page was left open over a deploy and asks for a file the new build no longer has (no try can succeed; only a reload brings the new files).
 * So after a failure the chart says what it says for a failed history read and tries again; from the second failure in a row the page is reloaded,
 * once per tab session, and after that it goes on trying with the message showing. */
export const CHART_LIB_RELOAD_KEY = 'lhq_chart_lib_reload_v1';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** What to do after `failures` failed loads in a row: try again later, or reload the page (once per tab session). */
export function afterChartLibFailure(failures: number, store: Store | null): 'retry' | 'reload' {
  if (failures < 2 || !store) return 'retry';
  try {
    if (store.getItem(CHART_LIB_RELOAD_KEY)) return 'retry';
    store.setItem(CHART_LIB_RELOAD_KEY, '1');
    return 'reload';
  } catch {
    return 'retry';   // storage blocked: no way to stop a reload loop, so no reload
  }
}

/** The library loaded: a later failure in this tab may reload again. */
export function afterChartLibLoaded(store: Store | null): void {
  try { store?.removeItem(CHART_LIB_RELOAD_KEY); } catch { /* storage blocked */ }
}

/** The tab's session storage, or null where there is none. */
export function chartLibStore(): Store | null {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
}
