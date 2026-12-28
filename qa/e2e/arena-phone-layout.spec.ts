/* QA: THE NEW PHONE ARENA LAYOUT (owner-approved 2026-12-22; spec on #1263, comment 7951117001; build #3498). Roles, names, order and presence, so spacing can still move. Dispatch-only (a matrix_* input on local-db-e2e.yml): the default suite does not run it, and on a build that still has the OLD phone layout it FAILS on purpose ("the new phone layout is not on this build"): a skip would read as green.
 * Widths 360 / 390 / 430 x dark / light x Pro (A) and Free (B); 320 and the tablets 600 / 768 / 900 / 980 only for sideways scroll and cut text (the tablet layout is judged by a person).
 *   P1 header: coin picker (price and change), then the FOUR icon buttons (Quick Research, Deep Research, Ask LiquidityAI, Set Alert): a name each, 44 x 44 at least, no text, soft corners (radius above 4 px, not a circle: #3570, picture 12), the colour painted as a 32 x 32 square inside the 44 x 44 box, a visible focus ring from the keyboard, still four after a tab change; no bottom action bar; each appears ONCE
 *   P2 the verdict row: AI read, Signals, Ribbon, Times, Strategy (the short labels on a phone), words only; tapping a verdict opens ITS tab and its content comes into view; Free: the Signals cell says Pro and opens the With-Pro card
 *   P3 seven tabs in order Read, Strategy, Ribbon, Signals, Times, Market, History; tapping a tab brings its content into view; the open tab is remembered after a reload
 *   P4 ONE small line (VWAP, OI, Funding, Health); the toolbar is one row (1m 5m 15m 1h 4h 1d, More, Layers, Fullscreen) and only ONE timeframe looks selected; Layers opens its own list on the chart (since #3570); the drag bar is under the chart; the strategy row is the only picker and reaches Let the read choose, Custom and all 16 strategies by mouse and by keyboard
 *   P5 (390 x 844) the tab strip starts at y 688 or higher up (600 before #3566); at least TWO lines (48 px) of the open tab are above the bottom bar (PM decision 2026-12-25, picture 8 replaces the four-line rule); the chart and the verdict row are on the first screen; the verdict row keeps its height while data arrives; run counts and "How this page works" at the bottom
 *   P6 no sideways page scroll (also 320), no cut text and no layout shift (at most 0.1) over a load and a switch through all seven tabs
 *   P7 each verdict equals what its tab says
 *   P8 ru / ko / zh signed out at 360: no cut text, no sideways scroll */
import { test, expect, type Page } from '@playwright/test';
import { STRATEGIES } from '../../lib/strategies';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence, isPaidAiPath, assertNoUnstubbedPaidAi } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { expectOneRow } from './_oneRow';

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

