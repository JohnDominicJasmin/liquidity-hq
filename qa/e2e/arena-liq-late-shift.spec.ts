/* PIN: THE CHART TOOLBAR IS EXACTLY TWO ROWS FROM 1200 TO 1399 PX AND ITS HEIGHT NEVER CHANGES, WHATEVER ARRIVES LATE (PM 2026-12-24: on #3550 the second toolbar row came after the first paint and moved the chart down
 * about 30 px: Russian 1280 0.44 on the 24 Dec build to 0.72, English 1200 with Liq late 0.43 to 0.75-0.77. PM: "from 1200 to 1399 always exactly two rows (timeframes on the first, tools on the second), with that height held
 * from the first paint, so late arrivals change nothing").
 * The Liq button shows when the page has liquidation data; the local database has none, so installLiqRows() answers the stored-events read with 40 rows, held back 3 s, so the button ARRIVES after the page has painted.
 * Signed out, nothing clicked, the synthetic feed, dark. English and Russian (the lhq_lang cookie, so the server renders Russian; localStorage too), at 1200 / 1280 / 1320 / 1360 / 1366 / 1399 / 1400 px, 3 fresh loads each.
 * Every animation frame from the first one with the toolbar drawn (8 or more buttons) to 9 s is read: the toolbar's height, the number of button rows, how many timeframe buttons share the first row, and where the workspace starts.
 * ASSERTS, per load:
 *   - 1200-1399 px: exactly TWO rows in every frame, the toolbar's height the same in every frame (1 px), all ten timeframes on the FIRST row and no tool button on it (tools on the second), the workspace top the same RELATIVE to the toolbar's top (the head re-fit, which moves both, is the header PR's);
 *   - 1400 px: ONE row in every frame, height constant (the timeframes scroll there);
 *   - the Liq button DID arrive late (otherwise nothing was measured);
 *   - layout shift: English 1280-1400 under 0.1; and NOT WORSE THAN THE 24 DEC BUILD where that build is already high for another reason (the head re-fit, which goes to the header PR): Russian 1280 at most 0.46
 *     (24 Dec build: 0.44 cookie, 0.50 localStorage), English 1200 with Liq late at most 0.45 (24 Dec build: 0.43). Those are no-worse guards, not targets.
 * Prints per load   [LIQLATE] <lang> <width> #<n>: {liqReads, hasLiq, heights, rows, firstRowTf, toolsOnFirstRow, workspaceTop, cls, shifts, liqAt}
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-liq-late-shift -f project=desktop */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket, installLiqRows } from './_fixtures';

test.describe.configure({ retries: 0 });

/* ON THE LIVE SITE (E2E_BASE_URL): the Liq button arrives when the real liquidation data does, so nothing is stood in for and nothing is asserted about the arrival; the toolbar's rows and height must still be constant from the first frame to the end.
 * Five languages and the widths of the post-release check (1200, 1280, 1366, 1399, 1400, 1440) there. */
const LIVE = !!process.env.E2E_BASE_URL;
const WIDTHS = LIVE ? [1200, 1280, 1366, 1399, 1400, 1440] : [1200, 1280, 1320, 1360, 1366, 1399, 1400];
const LANGS = (LIVE ? ['en', 'ko', 'zh', 'ru', 'ar'] : ['en', 'ru']) as readonly string[];
const LOADS = 3;
/* the 24 Dec build on the same runner and spec (runs 51560320855 and 51567690104): where it was already high for the head re-fit, the pin is "not worse" */
const NO_WORSE: Record<string, number> = { 'en 1200': 0.45, 'ru 1280': 0.46 };
const TF = 10;

type Snap = { t: number; h: number; rows: number; tfFirst: number; toolsOnFirst: number; ws: number; liq: boolean };

