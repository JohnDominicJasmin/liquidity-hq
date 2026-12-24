/* PIN: THE ARENA IN RUSSIAN DOES NOT SHIFT (PM 2026-12-24: live /arena in Russian, layout shift 0.39-0.52; Dev's fix opens the header in its final shape; his own numbers on Windows fonts: 0.044-0.097 without the bar,
 * 0.055-0.096 with it, and 0.12 at 390 when the language is in localStorage only because the labels change from English to Russian after a second. 981 and 1280 with the bar are close to 0.1: the runner decides).
 * Signed out, nothing clicked, the synthetic feed. Two ways to be a Russian visitor:
 *   cookie   the lhq_lang=ru cookie a visitor who picked Russian carries (the server renders Russian from the first byte), and localStorage too
 *   ls       lhq_lang_v1 in localStorage only (the first visit after choosing the language in this browser: English first, Russian after a second)
 * and with / without the news bar (installNewsBar, one red row with a market keyword), at 390, 981, 1280, 1440 and 1920 px, three fresh loads each. Per load:
 *   - total layout shift after load + 8 s under 0.1 (the budget),
 *   - at 1280 and 1440 the .arena-head keeps its height from the first frame it exists to the end (Dev: 80 px, own-line layout; the fault was 52 to 80 at the first fit), 1 px allowed.
 * A failing load prints its shift sources (what moved, how far) so a red can be read.   [RUSHEAD] <mode> <bar> <width> #<n>: {cls, headHeights, shifts}
 * Default suite: the cookie mode, no bar, 390 and 1280, 2 loads; dispatched with the spec name in the filter: everything.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-ru-head-shift -f project=desktop */
import { test, expect } from '@playwright/test';
import { SUPABASE_URL } from './_auth';
import { installSyntheticSocket, installNewsBar } from './_fixtures';

test.describe.configure({ retries: 0 });

const FULL = /arena-ru-head-shift/.test(process.env.QA_SPEC ?? '');
const WIDTHS: Array<[number, number]> = FULL ? [[390, 844], [981, 800], [1280, 900], [1440, 900], [1920, 1080]] : [[390, 844], [1280, 900]];
const MODES = FULL ? (['cookie', 'ls'] as const) : (['cookie'] as const);
const BARS = FULL ? ([false, true] as const) : ([false] as const);
const LOADS = FULL ? 3 : 2;

for (const mode of MODES) for (const bar of BARS) for (const [w, h] of WIDTHS) {
  test(`Russian ${mode}, ${bar ? 'with' : 'no'} bar, ${w} px: shift under 0.1 and the head keeps its height`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.skip(bar && !SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the bar cannot be made to show');
    test.setTimeout(240_000);
    const base = (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const bad: string[] = [];
    for (let n = 1; n <= LOADS; n++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
      if (mode === 'cookie') await ctx.addCookies([{ name: 'lhq_lang', value: 'ru', url: base }]);
      await ctx.addInitScript(() => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
        const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __hh: Array<{ t: number; h: number }> };
        wd.__ls = []; wd.__hh = [];
        const desc = (n: Node | null): string => { const e = !n ? null : n.nodeType === 1 ? (n as Element) : n.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''} "${(e.textContent ?? '').trim().slice(0, 22)}"`; };
        try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; wd.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 3).map((s) => `${desc(s.node)} dy${Math.round(s.currentRect.y - s.previousRect.y)} dx${Math.round(s.currentRect.x - s.previousRect.x)} dh${Math.round(s.currentRect.height - s.previousRect.height)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
        let last = -1;
        const loop = () => { const e = document.querySelector('.arena-head'); if (e) { const hh = Math.round(e.getBoundingClientRect().height); if (hh !== last) { last = hh; if (wd.__hh.length < 60) wd.__hh.push({ t: Math.round(performance.now()), h: hh }); } } requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      });
      const page = await ctx.newPage();
      await installSyntheticSocket(page);
      if (bar) await installNewsBar(page);
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 });
        if (bar) await page.locator('.news-ticker').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => bad.push(`#${n}: the bar never showed`));
        await page.waitForTimeout(8000);
        const out = await page.evaluate(() => { const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: string[] }>; __hh: Array<{ t: number; h: number }> }; return { cls: Math.round(wd.__ls.reduce((a, s) => a + s.v, 0) * 1000) / 1000, shifts: wd.__ls.filter((s) => s.v > 0.01).sort((a, b) => b.v - a.v).slice(0, 4).map((s) => `${s.t}ms ${Math.round(s.v * 1000) / 1000} ${s.src.join(' + ')}`), hh: wd.__hh }; });
        console.log(`[RUSHEAD] ${mode} ${bar ? 'bar' : 'nobar'} ${w} #${n}: ${JSON.stringify({ cls: out.cls, headHeights: out.hh.map((x) => x.h), shifts: out.shifts })}`);
        if (out.cls >= 0.1) bad.push(`#${n}: layout shift ${out.cls} (${out.shifts[0] ?? ''})`);
        const hs = out.hh.map((x) => x.h).filter((x) => x > 0); /* 0 = the element is in the page but not laid out yet */
        if ((w === 1280 || w === 1440) && hs.length && Math.max(...hs) - Math.min(...hs) > 1) bad.push(`#${n}: the head changed height while loading (${hs.join(' > ')})`);
      } finally { await ctx.close().catch(() => {}); }
    }
    expect(bad, `Russian ${mode} ${bar ? 'with' : 'no'} bar ${w} px`).toEqual([]);
  });
}