for (const who of WHOS) for (const [w, h] of WIDTHS) for (const theme of THEMES) {
  test(`P1 ${who} ${w} ${theme}: the header and its four icon buttons, once each`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      await expect(page.locator('[data-arena-part="coin-picker"]').first(), 'the coin picker is missing').toBeVisible();
      for (const [label, re] of ICONS) {
        expect(await page.getByRole('button', { name: re }).count(), `${label} must appear once`).toBe(1);
        const btn = page.getByRole('button', { name: re }).first(); await expect(btn, `the ${label} icon button is missing or has no accessible name`).toBeVisible();
        const m = await btn.evaluate((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { w: Math.round(r.width), h: Math.round(r.height), text: Array.from(e.querySelectorAll('*')).filter((c) => { const b = c.getBoundingClientRect(); return b.width > 2 && b.height > 2 && Array.from(c.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim()); }).map((c) => (c.textContent ?? '').trim()).join(' '), radius: parseFloat(cs.borderTopLeftRadius), top: Math.round(r.top) }; });
        expect(m.w, `${label}: narrower than 44 px`).toBeGreaterThanOrEqual(44); expect(m.h, `${label}: shorter than 44 px`).toBeGreaterThanOrEqual(44);
        expect(m.text, `${label}: the button carries text (icon only)`).toBe('');
        expect(m.radius, `${label}: radius ${m.radius} px; above 4 px expected (#3570: the [data-design] rule that squared every corner is out-ranked)`).toBeGreaterThan(4); expect(m.radius, `${label}: a circle (radius ${m.radius} on ${m.w} px); soft rounded corners expected`).toBeLessThan(m.w / 2 - 1);
        const paint = await btn.evaluate((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const px = (v: string) => parseFloat(v) || 0; return { clip: cs.backgroundClip, inner: [Math.round(r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth)), Math.round(r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth))] }; });
        expect(paint.clip, `${label}: the colour is not clipped to the content box, so no square is painted inside the tap box`).toBe('content-box'); expect(paint.inner, `${label}: the painted square is ${paint.inner.join(' x ')}, not 32 x 32 inside the 44 x 44 box`).toEqual([32, 32]);
        expect(m.top, `${label}: not in the header at the top of the page`).toBeLessThan(160);
        await btn.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
        expect(await btn.evaluate((e) => { const cs = getComputedStyle(e); return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== ''); }), `${label}: no visible focus ring from the keyboard`).toBe(true);
      }
      expect(await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.position === 'fixed' && r.bottom >= innerHeight - 4 && r.width > innerWidth * 0.6 && /quick|deep|set alert/i.test((e as HTMLElement).innerText ?? ''); }).length), 'a bottom action bar with the run buttons is drawn').toBe(0);
      await tab(page, 'market').click(); await page.waitForTimeout(500);
      for (const [label, re] of ICONS) await expect(page.getByRole('button', { name: re }).first(), `${label} left the header when another tab opened`).toBeVisible();
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`P2-P4 ${who} ${w} ${theme}: verdict row, tabs, the small line, the toolbar, the picker`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      const row = page.locator('[data-arena-part="verdict-row"]').first();
      const cells = await row.locator('[data-verdict]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-verdict'), short: (e.querySelector('.arena-verdict-label-short')?.textContent ?? '').trim(), text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() })));
      expect(cells.map((c) => c.id), 'the five verdicts, in order').toEqual(['ai', 'confluence', 'ema', 'timeframes', 'strategy']);
      expect(cells.map((c) => c.short), 'the short labels on a phone').toEqual(['AI read', 'Signals', 'Ribbon', 'Times', 'Strategy']);
      expect(cells.find((c) => c.id === 'confluence')!.text, 'the Signals verdict is words only (the number lives in its tab)').not.toMatch(/-?\d/);
      // seven tabs
      const names = await page.locator('[data-testid="arena-tabs"] [role="tab"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-arena-tab'), t: (e.textContent ?? '').trim() })));
      expect(names, 'the seven tabs, in order').toEqual(TABS.map(([id, t]) => ({ id, t })));
      // a tap on a tab: its content comes into view; a tap on a verdict opens its tab
      for (const [id] of TABS) { await tab(page, id).click(); await page.waitForTimeout(700); expect(await selected(page, id), `tab ${id} did not become selected`).toBe(true); await contentInView(page, id, `tap on tab ${id}`); }
      for (const [v, id] of Object.entries(VERDICT_TAB)) { await tab(page, 'market').click(); await page.waitForTimeout(400); await row.locator(`[data-verdict="${v}"]`).click(); await page.waitForTimeout(900); expect(await selected(page, id), `tapping the ${v} verdict did not open ${id}`).toBe(true); await contentInView(page, id, `tap on verdict ${v}`); }
      if (who === 'b') { await tab(page, 'market').click(); await row.locator('[data-verdict="confluence"]').click(); await page.waitForTimeout(900); await expect(page.getByTestId('pro-inline-card'), 'Free: the Signals cell does not open the With-Pro card').toBeVisible(); expect(await row.locator('[data-verdict="confluence"]').innerText(), 'Free: the Signals cell says Pro').toMatch(/pro/i); }
      // the small line
      const strip = page.getByTestId('market-strip'); await expect(strip, 'the VWAP / OI / Funding / Health line is missing').toBeVisible();
      const st = await strip.evaluate((e) => ({ h: Math.round(e.getBoundingClientRect().height), text: (e as HTMLElement).innerText.replace(/\s+/g, ' ') }));
      for (const word of [/VWAP/i, /OI/, /Funding/i]) expect(st.text, `the small line lacks ${word}`).toMatch(word);
      await expect(page.locator('[data-arena-part="coin-grade-line"]').first(), 'Health is missing from the small line').toBeVisible(); expect(st.h, `the small line is ${st.h} px tall: more than one line`).toBeLessThanOrEqual(36);
      // the toolbar: one row, one selected timeframe, More, Layers, Fullscreen; Layers opens the Strategy tab
      const bar = page.locator('[data-arena-part="chart-controls"]').first();
      await expectOneRow(bar, 'the chart toolbar wraps to more than one row');
      const looksOn = await bar.locator('.klc-tool-btn.on:visible').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()).filter((t) => /^(1m|5m|15m|30m|1h|2h|4h|1d|1w|1M|More)/.test(t)));
      expect(looksOn.length, `${looksOn.length} timeframe buttons look selected: ${JSON.stringify(looksOn)}`).toBe(1);
      await expect(bar.locator('.klc-more-btn'), 'More is missing').toBeVisible(); await expect(bar.locator('.klc-layers-btn'), 'Layers is missing').toBeVisible(); await expect(bar.locator('.klc-fullscreen-btn').first(), 'Fullscreen is missing').toBeVisible();   /* #3570: up to 640 px the button is an icon and its words (.klc-fs-text) are hidden */
      /* RE-ANCHORED 26 Dec (PM, from the code): since #3570 (pictures 11 and 12) the phone Layers button opens its OWN list on the chart (a dialog, "Show on the chart", KLineProChart phoneMenu 'layers') and no longer opens the Strategy tab. */
      await tab(page, 'market').click(); const layersBtn = bar.locator('.klc-layers-btn'); await layersBtn.click(); await page.waitForTimeout(900);
      const menu = page.locator('.klc-pmenu-layers[role="dialog"]'); await expect(menu, 'Layers did not open its list on the chart').toBeVisible();
      expect(await layersBtn.getAttribute('aria-expanded'), 'the Layers button does not say it is open').toBe('true');
      expect((await menu.locator('.klc-pmenu-title').innerText()).trim(), 'the Layers list has no title').not.toBe('');
      expect(await menu.locator('.klc-pmenu-row').count(), 'the Layers list has fewer than four entries (EMA, RSI, S/R, Structure at least)').toBeGreaterThanOrEqual(4);
      await page.keyboard.press('Escape'); await page.waitForTimeout(500); await expect(menu, 'Escape did not close the Layers list').toBeHidden();
      expect(await layersBtn.getAttribute('aria-expanded'), 'the Layers button still says it is open after the list closed').toBe('false');
      expect(await page.locator('.klc-resize-handle').first().isVisible(), 'the drag bar is not drawn under the chart').toBe(true);
      const tops = await page.evaluate(() => { const top = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }; return { chart: top('[data-arena-part="chart"]'), strat: top('[data-arena-part="strategy-picker"]') }; });
      expect(tops.strat!, 'the strategy row is under the chart').toBeGreaterThan(tops.chart!);
      // one picker, all 18 items by mouse and keyboard
      const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
      expect(ids.slice(0, 2), 'Let the read choose and Custom first').toEqual(['auto', 'custom']); expect(ids.length - 2, `all ${STRATEGIES.length} strategies (the registry's own count)`).toBe(STRATEGIES.length);
      expect(await page.locator('[data-testid="strategy-set-select"]:visible').count(), 'a second strategy picker (the dropdown) is drawn').toBe(0);
      expect(await page.locator('[data-arena-part="strategy-picker"]:visible').count(), 'the strategy picker appears more than once').toBe(1);
      const last = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${ids[ids.length - 1]}"]`).first();
      await last.focus(); await page.waitForTimeout(1800); const vis = await last.evaluate((e) => { const r = e.getBoundingClientRect(); const host = (e.closest('[data-testid="arena-strategy-row"]') ?? e.parentElement) as HTMLElement; const hr = host.getBoundingClientRect(); return Math.max(0, Math.min(r.right, hr.right) - Math.max(r.left, hr.left)) / r.width; });
      expect(vis, 'focusing the last strategy did not bring it into view').toBeGreaterThanOrEqual(0.9);
      await last.click({ timeout: 10_000 }); await page.waitForTimeout(1500); expect(await last.getAttribute('aria-pressed'), 'the last strategy cannot be picked').toBe('true');
      // the open tab is remembered
      await tab(page, 'market').click(); await page.waitForTimeout(500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
      expect(await selected(page, 'market'), 'the open tab is not remembered after a reload').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`P6-P7 ${who} ${w} ${theme}: no sideways scroll, no cut text, no layout shift; each verdict equals its tab`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      for (const [id] of TABS) { await tab(page, id).click(); await page.waitForTimeout(700); const r = await cut(page); expect(r.sideways, `tab ${id}: page ${r.sideways}px wider than ${w}`).toBeLessThanOrEqual(0); expect(r.cut, `tab ${id}: text is cut`).toEqual([]); }
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls); expect(cls, `layout shift ${cls.toFixed(3)} over the load and the seven tabs`).toBeLessThanOrEqual(0.1);
      // P7: each verdict's words appear in its tab
      const row = page.locator('[data-arena-part="verdict-row"]').first(); const bad: string[] = [];
      for (const [v, id] of Object.entries(VERDICT_TAB)) {
        if (v === 'ai' || v === 'strategy') continue;
        const word = (await row.locator(`[data-verdict="${v}"] .arena-verdict-text, [data-verdict="${v}"]`).first().innerText()).replace(/\s+/g, ' ').replace(/^[^A-Za-z]+/, '').replace(/^(AI read|Signals|Ribbon|Times|Strategy)\s*/i, '').trim();
        if (/^(Loading|Unavailable|Pro)$/i.test(word) || !word) continue;
        await tab(page, id).click(); await page.waitForTimeout(700);
        const text = await page.evaluate((tabId) => Array.from(document.querySelectorAll(`[data-ptp="${tabId}"]`)).map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' ').toLowerCase(), id);
        if (!text.includes(word.toLowerCase())) bad.push(`${v} says "${word}" but its ${id} tab does not`);
      }
      expect(bad, 'a verdict in the row disagrees with its tab').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const who of WHOS) for (const w of [390, 768]) if ((!process.env.AUDIT_W || Number(process.env.AUDIT_W) === w) && (!process.env.AUDIT_THEME || process.env.AUDIT_THEME === 'dark')) test(`P11 ${who} ${w}: the 16 strategies plus Let the read choose and Custom are all visible after scrolling the row, each takes a real tap, exactly one looks selected`, async ({ browser }) => {
  /* PM, 2026-12-22 (#3501): up to 980 px Let the read choose and Custom were display: none and a phone user could not choose either, while every spec stayed green because pickStrategy clicked inside the page. This test only uses what a person has: it needs the button VISIBLE, scrolls the row, taps with a real mouse click and reads which buttons look selected. The settings write is stubbed (nothing reaches the fixture). */
  test.setTimeout(420_000);
  const { ctx, page } = await open(browser, who, w, w < 500 ? 844 : 1024, 'dark');
  try {
    await page.route(/\/api\/settings(\?|$)/, async (r) => { if (r.request().method() === 'GET') return r.fallback(); const body = (r.request().postDataJSON() ?? {}) as Record<string, unknown>; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys(body).filter((k) => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
    const btns = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]');
    const pressedNow = () => btns.evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.getAttribute('data-arena-strategy')));
    const ids = await btns.evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy') ?? ''));
    expect(ids.length, `the row holds ${ids.length} buttons: Let the read choose, Custom and ${STRATEGIES.length} strategies expected`).toBe(STRATEGIES.length + 2); expect(ids.slice(0, 2), 'Let the read choose and Custom come first').toEqual(['auto', 'custom']);
    const first = await pressedNow(); expect(first.length, `on arrival ${JSON.stringify(first)} look selected: exactly one expected`).toBe(1);
    const problems: string[] = []; const gated: string[] = [];
    for (const id of ids) {
      const b = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first();
      if (!(await b.isVisible())) { problems.push(`${id}: not visible (display: none or an empty box)`); continue; }
      await b.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {}); await page.waitForTimeout(450);
      const m = await b.evaluate((e) => { const r = e.getBoundingClientRect(); const host = (e.closest('[data-testid="arena-strategy-row"]') ?? e.parentElement) as HTMLElement; const hr = host.getBoundingClientRect(); return { inside: Math.max(0, Math.min(r.right, hr.right) - Math.max(r.left, hr.left)) / Math.max(1, r.width), w: Math.round(r.width), h: Math.round(r.height) }; });
      if (m.inside < 0.9) problems.push(`${id}: only ${Math.round(m.inside * 100)}% of it is inside the row after scrolling to it`);
      if (await b.isDisabled()) { if (!(await b.getAttribute('title'))) problems.push(`${id}: disabled with no reason in its title`); gated.push(`${id} (disabled)`); continue; }
      try { await b.click({ timeout: 8_000 }); } catch (e) { problems.push(`${id}: a real tap does not land (${String(e).split('\n')[0].slice(0, 120)})`); continue; }
      await page.waitForTimeout(500);
      const pressed = await pressedNow(); if (pressed.length !== 1 || pressed[0] !== id) problems.push(`${id}: after the tap ${JSON.stringify(pressed)} look selected (exactly [${id}] expected)`);
      await page.keyboard.press('Escape').catch(() => {});
    }
    console.log(`[P11] ${who} ${w} buttons ${ids.length} disabled ${JSON.stringify(gated)} problems ${JSON.stringify(problems)}`);
    expect(problems, `strategy row problems at ${w} px (${who})`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

/* P12 (Dev, #3502): the chart toolbar between 421 and 640 px. At 430 the EMA ribbon / RSI / S/R / Structure buttons came back into the one-row phone toolbar and pushed the timeframes out of sight while the older P4 check (one row, one selected) stayed green. This check needs what a person needs: 1m 5m 15m 1h 4h 1d, More, Layers and Fullscreen VISIBLE inside the screen, a real tap on a timeframe changes the selected one, and none of the four tool buttons is drawn. */
for (const who of WHOS) for (const w of [390, 430, 500]) if ((!process.env.AUDIT_W || Number(process.env.AUDIT_W) === w) && (!process.env.AUDIT_THEME || process.env.AUDIT_THEME === 'dark')) test(`P12 ${who} ${w}: the toolbar shows the six timeframes, More, Layers and Fullscreen on screen, takes a real tap, and no tool button is drawn`, async ({ browser }) => {
  test.setTimeout(300_000);
  const { ctx, page } = await open(browser, who, w, 900, 'dark');
  try {
    const bar = page.locator('[data-arena-part="chart-controls"]').first(); await expect(bar).toBeVisible();
    const seen = await bar.locator('.klc-tool-btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { t: (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24), vis: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden', left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; }));
    const shown = seen.filter((x) => x.vis); console.log(`[P12] ${who} ${w} ${JSON.stringify(shown)}`);
    const names = shown.map((x) => x.t);
    for (const want of ['1m', '5m', '15m', '1h', '4h', '1d']) { const x = shown.find((s) => s.t === want); expect(x, `${want} is not drawn in the toolbar at ${w} px (drawn: ${JSON.stringify(names)})`).toBeTruthy(); expect(x!.left, `${want} starts off the left edge`).toBeGreaterThanOrEqual(0); expect(x!.right, `${want} ends past the right edge (${x!.right} > ${w})`).toBeLessThanOrEqual(w); }
    for (const re of [/^More/, /Layers/, /Fullscreen/]) expect(shown.some((s) => re.test(s.t) && s.right <= w && s.left >= 0), `${re} is not on screen at ${w} px (drawn: ${JSON.stringify(names)})`).toBe(true);
    for (const re of [/^EMA ribbon/i, /^RSI/i, /^S\/R/i, /^Structure/i]) expect(shown.some((s) => re.test(s.t)), `${re} is drawn in the phone toolbar at ${w} px (drawn: ${JSON.stringify(names)})`).toBe(false);
    await expectOneRow(bar, 'the toolbar is more than one row');
    const tf = bar.locator('.klc-tf-btn', { hasText: /^1h$/ }).first(); await tf.click({ timeout: 8_000 }); await page.waitForTimeout(1500);
    expect(await bar.locator('.klc-tool-btn.on:visible').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()).filter((t) => /^(1m|5m|15m|1h|2h|4h|1d|1w|1M)$/.test(t))), 'after a real tap on 1h only 1h looks selected').toEqual(['1h']);
  } finally { await ctx.close().catch(() => {}); }
});

