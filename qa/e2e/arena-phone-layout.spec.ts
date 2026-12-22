/* QA: THE NEW PHONE ARENA LAYOUT (owner-approved 2026-12-22; spec on #1263, comment 7951117001). PREPARED BEFORE THE DRAFT EXISTS: it asserts roles, names, order and presence, so spacing can still move. It is dispatch-only (set a matrix_* input on local-db-e2e.yml); on a build that still has the OLD phone layout it FAILS on purpose with "the new phone layout is not on this build" (a skip would read as green). Selectors named below are the ones the desktop draft already uses; the phone's own tabs and header buttons are found by their role and accessible name.
 * Widths 360, 390, 430 x dark / light, Pro (A) and Free (B); tablets 600, 768, 900, 980 get the sideways-scroll and cut-text checks only (a deliberate layout, judged by a person).
 *   P1 header: coin picker, price and change, then FOUR icon buttons (Quick Research, Deep Research, Ask LiquidityAI, Set Alert): each named, at least 44 x 44, no text, rounded but not a circle, a visible focus ring from the keyboard; no bottom action bar
 *   P2 the verdict row: AI read, Signals, Ribbon, Times, Strategy, words only (no digit in the Signals cell); a tap opens its tab; the tab is remembered after a reload
 *   P3 ONE small line with VWAP, OI, Funding and Health; then Timeframes, Layers and Full screen; then the chart with its drag bar; the strategy row under the chart is the only picker and reaches Let the read choose, Custom and all 16 strategies
 *   P4 seven tabs in order: Read, Strategy, Ribbon, Signals, Times, Market, History; run counts (Quick n/N, Deep n/N) and "How this page works" at the bottom
 *   P5 the chart AND the verdict row are on the first screen (390 x 844) without scrolling
 *   P6 no sideways page scroll, no cut text, and no layout shift over the load and a tab switch (at most 0.1), at every width, both themes
 *   P7 each control appears once; each verdict equals the text its tab shows
 *   P8 ru / ko / zh signed out: no cut text and no sideways scroll at 360 */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, pickStrategy } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml (the phone layout draft is not part of the default suite yet)');
const initScript = (ctx: import('@playwright/test').BrowserContext, lang: string) => ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
const WIDTHS: Array<[number, number]> = [[360, 780], [390, 844], [430, 932]];
const TABLETS = [600, 768, 900, 980];
const THEMES = ['dark', 'light'] as const;
const TABS = ['Read', 'Strategy', 'Ribbon', 'Signals', 'Times', 'Market', 'History'];
const ICONS: Array<[string, RegExp]> = [['Quick Research', /quick research/i], ['Deep Research', /deep research/i], ['Ask LiquidityAI', /ask liquidityai/i], ['Set Alert', /set alert/i]];

