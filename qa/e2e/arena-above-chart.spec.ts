/* WHICH ELEMENT ABOVE THE CHART GROWS (Russian at 390 px: the chart block moves down 66 px then 18 px, 0.117 + 0.229, after the first paint; #3551 and Dev's phone candidate do not stop it).
 * The layout-shift entries name the nodes that MOVED (the chart, its toolbar, the notice, the tab row), not the ones that GREW above them. This reads, every animation frame, the height of every sibling that sits above the
 * chart toolbar at each level from the toolbar up to <main>, and prints each change: time, which element, height before and after.
 * Signed out, 390 x 844, dark, the synthetic feed; the language cookie + localStorage (Russian), or English for comparison; 3 loads each.
 *   [ABOVE] <lang> #<n>: [{t, el, from, to}...]  (one entry per change in any height above the chart)
 * Asserts nothing. Dispatch-only.   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-above-chart -f project=desktop */
import { test } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

test.skip(!/arena-above-chart/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: the spec filter must name this spec (QA_SPEC)');
test.describe.configure({ retries: 0 });

for (const lang of ['ru', 'en']) {
  test(`what grows above the chart at 390: ${lang}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(300_000);
    const base = (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    for (let n = 1; n <= 3; n++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
      if (lang === 'ru') await ctx.addCookies([{ name: 'lhq_lang', value: 'ru', url: base }]);
      await ctx.addInitScript((l) => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
        const wd = window as unknown as { __ch: Array<{ t: number; el: string; from: number; to: number }> };
        wd.__ch = [];
        const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof (e as HTMLElement).className === 'string' && (e as HTMLElement).className.trim() ? '.' + (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${(e.textContent ?? '').trim() ? ' "' + (e.textContent ?? '').trim().slice(0, 18) + '"' : ''}`;
        const last = new Map<Element, number>();
        let lastPad = '', lastTop = NaN, primed = false;
        const hmap = new Map<Element, number>(); let hprimed = false;
        const loop = () => {
          const tb = document.querySelector('.klc-toolbar');
          const main = document.querySelector('#main-content');
          if (tb && main) {
            const seen = new Set<Element>();
            for (let a: Element | null = tb; a && a !== main.parentElement; a = a.parentElement) {
              for (let s = a.previousElementSibling; s; s = s.previousElementSibling) seen.add(s);
              if (a === main) break;
            }
            /* the app's top bar and the news bar are fixed; they do not push, so only in-flow siblings are read */
            for (const s of seen) {
              if (getComputedStyle(s).position === 'fixed') continue;
              const h = Math.round(s.getBoundingClientRect().height);
              const prev = last.get(s);
              if (prev !== h) { last.set(s, h); if ((prev !== undefined || primed) && wd.__ch.length < 80) wd.__ch.push({ t: Math.round(performance.now()), el: (prev === undefined ? 'ADDED ' : '') + name(s), from: prev ?? -1, to: h }); }
            }
            primed = true; /* the first pass only learns what is already there; an element that appears afterwards is logged as ADDED */
          }
          /* the page's own top room (padding of <main>, the CSS variables that feed it) and where the chart toolbar starts: a change here is room made by CSS, not by a sibling growing */
          if (main) { const cs = getComputedStyle(main), rs = getComputedStyle(document.documentElement); const pad = [cs.paddingTop, rs.getPropertyValue('--appbar-h').trim(), rs.getPropertyValue('--banner-h').trim(), rs.getPropertyValue('--strip-h').trim(), rs.getPropertyValue('--ticker-h').trim()].join('|'); const top = tb ? Math.round(tb.getBoundingClientRect().top) : NaN; if (pad !== lastPad || top !== lastTop) { if (wd.__ch.length < 80 && (pad !== lastPad || (Number.isFinite(lastTop) && Math.abs(top - lastTop) >= 2))) wd.__ch.push({ t: Math.round(performance.now()), el: 'MAIN padding|appbar|banner|strip|ticker = ' + pad + ' ; toolbar top', from: Number.isFinite(lastTop) ? lastTop : -1, to: Number.isFinite(top) ? top : -1 }); lastPad = pad; lastTop = top; } }
          /* EVERY element in <main>: when one changes height by 10 px or more (or appears with 10 px or more), log it; the DEEPEST ones are the source of a push */
          if (main && tb) {
            const frame: Array<{ e: Element; from: number; to: number }> = [];
            for (const e of Array.from(main.querySelectorAll('*'))) {
              if (e.closest('.klc-canvas-wrap, canvas, svg')) continue;
              const h = Math.round(e.getBoundingClientRect().height); const pv = hmap.get(e); hmap.set(e, h);
              if (hprimed && Math.abs(h - (pv ?? 0)) >= 10 && getComputedStyle(e).position !== 'fixed') frame.push({ e, from: pv ?? -1, to: h });
            }
            hprimed = true;
            if (frame.length && wd.__ch.length < 80) { const deepest = frame.filter((x) => !frame.some((y) => y.e !== x.e && x.e.contains(y.e))).slice(0, 5); for (const x of deepest) wd.__ch.push({ t: Math.round(performance.now()), el: 'HEIGHT ' + name(x.e), from: x.from, to: x.to }); }
          }
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      }, lang);
      const page = await ctx.newPage();
      await installSyntheticSocket(page);
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.locator('.klc-toolbar').first().waitFor({ state: 'attached', timeout: 60_000 });
        await page.waitForTimeout(8000);
        const ch = await page.evaluate(() => (window as unknown as { __ch: Array<{ t: number; el: string; from: number; to: number }> }).__ch);
        console.log(`[ABOVE] ${lang} #${n}: ${JSON.stringify(ch.filter((x) => Math.abs(x.to - x.from) >= 2 || x.el.startsWith("MAIN") || x.el.startsWith("HEIGHT")))}`);
      } finally { await ctx.close().catch(() => {}); }
    }
  });
}