/* P13 (PM, 2026-12-22): EVERY tab and EVERY verdict, for Pro, Free and a signed-out visitor, at 360, 390, 430 and 768: after the tap the open tab's content starts BELOW the app bar and above the bottom bar (the Free 430 Ribbon tap left it 38 px above the screen). */
const P13_WHO = process.env.AUDIT_WHO ? [process.env.AUDIT_WHO] : ['a', 'b', 'out'];
const P13_W = [360, 390, 430, 768].filter((w) => !process.env.AUDIT_W || Number(process.env.AUDIT_W) === w);
for (const who of P13_WHO) for (const w of P13_W) if (!process.env.AUDIT_THEME || process.env.AUDIT_THEME === 'dark') test(`P13 ${who} ${w}: every tab and every verdict opens with its content below the app bar and above the bottom bar`, async ({ browser }) => {
  test.setTimeout(420_000);
  const h = w < 500 ? 844 : 1024; let ctx: import('@playwright/test').BrowserContext; let page: Page;
  if (who === 'out') {
    ctx = await browser.newContext({ viewport: { width: w, height: h } }); await initScript(ctx, 'en'); page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'no phone layout for a signed-out visitor').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(8000);
  } else { const o = await open(browser, who as 'a' | 'b', w, h, 'dark'); ctx = o.ctx; page = o.page; }
  try {
    const row = page.locator('[data-arena-part="verdict-row"]').first(); const bad: string[] = [];
    const check = async (id: string, note: string) => { try { await contentInView(page, id, note); } catch (e) { bad.push(String((e as Error).message).split('\n')[0].slice(0, 200)); } };
    for (const [id] of TABS) { await tab(page, id).click(); await page.waitForTimeout(900); await check(id, `tab ${id}`); }
    for (const [v, id] of Object.entries(VERDICT_TAB)) { await tab(page, 'market').click(); await page.waitForTimeout(500); await row.locator(`[data-verdict="${v}"]`).click(); await page.waitForTimeout(1000); await check(id, `verdict ${v}`); }
    console.log(`[P13] ${who} ${w} problems ${JSON.stringify(bad)}`);
    expect(bad, `content hidden after a tap at ${w} px (${who})`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

if (TAIL) {
test('P1b each icon button DOES its job (Pro, 390): Quick and Deep send their read request, Ask opens the chat box, Set Alert opens the alert form', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, 'a', 390, 844);
  try {
    const reads: string[] = []; await page.route((u) => isPaidAiPath(u.pathname + u.search), async (route) => { reads.push(route.request().postData() ?? ''); await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'qa-stub' }) }); });
    await page.getByRole('button', { name: /quick research/i }).first().click(); await expect.poll(() => reads.length, { timeout: 30_000, message: 'Quick Research sent no read request' }).toBeGreaterThan(0);
    const afterQuick = reads.length; await page.waitForTimeout(1500); await page.getByRole('button', { name: /deep research/i }).first().click(); await expect.poll(() => reads.length, { timeout: 30_000, message: 'Deep Research sent no read request' }).toBeGreaterThan(afterQuick);
    expect(await tab(page, 'ai-read').getAttribute('aria-selected'), 'the read result belongs in the Read tab: it was not opened').toBe('true');
    await tab(page, 'market').click(); await page.getByRole('button', { name: /set alert/i }).first().click(); await expect(page.locator('[data-arena-part="price-alert-form"]').first(), 'Set Alert did not open the alert form (in the Read tab, whichever tab was open)').toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /ask liquidityai/i }).first().click(); await expect(page.locator('textarea.gchat-input').first(), 'Ask LiquidityAI did not open the chat box').toBeVisible({ timeout: 15_000 });
    await assertNoUnstubbedPaidAi(page, 'arena phone layout P1b');
  } finally { await ctx.close().catch(() => {}); }
});

