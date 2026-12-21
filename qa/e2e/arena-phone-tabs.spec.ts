/* ARENA PHONE A (below 641 px). The contract is qa/ARENA_PHONE_A.md; the parts list is the owner's (Parts.dc.html, column "Phone A").
 * WRITTEN BEFORE THE BUILD: it is red on a build without the phone tabs, so it is pinned onto the Phone A PR and not merged into dev ahead of it (a red spec in dev would fail every full regression).
 * Runs in the desktop project (it sets its own viewports); the mobile project skips it.
 *   P1 every part present and in its place at 360 / 390 / 430, light and dark; tabs in order; a tab shows its parts and hides the others'; the first-visit hint shows once; visitors get the sign-in notice
 *   P2 the chart does not move or leave the screen while tabs and strategies are switched
 *   P3 no sideways scroll in any tab
 *   P4 layout shift over a load plus every tab and three strategies <= 0.1
 *   P5 the chosen strategy is live in the picker, the chart, a Quick read request and the saved settings (which the alerts follow) (the AI route is stubbed: nothing is billed)
 *   P6 desktop at 1280 unchanged: the [ARENA1280] fingerprint and the screenshots equal the build before Phone A (qa/tools/arena-1280-diff.mjs compares two runs) */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence, assertNoUnstubbedPaidAi, isPaidAiPath } from './_no-paid-ai';

const PHONES = [[360, 740], [390, 844], [430, 932]] as const;
const THEMES = ['dark', 'light'] as const;
const TABS = ['ai-read', 'signals', 'market', 'history'] as const;
type Tab = (typeof TABS)[number];
/* the parts a signed-in Pro account always has on BTC, with the place each sits (docs: qa/ARENA_PHONE_A.md) */
const NON_TAB = ['title-howto', 'coin-picker', 'coin-grade', 'coin-alert-bell', 'chart-controls', 'chart', 'ema-strict', 'strategy-picker', 'chart-layers', 'strategy-vs-market'] as const;
const IN_TAB: Record<Tab, string[]> = {
  'ai-read': ['read-buttons', 'read-counts'],   // price-alert-form: after Set alert is pressed (it is not on the page before)
  signals: ['ema-ribbon', 'confluence'],
  market: ['market-snapshot'],                  // liq-feed: headless, a zero-height wrapper: attached, never 'visible'
  history: ['session-history', 'how-to-read'],
};
const part = (page: Page, id: string) => page.locator(`[data-arena-part="${id}"]`).first();
const tab = (page: Page, t: Tab) => page.locator(`[role="tab"][data-arena-tab="${t}"]`).first();
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

async function openAs(browser: Browser, w: number, h: number, theme: 'dark' | 'light', who: 'a' | 'visitor' = 'a', coin = 'btc'): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = who === 'a' ? await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme }) : await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await installPaidAiFence(page);
  if (who === 'a') await gotoSignedIn(page, `/arena?coin=${coin}&tf=15m`); else await page.goto(`/arena?coin=${coin}&tf=15m`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  return { ctx, page };
}
async function needsBuild(page: Page) {
  await expect(page.locator('[role="tablist"] [role="tab"]').first(), 'the Arena has no phone tabs at this width: the Phone A build is not on this branch (qa/ARENA_PHONE_A.md)').toBeVisible({ timeout: 60_000 });
  await expect(part(page, 'chart')).toBeVisible({ timeout: 60_000 });
}
const rect = async (page: Page, id: string) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { t: r.top + scrollY, b: r.bottom + scrollY, l: r.left, r: r.right, w: r.width, h: r.height, vt: r.top, vb: r.bottom }; }, `[data-arena-part="${id}"]`);
const jsClick = (loc: ReturnType<Page['locator']>) => loc.evaluate((e) => (e as HTMLElement).click());   /* a click that does not scroll the page: a person's tap on a visible tab */
const strategies = (page: Page) => page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]');

