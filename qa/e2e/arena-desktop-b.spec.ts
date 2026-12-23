/* QA: Arena DESKTOP B (#3453, from 981 px) and the Ask AI entry (#3456). Runner, local database, AI stubbed (nothing billed). Also writes the shots PM reviews (qa/.shots/arena-b-*.png, artifact "local-db-report").
 *
 *   D1 981 / 1100 / 1280 / 1600 / 1920, Pro A, Free B and signed out, light and dark: the wide tab row is the visible one (3 tabs: Signals, Market, History), the narrow row is not; two columns (chart left, rail right, side by side,
 *      the rail 300-500 px), no sideways scroll, the AI read buttons visible without opening a tab, the Ask entry (rail variant) visible and the floating circle not drawn
 *   D2 each wide tab shows its own left block and the chart does not move or change height while tabs switch
 *   D3 the chart drag bar: separator role with min / max / now, ArrowDown +24, ArrowUp -24, Shift 96, Home = shortest, End = tallest (never past the window less 260), double click = default, the height survives a reload
 *   D4 800 px: the Phone A arrangement (narrow row, 4 tabs with AI read, wide row hidden, Ask in the tab row); 390 px: no drag bar, no sideways scroll
 *   D5 Layers opens and closes the strategy panel; the chart does not move
 *   D6 the panel is closed on arrival with a good settings read; after a FAILED read it opens by itself and the notice and Retry are visible without clicking Layers
 * WHAT IT CANNOT PROVE: that the layout reads well (PM judges the shots) or anything on a real device. */
import { installSyntheticSocket } from './_fixtures';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

/* the shots are ATTACHED to the test, so they ride in the HTML report (artifact "local-db-report") */
const snap = async (page: Page, ti: TestInfo, name: string, fullPage = false) => { const body = await page.screenshot({ fullPage, mask: mask(page), maskColor: '#000000' }).catch(() => null); if (body) await ti.attach(name, { body, contentType: 'image/png' }); };
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const WIDTHS = [981, 1100, 1280, 1600, 1920] as const;
const WHO = ['a', 'b', 'visitor'] as const;
const THEMES = ['dark', 'light'] as const;
const mask = (p: Page) => [p.locator('.tnav-drop-email'), p.locator('text=/@/')];
const box = async (p: Page, sel: string) => p.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' }; }).catch(() => null);

async function open(browser: import('@playwright/test').Browser, who: (typeof WHO)[number], w: number, theme: 'dark' | 'light', h = 900) {
  const ctx = who === 'visitor' ? await browser.newContext({ viewport: { width: w, height: h } }) : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme });
  await ctx.addInitScript(init); await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);   /* a live feed: the feed-status chip (tracker #3454 line 3) would otherwise shift the page 35 px */
  await page.route('**/api/grok**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"qa-stub"}' }));
  if (who === 'visitor') await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, '/arena?coin=btc&tf=1h');
  await page.locator('[data-arena-part="chart"]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(6000);
  return { ctx, page };
}
/* LATE LAYOUT SHIFT PROBE: the chart's top edge is sampled every 500 ms for up to 40 s and until it has been still for 8 s; what sits above the chart is listed at the start and at the end so a shift names the block that grew. */
async function settle(page: Page, tag: string) {
  const above = () => page.evaluate(() => { const c = document.querySelector('.klc-canvas-wrap') as HTMLElement | null; const top = c ? c.getBoundingClientRect().top + scrollY : 0; return Array.from(document.querySelectorAll('.arena-term-wrap *')).filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.height > 8 && r.top + scrollY < top && r.bottom + scrollY <= top + 1 && (e.getAttribute('data-arena-part') || (e as HTMLElement).className?.toString().match(/usage|notice|banner|chip|delayed|hint/i)); }).map((e) => `${e.getAttribute('data-arena-part') || (e as HTMLElement).className.toString().slice(0, 40)}:${Math.round((e as HTMLElement).getBoundingClientRect().height)}`); });
  await page.evaluate(() => { let i = 0; document.querySelectorAll('*').forEach((e) => { const r = e.getBoundingClientRect(); e.setAttribute('data-qa-i', `${i++}:${Math.round(r.height)}`); }); });
  const first = await above(); let last = (await box(page, '.klc-canvas-wrap'))?.y ?? 0; const log: string[] = []; let still = 0; const t0 = Date.now();
  for (let i = 0; i < 80 && still < 16; i++) { await page.waitForTimeout(500); const y = (await box(page, '.klc-canvas-wrap'))?.y ?? 0; if (y !== last) { log.push(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${last}->${y}`); last = y; still = 0; } else still++; }
  const grew = await page.evaluate(() => { const c = document.querySelector('.klc-canvas-wrap') as HTMLElement | null; const top = c ? c.getBoundingClientRect().top + scrollY : 1e9; const d = (e: Element) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).replace(/\s+/g, '.').slice(0, 50)}[${e.getAttribute('data-arena-part') ?? ''}]`; return Array.from(document.querySelectorAll('*')).filter((e) => e.getBoundingClientRect().top + scrollY < top + 1).map((e) => { const st = e.getAttribute('data-qa-i'); const h = Math.round(e.getBoundingClientRect().height); if (!st) return h > 0 ? `NEW ${d(e)} h${h}` : ''; const was = Number(st.split(':')[1]); return Math.abs(h - was) > 4 ? `CHANGED ${d(e)} h${was}->${h}` : ''; }).filter(Boolean).slice(0, 12); });
  console.log(`[ARENAB-SHIFT-WHAT] ${tag}: ${JSON.stringify(grew)}`);
  console.log(`[ARENAB-SHIFT] ${tag}: ${log.length ? log.join(', ') : 'no shift'}; above the chart at start ${JSON.stringify(first)} at end ${JSON.stringify(await above())}`);
  return log;
}
const wide = (p: Page) => p.locator('[data-testid="arena-tabs-wide"]'); const narrow = (p: Page) => p.locator('[data-testid="arena-tabs"]');