test('P9 the chosen strategy is live in the picker, the chart, a Quick read request and the saved settings (which the alerts follow) (ported from the old Phone A P5)', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, 'a', 390, 844, 'dark');
  try {
    const reads: string[] = []; const writes: string[] = [];
    await page.route((u) => isPaidAiPath(u.pathname + u.search), async (route) => { reads.push(route.request().postData() ?? ''); await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'qa-stub' }) }); });
    page.on('request', (rq) => { if (rq.method() !== 'GET') writes.push(`${rq.method()} ${rq.url()} ${rq.postData() ?? ''}`); });
    const row = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]:not([data-arena-strategy="auto"]):not([data-arena-strategy="custom"])');
    const keys = await row.evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy') as string)); const cur = await row.evaluateAll((els) => els.find((e) => e.getAttribute('aria-pressed') === 'true')?.getAttribute('data-arena-strategy') ?? null);
    const pick = keys.find((k) => k !== cur)!; await pickStrategy(page, pick); await page.waitForTimeout(800);
    await expect(page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${pick}"]`), 'the picker does not show it chosen').toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-arena-part="chart"]').first(), 'the chart does not know the chosen strategy').toHaveAttribute('data-strategy', pick);
    await page.getByRole('button', { name: /quick research/i }).first().click(); await expect.poll(() => reads.length, { timeout: 30_000, message: 'Quick read sent no request' }).toBeGreaterThan(0);
    expect(reads.join('\n'), 'the Quick read request does not carry the chosen strategy').toContain(pick);
    await page.waitForTimeout(2500); expect(writes.filter((a) => a.includes(pick)).length, 'the chosen strategy was never SAVED (a write that carries it)').toBeGreaterThan(0);
    await assertNoUnstubbedPaidAi(page, 'arena phone layout P9');
  } finally { await ctx.close().catch(() => {}); }
});