for (const lang of LANGS) for (const w of WIDTHS) {
  test(`toolbar rows and height stay put with Liq arriving 3 s late: ${lang} ${w} px`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(240_000);
    const base = (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const bad: string[] = [];
    for (let n = 1; n <= LOADS; n++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: 'dark' });
      if (lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: base }]);
      await ctx.addInitScript((l) => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.removeItem('lhq_arena_show_liq'); } catch { /* private */ }
        const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __tb: Snap[] };
        wd.__ls = []; wd.__tb = [];
        const desc = (nd: Node | null): string => { const e = !nd ? null : nd.nodeType === 1 ? (nd as Element) : nd.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}`; };
        try { new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; wd.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 3).map((s) => `${desc(s.node)} dy${Math.round(s.currentRect.y - s.previousRect.y)} dh${Math.round(s.currentRect.height - s.previousRect.height)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
        let last = '';
        const loop = () => {
          const tbEl = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
          if (tbEl) {
            const btns = Array.from(tbEl.querySelectorAll('button')).filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
            if (btns.length >= 8) {
              const topOf = (b: Element) => Math.round(b.getBoundingClientRect().top / 8);
              const rows = new Set(btns.map(topOf)).size;
              const firstTop = Math.min(...btns.map(topOf));
              const tfFirst = btns.filter((b) => b.classList.contains('klc-tf-btn') && topOf(b) === firstTop).length;
              const toolsOnFirst = btns.filter((b) => !b.classList.contains('klc-tf-btn') && topOf(b) === firstTop).length;
              const ws = document.querySelector('.arena-ws-main, .arena-ws') as HTMLElement | null;
              const s = { h: Math.round(tbEl.getBoundingClientRect().height), rows, tfFirst, toolsOnFirst, ws: ws ? Math.round(ws.getBoundingClientRect().top - tbEl.getBoundingClientRect().top) : -999, liq: btns.some((b) => /^(liq|ликв)/i.test((b.textContent ?? '').trim())) };
              const k = JSON.stringify(s);
              if (k !== last) { last = k; if (wd.__tb.length < 60) wd.__tb.push({ t: Math.round(performance.now()), ...s }); }
            }
          }
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      }, lang);
      const page = await ctx.newPage();
      await installSyntheticSocket(page);
      const reads = LIVE ? () => 0 : await installLiqRows(page, { delayMs: 3000 });
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.locator('[data-arena-part="chart-controls"]').first().waitFor({ state: 'visible', timeout: 60_000 });
        await page.waitForTimeout(9000);
        const out = await page.evaluate(() => { const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __tb: Snap[] }; return { cls: Math.round(wd.__ls.reduce((a, s) => a + s.v, 0) * 1000) / 1000, shifts: wd.__ls.filter((s) => s.v > 0.01).sort((a, b) => b.v - a.v).slice(0, 3).map((s) => `${s.t}ms ${Math.round(s.v * 1000) / 1000} ${s.src.join(' + ')}`), tb: wd.__tb }; });
        const firstLiq = out.tb.findIndex((x) => x.liq);
        const hs = out.tb.map((x) => x.h), rowsSeen = [...new Set(out.tb.map((x) => x.rows))], wss = out.tb.filter((x) => x.ws > -999).map((x) => x.ws); /* ws = the workspace's top MINUS the toolbar's top: the head's own re-fit moves both together (it goes to the header PR); only what changes BETWEEN them counts here */
        console.log(`[LIQLATE] ${lang} ${w} #${n}: ${JSON.stringify({ liqReads: reads(), hasLiq: firstLiq >= 0, heights: [...new Set(hs)], rows: rowsSeen, firstRowTf: [...new Set(out.tb.map((x) => x.tfFirst))], toolsOnFirstRow: [...new Set(out.tb.map((x) => x.toolsOnFirst))], workspaceMinusToolbarTop: [...new Set(wss)], cls: out.cls, shifts: out.shifts, liqAt: firstLiq >= 0 ? out.tb[firstLiq].t : null })}`);
        if (!out.tb.length) { bad.push(`#${n}: the toolbar was never drawn with 8 or more buttons`); continue; }
        if (LIVE) { /* natural arrival: nothing to assert about it */ }
        else if (firstLiq < 0) bad.push(`#${n}: the Liq button never showed (liq reads answered: ${reads()}): nothing was measured`);
        else if (firstLiq === 0) bad.push(`#${n}: the Liq button was in the toolbar at the first frame: it did not arrive late`);
        const wantRows = w >= 1200 && w <= 1399 ? 2 : w >= 1400 ? 1 : 0;   /* 1440 is one row too */
        if (wantRows && rowsSeen.some((r) => r !== wantRows)) bad.push(`#${n}: the toolbar was ${rowsSeen.join(' and ')} rows in some frame, it must be exactly ${wantRows} at ${w} px`);
        if (wantRows && Math.max(...hs) - Math.min(...hs) > 1) bad.push(`#${n}: the toolbar's height changed while loading (${[...new Set(hs)].join(' > ')} px)`);
        if (wantRows === 2) {
          if (out.tb.some((x) => x.tfFirst < TF)) bad.push(`#${n}: not all ${TF} timeframes were on the first row in every frame (${[...new Set(out.tb.map((x) => x.tfFirst))].join(', ')})`);
          if (out.tb.some((x) => x.toolsOnFirst > 0)) bad.push(`#${n}: a tool button sat on the timeframes' row in some frame`);
        }
        if (wantRows && wss.length && Math.max(...wss) - Math.min(...wss) > 1) bad.push(`#${n}: the workspace moved relative to the toolbar while loading (${[...new Set(wss)].join(' > ')})`);
        const cap = NO_WORSE[`${lang} ${w}`];
        if (cap !== undefined) { if (out.cls > cap) bad.push(`#${n}: layout shift ${out.cls}, worse than the 24 Dec build (${cap})`); }
        else if (lang === 'en' && w >= 1280 && out.cls >= 0.1) bad.push(`#${n}: layout shift ${out.cls} (${out.shifts[0] ?? ''})`);
      } finally { await ctx.close().catch(() => {}); }
    }
    expect(bad, `${lang} ${w} px`).toEqual([]);
  });
}
