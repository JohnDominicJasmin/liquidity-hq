/* #1185: THE /NEWS LAYOUT SHIFT AT 390, MEASURED AGAIN ON THE LIVE BUILD (PM, 28 Dec, after #3665 removed the "1 of 13 news sources are not available" line). Signed out, read-only, nothing written.
 * Same method as 24 Dec: a layout-shift observer from document start (entries with hadRecentInput excluded), a FRESH browser context per load, the page's own data (no replaced answers), 8 s after the load. TWELVE loads at 390 and TWELVE at 1280.
 * Prints "[NEWS1185LIVE] ..." lines: every load's total and its entries (value, time, the nodes that moved with their rectangles before and after), whether the sources line is in the page, and whether the feed drew. Over 0.1 on any load fails the test AFTER the facts are printed.
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=cls-news-live-1185 */
import { test, expect } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[NEWS1185LIVE] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
type Ls = { v: number; t: number; srcs: string[] };
const LOADS = 12;

for (const [w, h] of [[390, 844], [1280, 900]] as const) {
  test(`/news signed out at ${w}: ${LOADS} fresh loads, every one under 0.1`, async ({ browser }) => {
    const totals: number[] = []; const over: string[] = [];
    for (let i = 1; i <= LOADS; i++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: BASE, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
      await ctx.addInitScript(() => {
        try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
        const x = window as unknown as { __ls: Array<{ v: number; t: number; srcs: string[] }> }; x.__ls = [];
        const desc = (n: Node | null) => { const el = n && n.nodeType === 1 ? (n as HTMLElement) : (n && n.parentElement) || null; if (!el) return '(gone)'; const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).slice(0, 3).join('.'); return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} "${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`; };
        const r = (q: DOMRectReadOnly) => `${Math.round(q.x)},${Math.round(q.y)},${Math.round(q.width)},${Math.round(q.height)}`;
        try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; x.__ls.push({ v: e.value, t: Math.round(e.startTime), srcs: (e.sources ?? []).slice(0, 4).map((s) => `${desc(s.node)} ${r(s.previousRect)} -> ${r(s.currentRect)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no observer */ }
      });
      const page = await ctx.newPage();
      try {
        await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(8_000);
        const entries = await page.evaluate(() => (window as unknown as { __ls: Ls[] }).__ls); const cls = +entries.reduce((a, e) => a + e.v, 0).toFixed(4); totals.push(cls);
        const facts = await page.evaluate(() => ({ line: /news sources (are|is) not available|sources are not available/i.test(document.body.innerText), cards: document.querySelectorAll('.nc, [class*="news-card"], .nfeed > *').length, status: document.querySelectorAll('[role="status"]').length }));
        say(`${w} load ${i}: CLS ${cls}; sources line in the page: ${facts.line}; feed items drawn: ${facts.cards}; ${entries.length} entries${entries.length ? ': ' + JSON.stringify(entries.filter((e) => e.v >= 0.005).slice(0, 4)) : ''}`);
        if (cls >= 0.1) over.push(`load ${i}: ${cls}`);
      } finally { await ctx.close().catch(() => undefined); }
    }
    say(`${w}: totals ${JSON.stringify(totals)}; worst ${Math.max(...totals)}; loads at or over 0.1: ${over.length ? over.join(', ') : 'none'}`);
    expect(over, 'loads over 0.1').toEqual([]);
  });
}
