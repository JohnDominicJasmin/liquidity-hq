/* PAGES HIDDEN FROM CUSTOMERS (owner). One list: the edge redirect (proxy.ts) and every place that would link to a page (menus, tab bar, footer, sitemap, glossary and help links) read it, so
 * bringing a page back is deleting one line here. The pages themselves are untouched.
 *
 * /backtest and /live-tracking: hidden since #264. /calc, /journal, /scanner, /funding: hidden 2026-12-19 (the owner: "not deleted, come back later one by one"). */
export const HIDDEN_ROUTES: readonly string[] = [];   /* RUN BRANCH ONLY (never merged): the hidden pages are reachable so QA can test them */

const HIDDEN = new Set(HIDDEN_ROUTES);

/** True for a hidden page's own address, with or without a query or fragment. Exact paths only: a sub-page is a separate decision. */
export function isHiddenRoute(path: string | null | undefined): boolean {
  return !!path && HIDDEN.has(path.split(/[?#]/)[0]);
}
