/* QA: DOES A TOUCH SWIPE THAT STARTS ON THE CHART MOVE THE PAGE? (PM 2026-12-23, #3519). On #3519 at a chart of 675 px (80% of 844) a swipe that starts on the chart did not move the page (scrollY 34 to 34).
 * Is that new? The same three swipes are made on three builds, at the chart's START height and at its MAXIMUM (a saved height of 1000 is capped at the build's own maximum: 65% on the old restore, 80% on #3519), at 390x844 with touch:
 *   (1) a swipe that starts ON the chart (its middle, kept inside the window);
 *   (2) a swipe that starts BELOW the chart, in the free part of the screen (only when there is free screen below the chart's drag bar);
 *   (3) a swipe that starts at the TOP of the screen (the app bar), outside the chart.
 * Each is made from scrollY 0 and reports scrollY before and after, the page's height, the chart's height and where the swipe started. The assertion is the rule PM named: a swipe in the free part of the screen (2 or 3) moves the page
 * (the gesture itself works). Swipe (1) is REPORTED on every build; it is asserted only with RULE_ON_CHART=1 (the strict rule "the chart never traps a swipe"). Dispatch-only (QA_SWEEP), project desktop. Runs on live, qa and #3519. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const W = 390, H = 844;
/** A real finger: touchStart, 12 touchMoves 16 ms apart, touchEnd (CDP Input.dispatchTouchEvent). A synthesized scroll gesture (Input.synthesizeScrollGesture) read 0 on every build in the first two versions of this spec: it is not a finger. */
const touchSwipeUp = async (cdp: import('@playwright/test').CDPSession, x: number, y: number, dist = 300) => { const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', yy: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy, id: 1 }] }); await send('touchStart', y); for (let i = 1; i <= 12; i++) { await send('touchMove', y - Math.round((dist * i) / 12)); await new Promise((r) => setTimeout(r, 16)); } await send('touchEnd', y - dist); };
/** HOW MUCH THE PAGE HAS SCROLLED: the window's scrollY plus the scrollTop of every scrolling container (the app may scroll inside a container, not the window). A first version read window.scrollY only and saw 0 on every build, from every starting point (2026-12-23). */
const scrolled = (page: Page) => page.evaluate(() => { let total = Math.round(window.scrollY); const where: string[] = []; if (total) where.push('window'); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight + 4) { const cs = getComputedStyle(e); if (/(auto|scroll|overlay)/.test(cs.overflowY)) { total += Math.round(e.scrollTop); where.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)}`); } } } return { total, where }; });
const resetScroll = (page: Page) => page.evaluate(() => { window.scrollTo(0, 0); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (e.scrollTop > 0) e.scrollTop = 0; } });

async function measure(browser: import('@playwright/test').Browser, label: string, saved: string | null) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript((v) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); if (v) localStorage.setItem('lhq_chart_height', v); } catch { /* private */ } }, saved);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    const cdp = await ctx.newCDPSession(page);
    const geo = await page.evaluate(() => { const c = (document.querySelector('.klc-canvas') ?? document.querySelector('.klc-canvas-wrap')) as HTMLElement | null; const r = c?.getBoundingClientRect(); const bar = (document.querySelector('.klc-resize-handle') as HTMLElement | null)?.getBoundingClientRect(); return { chartTop: r ? Math.round(r.top + window.scrollY) : -1, chartH: r ? Math.round(r.height) : -1, barBottom: bar ? Math.round(bar.bottom + window.scrollY) : (r ? Math.round(r.bottom + window.scrollY) : -1), pageH: document.documentElement.scrollHeight }; });
    const swipe = async (name: string, x: number, y: number) => {
      await resetScroll(page); await page.waitForTimeout(500); const y0 = (await scrolled(page)).total;
      await touchSwipeUp(cdp, x, y); await page.waitForTimeout(900);
      const after = await scrolled(page); const y1 = after.total; return { name, x, y, y0, y1, moved: y1 - y0, where: after.where.join('+') };
    };
    const chartMid = Math.round(Math.min(geo.chartTop + geo.chartH / 2, H - 100)); const below = geo.barBottom + 40;
    const results = [await swipe('on the chart', Math.round(W / 2), Math.max(80, chartMid))];
    if (below < H - 60) results.push(await swipe('below the chart', Math.round(W / 2), below));
    results.push(await swipe('top of the screen (app bar)', Math.round(W / 2), 60));
    console.log(`[SWIPE] ${label}: chart ${geo.chartH} px (top ${geo.chartTop}), bar bottom ${geo.barBottom}, page ${geo.pageH} px in a ${H} window; ${results.map((r) => `${r.name} @y${r.y}: ${r.y0} -> ${r.y1} (${r.moved >= 0 ? '+' : ''}${r.moved}${r.where ? ' in ' + r.where : ''})`).join('; ')}`);
    return { geo, results };
  } finally { await ctx.close().catch(() => {}); }
}

test.describe('A touch swipe and the chart', () => {
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });
  for (const [label, saved] of [['START height', null], ['MAXIMUM (a saved 1000, capped by the build)', '1000']] as const) test(`S ${label}: swipes from three places, the free part of the screen moves the page`, async ({ browser }) => {
    const { geo, results } = await measure(browser, label, saved);
    const free = results.filter((r) => r.name !== 'on the chart');
    expect(free.some((r) => r.moved > 40), `no swipe outside the chart moved the page (${JSON.stringify(free)}; page ${geo.pageH} px): the page cannot be scrolled by touch at all`).toBe(true);
    if (process.env.RULE_ON_CHART === '1') expect(results[0].moved, `a swipe that starts on the chart moved the page by ${results[0].moved} px`).toBeGreaterThan(40);
  });
});
