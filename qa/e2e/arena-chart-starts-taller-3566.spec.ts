/* QA: THE ARENA CHART STARTS TALLER (PR #3566, app/globals.css only, two rules; tracker #1263). PM's approved numbers, not read from the CSS:
 *   FIRST LOAD, empty storage: the chart (`.klc-canvas`) is 40% of the WINDOW height on a desktop (981 px and up) and 45% of it on a phone:
 *     1366x768 -> 307 px, 1280x800 -> 320 px, 1440x900 -> 360 px (desktop); 390x844 -> 380 px (phone). Tolerance +-2 px. With the news bar open the chart's height is the SAME (the bar takes the cost out of the panels under the chart).
 *   NEVER asserted: "at least 360 px on a laptop" (that was wrong: 1366x768 gives 307).
 *   A height the visitor DRAGGED is kept after a reload; no layout shift from it (CLS under 0.1 over the reload); the minimum is still honoured.
 *   The verdict row and the strategy row ("Let the read choose" first) are inside the FIRST SCREEN (bottom edge at or above the window's bottom, page not scrolled), news bar open and closed.
 *   1024x600 and 1440x1200: the chart stays within its OLD minimum and maximum (read as DATA from lib/chartHeightLimits.ts: CHART_H_MIN 260; the drag bar's maximum is the window height up to CHART_H_MAX 1600)
 *     and nothing overlaps (chart / verdict row / strategy row / drag bar). Their start height is the old rule's (260 at 1024x600, 520 at 1440x1200: 40% of the window is lower than the old rule there).
 *
 * CASES (who = signed out, and signed in as the Pro fixture A; theme = dark, light; the news bar is answered from a fixture row inside the browser, or an empty list, so it is open or closed on purpose; nothing is written to the server):
 *   H  (one test per who x theme x size, 4 sizes: 16 tests; each loads twice, bar closed then open): H1 chart height = the approved number (+-2) on first load, both bar states, and the saved-height key is empty;
 *       H2 the verdict row and the strategy row (and its first button, Let the read choose) end inside the window, both bar states; the CLS of the load is printed.
 *   D  (who x theme at 1366x768: 4 tests): D1 start = 307; a real mouse drag of the handle changes the height by about the drag (+50..+110 for +80); D2 after a reload the dragged height comes back (+-2) and is not the start height;
 *       D3 CLS of that reload under 0.1; D4 dragging far up stops at the minimum (aria-valuemin, 260).
 *   L  (who x theme: 4 tests, 1024x600 then 1440x1200): L1 aria-valuemin is 260 and aria-valuemax is the window height (not above 1600); L2 the start height is inside [min, max] and equals the old rule's (260 / 520, +-2); L3 no two of
 *       chart, verdict row, strategy row, drag bar overlap.
 * Prints `[CHART3566] <who> <theme> <w>x<h> bar=<closed|open>: {...}` and `[CHART3566-D]` / `[CHART3566-L]` lines.
 *
 * PLANTED DEFECT (named from the PR diff, what it turns red). In app/globals.css, switch the two rules back to dev:
 *   `.arena-ws .klc-canvas { height: clamp(260px, calc(100vh - 620px - var(--ticker-h)), 520px); }` (981 px and up): H1 goes red at 1366x768 (260 not 307), 1280x800 (260 not 320), 1440x900 (280 / 260 with the bar open, not 360);
 *   `.arena-term-wrap .klc-canvas { height: clamp(208px, calc(100svh - 552px), 328px); }` (phone): H1 goes red at 390x844 (292 not 380); D1 goes red (start 260 not 307).
 *   Not red on dev, by design (controls): L1-L3, H2 and D2-D4 once D1 is set aside; they say the taller start broke nothing. The spec must be RED on dev (H and D) and GREEN on the head.
 * RUN (the lead dispatches it on the PR head and on dev, desktop project):
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-chart-starts-taller-3566 -f project=desktop */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const CHART_H_MIN = 260;     // lib/chartHeightLimits.ts, unchanged by the PR (read as data)
const CHART_H_MAX = 1600;    // same
const WHOS = ['out', 'a'] as const;
const THEMES = ['dark', 'light'] as const;
type Who = (typeof WHOS)[number];
type Theme = (typeof THEMES)[number];
const SIZES: Array<{ w: number; h: number; want: number; phone: boolean }> = [
  { w: 1366, h: 768, want: 307, phone: false }, { w: 1280, h: 800, want: 320, phone: false },
  { w: 1440, h: 900, want: 360, phone: false }, { w: 390, h: 844, want: 380, phone: true },
];
const BAR = '.klc-resize-handle';
const say = (s: string) => console.log(s);
const NEWS_ROW = { dedup_key: 'qa-3566-fixture-1', headline: 'QA fixture: BTC breaks range on thin liquidity (#3566)', source: 'QA Fixture', published_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(), severity: 'red', cat: 'markets', link: null, image: null };

