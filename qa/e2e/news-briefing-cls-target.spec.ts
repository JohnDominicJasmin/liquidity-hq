/* PIN: /news AT 390 PX AND /briefing STAY UNDER THE LAYOUT-SHIFT BUDGET IN EVERY LOAD (tracker #1185, the two boxes added 2026-12-24; PM: Dev takes them right after the Arena fix).
 * MEASURED ON THE LIVE SITE 5ac7ebd (runs 51520663652, 51523152148, signed out, 3 loads a cell): /news 390: 0.208 / 0.032 / 0.208 (bimodal); /briefing 390: 0.095-0.128; /briefing 1280: 0.077-0.278.
 * WHAT MOVES: /news 390: the feed and the tab bar jump down 18 px when a status line ("1 of 13 news sources are not available", 33 px) is added above the feed after the first paint. /briefing: the
 * "Macro Pulse" and "AI Pre-Session Briefing" blocks move 20-60 px when a promo link (45-84 px), the header's "Sign In" link and the chat panel are added above them.
 * THE CHECK: for each cell, 12 loads, each in a FRESH browser context, signed out, nothing clicked; the layout-shift total after load + 8 s must be 0.1 or lower in EVERY load. A failure prints the shift
 * entries (what moved, how far) of the worst load so the red can be read. 4 cells: /news and /briefing at 390 and 1280, dark. No AI read, nothing written, no sign-in.
 * Because the status line comes from the news feed's real state, a local build may not show it: a green on a local build is NOT proof, so the pin is meant to be dispatched at a deployed site too.
 * DISPATCH-ONLY (about 12 minutes): it runs only when the spec filter names it (QA_SPEC).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=news-briefing-cls-target -f base_url=https://liquidity-hq.com -f project=desktop */
import { test, expect } from '@playwright/test';

test.skip(!/news-briefing-cls-target/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: the spec filter must name this spec (QA_SPEC)');

const BUDGET = 0.1;
const LOADS = 12;
const CELLS: Array<{ path: string; width: number }> = [{ path: '/news', width: 390 }, { path: '/briefing', width: 390 }, { path: '/news', width: 1280 }, { path: '/briefing', width: 1280 }];

/* Cells are independent (a red in one must not hide the others), and a retried measurement is a different measurement: no retries. */
test.describe.configure({ retries: 0 });

for (const { path, width } of CELLS) {
  test(`${path} at ${width} px: every one of ${LOADS} loads is ${BUDGET} or lower`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(600_000);
    const totals: number[] = [];
    let worst = { v: -1, desc: '' };
    for (let n = 1; n <= LOADS; n++) {
      const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark' });
      await ctx.addInitScript(() => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
        const w = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }> };
        w.__ls = [];
        const desc = (n: Node | null): string => { const e = !n ? null : n.nodeType === 1 ? (n as Element) : n.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? String((e as HTMLElement).className).trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${(e.textContent ?? '').trim().slice(0, 24) ? ' "' + (e.textContent ?? '').trim().slice(0, 24) + '"' : ''}`; };
        try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; w.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 3).map((s) => `${desc(s.node)} dy${Math.round(s.currentRect.y - s.previousRect.y)} dh${Math.round(s.currentRect.height - s.previousRect.height)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      });
      const page = await ctx.newPage();
      try {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.waitForTimeout(8000);
        const out = await page.evaluate(() => { const l = (window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }> }).__ls; return { total: Math.round(l.reduce((a, s) => a + s.v, 0) * 1000) / 1000, big: l.filter((s) => s.v > 0.01).slice(0, 5).map((s) => `${s.t}ms ${Math.round(s.v * 1000) / 1000} ${s.src.join(' + ')}`) }; });
        totals.push(out.total);
        console.log(`[NEWSBRIEFCLS] ${path} ${width} #${n}: ${out.total}${out.big.length ? ' :: ' + out.big.join(' | ') : ''}`);
        if (out.total > worst.v) worst = { v: out.total, desc: out.big.join(' | ') };
      } finally { await ctx.close().catch(() => {}); }
      if (process.env.E2E_BASE_URL) await new Promise((r) => setTimeout(r, 1500));
    }
    expect(totals.length, 'every load must have been measured').toBe(LOADS);
    expect(totals.filter((t) => t > BUDGET).length, `loads over ${BUDGET} (all: ${totals.join(', ')}); worst: ${worst.desc}`).toBe(0);
  });
}