test.describe('Arena desktop B', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports; the desktop project runs it'); });

  for (const who of WHO) for (const theme of THEMES) for (const w of WIDTHS) test(`D1 ${who} ${w}px ${theme}`, async ({ browser }, ti) => {
    const { ctx, page } = await open(browser, who, w, theme);
    try {
      await expect(wide(page), 'the wide tab row is not the visible one').toBeVisible();
      await expect(narrow(page), 'the narrow tab row shows at 981+').toBeHidden();
      const ids = await page.locator('[data-arena-tab-wide]').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute('data-arena-tab-wide')));
      expect(ids, 'the wide tabs').toEqual(['signals', 'market', 'history']);
      const chart = await box(page, '[data-arena-part="chart"]'); const rail = await box(page, '.arena-ws-rail');
      expect(chart?.vis && rail?.vis, 'chart and rail both drawn').toBeTruthy();
      expect(chart!.x + chart!.w, 'the chart column is not left of the rail').toBeLessThanOrEqual(rail!.x + 2);
      expect(rail!.w, 'the rail width').toBeGreaterThanOrEqual(300); expect(rail!.w, 'the rail width').toBeLessThanOrEqual(500);
      expect(chart!.w, 'the chart is too narrow').toBeGreaterThanOrEqual(w < 1100 ? 440 : 600);
      const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth })); expect(sw.s, `page ${sw.s} wide in a ${sw.i} window`).toBeLessThanOrEqual(sw.i);
      const tabsY = await box(page, '[data-testid="arena-tabs-wide"]'); const cv = await box(page, '.klc-canvas-wrap');
      expect(tabsY!.y - (cv!.y + cv!.h), 'the tab row is not right under the chart (strategy row between, nothing else)').toBeLessThan(260); expect(tabsY!.y, 'the tab row is above the chart bottom').toBeGreaterThan(cv!.y + cv!.h - 2);
      const rb = await box(page, '[data-arena-part="read-buttons"]'); expect(rb?.vis, 'the AI read buttons are not visible without opening a tab').toBeTruthy();
      const ask = await box(page, '[data-testid="arena-ask-rail"]'); expect(ask?.vis, 'the Ask entry (rail) is not visible').toBeTruthy();
      expect(await page.evaluate(() => { const f = document.querySelector('.gchat-fab') as HTMLElement | null; return !f || getComputedStyle(f).display === 'none'; }), 'the floating circle is drawn on /arena').toBe(true);
      console.log(`[ARENAB] ${who} ${w} ${theme} tabs-under-chart ${tabsY!.y - (cv!.y + cv!.h)} chart ${JSON.stringify(chart)} rail ${JSON.stringify(rail)} ask ${JSON.stringify(ask)} doc ${await page.evaluate(() => document.documentElement.scrollHeight)}`);
    } finally {
      await snap(page, ti, `arena-b-${who}-${w}-${theme}`);
      if (w === 1280) await snap(page, ti, `arena-b-${who}-${w}-${theme}-full`, true);
      await ctx.close().catch(() => {});
    }
  });

  test('D2 each wide tab shows its own block; the chart does not move', async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', 1280, 'dark');
    try {
      await settle(page, 'D2 pro 1280 dark');
      const before = await box(page, '.klc-canvas-wrap');
      /* #3496: the Market tab holds the pullback panel (the snapshot cards became the strip above the chart); History holds the table or its empty line; Signals holds the EMA card and the strategy row */
      for (const [tab, part] of [['market', '[data-arena-part="pullback-warning"]'], ['history', '[data-arena-part="session-history"], [data-testid="arena-history-empty"], [data-arena-part="how-to-read"]'], ['signals', '[data-arena-part="ema-ribbon"], [data-arena-part="strategy-picker"]']] as const) {
        await page.locator(`[data-arena-tab-wide="${tab}"]`).click(); await page.waitForTimeout(800);
        const seen = await page.locator(part).evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => e.getAttribute('data-arena-part'))); console.log(`[ARENAB-TAB] ${tab}: visible blocks ${JSON.stringify(seen)}`);
        expect(seen.length, `${tab}: nothing is visible under the tab`).toBeGreaterThan(0);
        await expect(page.locator(`[data-arena-tab-wide="${tab}"]`)).toHaveAttribute('aria-selected', 'true');
        const now = await box(page, '.klc-canvas-wrap'); expect({ x: now?.x, y: now?.y, h: now?.h }, `${tab}: the chart moved or changed height`).toEqual({ x: before?.x, y: before?.y, h: before?.h });
      }
      expect((await box(page, '[data-arena-part="read-buttons"]'))?.vis, 'the AI read buttons went away with a tab switch').toBeTruthy();
    } finally { await ctx.close().catch(() => {}); }
  });

  test('D3 the chart drag bar: keyboard, double click, persistence', async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', 1280, 'dark', 900);
    try {
      const bar = page.locator('.klc-resize-handle').first(); await expect(bar).toBeVisible();
      expect(await bar.getAttribute('role')).toBe('separator');
      const val = async () => Number(await bar.getAttribute('aria-valuenow')); const min = Number(await bar.getAttribute('aria-valuemin')); const maxAtLoad = Number(await bar.getAttribute('aria-valuemax'));
      expect(min).toBeGreaterThanOrEqual(260);
      const h0 = (await box(page, '.klc-canvas-wrap'))?.h;
      await bar.focus(); await page.keyboard.press('Home'); await page.waitForTimeout(300); expect(await val(), 'Home = the shortest').toBe(min);
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); expect(await val(), 'ArrowDown +24').toBe(min + 24);
      await page.keyboard.press('ArrowUp'); await page.waitForTimeout(200); expect(await val(), 'ArrowUp -24').toBe(min);
      await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(200); expect(await val(), 'Shift+ArrowDown +96').toBe(min + 96);
      await page.keyboard.press('End'); await page.waitForTimeout(300); const max = await val(); /* #3519 (owner): the tallest chart is the WINDOW's height (900 here), no longer the window less 260 (640); the drag bar and the tabs stay reachable by scrolling. */ expect(max, 'the tallest is the window height (900), not the window less 260').toBe(900);
      console.log(`[ARENAB-D3] aria-valuemax ${await bar.getAttribute('aria-valuemax')} vs the height End reached ${max}; window innerHeight ${await page.evaluate(() => innerHeight)}`);
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); expect(await val(), 'a step past the tallest stays at the tallest').toBe(max);
      expect(await page.locator('[data-arena-tab-wide]').first().isVisible(), 'the tabs went off the page at the tallest height').toBeTruthy();
      const tabsBottom = (await box(page, '[data-testid="arena-tabs-wide"]'))!; const chartBot = (await box(page, '.klc-canvas-wrap'))!; console.log(`[ARENAB-D3] at the tallest chart (${max}): chart bottom y ${chartBot.y + chartBot.h}, tab row y ${tabsBottom.y} (${tabsBottom.y - (chartBot.y + chartBot.h)} px under the chart), window 900`);
      await page.keyboard.press('ArrowUp'); await page.waitForTimeout(200); const mid = await val();
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator('.klc-resize-handle').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(4000);
      expect(Number(await page.locator('.klc-resize-handle').first().getAttribute('aria-valuenow')), 'the height did not survive a reload').toBe(mid);
      await page.locator('.klc-resize-handle').first().dblclick(); await page.waitForTimeout(400);
      expect(await page.evaluate(() => localStorage.getItem('lhq_chart_height')), 'double click did not clear the saved height').toBeNull();
      console.log(`[ARENAB-D3] min ${min} max ${max} aria-valuemax at load ${maxAtLoad} (the window's tallest is ${max}) default-chart ${h0}`);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('D4 800 px is the tablet arrangement, 390 px the phone one: seven tabs, no Ask dock (Ask AI is in the app bar), the drag bar is drawn again, no sideways scroll (#3498)', async ({ browser }, ti) => {
    for (const w of [800, 390] as const) {
      const { ctx, page } = await open(browser, 'a', w, 'dark', w === 390 ? 844 : 1000);
      try {
        await expect(narrow(page)).toBeVisible(); await expect(wide(page)).toBeHidden();
        const ids = await page.locator('[data-arena-tab]').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute('data-arena-tab'))); expect(ids, `${w}: the narrow tabs`).toEqual(['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history']);
        expect(await page.locator('[data-testid="arena-ask-dock"]:visible').count(), `${w}: the old Ask dock is still drawn (Ask AI is in the app bar now)`).toBe(0);
        const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth })); expect(sw.s, `${w}: page ${sw.s} wide`).toBeLessThanOrEqual(sw.i);
        if (w === 390) expect(await page.locator('.klc-resize-handle').first().isVisible().catch(() => false), 'the drag bar is not drawn under the chart on a phone').toBe(true);
        await snap(page, ti, `arena-b-a-${w}-dark`);
      } finally { await ctx.close().catch(() => {}); }
    }
  });

  test('D6 a FAILED saved-settings read shows the notice and Retry without any click (the Strategy panel is always drawn at 981+ now, #3496)', async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', 1280, 'dark');
    try {
      await expect(page.locator('#arena-panel-strategy'), 'the Strategy panel is not drawn at 1280').toBeVisible({ timeout: 30_000 });
      expect(await page.locator('[role="alert"]').filter({ hasText: /couldn.?t load your saved indicators/i }).count(), 'the failed-settings notice shows with a good settings read').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
    const bad = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await bad.addInitScript(init);
    const p2 = await bad.newPage(); await installPaidAiFence(p2);
    let fired = 0; await p2.route(`${SUPABASE_URL}/rest/v1/**`, (r) => { if (!/user_settings/.test(r.request().url())) return r.fallback(); fired++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"simulated failure"}' }); });
    try {
      await gotoSignedIn(p2, '/arena?coin=btc&tf=1h'); await p2.locator('[data-arena-part="chart"]').first().waitFor({ state: 'visible', timeout: 60_000 }); await p2.waitForTimeout(8000);
      expect(fired, 'the simulated user_settings failure never fired: this run measured nothing').toBeGreaterThan(0);
      await expect(p2.locator('[role="alert"]').filter({ hasText: /couldn.?t load your saved indicators/i }), 'no notice after a failed settings read, with Layers never clicked').toBeVisible();
      await expect(p2.locator('[role="alert"]').filter({ hasText: /couldn.?t load your saved indicators/i }).getByRole('button', { name: /retry|try again/i }), 'no Retry / Try again after a failed settings read').toBeVisible();
    } finally { await bad.close().catch(() => {}); }
  });

  test('D5 there is no Layers toggle at 1280 (the layers live in the chart toolbar, #3496); toggling a toolbar layer does not move the chart', async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', 1280, 'dark');
    try {
      await settle(page, 'D5 pro 1280 dark'); const before = await box(page, '.klc-canvas-wrap');
      expect(await page.locator('[data-testid="arena-strategy-layers"]:visible').count(), 'the phone Layers button is drawn at 1280').toBe(0);
      const rsi = page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^RSI$/ }).first(); await expect(rsi).toBeVisible();
      const was = await rsi.getAttribute('aria-pressed'); await rsi.click(); await page.waitForTimeout(900);
      expect(await rsi.getAttribute('aria-pressed'), 'the RSI layer did not toggle').not.toBe(was);
      await rsi.click(); await page.waitForTimeout(900); expect(await rsi.getAttribute('aria-pressed')).toBe(was);
      const after = await box(page, '.klc-canvas-wrap'); expect({ x: after?.x, y: after?.y }, 'the chart moved when a layer was toggled').toEqual({ x: before?.x, y: before?.y });
    } finally { await ctx.close().catch(() => {}); }
  });
});