/** Layout-shift sum over the page's life (no input excluded), plus the news bar's state. */
const OBSERVER = () => {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no layout-shift entries */ }
};

async function context(browser: Parameters<typeof signedInContext>[0], who: Who, theme: Theme, s: { w: number; h: number; phone: boolean }, news: 'open' | 'closed'): Promise<BrowserContext> {
  const extra = s.phone ? { hasTouch: true, isMobile: true } : {};
  let ctx: BrowserContext;
  if (who === 'a') ctx = await signedInContext(browser, 'a', { viewport: { width: s.w, height: s.h }, theme, context: extra });
  else {
    ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, colorScheme: theme, ...extra });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
  }
  await ctx.addInitScript(() => { try { localStorage.removeItem('lhq_ticker_dismissed_ts'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(OBSERVER);
  // the news read answered by hand: a red row published two minutes ago opens the bar, an empty list keeps it closed (same interception as news-ticker-buttons-3527)
  await ctx.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(news === 'open' ? [NEWS_ROW] : []) }));
  return ctx;
}

async function open(page: Page, who: Who, news: 'open' | 'closed') {
  if (who === 'a') { await installPaidAiFence(page); await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); }
  else await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.locator('.klc-canvas').first(), 'the chart is not on the page').toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'no verdict row: the new Arena layout is not on this build').toBeVisible({ timeout: 60_000 });
  if (news === 'open') await page.waitForSelector('body.ticker-on', { timeout: 30_000 }).catch(() => { throw new Error('the news bar did not open although the news read was answered with a red row: the precondition of the "bar open" case is not met'); });
  await settleHeight(page);
  const barOn = await page.evaluate(() => document.body.classList.contains('ticker-on'));
  expect(barOn, `the news bar is ${barOn ? 'open' : 'closed'}, the case wants it ${news}`).toBe(news === 'open');
}

const canvasH = (page: Page) => page.evaluate(() => Math.round((document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().height ?? -1));
/** Wait until the chart's height has not changed for 1 s (up to 15 s). */
async function settleHeight(page: Page) {
  let prev = -2; let same = 0;
  for (let i = 0; i < 30 && same < 2; i++) { await page.waitForTimeout(500); const h = await canvasH(page); same = h === prev ? same + 1 : 0; prev = h; }
  await page.waitForTimeout(1500);
}
const num = (page: Page, attr: string) => page.locator(BAR).first().getAttribute(attr).then(Number);
const cls = (page: Page) => page.evaluate(() => Math.round(((window as unknown as { __cls: number }).__cls ?? -1) * 1000) / 1000);

type R = { top: number; bottom: number; left: number; right: number };
const rects = (page: Page) => page.evaluate(() => {
  window.scrollTo(0, 0);
  const vis = (sel: string) => (Array.from(document.querySelectorAll(sel)) as HTMLElement[]).find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) ?? null;
  const rc = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10 }; };
  return {
    innerHeight: window.innerHeight, scrollY: window.scrollY,
    verdict: rc(vis('[data-arena-part="verdict-row"]')), strategy: rc(vis('[data-arena-part="strategy-picker"]')),
    auto: rc(vis('[data-arena-part="strategy-picker"] [data-arena-strategy="auto"]')),
    chartWrap: rc(vis('.klc-canvas-wrap')), canvas: rc(vis('.klc-canvas')), handle: rc(vis('.klc-resize-handle')),
  };
});
const meet = (a: R | null, b: R | null) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

