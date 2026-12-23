/* QA: THE CHART'S MAXIMUM HEIGHT (owner change, branch fix/arena-chart-taller-max, components/KLineProChart.tsx only; PM 2026-12-23).
 *
 * THE RULE UNDER TEST: above 640 px wide the chart may be as tall as the WINDOW (it was the window less 260 px, capped at 1000); on a phone (up to 640 px) 80% of the window (it was 65%); the minimum (260) and the
 * height it starts at are unchanged.
 *
 * Desktop (1280x650, 1366x768, 1440x900, 1920x1080), Pro account, each from a fresh storage:
 *   M1 the bar by DRAG (pulled far below the window), the bar by KEYBOARD (End) and a RELOAD after either give the SAME maximum = the window's height; the bar's aria-valuemax equals it before anything is touched
 *      and after; the chart really is that tall (the canvas wrapper's height); Home gives the unchanged minimum (260); the bar can still be REACHED at the maximum (scrolled into view, inside the window, nothing
 *      covering it); a DOUBLE CLICK on it gives back the height the chart started at and clears the saved height.
 * Phone (390x844, touch): there is no drag bar; the saved height (what an earlier visit or a wider window left) is capped at 80% of the window on load, a lower saved height survives, and the PAGE STILL SCROLLS
 *   with a swipe that starts on the chart at its maximum (a chart that swallowed the swipe would trap the visitor).
 * Dispatch-only (QA_SWEEP), project desktop. Red on the build before the change (the maximum was the window less 260), green after. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const DESKTOP: Array<[number, number]> = [[1280, 650], [1366, 768], [1440, 900], [1920, 1080]];
const BAR = '.klc-resize-handle';
const valueOf = async (page: Page, attr: 'aria-valuenow' | 'aria-valuemax' | 'aria-valuemin') => Number(await page.locator(BAR).first().getAttribute(attr));
const wrapHeight = (page: Page) => page.evaluate(() => Math.round((document.querySelector('.klc-canvas-wrap') as HTMLElement | null)?.getBoundingClientRect().height ?? -1));
const settle = (page: Page) => page.waitForTimeout(600);
async function open(browser: import('@playwright/test').Browser, w: number, h: number, phone = false) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', ...(phone ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}

test.describe('The chart maximum height', () => {
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [w, h] of DESKTOP) test(`M1 ${w}x${h}: drag, End and a reload give the same maximum, equal to the window's height; the bar stays reachable; a double click restores the start height`, async ({ browser }) => {
    const { ctx, page } = await open(browser, w, h);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
      const bar = page.locator(BAR).first(); await expect(bar, 'no drag bar').toBeVisible({ timeout: 30_000 });
      expect(await page.evaluate(() => localStorage.getItem('lhq_chart_height')), 'the test did not start from a fresh storage').toBeNull();
      const startNow = await valueOf(page, 'aria-valuenow'); const startWrap = await wrapHeight(page); const min = await valueOf(page, 'aria-valuemin');
      expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax before anything is touched is not the window height').toBe(h);
      expect(min, 'the minimum changed').toBe(260);
      console.log(`[CHARTMAX] ${w}x${h}: start ${startNow} (wrap ${startWrap}), min ${min}, max ${await valueOf(page, 'aria-valuemax')}`);

      /* the bar by DRAG, pulled far below the window */
      const b = (await bar.boundingBox())!; const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, Math.min(h - 2, y + 200), { steps: 8 }); await page.mouse.move(x, h - 1, { steps: 8 }); await page.mouse.up(); await settle(page);
      /* a drag is limited by the window: pull again from where the bar now is, as a person would, until it stops growing */
      for (let i = 0; i < 6; i++) { const before = await valueOf(page, 'aria-valuenow'); const bb = await bar.boundingBox(); if (!bb || bb.y + bb.height / 2 > h - 4) { await bar.scrollIntoViewIfNeeded(); } const bb2 = (await bar.boundingBox())!; const yy = bb2.y + bb2.height / 2; await page.mouse.move(bb2.x + bb2.width / 2, yy); await page.mouse.down(); await page.mouse.move(bb2.x + bb2.width / 2, Math.min(h - 1, yy + 600), { steps: 10 }); await page.mouse.up(); await settle(page); if ((await valueOf(page, 'aria-valuenow')) === before) break; }
      const afterDrag = await valueOf(page, 'aria-valuenow');
      expect(afterDrag, `the drag reached ${afterDrag}, the window is ${h} px`).toBe(h);
      expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax after the drag').toBe(h);
      expect(Math.abs((await wrapHeight(page)) - afterDrag), `the chart is ${await wrapHeight(page)} px tall, the bar says ${afterDrag}`).toBeLessThanOrEqual(4);

      /* the bar by KEYBOARD: Home = the minimum, End = the maximum */
      await bar.scrollIntoViewIfNeeded(); await bar.focus(); await page.keyboard.press('Home'); await settle(page); expect(await valueOf(page, 'aria-valuenow'), 'Home').toBe(260);
      await page.keyboard.press('End'); await settle(page); expect(await valueOf(page, 'aria-valuenow'), 'End is not the same maximum as the drag').toBe(afterDrag);
      await page.keyboard.press('ArrowDown'); await settle(page); expect(await valueOf(page, 'aria-valuenow'), 'a step past the maximum stays at it').toBe(afterDrag);

      /* a RELOAD at the maximum */
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator(BAR).first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(5000);
      expect(await valueOf(page, 'aria-valuenow'), 'the maximum did not survive a reload').toBe(afterDrag); expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax after the reload').toBe(h);
      expect(Math.abs((await wrapHeight(page)) - afterDrag), 'after the reload the chart is not that tall').toBeLessThanOrEqual(4);

      /* the bar can still be REACHED at the maximum: scrolled into view, inside the window, nothing over it */
      await page.locator(BAR).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      const reach = await page.evaluate((sel) => { const e = document.querySelector(sel) as HTMLElement | null; if (!e) return null; const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return { top: Math.round(r.top), bottom: Math.round(r.bottom), inside: r.top >= -1 && r.bottom <= innerHeight + 1, hit: !!top && (top === e || e.contains(top)), cover: top ? `${top.tagName.toLowerCase()}.${String((top as HTMLElement).className).slice(0, 40)}` : null, innerHeight }; }, BAR);
      expect(reach, 'no bar').not.toBeNull(); expect(reach!.inside, `the bar is outside the window at the maximum: ${JSON.stringify(reach)}`).toBe(true); expect(reach!.hit, `something covers the bar at the maximum: ${JSON.stringify(reach)}`).toBe(true);

      /* a DOUBLE CLICK restores the height the chart started at */
      await page.locator(BAR).first().dblclick(); await settle(page);
      expect(await valueOf(page, 'aria-valuenow'), 'a double click did not restore the start height').toBe(startNow);
      expect(await page.evaluate(() => localStorage.getItem('lhq_chart_height')), 'a double click did not clear the saved height').toBeNull();
    } finally { await ctx.close().catch(() => {}); }
  });

  test('M2 390x844 phone: a saved height is capped at 80% of the window on load, a lower one survives, and a swipe that starts on the chart at its maximum still scrolls the page', async ({ browser }) => {
    const W = 390, H = 844; const cap = Math.round(H * 0.8);
    const { ctx, page } = await open(browser, W, H, true);
    try {
      /* the saved height a wider window left behind (1000 is the largest the app accepts) */
      await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('qa-seeded')) { localStorage.setItem('lhq_chart_height', '1000'); sessionStorage.setItem('qa-seeded', '1'); } } catch { /* private */ } });
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
      expect(await page.locator(BAR).first().isVisible().catch(() => false), 'a phone must have no drag bar').toBe(false);
      const wrap = await wrapHeight(page); console.log(`[CHARTMAX] 390x844: a saved 1000 became a chart of ${wrap} px; the cap is ${cap}`);
      expect(Math.abs(wrap - cap), `a saved 1000 must be capped at 80% of the window (${cap}), the chart is ${wrap}`).toBeLessThanOrEqual(4);
      /* the page still scrolls with a swipe that starts ON the chart */
      const box = (await page.locator('.klc-canvas-wrap').first().boundingBox())!; const cx = Math.round(box.x + box.width / 2), cy = Math.round(Math.min(box.y + box.height / 2, H - 120));
      const cdp = await ctx.newCDPSession(page); const y0 = await page.evaluate(() => Math.round(scrollY));
      await cdp.send('Input.synthesizeScrollGesture', { x: cx, y: cy, yDistance: -320, speed: 800, gestureSourceType: 'touch' }); await page.waitForTimeout(800);
      const y1 = await page.evaluate(() => Math.round(scrollY));
      expect(y1, `a swipe on the chart at its maximum did not scroll the page (scrollY ${y0} to ${y1}): the chart traps the visitor`).toBeGreaterThan(y0 + 40);
      /* a lower saved height survives the cap (600 < 675) */
      await page.evaluate(() => { localStorage.setItem('lhq_chart_height', '600'); }); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
      expect(Math.abs((await wrapHeight(page)) - 600), `a saved 600 must be kept, the chart is ${await wrapHeight(page)}`).toBeLessThanOrEqual(4);
    } finally { await ctx.close().catch(() => {}); }
  });
});