test('P10 ONE read: the page shows one read, and the verdict row, the Read tab and the newest History entry agree about it (Pro, 390)', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, 'a', 390, 844);
  try {
    let ref = 70000; try { const snap = await (await page.request.get('/api/market/snapshot')).json() as { ticker?: { btc?: { price?: number } } }; ref = snap.ticker?.btc?.price ?? ref; } catch { /* keep */ }
    const body = { usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [{ price: Math.round(ref * 0.985), type: 'support', label: 'S1' }, { price: Math.round(ref * 1.015), type: 'resistance', label: 'R1' }], fixedLevels: { below: Math.round(ref * 0.99), above: Math.round(ref * 1.01) }, chartAnalysis: 'fixture analysis', patterns: [], reasoning: 'fixture reasoning', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: null, raidTrigger: null, analyzedAt: Date.now(), tf: '15m', session: 'fixture', priceAtAnalysis: ref } };
    await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: body.usage }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })));
    const row = page.locator('[data-arena-part="verdict-row"]').first(); const aiBefore = (await row.locator('[data-verdict="ai"]').innerText()).replace(/\s+/g, ' ');
    expect(aiBefore, 'before a read the AI verdict says it has not run').toMatch(/not run|no read|sign in/i);
    await page.getByRole('button', { name: /quick research/i }).first().click(); await page.waitForTimeout(6000);
    const ai = (await row.locator('[data-verdict="ai"]').innerText()).replace(/\s+/g, ' ');
    expect(ai, 'the AI verdict did not change after a read').not.toMatch(/not run/i); expect(ai, 'the AI verdict does not carry the read (62%)').toMatch(/62/);
    await tab(page, 'ai-read').click(); await page.waitForTimeout(800);
    expect(await page.locator('[data-arena-part="read-result"]:visible').count(), 'the Read tab shows more or fewer than ONE read').toBe(1);
    const readText = (await page.locator('[data-arena-part="read-result"]:visible').first().innerText()).replace(/\s+/g, ' ');
    expect(readText, 'the Read tab does not carry the read (62%)').toMatch(/62/); expect(readText, 'the Read tab does not say bullish').toMatch(/bull/i); expect(ai, 'the verdict row does not say bullish').toMatch(/bull/i);
    await tab(page, 'history').click(); await page.waitForTimeout(1500);
    const hist = (await page.evaluate(() => { const items = Array.from(document.querySelectorAll('[data-arena-part="session-history"] [data-testid^="history-item"], [data-arena-part="session-history"] .arena-hist-cols')) as HTMLElement[]; return items.length ? items[0].innerText : (document.querySelector('[data-arena-part="session-history"]') as HTMLElement | null)?.innerText ?? ''; })).replace(/\s+/g, ' ');
    expect(hist, 'the newest History entry is empty').toMatch(/\S/); expect(hist, 'the newest History entry does not carry the read (62%)').toMatch(/62/); expect(hist, 'the newest History entry does not say bullish').toMatch(/bull/i);
  } finally { await ctx.close().catch(() => {}); }
});