for (const who of WHOS) for (const theme of THEMES) {
  for (const s of SIZES) {
    test(`H ${who} ${theme} ${s.w}x${s.h}: first-load chart height ${s.want} px, verdict and strategy rows on the first screen, news bar closed and open`, async ({ browser }) => {
      test.setTimeout(240_000);
      test.skip(!SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the news read cannot be answered by hand');
      for (const news of ['closed', 'open'] as const) {
        const ctx = await context(browser, who, theme, s, news);
        const page = await ctx.newPage();
        try {
          await open(page, who, news);
          expect(await page.evaluate(() => localStorage.getItem('lhq_chart_height')), 'the case did not start from empty storage (a saved chart height)').toBeNull();
          const h = await canvasH(page); const r = await rects(page);
          const rowEnds = { verdictBottom: r.verdict?.bottom ?? null, strategyBottom: r.strategy?.bottom ?? null, autoBottom: r.auto?.bottom ?? null, windowH: r.innerHeight };
          say(`[CHART3566] ${who} ${theme} ${s.w}x${s.h} bar=${news}: ${JSON.stringify({ chartHeight: h, want: s.want, ...rowEnds, scrollY: r.scrollY, cls: await cls(page), min: await num(page, 'aria-valuemin'), max: await num(page, 'aria-valuemax') })}`);
          expect(Math.abs(h - s.want), `H1 (${who} ${theme} ${s.w}x${s.h}, bar ${news}): the chart starts ${h} px tall, the approved number is ${s.want} (+-2)`).toBeLessThanOrEqual(2);
          expect(r.verdict, 'H2: no verdict row on the screen').not.toBeNull();
          expect(r.strategy, 'H2: no strategy row on the screen').not.toBeNull();
          expect(r.verdict!.bottom, `H2: the verdict row ends at ${r.verdict!.bottom}, below the first screen (${r.innerHeight}) with the bar ${news}`).toBeLessThanOrEqual(r.innerHeight);
          expect(r.strategy!.bottom, `H2: the strategy row ends at ${r.strategy!.bottom}, below the first screen (${r.innerHeight}) with the bar ${news}`).toBeLessThanOrEqual(r.innerHeight);
          expect(r.auto, 'H2: "Let the read choose" is not in the strategy row').not.toBeNull();
          expect(r.auto!.bottom, `H2: "Let the read choose" ends at ${r.auto!.bottom}, below the first screen (${r.innerHeight})`).toBeLessThanOrEqual(r.innerHeight);
        } finally { await ctx.close().catch(() => {}); }
      }
    });
  }

  test(`D ${who} ${theme} 1366x768: a dragged chart height is kept after a reload, no layout shift, the minimum still holds`, async ({ browser }) => {
    test.setTimeout(240_000);
    test.skip(!SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the news read cannot be answered by hand');
    const s = { w: 1366, h: 768, phone: false };
    const ctx = await context(browser, who, theme, s, 'closed');
    const page = await ctx.newPage();
    try {
      await open(page, who, 'closed');
      const h0 = await canvasH(page);
      expect(Math.abs(h0 - 307), `D1: the chart starts ${h0} px tall at 1366x768, the approved number is 307 (+-2)`).toBeLessThanOrEqual(2);
      await expect(page.locator(BAR).first(), 'no drag handle').toBeVisible();
      const grab = async () => { const b = (await page.locator(BAR).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      let c = await grab();
      await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x, c.y + 80, { steps: 12 }); await page.mouse.up();
      await page.waitForTimeout(800);
      const h1 = await canvasH(page);
      expect(h1 - h0, `D1: a drag of +80 px moved the chart from ${h0} to ${h1}`).toBeGreaterThanOrEqual(50);
      expect(h1 - h0, `D1: a drag of +80 px moved the chart from ${h0} to ${h1}`).toBeLessThanOrEqual(110);
      // reload: the dragged height comes back, and the load does not shift
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.klc-canvas').first()).toBeVisible({ timeout: 60_000 });
      await settleHeight(page);
      const h2 = await canvasH(page); const shift = await cls(page); const now = await num(page, 'aria-valuenow');
      say(`[CHART3566-D] ${who} ${theme} 1366x768: ${JSON.stringify({ start: h0, dragged: h1, afterReload: h2, ariaNow: now, clsOfReload: shift })}`);
      expect(Math.abs(h2 - h1), `D2: after a reload the chart is ${h2} px, the dragged height was ${h1}`).toBeLessThanOrEqual(2);
      expect(Math.abs(h2 - 307), `D2: after a reload the chart is back at the start height (${h2}), the dragged one was not kept`).toBeGreaterThan(30);
      expect(Math.abs(now - h2), `D2: aria-valuenow ${now} does not say the chart's height ${h2}`).toBeLessThanOrEqual(2);
      expect(shift, `D3: the reload shifted the layout by ${shift} (limit 0.1)`).toBeLessThan(0.1);
      // the minimum still holds
      c = await grab();
      await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x, Math.max(5, c.y - 400), { steps: 16 }); await page.mouse.up();
      await page.waitForTimeout(800);
      const h3 = await canvasH(page); const min = await num(page, 'aria-valuemin');
      say(`[CHART3566-D] ${who} ${theme} 1366x768: ${JSON.stringify({ afterDragUp: h3, min })}`);
      expect(min, 'D4: the drag bar minimum changed').toBe(CHART_H_MIN);
      expect(h3, `D4: dragging far up left the chart ${h3} px tall, the minimum is ${CHART_H_MIN}`).toBe(CHART_H_MIN);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`L ${who} ${theme}: 1024x600 and 1440x1200 stay inside the old minimum and maximum and nothing overlaps`, async ({ browser }) => {
    test.setTimeout(240_000);
    test.skip(!SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the news read cannot be answered by hand');
    for (const [w, h, oldStart] of [[1024, 600, 260], [1440, 1200, 520]] as Array<[number, number, number]>) {
      const ctx = await context(browser, who, theme, { w, h, phone: false }, 'closed');
      const page = await ctx.newPage();
      try {
        await open(page, who, 'closed');
        const ch = await canvasH(page); const min = await num(page, 'aria-valuemin'); const max = await num(page, 'aria-valuemax'); const r = await rects(page);
        const pairs: Array<[string, R | null, R | null]> = [['chart/verdict row', r.canvas, r.verdict], ['chart/strategy row', r.canvas, r.strategy], ['verdict row/strategy row', r.verdict, r.strategy], ['chart/drag bar', r.canvas, r.handle]];
        const overlaps = pairs.filter(([, a, b]) => meet(a, b)).map(([n]) => n);
        say(`[CHART3566-L] ${who} ${theme} ${w}x${h}: ${JSON.stringify({ chartHeight: ch, min, max, oldStart, overlaps })}`);
        expect(min, `L1 ${w}x${h}: the minimum is ${min}, not ${CHART_H_MIN}`).toBe(CHART_H_MIN);
        expect(max, `L1 ${w}x${h}: the maximum is ${max}, the window is ${h} tall`).toBe(Math.min(CHART_H_MAX, h));
        expect(ch, `L2 ${w}x${h}: the chart (${ch}) is below the minimum ${min}`).toBeGreaterThanOrEqual(min);
        expect(ch, `L2 ${w}x${h}: the chart (${ch}) is above the maximum ${max}`).toBeLessThanOrEqual(max);
        expect(Math.abs(ch - oldStart), `L2 ${w}x${h}: the chart starts ${ch} px tall, the old rule's ${oldStart} still applies here (40% of the window is lower)`).toBeLessThanOrEqual(2);
        expect(overlaps, `L3 ${w}x${h}: these pieces overlap`).toEqual([]);
      } finally { await ctx.close().catch(() => {}); }
    }
  });
}
