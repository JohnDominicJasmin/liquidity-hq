/* QA: THE NEW PHONE ARENA LAYOUT (owner-approved 2026-12-22; spec on #1263, comment 7951117001; build #3498). Roles, names, order and presence, so spacing can still move. Dispatch-only (a matrix_* input on local-db-e2e.yml): the default suite does not run it, and on a build that still has the OLD phone layout it FAILS on purpose ("the new phone layout is not on this build"): a skip would read as green.
 * Widths 360 / 390 / 430 x dark / light x Pro (A) and Free (B); 320 and the tablets 600 / 768 / 900 / 980 only for sideways scroll and cut text (the tablet layout is judged by a person).
 *   P1 header: coin picker (price and change), then the FOUR icon buttons (Quick Research, Deep Research, Ask LiquidityAI, Set Alert): a name each, 44 x 44 at least, no text, soft corners (radius above 4 px, not a circle: #3570, picture 12), the colour painted as a 32 x 32 square inside the 44 x 44 box, a visible focus ring from the keyboard, still four after a tab change; no bottom action bar; each appears ONCE
 *   P2 the verdict row: AI read, Signals, Ribbon, Times, Strategy (the short labels on a phone), words only; tapping a verdict opens ITS tab and its content comes into view; Free: the Signals cell says Pro and opens the With-Pro card
 *   P3 seven tabs in order Read, Strategy, Ribbon, Signals, Times, Market, History; tapping a tab brings its content into view; the open tab is remembered after a reload
 *   P4 ONE small line (VWAP, OI, Funding, Health); the toolbar is one row (1m 5m 15m 1h 4h 1d, More, Layers, Fullscreen) and only ONE timeframe looks selected; Layers opens the Strategy tab; the drag bar is under the chart; the strategy row is the only picker and reaches Let the read choose, Custom and all 16 strategies by mouse and by keyboard
 *   P5 (390 x 844) the tab strip starts at y 600 or higher up; at least four lines of the open tab are above the bottom bar; the chart and the verdict row are on the first screen; the verdict row keeps its height while data arrives; run counts and "How this page works" at the bottom
 *   P6 no sideways page scroll (also 320), no cut text and no layout shift (at most 0.1) over a load and a switch through all seven tabs
 *   P7 each verdict equals what its tab says
 *   P8 ru / ko / zh signed out at 360: no cut text, no sideways scroll */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence, isPaidAiPath, assertNoUnstubbedPaidAi } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
const initScript = (ctx: import('@playwright/test').BrowserContext, lang: string) => ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
/* SHARDING (the local-db workflow's audit_who / audit_w / audit_theme inputs): a shard runs the cells of one plan, one width and one theme; with none set, the single tail tests (P1b, P5, P6t, P8, P9, P10) run too */
const ALL_W: Array<[number, number]> = [[360, 780], [390, 844], [430, 932]];
const WIDTHS = process.env.AUDIT_W ? ALL_W.filter(([w]) => w === Number(process.env.AUDIT_W)) : ALL_W;
const THEMES = (process.env.AUDIT_THEME ? [process.env.AUDIT_THEME] : ['dark', 'light']) as Array<'dark' | 'light'>;
const WHOS = (process.env.AUDIT_WHO ? [process.env.AUDIT_WHO] : ['a', 'b']).filter((x) => x === 'a' || x === 'b') as Array<'a' | 'b'>;   /* 'out' (signed out) is only used by P13 */
const TAIL = !process.env.AUDIT_WHO && !process.env.AUDIT_W && !process.env.AUDIT_THEME;
const TABS: Array<[string, string]> = [['ai-read', 'Read'], ['strategy', 'Strategy'], ['ribbon', 'Ribbon'], ['signals', 'Signals'], ['times', 'Times'], ['market', 'Market'], ['history', 'History']];
const VERDICT_TAB: Record<string, string> = { ai: 'ai-read', confluence: 'signals', ema: 'ribbon', timeframes: 'times', strategy: 'strategy' };
const ICONS: Array<[string, RegExp]> = [['Quick Research', /quick research/i], ['Deep Research', /deep research/i], ['Ask LiquidityAI', /ask liquidityai/i], ['Set Alert', /set alert/i]];
const tab = (page: Page, id: string) => page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first();
const selected = async (page: Page, id: string) => (await tab(page, id).getAttribute('aria-selected')) === 'true';

