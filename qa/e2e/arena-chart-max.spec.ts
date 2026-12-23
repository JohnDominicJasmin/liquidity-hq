/* QA: THE CHART'S MAXIMUM HEIGHT (owner change, PR #3519, components/KLineProChart.tsx + lib/chartHeightLimits.ts; PM 2026-12-23).
 *
 * THE RULE UNDER TEST: above 640 px wide the chart may be as tall as the WINDOW (it was the window less 260 px); up to 640 px wide 80% of the window (it was 65% on a restore, the window less 260 px on the bar);
 * never below 260 (unchanged) and never above 1600 (was 1000); the starting height is unchanged. Expected maxima: 650, 768, 900, 1080 and 675 px at 1280x650, 1366x768, 1440x900, 1920x1080 and 390x844.
 * The drag bar (.klc-resize-handle) is drawn on a phone too, so the phone is driven with TOUCH.
 *
 * M1 (four desktop sizes, Pro, fresh storage): aria-valuemax before anything is touched = the window's height; a real mouse DRAG pulled to the bottom edge and held reaches it; End gives the same number; a step past it stays;
 *    Home = 260; a RELOAD keeps it (and aria-valuemax); the chart really is that tall; the bar can still be reached (scrolled into view, inside the window, nothing over it); a DOUBLE CLICK gives back the starting height and
 *    clears lhq_chart_height.
 * M2 (1366x768, the page's auto-scroll while dragging): (a) with the pointer held at the bottom edge the chart reaches its limit and the page STOPS scrolling (scrollY at 1 s = at 6 s); (b) a drag UP that starts with the bar within
 *    40 px of the bottom edge makes the chart shorter from the first move and never taller, and the page does not scroll; (c) leaving the Arena in the middle of a drag does not scroll the next page.
 * M3 (1440x900): at the maximum the position box (a strategy with a live call, on fixed candles) and the read's band stay inside the chart (the pixel positions the chart reports are inside its canvas area); a picture is attached.
 * M4 (390x844, touch): a TOUCH drag from the bar to the bottom edge reaches 80% of the window (675); a reload keeps it; a swipe that starts on the chart at its maximum still scrolls the PAGE; a saved height above the cap is capped at 675
 *    on load and a lower one survives.
 * Dispatch-only (QA_SWEEP), project desktop. Red on the build before the change (the maximum was the window less 260), green after. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const DESKTOP: Array<[number, number]> = [[1280, 650], [1366, 768], [1440, 900], [1920, 1080]];
const BAR = '.klc-resize-handle';
/** A real finger: touchStart, 12 touchMoves 16 ms apart, touchEnd (a synthesized scroll gesture is not one and read 0 everywhere). */
const touchSwipeUp = async (cdp: import('@playwright/test').CDPSession, x: number, y: number, dist = 300) => { const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', yy: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy, id: 1 }] }); await send('touchStart', y); for (let i = 1; i <= 12; i++) { await send('touchMove', y - Math.round((dist * i) / 12)); await new Promise((r) => setTimeout(r, 16)); } await send('touchEnd', y - dist); };
const valueOf = async (page: Page, attr: 'aria-valuenow' | 'aria-valuemax' | 'aria-valuemin') => Number(await page.locator(BAR).first().getAttribute(attr));
/** The chart's own height: .klc-canvas (the wrapper .klc-canvas-wrap also holds the drag bar under it). */
const wrapHeight = (page: Page) => page.evaluate(() => Math.round((document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().height ?? -1));
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const scrolled = (page: Page) => page.evaluate(() => { let total = Math.round(window.scrollY); const where: string[] = []; if (total) where.push('window'); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight + 4) { const cs = getComputedStyle(e); if (/(auto|scroll|overlay)/.test(cs.overflowY)) { total += Math.round(e.scrollTop); where.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)}`); } } } return { total, where }; });
const resetScroll = (page: Page) => page.evaluate(() => { window.scrollTo(0, 0); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (e.scrollTop > 0) e.scrollTop = 0; } });
const settle = (page: Page, ms = 600) => page.waitForTimeout(ms);
const barCentre = async (page: Page) => { const b = (await page.locator(BAR).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

async function open(browser: Browser, w: number, h: number, phone = false) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', ...(phone ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}
async function ready(page: Page) { await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000); await expect(page.locator(BAR).first(), 'no drag bar').toBeVisible({ timeout: 30_000 }); }
/** Press on the bar, pull to y and hold. The caller releases. */
async function pressAndPull(page: Page, toY: number, steps = 12) { const c = await barCentre(page); await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x, toY, { steps }); return c; }

test.describe('The chart maximum height', () => {
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [w, h] of DESKTOP) test(`M1 ${w}x${h}: drag, End and a reload give the same maximum, equal to the window's height; the bar stays reachable; a double click restores the start height`, async ({ browser }) => {
    const { ctx, page } = await open(browser, w, h);
    try {
      await ready(page);
      expect(await page.evaluate(() => localStorage.getItem('lhq_chart_height')), 'the test did not start from a fresh storage').toBeNull();
      const startNow = await valueOf(page, 'aria-valuenow'); const min = await valueOf(page, 'aria-valuemin');
      expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax before anything is touched is not the window height').toBe(h);
      expect(min, 'the minimum changed').toBe(260);
      console.log(`[CHARTMAX] ${w}x${h}: start ${startNow}, min ${min}, max ${await valueOf(page, 'aria-valuemax')}`);

      /* a real mouse DRAG to 3 px from the bottom edge, held 4 s (the page scrolls under the pointer and the chart follows) */
      await pressAndPull(page, h - 3); await page.waitForTimeout(4000); await page.mouse.up(); await settle(page);
      const afterDrag = await valueOf(page, 'aria-valuenow');
      expect(afterDrag, `the drag reached ${afterDrag}, the window is ${h} px`).toBe(h);
      expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax after the drag').toBe(h);
      expect(Math.abs((await wrapHeight(page)) - afterDrag), `the chart is ${await wrapHeight(page)} px tall, the bar says ${afterDrag}`).toBeLessThanOrEqual(4);

      /* the keyboard: Home = the minimum, End = the maximum, a step past it stays */
      await page.locator(BAR).first().scrollIntoViewIfNeeded(); await page.locator(BAR).first().focus();
      await page.keyboard.press('Home'); await settle(page); expect(await valueOf(page, 'aria-valuenow'), 'Home').toBe(260);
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

  test('M2 1366x768: auto-scroll while dragging: stops at the limit, a drag UP near the bottom never grows and never scrolls, leaving the Arena mid-drag does not scroll the next page', async ({ browser }) => {
    const W = 1366, H = 768; const { ctx, page } = await open(browser, W, H);
    try {
      await ready(page);
      /* (a) held at the bottom edge: the chart reaches the limit and the page stops scrolling */
      await pressAndPull(page, H - 3); await page.waitForTimeout(1000); const y1 = await scrollY(page); await page.waitForTimeout(5000); const y6 = await scrollY(page);
      const atLimit = await valueOf(page, 'aria-valuenow'); await page.mouse.up(); await settle(page);
      console.log(`[CHARTMAX] M2a: scrollY at 1 s ${y1}, at 6 s ${y6}, chart ${atLimit}`);
      expect(atLimit, 'the held drag did not reach the limit').toBe(H); expect(y6, `the page kept scrolling with the chart at its limit (scrollY ${y1} at 1 s, ${y6} at 6 s)`).toBe(y1);
      expect(await valueOf(page, 'aria-valuenow'), 'releasing changed the height').toBe(H);

      /* (b) a drag UP that starts with the bar within 40 px of the bottom edge */
      await page.evaluate(() => { const b = document.querySelector('.klc-resize-handle') as HTMLElement; const r = b.getBoundingClientRect(); window.scrollBy(0, r.bottom - (innerHeight - 20)); }); await settle(page);
      const nearBottom = await page.evaluate((sel) => { const r = (document.querySelector(sel) as HTMLElement).getBoundingClientRect(); return { bottomGap: Math.round(innerHeight - r.bottom), top: Math.round(r.top) }; }, BAR);
      expect(nearBottom.bottomGap, `the bar is not within 40 px of the bottom edge (gap ${nearBottom.bottomGap})`).toBeLessThanOrEqual(40);
      const yBefore = await scrollY(page); const vBefore = await valueOf(page, 'aria-valuenow'); const c = await barCentre(page);
      await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x, c.y - 6, { steps: 2 }); await settle(page, 250);
      const vFirst = await valueOf(page, 'aria-valuenow'); expect(vFirst, `the first move UP made the chart ${vFirst} (it was ${vBefore}): it must be shorter`).toBeLessThan(vBefore);
      let prev = vFirst; for (let i = 1; i <= 6; i++) { await page.mouse.move(c.x, c.y - 6 - i * 10, { steps: 2 }); await settle(page, 150); const v = await valueOf(page, 'aria-valuenow'); expect(v, `the chart grew during a drag UP (${prev} to ${v})`).toBeLessThanOrEqual(prev); prev = v; }
      await page.mouse.up(); await settle(page);
      expect(await scrollY(page), 'a drag UP scrolled the page').toBe(yBefore);
      expect(prev, 'the drag UP did not shorten the chart').toBeLessThan(vBefore);

      /* (c) leaving the Arena in the middle of a drag */
      await page.locator(BAR).first().focus(); await page.keyboard.press('End'); await settle(page); await page.locator(BAR).first().scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, 0)); await settle(page, 300);
      const c2 = await barCentre(page); await page.mouse.move(c2.x, c2.y); await page.mouse.down(); await page.mouse.move(c2.x, H - 3, { steps: 10 }); await page.waitForTimeout(800);
      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(5000);
      const yNext = await scrollY(page); await page.mouse.up();
      console.log(`[CHARTMAX] M2c: scrollY on the next page ${yNext}`);
      expect(yNext, 'the next page was scrolled by a drag begun in the Arena').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('M3 1440x900: at the maximum the position box and the read band stay inside the chart', async ({ browser }) => {
    const W = 1440, H = 900; const N = 641;
    /* fixed candles, ema_cross has a live Buy on the last closed candle (verified with the real detectEmaCross, see arena-pick-stall.spec.ts) */
    const closes = Array.from({ length: N }, (_, i) => (i <= 601 ? 200 - 0.1 * i : 200 - 0.1 * 601 + 0.5 * (i - 601)) + 1.5 * Math.sin((2 * Math.PI * i) / 24)); const k = 70_000 / closes[N - 1]; let prev = closes[0];
    const rows = closes.map((c, i) => { const o = i === 0 ? c : prev; prev = c; return [o * k, (Math.max(o, c) + 0.3) * k, (Math.min(o, c) - 0.3) * k, c * k]; }); const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
    const { ctx, page } = await open(browser, W, H);
    await page.route('**/api/market/klines**', async (r) => {
      const u = new URL(r.request().url()); if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '15') return r.fallback();
      const lim = Number(u.searchParams.get('limit') ?? 1000); const list = rows.map(([o, hh, l, c], i) => [String(tEnd - (N - 1 - i) * 900_000), String(o), String(hh), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
    });
    await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [{ price: Math.round(69_000 * 0.985), type: 'support', label: 'S1' }, { price: Math.round(69_000 * 1.015), type: 'resistance', label: 'R1' }], fixedLevels: { below: Math.round(69_000 * 0.99), above: Math.round(69_000 * 1.01) }, chartAnalysis: 'fixture', patterns: [], reasoning: 'fixture', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: 'liquidations cluster 66000-66500', raidTrigger: null, analyzedAt: Date.now(), tf: '15m', session: 'fixture', priceAtAnalysis: 69_000 } }) })));
    try {
      await ready(page); await openStrategyPanel(page);
      await page.locator(BAR).first().focus(); await page.keyboard.press('End'); await settle(page, 1200);
      expect(await valueOf(page, 'aria-valuenow'), 'the chart is not at its maximum').toBe(H);
      await pickStrategy(page, 'ema_cross'); await page.waitForTimeout(5000);
      await page.locator('button.arena-quick-btn:visible').first().click().catch(() => {}); await page.waitForTimeout(6000);
      const inside = await page.evaluate(() => {
        const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ name: string; groupId: string | null; paneId: string; pixels: Array<{ x: number | null; y: number | null }> }> } | null } }).__LHQ_QA_CHART__?.get();
        const wrap = (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect(); if (!g || !wrap) return null;
        const pick = (e: { name: string; groupId: string | null }) => e.groupId === 'strategy_box' || e.name === 'readBand';
        return { wrap: { w: Math.round(wrap.width), h: Math.round(wrap.height) }, items: g.overlays.filter(pick).map((o) => ({ name: o.name, pane: o.paneId, ys: o.pixels.map((p) => (p.y == null ? null : Math.round(p.y))), xs: o.pixels.map((p) => (p.x == null ? null : Math.round(p.x))) })) };
      });
      expect(inside, 'no chart snapshot (is this a non-production build?)').not.toBeNull();
      console.log(`[CHARTMAX] M3 at ${H}: ${JSON.stringify(inside)}`);
      const names = inside!.items.map((i) => i.name);
      expect(names.some((n) => /box/i.test(n)) || inside!.items.some((i) => i.name !== 'readBand'), `the position box is not on the chart at the maximum (overlays: ${JSON.stringify(names)})`).toBe(true);
      expect(names.includes('readBand'), 'the read band is not on the chart at the maximum').toBe(true);
      for (const it of inside!.items) for (const [i, y] of it.ys.entries()) { if (y == null) continue; expect(y, `${it.name} point ${i} is above the chart (y ${y})`).toBeGreaterThanOrEqual(-1); expect(y, `${it.name} point ${i} is below the chart (y ${y} of ${inside!.wrap.h})`).toBeLessThanOrEqual(inside!.wrap.h + 1); }
      await test.info().attach('chart-at-max-1440x900', { body: await page.screenshot(), contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  });

  test('M4 390x844 phone, touch: a touch drag from the bar reaches 80% of the window; a reload keeps it; a swipe that starts on the chart still scrolls the page; a saved height is capped at 80% on load', async ({ browser }) => {
    const W = 390, H = 844; const cap = Math.round(H * 0.8);
    const { ctx, page } = await open(browser, W, H, true);
    try {
      await ready(page);
      const startNow = await valueOf(page, 'aria-valuenow');
      expect(await valueOf(page, 'aria-valuemax'), 'aria-valuemax on the phone').toBe(cap);
      const cdp = await ctx.newCDPSession(page); const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      const c = await barCentre(page); await touch('touchStart', c.x, c.y);
      for (let i = 1; i <= 14; i++) { await touch('touchMove', c.x, Math.min(H - 3, c.y + i * 40)); await page.waitForTimeout(60); }
      await page.waitForTimeout(3000); const during = await valueOf(page, 'aria-valuenow'); await touch('touchEnd', c.x, H - 3); await settle(page);
      console.log(`[CHARTMAX] M4: start ${startNow}, after the touch drag ${await valueOf(page, 'aria-valuenow')} (during ${during}), cap ${cap}`);
      expect(await valueOf(page, 'aria-valuenow'), `a touch drag reached ${await valueOf(page, 'aria-valuenow')}, 80% of the window is ${cap}`).toBe(cap);
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator(BAR).first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(5000);
      expect(await valueOf(page, 'aria-valuenow'), 'the phone height did not survive a reload').toBe(cap);
      /* the page scrolls at all (a swipe from the top of the screen, outside the chart), and a swipe that starts ON the chart does too */
      await resetScroll(page); await page.waitForTimeout(400);
      const pageH = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, win: innerHeight })); const ya = (await scrolled(page)).total;
      await touchSwipeUp(cdp, 195, 700, 320); await page.waitForTimeout(800);
      const yb = (await scrolled(page)).total; console.log(`[CHARTMAX] M4: page ${pageH.doc} px tall in a ${pageH.win} window; a swipe from y 700 (the lower part of the screen, on the chart or below it) moved scrollY ${ya} -> ${yb}`);
      expect(yb, `a swipe from outside the chart did not scroll the page (scrollY ${ya} to ${yb}, page ${pageH.doc} in ${pageH.win}): the page cannot be scrolled`).toBeGreaterThan(ya + 40);
      await resetScroll(page); await page.waitForTimeout(400);
      const box = (await page.locator('.klc-canvas').first().boundingBox())!; const cx = Math.round(box.x + box.width / 2), cy = Math.round(Math.max(box.y + 60, Math.min(box.y + box.height / 2, H - 120))); const y0 = (await scrolled(page)).total;
      await touchSwipeUp(cdp, cx, cy, 320); await page.waitForTimeout(800);
      const y1 = (await scrolled(page)).total; console.log(`[CHARTMAX] M4: a swipe ON the chart (${cx},${cy}) moved scrollY ${y0} -> ${y1}`);
      expect(y1, `a swipe on the chart at its maximum did not scroll the page (scrollY ${y0} to ${y1}): the chart traps the visitor`).toBeGreaterThan(y0 + 40);
      /* a saved height above the cap is capped on load, a lower one survives */
      await page.evaluate(() => { localStorage.setItem('lhq_chart_height', '1000'); }); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
      expect(Math.abs((await wrapHeight(page)) - cap), `a saved 1000 must be capped at ${cap}, the chart is ${await wrapHeight(page)}`).toBeLessThanOrEqual(4);
      await page.evaluate(() => { localStorage.setItem('lhq_chart_height', '600'); }); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
      expect(Math.abs((await wrapHeight(page)) - 600), `a saved 600 must be kept, the chart is ${await wrapHeight(page)}`).toBeLessThanOrEqual(4);
    } finally { await ctx.close().catch(() => {}); }
  });
});