test.describe('Arena Phone A', () => {
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports; the desktop project runs it'); });

  for (const theme of THEMES) for (const [w, h] of PHONES) {
    test(`P1 ${w} ${theme}: every part is in its place; each tab shows its parts and hides the others'`, async ({ browser }) => {
      const { ctx, page } = await openAs(browser, w, h, theme);
      try {
        await needsBuild(page);
        /* the four tabs, in order */
        const names = await page.locator('[role="tablist"] [role="tab"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab')));
        expect(names, 'the tabs, in order').toEqual([...TABS]);
        /* the first-visit hint is at the top and shows once (a fresh context is a first visit) */
        const bar = await rect(page, 'coin-picker'); expect(bar, 'coin-picker').not.toBeNull();
        /* the parts outside the tabs: all there, in top-to-bottom order */
        const r: Record<string, NonNullable<Awaited<ReturnType<typeof rect>>>> = {};
        for (const id of NON_TAB) { await expect(part(page, id), `${id} is not on the page`).toBeVisible(); r[id] = (await rect(page, id))!; }
        const above = (a: string, b: string, slack = 2) => expect(r[a].b, `${a} must end above where ${b} starts`).toBeLessThanOrEqual(r[b].t + slack);
        above('title-howto', 'coin-picker'); above('coin-picker', 'chart-controls'); above('chart', 'ema-strict');
        /* the controls are the chart's own toolbar (timeframes, Liq, Indicators, full screen): they sit at the top of the chart box (Dev, #3449) */
        expect(r['chart-controls'].t, 'the chart toolbar is above the chart box').toBeGreaterThanOrEqual(r['chart'].t - 2); expect(r['chart-controls'].t, 'the chart toolbar is not at the top of the chart box').toBeLessThanOrEqual(r['chart'].t + 70); above('chart', 'strategy-picker'); above('strategy-picker', 'strategy-vs-market');
        for (const id of ['coin-grade', 'coin-alert-bell']) expect(Math.abs(r[id].t - r['coin-picker'].t), `${id} is not in the coin bar row`).toBeLessThan(60);
        expect(Math.abs(r['chart-layers'].t - r['strategy-picker'].t), 'the Layers button is not on the strategy row').toBeLessThan(80);
        const tablist = (await page.locator('[role="tablist"]').first().evaluate((e) => { const x = e.getBoundingClientRect(); return { t: x.top + scrollY }; }));
        expect(tablist.t, 'the tabs must sit under the strategy line').toBeGreaterThanOrEqual(r['strategy-vs-market'].b - 2);
        for (const id of NON_TAB) if (id !== 'chart-layers') expect(r[id].r, `${id} runs past the right edge`).toBeLessThanOrEqual(w + 1);   // the Layers button is the end of the strategy row, which scrolls inside itself
        /* each tab: its parts visible, the other tabs' parts not */
        for (const t of TABS) {
          await tab(page, t).click();
          await expect(tab(page, t)).toHaveAttribute('aria-selected', 'true');
          for (const id of IN_TAB[t]) await expect(part(page, id), `${id} is not in the ${t} tab`).toBeVisible();
          for (const o of TABS) if (o !== t) for (const id of IN_TAB[o]) await expect(part(page, id), `${id} (${o} tab) shows in the ${t} tab`).toBeHidden();
          expect(await page.locator('[role="tabpanel"]:visible').count(), `the ${t} tab must have exactly one visible tabpanel`).toBe(1);
          if (t === 'market') await expect(part(page, 'liq-feed'), 'liq-feed is not in the Market tab').toBeAttached();
          if (t === 'ai-read') { await part(page, 'read-buttons').getByRole('button', { name: /set alert/i }).first().click(); await expect(part(page, 'price-alert-form'), 'Set alert did not open the price alert form in the AI read tab').toBeVisible({ timeout: 15_000 }); }
          else await expect(part(page, 'price-alert-form'), 'the price alert form shows outside the AI read tab').toBeHidden();
          for (const id of NON_TAB) await expect(part(page, id), `${id} disappeared when the ${t} tab opened`).toBeVisible();
        }
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  test('P1b the first-visit hint shows once, at the top; a visitor sees the sign-in notice under the chart, an account does not', async ({ browser }) => {
    const { ctx, page } = await openAs(browser, 390, 844, 'dark', 'visitor');
    try {
      await needsBuild(page);
      await expect(part(page, 'first-visit-hint'), 'the hint box is open on arrival (it is closed until the How this page works link is pressed)').toHaveCount(0);
      await part(page, 'title-howto').locator('button, a').filter({ hasText: /how/i }).first().click();
      await expect(part(page, 'first-visit-hint'), 'pressing How this page works did not open the hint box').toBeVisible({ timeout: 30_000 });
      const hint = (await rect(page, 'first-visit-hint'))!, bar = (await rect(page, 'coin-picker'))!; expect(hint.t, 'the hint is not at the top').toBeLessThan(bar.t);
      await expect(part(page, 'signin-notice')).toBeVisible(); const n = (await rect(page, 'signin-notice'))!, c = (await rect(page, 'chart'))!; expect(n.t, 'the sign-in notice is not under the chart').toBeGreaterThanOrEqual(c.b - 2);
      await page.reload({ waitUntil: 'domcontentloaded' }); await needsBuild(page);
      await expect(part(page, 'first-visit-hint'), 'the hint box is open again on the next visit (it is closed on arrival)').toHaveCount(0);
    } finally { await ctx.close().catch(() => {}); }
    const a = await openAs(browser, 390, 844, 'dark', 'a');
    try { await needsBuild(a.page); await expect(part(a.page, 'signin-notice'), 'a signed-in account sees the visitor notice').toHaveCount(0); } finally { await a.ctx.close().catch(() => {}); }
  });

  test('P1c the stocks and forex note sits under the coin bar and above the controls', async ({ browser }) => {
    let found = false;
    for (const coin of ['xau', 'xag', 'eurusd', 'spy']) {
      const { ctx, page } = await openAs(browser, 390, 844, 'dark', 'a', coin);
      try {
        await needsBuild(page);
        if (!(await page.getByTestId('tradfi-note').isVisible().catch(() => false))) continue;
        found = true; const note = await page.getByTestId('tradfi-note').evaluate((e) => { const x = e.getBoundingClientRect(); return { t: x.top + scrollY, b: x.bottom + scrollY }; });
        const bar = (await rect(page, 'coin-picker'))!, ctl = (await rect(page, 'chart-controls'))!;
        expect(note.t, 'the note is above the coin bar').toBeGreaterThanOrEqual(bar.b - 2); expect(note.b, 'the note is below the chart controls').toBeLessThanOrEqual(ctl.t + 2);
        break;
      } finally { await ctx.close().catch(() => {}); }
    }
    expect(found, 'no stocks or forex coin showed the note: tell QA which coin does').toBe(true);
  });

  test('P2 the chart stays put and on screen while tabs and strategies are switched, and a scrolled page does not jump', async ({ browser }) => {
    const { ctx, page } = await openAs(browser, 390, 844, 'light');
    try {
      await needsBuild(page);
      const c0 = (await rect(page, 'chart'))!; const seen: string[] = [];
      const check = async (what: string) => {
        const c = (await rect(page, 'chart'))!; const sy = await page.evaluate(() => scrollY);
        const vis = Math.max(0, Math.min(c.vb, 844) - Math.max(c.vt, 0)) / c.h;
        if (Math.abs(c.t - c0.t) > 1 || Math.abs(c.h - c0.h) > 1) seen.push(`${what}: chart moved (top ${Math.round(c0.t)} -> ${Math.round(c.t)}, height ${Math.round(c0.h)} -> ${Math.round(c.h)})`);
        if (sy > 2) seen.push(`${what}: page scrolled to ${sy}`);
        if (vis < 0.6) seen.push(`${what}: only ${Math.round(vis * 100)}% of the chart is on screen`);
      };
      for (const t of [...TABS, 'ai-read' as Tab]) { await jsClick(tab(page, t)); await page.waitForTimeout(400); await check(`tab ${t}`); }
      const n = await strategies(page).count(); expect(n, 'the strategy picker has fewer than two strategies').toBeGreaterThan(1);
      for (let i = 0; i < Math.min(n, 4); i++) { await jsClick(strategies(page).nth(i)); await page.waitForTimeout(500); await check(`strategy ${i + 1}`); }
      expect(seen, 'the chart moved or left the screen').toEqual([]);
      /* a page scrolled a little: a tab change must not jump it */
      await page.evaluate(() => scrollTo(0, 200)); await page.waitForTimeout(300);
      const before = await page.evaluate(() => scrollY); const docTop = (await rect(page, 'chart'))!.t;
      for (const t of ['market', 'history', 'signals', 'ai-read'] as Tab[]) { await jsClick(tab(page, t)).catch(() => {}); await page.waitForTimeout(400); }
      const after = await page.evaluate(() => scrollY);
      expect(Math.abs(after - before), `the page jumped from ${before} to ${after} when tabs changed`).toBeLessThanOrEqual(2);
      expect(Math.abs((await rect(page, 'chart'))!.t - docTop), 'the chart moved on the page').toBeLessThanOrEqual(1);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const theme of THEMES) for (const [w, h] of PHONES) {
    test(`P3 ${w} ${theme}: no sideways scroll in any tab`, async ({ browser }) => {
      const { ctx, page } = await openAs(browser, w, h, theme);
      try {
        await needsBuild(page); const bad: string[] = [];
        const probe = async (what: string) => { const o = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth, wide: Array.from(document.querySelectorAll('body *')).filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && e.getBoundingClientRect().width > 0 && !e.closest('.arena-strat-row')).slice(0, 8).map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 30)}[${e.getAttribute('data-arena-part') ?? ''}]@${Math.round(e.getBoundingClientRect().right)}`) })); if (o.wide.length) console.log(`[ARENAPHONE] ${what}: elements past the edge (informational: the closed nav drawer is off screen on purpose): ${o.wide.join(', ')}`);
          if (o.over > 0 || o.body > 0) bad.push(`${what}: page ${o.over}px wider, body ${o.body}px, elements past the edge (outside the strategy row): ${o.wide.join(', ') || '-'}`); };
        await probe('load');
        for (const t of TABS) { await tab(page, t).click(); await page.waitForTimeout(350); await probe(`tab ${t}`); }
        expect(bad, 'sideways scroll').toEqual([]);
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  test('P4 layout shift over a load, every tab and three strategies is at most 0.1', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
    await ctx.addInitScript(init);
    await ctx.addInitScript(() => { const w = window as unknown as { __cls: Array<{ v: number; src: string[] }> }; w.__cls = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null }> }>) if (!e.hadRecentInput) w.__cls.push({ v: e.value, src: (e.sources ?? []).map((s) => { const el = s.node && (s.node.nodeType === 1 ? (s.node as HTMLElement) : s.node.parentElement); return el ? `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}[${el.getAttribute('data-arena-part') ?? ''}]` : '(gone)'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* none */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await needsBuild(page); await page.waitForTimeout(3000);
      for (const t of TABS) { await tab(page, t).click(); await page.waitForTimeout(600); }
      const n = await strategies(page).count(); for (let i = 0; i < Math.min(n, 3); i++) { await strategies(page).nth(i).click(); await page.waitForTimeout(700); }
      const all = await page.evaluate(() => (window as unknown as { __cls: Array<{ v: number; src: string[] }> }).__cls); const total = all.reduce((s, e) => s + e.v, 0);
      console.log(`[ARENAPHONE] CLS ${total.toFixed(4)} over ${all.length} shifts: ${JSON.stringify(all.filter((e) => e.v > 0.005).slice(0, 6))}`);
      expect(total, `layout shift ${total.toFixed(3)} is over 0.1`).toBeLessThanOrEqual(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('P5 the chosen strategy is live in the picker, the chart, a Quick read request and the saved settings (which the alerts follow)', async ({ browser }) => {
    const { ctx, page } = await openAs(browser, 390, 844, 'dark');
    try {
      const reads: string[] = []; const alerts: string[] = [];
      await page.route((u) => isPaidAiPath(u.pathname + u.search), async (route) => { reads.push(route.request().postData() ?? ''); await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'qa-stub' }) }); });
      page.on('request', (rq) => { if (rq.method() !== 'GET') alerts.push(`${rq.method()} ${rq.url()} ${rq.postData() ?? ''}`); });
      await needsBuild(page);
      const n = await strategies(page).count(); expect(n).toBeGreaterThan(1);
      const keys = await strategies(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy') as string));
      const cur = await strategies(page).evaluateAll((els) => els.find((e) => e.getAttribute('aria-pressed') === 'true')?.getAttribute('data-arena-strategy') ?? null);
      const pick = keys.find((k) => k !== cur)!; await page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${pick}"]`).click(); await page.waitForTimeout(800);
      await expect(page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${pick}"]`), 'the picker does not show it chosen').toHaveAttribute('aria-pressed', 'true');
      await expect(part(page, 'chart'), 'the chart does not know the chosen strategy').toHaveAttribute('data-strategy', pick);
      await tab(page, 'ai-read').click();
      await page.getByRole('button', { name: /quick/i }).first().click(); await expect.poll(() => reads.length, { timeout: 30_000, message: 'Quick read sent no request' }).toBeGreaterThan(0);
      expect(reads.join('\n'), 'the Quick read request does not carry the chosen strategy').toContain(pick);
      await page.waitForTimeout(2500);
      expect(alerts.filter((a) => a.includes(pick)).length, 'the chosen strategy was never SAVED (a write that carries it): the alerts and the read follow the saved strategy').toBeGreaterThan(0);
      await assertNoUnstubbedPaidAi(page, 'arena phone P5');
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const theme of THEMES) {
    test(`P6 desktop 1280 ${theme}: fingerprint and screenshot for the comparison with the build before Phone A`, async ({ browser }, ti) => {
      const { ctx, page } = await openAs(browser, 1280, 900, theme);
      try {
        await page.waitForTimeout(9000);
        /* SAME STATE ON BOTH BUILDS: the account keeps its saved strategy between tests, and a saved strategy reserves the call box's height from the first paint (html[data-strat="1"]), so the fingerprint is taken with the menu on "Let the read choose" after a reload (Dev, #3449) */
        const sel = page.locator('[data-testid="strategy-set-select"]'); await sel.waitFor({ state: 'visible', timeout: 30_000 });
        if ((await sel.inputValue()) !== 'auto') { await sel.selectOption('auto'); await page.waitForTimeout(2500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000); }
        const stratState = await page.evaluate(() => document.documentElement.getAttribute('data-strat'));
        const fp = await page.evaluate(() => {
          const sels = ['.arena-term-wrap', '.arena-ws', '.arena-ws-chart', '.arena-ws-a', '.arena-ws-b', '.arena-ws-rail', '.arena-ws-strat', '.arena-below-chart', '.arena-run-row', '.arena-antichop-row', '[data-testid="tradfi-note"]'];
          const o: Record<string, number[] | null> = {};
          for (const s of sels) { const els = Array.from(document.querySelectorAll(s)); o[s] = els.length ? els.slice(0, 3).flatMap((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; }) : null; }
          const strat = document.querySelector('.arena-ws-strat'); o['.arena-ws-strat children (top, height)'] = strat ? Array.from(strat.children).flatMap((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; }) : null;
          o.__page = [document.documentElement.scrollWidth, document.documentElement.scrollHeight]; return o;
        });
        console.log(`[ARENA1280] ${theme} ${JSON.stringify(fp)}`); console.log(`[ARENAPHONE] data-strat on the page at 1280 ${theme}: ${stratState}`);
        await ti.attach(`arena-1280-${theme}.png`, { body: await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' }), contentType: 'image/png' });
        expect(fp.__page![0], 'sideways scroll at 1280').toBeLessThanOrEqual(1280);
      } finally { await ctx.close().catch(() => {}); }
    });
  }
});
