/* HOW TALL THE ARENA CHART MAY BE MADE (owner, 2026-12-23: "the chart is still too short; its maximum height must be larger so that I can drag it taller").
 *
 * ONE function for every place that needs the limit: the drag bar, the keyboard (End), the height saved for the next visit and the drag bar's aria-valuemax, so a height set in one place always survives in the others.
 *   - wider than 640 px (a desktop or a tablet): the whole height of the window. The tabs under the chart may then be below the screen; that is the user's choice and a double click on the drag bar puts the height back.
 *   - up to 640 px (a phone): 80% of the window's height, so a finger can always reach the page outside the chart to scroll it.
 * The absolute limit is CHART_H_MAX. The shortest the chart may be is CHART_H_MIN, and the height it starts at is the page's own CSS (not here). */
export const CHART_H_MIN = 260;
export const CHART_H_MAX = 1600;
export const CHART_PHONE_MAX_WIDTH = 640;
export const CHART_PHONE_FRACTION = 0.8;
/** What the server and the browser's first render both say before the window is known (so there is no hydration mismatch); the real number is read right after. */
export const CHART_H_SERVER_MAX = 900;

export function chartHeightMax(windowWidth: number, windowHeight: number): number {
  const limit = windowWidth <= CHART_PHONE_MAX_WIDTH ? Math.round(windowHeight * CHART_PHONE_FRACTION) : Math.round(windowHeight);
  return Math.max(CHART_H_MIN, Math.min(CHART_H_MAX, limit));
}
