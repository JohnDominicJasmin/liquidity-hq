/* PIN: THE ARENA'S HEADER HAS ITS FINAL SHAPE AT THE FIRST PAINT, IN EVERY LANGUAGE, WHICHEVER WAY THE LANGUAGE IS STORED (#3551; PM 2026-12-24: layout shift under 0.1 at all widths, both ways of storing the language).
 * Languages en, ko, zh, ru, ar (ar renders English: the site does not offer it); two ways of being that visitor:
 *   cookie   the lhq_lang cookie (the server renders the language from the first byte) and localStorage
 *   ls       lhq_lang_v1 in localStorage only (English first, the language after a second)
 * at 390, 981, 1200, 1280, 1440 and 1920 px, dark, signed out, nothing clicked, the synthetic feed, 3 fresh loads each, no bar. Per load: total layout shift after load + 8 s under 0.1.
 * A load over 0.1 prints its shift sources (what moved, how far) and, for the first shift, the elements ADDED in the 300 ms before it and now above the moved node (the pushers).
 * Which languages run is chosen by the spec filter: `-f spec='arena-header-shape|LANG-ru'` runs Russian only (the word after LANG- is read here); `arena-header-shape` alone runs all five.
 *   [HDRSHAPE] <lang> <mode> <width> #<n>: {cls, shifts}
 * Dispatch-only (about 5 minutes a language). A production build: the runner builds the app for production before testing it.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec='arena-header-shape|LANG-ru' -f project=desktop */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

test.skip(!/arena-header-shape/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: the spec filter must name this spec (QA_SPEC)');
test.describe.configure({ retries: 0 });

const ASKED = (process.env.QA_SPEC ?? '').match(/LANG-([a-z]{2})/)?.[1];
const LANGS = ASKED ? [ASKED] : ['en', 'ko', 'zh', 'ru', 'ar'];
const WIDTHS: Array<[number, number]> = [[390, 844], [981, 800], [1200, 900], [1280, 900], [1440, 900], [1920, 1080]];
const MODES = ['cookie', 'ls'] as const;
const LOADS = 3;

for (const lang of LANGS) for (const mode of MODES) {
  test(`header shape: ${lang} ${mode}, every width, layout shift under 0.1`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(900_000);
    const base = (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const bad: string[] = [];
    for (const [w, h] of WIDTHS) for (let n = 1; n <= LOADS; n++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
      if (mode === 'cookie') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: base }]);
      await ctx.addInitScript((l) => {
        try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
        type Rect = { x: number; y: number; w: number; h: number };
        const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: Array<{ el: Node | null; p: Rect; c: Rect }> }>; __ad: Array<{ t: number; el: Element }> };
        wd.__ls = []; wd.__ad = [];
        const rc = (r: DOMRectReadOnly): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
        try { new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; wd.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 4).map((s) => ({ el: s.node, p: rc(s.previousRect), c: rc(s.currentRect) })) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
        try { new MutationObserver((ms) => { const t = Math.round(performance.now()); for (const m of ms) for (const a of Array.from(m.addedNodes)) if (a.nodeType === 1 && wd.__ad.length < 500) wd.__ad.push({ t, el: a as Element }); }).observe(document, { childList: true, subtree: true }); } catch { /* ignore */ }
      }, lang);
      const page = await ctx.newPage();
      await installSyntheticSocket(page);
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 });
        await page.waitForTimeout(8000);
        const out = await page.evaluate(() => {
          type Rect = { x: number; y: number; w: number; h: number };
          const wd = window as unknown as { __ls: Array<{ t: number; v: number; src: Array<{ el: Node | null; p: Rect; c: Rect }> }>; __ad: Array<{ t: number; el: Element }> };
          const desc = (nd: Node | null): string => { const e = !nd ? null : nd.nodeType === 1 ? (nd as Element) : nd.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''} "${(e.textContent ?? '').trim().slice(0, 22)}"`; };
          const total = wd.__ls.reduce((a, s) => a + s.v, 0);
          const shifts = wd.__ls.slice().sort((a, b) => b.v - a.v).slice(0, 3).map((s) => {
            const topPrev = s.src.length ? Math.min(...s.src.map((x) => x.p.y)) : 0;
            const pushers: string[] = [];
            for (const a of wd.__ad) { if (a.t < s.t - 300 || a.t > s.t + 16 || !a.el.isConnected) continue; const r = a.el.getBoundingClientRect(); if (r.height < 2 || r.top > topPrev + 1) continue; const d = desc(a.el); if (!pushers.includes(d) && pushers.length < 5) pushers.push(`${d} h=${Math.round(r.height)}`); }
            return { t: s.t, v: Math.round(s.v * 1000) / 1000, moved: s.src.slice(0, 3).map((x) => `${desc(x.el)} dy${x.c.y - x.p.y} dx${x.c.x - x.p.x} dh${x.c.h - x.p.h}`), pushers };
          });
          return { cls: Math.round(total * 1000) / 1000, shifts };
        });
        console.log(`[HDRSHAPE] ${lang} ${mode} ${w} #${n}: ${JSON.stringify(out)}`);
        if (out.cls >= 0.1) bad.push(`${w} px #${n}: ${out.cls}`);
      } finally { await ctx.close().catch(() => {}); }
    }
    expect(bad, `layout shift over 0.1 (${lang} ${mode})`).toEqual([]);
  });
}