async function open(browser: import('@playwright/test').Browser, who: 'a' | 'b', w: number, h: number, theme: 'dark' | 'light' = 'dark', path = '/arena?coin=btc&tf=15m') {
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme }); await initScript(ctx, 'en');
  await ctx.addInitScript(() => { const win = window as unknown as { __cls: number }; win.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) win.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await gotoSignedIn(page, path);
  await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the new phone layout is not on this build (no verdict row at this width)').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(8000);
  return { ctx, page };
}
/** the top of the app's own bottom bar (a fixed element stuck to the bottom of the window), or the window height when there is none */
const barTop = (page: Page) => page.evaluate(() => { let top = innerHeight; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const cs = getComputedStyle(e); if (cs.position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (r.width > innerWidth * 0.6 && r.height > 20 && r.height < 140 && r.bottom >= innerHeight - 2 && r.top > innerHeight * 0.5) top = Math.min(top, Math.round(r.top)); } return top; });
/** the bottom edge of the app bar at the top (a fixed bar that starts at the top of the screen) */
const topBarBottom = (page: Page) => page.evaluate(() => { let b = 0; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const cs = getComputedStyle(e); if (cs.position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (r.width > innerWidth * 0.6 && r.height > 20 && r.height < 140 && r.top <= 2 && r.bottom > 0) b = Math.max(b, Math.round(r.bottom)); } return b; });
const cut = (page: Page) => page.evaluate(() => { const out: string[] = []; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (out.length >= 8 || e.children.length > 3 || e.classList.contains('sr-only') || e.closest('.sr-only, .nav-drawer') || e.matches('[data-testid="strategy-call-desc"]')) continue; /* the strategy call's one-line description ends in an ellipsis on purpose and has its own expand chevron (strategy-call-desc-toggle) */ const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2 || cs.visibility === 'hidden' || cs.display === 'none') continue; if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`); } return { cut: out, sideways: document.documentElement.scrollWidth - innerWidth }; });
/** the open tab's content is on the screen: its first visible pane starts inside the window and above the bottom bar, with room for a line of text */
async function contentInView(page: Page, id: string, note: string) {
  const r = await page.evaluate((tabId) => { const panes = Array.from(document.querySelectorAll(`[data-ptp="${tabId}"]`)) as HTMLElement[]; const vis = panes.filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }); const tops = vis.map((e) => Math.round(e.getBoundingClientRect().top)); return { n: vis.length, top: tops.length ? Math.min(...tops) : null, vh: innerHeight }; }, id);
  expect(r.n, `${note}: the ${id} tab shows no content`).toBeGreaterThan(0);
  const bar = await barTop(page); const appBar = await topBarBottom(page);
  expect(r.top!, `${note}: the ${id} content starts at ${r.top}, under the app bar (bottom edge ${appBar}) or above the screen`).toBeGreaterThanOrEqual(Math.max(-2, appBar - 2)); expect(r.top!, `${note}: the ${id} content starts at ${r.top}, below the bottom bar (${bar})`).toBeLessThan(bar - 24);
}

test('P5 390 x 844: the first screen: tab strip high, four lines of the open tab above the bottom bar, the chart and the verdict row in view, a steady verdict row, counts at the bottom', async ({ browser }) => {
  test.setTimeout(300_000);
  const { ctx, page } = await open(browser, 'a', 390, 844);
  try {
    const sample = async () => page.evaluate(() => Math.round((document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement).getBoundingClientRect().height));
    const hs = [await sample()]; for (const ms of [1500, 3000, 5000]) { await page.waitForTimeout(ms); hs.push(await sample()); }
    expect(Math.max(...hs) - Math.min(...hs), `the verdict row changed height while data arrived: ${JSON.stringify(hs)}`).toBeLessThanOrEqual(1);
    await page.evaluate(() => scrollTo(0, 0));
    const m = await page.evaluate(() => { const r = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? e.getBoundingClientRect() : null; }; const t = r('[data-testid="arena-tabs"]'); const c = r('[data-arena-part="chart"]'); const v = r('[data-arena-part="verdict-row"]'); const lh = parseFloat(getComputedStyle(document.body).lineHeight) || 18; return { tabsTop: t ? Math.round(t.top) : null, tabsBottom: t ? Math.round(t.bottom) : null, chartBottom: c ? Math.round(c.bottom) : null, rowBottom: v ? Math.round(v.bottom) : null, lh: Math.round(lh), vh: innerHeight }; });
    const bar = await barTop(page);
    console.log('[P5M] ' + JSON.stringify({ ...m, bar, wrap: await page.evaluate(() => Math.round((document.querySelector('.klc-wrap') as HTMLElement).getBoundingClientRect().height * 10) / 10), canvas: await page.evaluate(() => Math.round((document.querySelector('.klc-canvas') as HTMLElement).getBoundingClientRect().height * 10) / 10), strat: await page.evaluate(() => { const e = document.querySelector('[data-arena-part="strategy-picker"]') as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().bottom * 10) / 10 : null; }), tabTop: await page.evaluate(() => { const e = document.querySelector('[data-arena-tab="ai-read"]') as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null; }) }));
    expect(m.tabsTop!, `the tab strip starts at y ${m.tabsTop}: below 600`).toBeLessThanOrEqual(600);
    expect(bar - m.tabsBottom!, `only ${bar - m.tabsBottom!} px between the tab strip and the bottom bar: under four lines (${4 * m.lh} px)`).toBeGreaterThanOrEqual(4 * m.lh);
    expect(m.chartBottom!, 'the chart is not on the first screen').toBeLessThanOrEqual(m.vh); expect(m.rowBottom!, 'the verdict row is not on the first screen').toBeLessThanOrEqual(m.vh);
    const lines = await page.evaluate(() => { const panes = (Array.from(document.querySelectorAll('[data-ptp]')) as HTMLElement[]).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }); const text = panes.map((e) => e.innerText).join('\n'); return text.split('\n').filter((l) => l.trim().length > 2).length; });
    expect(lines, 'the open tab shows fewer than four lines of text').toBeGreaterThanOrEqual(4);
    const bottom = await page.evaluate(() => document.body.innerText);
    expect(bottom, 'the run counts (Quick n/N, Deep n/N) are missing').toMatch(/Quick\s*\d+\s*\/\s*\d+/i); expect(bottom, '"How this page works" is missing').toMatch(/how this page works/i);
  } finally { await ctx.close().catch(() => {}); }
});