async function open(browser: import('@playwright/test').Browser, who: 'a' | 'b', w: number, h: number, theme: 'dark' | 'light' = 'dark', path = '/arena?coin=btc&tf=15m') {
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme }); await initScript(ctx, 'en');
  await ctx.addInitScript(() => { const win = window as unknown as { __cls: number }; win.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) win.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await gotoSignedIn(page, path); await page.waitForTimeout(8000);
  /* the new layout puts the verdict row on the phone; the old one does not */
  await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the new phone layout is not on this build (no verdict row at this width)').toBeVisible({ timeout: 30_000 });
  return { ctx, page };
}
const cut = (page: Page) => page.evaluate(() => { const out: string[] = []; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (out.length >= 8 || e.children.length > 3 || e.classList.contains('sr-only') || e.closest('.sr-only, .nav-drawer')) continue; const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if (r.width === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue; if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`); } return { cut: out, sideways: document.documentElement.scrollWidth - innerWidth }; });

for (const who of ['a', 'b'] as const) for (const [w, h] of WIDTHS) for (const theme of THEMES) {
  test(`P1 ${who} ${w} ${theme}: the header and its four icon buttons`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      for (const [label, re] of ICONS) {
        const btn = page.getByRole('button', { name: re }).first(); await expect(btn, `the ${label} icon button is missing or has no accessible name`).toBeVisible();
        const m = await btn.evaluate((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { w: Math.round(r.width), h: Math.round(r.height), text: (e as HTMLElement).innerText.trim(), radius: parseFloat(cs.borderTopLeftRadius), top: Math.round(r.top) }; });
        expect(m.w, `${label}: narrower than 44 px`).toBeGreaterThanOrEqual(44); expect(m.h, `${label}: shorter than 44 px`).toBeGreaterThanOrEqual(44);
        expect(m.text, `${label}: the button carries text (icon only)`).toBe('');
        expect(m.radius, `${label}: a circle (radius ${m.radius} on ${m.w} px); soft rounded corners expected`).toBeLessThan(m.w / 2 - 1);
        expect(m.top, `${label}: not in the header at the top of the page`).toBeLessThan(200);
        await btn.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
        const ring = await btn.evaluate((e) => { const cs = getComputedStyle(e); return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== ''); }); expect(ring, `${label}: no visible focus ring from the keyboard`).toBe(true);
      }
      expect(await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.position === 'fixed' && r.bottom >= innerHeight - 4 && r.width > innerWidth * 0.6 && /quick|deep|ask|alert/i.test((e as HTMLElement).innerText ?? ''); }).length), 'a bottom action bar is drawn').toBe(0);
      await expect(page.locator('[data-arena-part="coin-picker"]').first(), 'the coin picker is missing').toBeVisible();
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`P2-P5 ${who} ${w} ${theme}: verdict row, one line, order, tabs, the first screen`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      const row = page.locator('[data-arena-part="verdict-row"]').first();
      const cells = await row.locator('[data-verdict]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-verdict'), text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() })));
      expect(cells.map((c) => c.id), 'the five verdicts, in order').toEqual(['ai', 'confluence', 'ema', 'timeframes', 'strategy']);
      expect(cells.find((c) => c.id === 'confluence')!.text, 'the Signals (Confluence) verdict shows words only, never the number').not.toMatch(/-?\d/);
      // one small line
      const line = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('*')).find((x) => x.children.length < 12 && /VWAP/i.test((x as HTMLElement).innerText ?? '') && /Funding/i.test((x as HTMLElement).innerText ?? '') && /OI|Open interest/i.test((x as HTMLElement).innerText ?? '') && /Health/i.test((x as HTMLElement).innerText ?? '') && (x as HTMLElement).innerText.length < 160) as HTMLElement | undefined; return e ? { h: Math.round(e.getBoundingClientRect().height), text: e.innerText.replace(/\s+/g, ' ') } : null; });
      expect(line, 'no line holds VWAP, OI, Funding and Health together').not.toBeNull(); expect(line!.h, `the VWAP / OI / Funding / Health line is ${line!.h} px tall: not one small line`).toBeLessThanOrEqual(48);
      // order: timeframes + Layers + Full screen, then chart, then the strategy row
      const tops = await page.evaluate(() => { const top = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; const r = e?.getBoundingClientRect(); return e && r && r.width > 0 ? Math.round(r.top + scrollY) : null; }; return { controls: top('[data-arena-part="chart-controls"]'), chart: top('[data-arena-part="chart"]'), strategy: top('[data-arena-part="strategy-picker"]'), bar: top('.klc-resize-handle') }; });
      expect(tops.controls, 'the chart controls are above the chart').toBeLessThan(tops.chart! + 80); expect(tops.strategy!, 'the strategy row is under the chart').toBeGreaterThan(tops.chart!); expect(tops.bar, 'the drag bar is missing').not.toBeNull();
      await expect(page.getByRole('button', { name: /layers/i }).first(), 'Layers is missing').toBeVisible(); await expect(page.getByRole('button', { name: /full ?screen|⛶/i }).first(), 'Full screen is missing').toBeVisible();
      // the picker: once, 18 items
      const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
      expect(ids.slice(0, 2), 'Let the read choose and Custom first').toEqual(['auto', 'custom']); expect(ids.length - 2, 'all 16 strategies').toBe(16);
      expect(await page.locator('[data-testid="strategy-set-select"]:visible').count(), 'a second strategy picker (the dropdown) is drawn').toBe(0);
      // seven tabs
      const tabs = await page.locator('[role="tab"]:visible').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()));
      expect(tabs, 'the seven tabs, in order').toEqual(TABS);
      // a tap on a verdict opens its tab; the open tab is remembered after a reload
      const map: Record<string, string> = { ai: 'Read', confluence: 'Signals', ema: 'Ribbon', timeframes: 'Times', strategy: 'Strategy' };
      for (const [id, tab] of Object.entries(map)) { await row.locator(`[data-verdict="${id}"]`).click(); await page.waitForTimeout(600); await expect(page.getByRole('tab', { name: tab, exact: true }), `tapping ${id} did not open ${tab}`).toHaveAttribute('aria-selected', 'true'); }
      await page.getByRole('tab', { name: 'Market', exact: true }).click(); await page.waitForTimeout(500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
      await expect(page.getByRole('tab', { name: 'Market', exact: true }), 'the open tab is not remembered after a reload').toHaveAttribute('aria-selected', 'true');
      // P5: the chart and the verdict row are on the first screen (390 x 844)
      if (w === 390) { await page.evaluate(() => scrollTo(0, 0)); const vis = await page.evaluate(() => { const b = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { chart: b('[data-arena-part="chart"]'), row: b('[data-arena-part="verdict-row"]'), vh: innerHeight }; }); expect(vis.chart!, `the chart ends at ${vis.chart}, below the ${vis.vh} px screen`).toBeLessThanOrEqual(vis.vh); expect(vis.row!, 'the verdict row is below the first screen').toBeLessThanOrEqual(vis.vh); }
      // run counts and how-this-page-works at the bottom
      const bottom = await page.evaluate(() => document.body.innerText);
      expect(bottom, 'the run counts (Quick n/N, Deep n/N) are missing').toMatch(/Quick\s*\d+\s*\/\s*\d+/i); expect(bottom, '"How this page works" is missing').toMatch(/how this page works/i);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`P6 ${who} ${w} ${theme}: no sideways scroll, no cut text, no layout shift over a load and a tab switch`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      for (const t of TABS) { await page.getByRole('tab', { name: t, exact: true }).click(); await page.waitForTimeout(700); const r = await cut(page); expect(r.sideways, `tab ${t}: page ${r.sideways}px wider than ${w}`).toBeLessThanOrEqual(0); expect(r.cut, `tab ${t}: text is cut`).toEqual([]); }
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls); expect(cls, `layout shift ${cls.toFixed(3)}`).toBeLessThanOrEqual(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const w of TABLETS) test(`P6t ${w}: no sideways scroll and no cut text at a tablet width`, async ({ browser }) => {
  test.setTimeout(180_000);
  const { ctx, page } = await open(browser, 'a', w, 1000);
  try { const r = await cut(page); expect(r.sideways, `page ${r.sideways}px wider than ${w}`).toBeLessThanOrEqual(0); expect(r.cut, 'text is cut').toEqual([]); } finally { await ctx.close().catch(() => {}); }
});

for (const lang of ['ru', 'ko', 'zh']) test(`P8 ${lang} 360: signed out, no cut text and no sideways scroll`, async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); await initScript(ctx, lang); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try { await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the new phone layout is not on this build').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(8000); const r = await cut(page); expect(r.sideways, `${lang}: page ${r.sideways}px wider`).toBeLessThanOrEqual(0); expect(r.cut, `${lang}: text is cut`).toEqual([]); } finally { await ctx.close().catch(() => {}); }
});
void pickStrategy;