test('P5 390 x 844: the first screen: tab strip high, two lines of the open tab above the bottom bar, the chart and the verdict row in view, a steady verdict row, counts at the bottom', async ({ browser }) => {
  test.setTimeout(300_000);
  const { ctx, page } = await open(browser, 'a', 390, 844);
  try {
    const sample = async () => page.evaluate(() => Math.round((document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement).getBoundingClientRect().height));
    const hs = [await sample()]; for (const ms of [1500, 3000, 5000]) { await page.waitForTimeout(ms); hs.push(await sample()); }
    expect(Math.max(...hs) - Math.min(...hs), `the verdict row changed height while data arrived: ${JSON.stringify(hs)}`).toBeLessThanOrEqual(1);
    await page.evaluate(() => scrollTo(0, 0));
    const m = await page.evaluate(() => { const r = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? e.getBoundingClientRect() : null; }; const t = r('[data-testid="arena-tabs"]'); const c = r('[data-arena-part="chart"]'); const v = r('[data-arena-part="verdict-row"]'); const lh = parseFloat(getComputedStyle(document.body).lineHeight) || 18; return { tabsTop: t ? Math.round(t.top) : null, tabsBottom: t ? Math.round(t.bottom) : null, chartBottom: c ? Math.round(c.bottom) : null, rowBottom: v ? Math.round(v.bottom) : null, lh: Math.round(lh), vh: innerHeight }; });
    const bar = await barTop(page);
    /* RE-ANCHORED 2026-12-25 for #3566 (the chart starts taller; owner picture 8): up to 640 px wide the canvas is max(old rule, 45svh), at 844 it goes from 292 to 379.8, so the tab strip moves down 87.8 px: 600 + 87.8 = 687.8, measured 687 / 687.3 signed in as the Pro fixture A on dev df8b391ae (runs 51718983836 and 51719876788). PM DECISION 2026-12-25, PICTURE 8 REPLACES THE FOUR-LINE RULE: the owner approved picture 8 (the taller chart, with the 390 x 844 photo in it), so the 2026-12-22 rule of four lines of the open tab above the bottom bar is lowered to AT LEAST TWO LINES (48 px) at 390 x 844, with the tab strip and the strategy row fully on the first screen. Measured on dev df8b391ae: strip 687 to 731, bottom bar 784: 53 px = 2.2 lines of 24 px. The visitor can drag the chart smaller and that is remembered. */
    expect(m.tabsTop!, `the tab strip starts at y ${m.tabsTop}: below 688`).toBeLessThanOrEqual(688);
    expect(bar - m.tabsBottom!, `only ${bar - m.tabsBottom!} px between the tab strip and the bottom bar: under two lines (${2 * m.lh} px; PM decision 2026-12-25, picture 8 replaces the four-line rule)`).toBeGreaterThanOrEqual(2 * m.lh);
    expect(m.chartBottom!, 'the chart is not on the first screen').toBeLessThanOrEqual(m.vh); expect(m.rowBottom!, 'the verdict row is not on the first screen').toBeLessThanOrEqual(m.vh);
    const lines = await page.evaluate(() => { const panes = (Array.from(document.querySelectorAll('[data-ptp]')) as HTMLElement[]).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }); const text = panes.map((e) => e.innerText).join('\n'); return text.split('\n').filter((l) => l.trim().length > 2).length; });
    expect(lines, 'the open tab shows fewer than two lines of text (PM decision 2026-12-25: two lines, was four)').toBeGreaterThanOrEqual(2);
    const bottom = await page.evaluate(() => document.body.innerText);
    expect(bottom, 'the run counts (Quick n/N, Deep n/N) are missing').toMatch(/Quick\s*\d+\s*\/\s*\d+/i); expect(bottom, '"How this page works" is missing').toMatch(/how this page works/i);
  } finally { await ctx.close().catch(() => {}); }
});

for (const w of [320, 600, 768, 900, 980]) test(`P6t ${w}: no sideways scroll and no cut text`, async ({ browser }) => {
  test.setTimeout(180_000);
  const { ctx, page } = await open(browser, 'a', w, w < 500 ? 700 : 1000);
  try { const r = await cut(page); expect(r.sideways, `page ${r.sideways}px wider than ${w}`).toBeLessThanOrEqual(0); expect(r.cut, 'text is cut').toEqual([]); } finally { await ctx.close().catch(() => {}); }
});

for (const lang of ['ru', 'ko', 'zh']) test(`P8 ${lang} 360: signed out, no cut text and no sideways scroll`, async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); await initScript(ctx, lang); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try { await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the new phone layout is not on this build').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(8000); const r = await cut(page); expect(r.sideways, `${lang}: page ${r.sideways}px wider`).toBeLessThanOrEqual(0); expect(r.cut, `${lang}: text is cut`).toEqual([]); } finally { await ctx.close().catch(() => {}); }
});
}
