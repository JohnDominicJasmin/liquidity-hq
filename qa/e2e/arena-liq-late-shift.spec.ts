/* PIN: THE LIQ BUTTON ARRIVING AFTER THE PAGE HAS LOADED DOES NOT MAKE THE ARENA JUMP (PM 2026-12-24: between about 1300 and 1370 px the chart toolbar may go from one row to two when the Liq button arrives; measure the layout
 * shift at 1320 and 1360 with Liq arriving late; under 0.1 is accepted, and say how much it moves).
 * The Liq button shows when the page has liquidation data (the stored events read by LiqFeed); the local database has none, so installLiqRows() answers that read with 40 rows. Here the answer is held back 3 s, so the button
 * is NOT in the toolbar when the page paints and ARRIVES later. Signed out, nothing clicked, the synthetic feed. English, dark, 1200 / 1320 / 1360 / 1400 px (the toolbar goes one row to two rows around 1200-1400), 3 loads each.
 * Per load it prints   [LIQLATE] <width> #<n>: {liqReads, hasLiq, toolbarHeight before / after, rows before / after, workspaceTop before / after, cls, shifts}
 *   toolbarHeight / rows   the toolbar's height and the number of distinct button rows before the Liq button is in the page and at the end: a change is the one-row-to-two jump
 *   workspaceTop           the top of the chart workspace below it: how far the page below moved
 * and asserts the total layout shift stays under 0.1 in every load, and that the Liq button DID arrive late (otherwise nothing was measured).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-liq-late-shift -f project=desktop */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket, installLiqRows } from './_fixtures';

test.describe.configure({ retries: 0 });

const WIDTHS = [1200, 1320, 1360, 1400];
const LOADS = 3;
const LIQ = /^(liq|ликв|청산|清算)/i;

for (const w of WIDTHS) {
  test(`Liq arriving 3 s late at ${w} px: the page moves under 0.1`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(240_000);
    const bad: string[] = [];
    for (let n = 1; n <= LOADS; n++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: 'dark' });
      await ctx.addInitScript(() => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.removeItem('lhq_arena_show_liq'); } catch { /* private */ }
        const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __tb: Array<{ t: number; h: number; rows: number; ws: number; liq: boolean }> };
        wd.__ls = []; wd.__tb = [];
        const desc = (nd: Node | null): string => { const e = !nd ? null : nd.nodeType === 1 ? (nd as Element) : nd.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}`; };
        try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; wd.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 3).map((s) => `${desc(s.node)} dy${Math.round(s.currentRect.y - s.previousRect.y)} dh${Math.round(s.currentRect.height - s.previousRect.height)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
        let last = '';
        const loop = () => {
          const tbEl = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
          if (tbEl) {
            const btns = Array.from(tbEl.querySelectorAll('button')).filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
            const rows = new Set(btns.map((b) => Math.round(b.getBoundingClientRect().top / 10))).size;
            const ws = document.querySelector('.arena-ws-main, .arena-ws') as HTMLElement | null;
            const s = { h: Math.round(tbEl.getBoundingClientRect().height), rows, ws: ws ? Math.round(ws.getBoundingClientRect().top) : -1, liq: btns.some((b) => /^(liq|ликв|청산|清算)/i.test((b.textContent ?? '').trim())) };
            const k = JSON.stringify(s);
            if (k !== last) { last = k; if (wd.__tb.length < 40) wd.__tb.push({ t: Math.round(performance.now()), ...s }); }
          }
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      });
      const page = await ctx.newPage();
      await installSyntheticSocket(page);
      const reads = await installLiqRows(page, { delayMs: 3000 });
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.locator('[data-arena-part="chart-controls"]').first().waitFor({ state: 'visible', timeout: 60_000 });
        await page.waitForTimeout(9000);
        const out = await page.evaluate(() => { const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __tb: Array<{ t: number; h: number; rows: number; ws: number; liq: boolean }> }; return { cls: Math.round(wd.__ls.reduce((a, s) => a + s.v, 0) * 1000) / 1000, shifts: wd.__ls.filter((s) => s.v > 0.01).sort((a, b) => b.v - a.v).slice(0, 3).map((s) => `${s.t}ms ${Math.round(s.v * 1000) / 1000} ${s.src.join(' + ')}`), tb: wd.__tb }; });
        const firstLiq = out.tb.findIndex((x) => x.liq);
        const before = firstLiq > 0 ? out.tb[firstLiq - 1] : out.tb[0], after = out.tb[out.tb.length - 1];
        console.log(`[LIQLATE] ${w} #${n}: ${JSON.stringify({ liqReads: reads(), hasLiq: firstLiq >= 0, toolbarHeight: [before?.h, after?.h], rows: [before?.rows, after?.rows], workspaceTop: [before?.ws, after?.ws], cls: out.cls, shifts: out.shifts, liqAt: firstLiq >= 0 ? out.tb[firstLiq].t : null })}`);
        if (firstLiq < 0) bad.push(`#${n}: the Liq button never showed (liq reads answered: ${reads()}): nothing was measured`);
        else if (firstLiq === 0) bad.push(`#${n}: the Liq button was in the toolbar at the first frame: it did not arrive late`);
        if (out.cls >= 0.1) bad.push(`#${n}: layout shift ${out.cls} (${out.shifts[0] ?? ''})`);
      } finally { await ctx.close().catch(() => {}); }
    }
    expect(bad, `Liq arriving late at ${w} px`).toEqual([]);
  });
}
