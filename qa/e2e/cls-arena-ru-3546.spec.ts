/* WHICH ELEMENT MOVES ON /arena IN RUSSIAN AFTER THE v2026.12.24 DEPLOY (live /arena ru: layout shift 0.448 at 390, 0.517 at 1280; before the deploy 0.026 and 0.012). READ-ONLY page loads, signed out, lhq_lang_v1=ru.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=cls-arena-ru-3546 -f base_url=https://liquidity-hq.com -f project=desktop
 * Line: [CLSARENARU] <path> <width> <mode> #<n>: {cls, shifts (largest first: time, value, moved nodes, pushers)}. Asserts nothing. */
import { test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL && !/cls-arena-ru-3546/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: measures a deployed site (E2E_BASE_URL) or a runner build when the filter names it (QA_SPEC)');

const PAGES = ['/arena'];
const WIDTHS = [390, 1280];
const MODES = ['refused', 'cookie'] as const; // refused = language in localStorage only (as the before/after table); cookie = ALSO the lhq_lang cookie a visitor who picked Russian carries, so the server renders the page in Russian
const REPEATS = [1, 2, 3];

test.describe.configure({ mode: 'serial' });

for (const path of PAGES) for (const width of WIDTHS) for (const mode of MODES) for (const n of REPEATS) {
  test(`CLS ${path} ${width} ${mode} #${n}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark' });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      type Rect = { x: number; y: number; w: number; h: number };
      const w = window as unknown as { __ls: Array<{ t: number; v: number; src: Array<{ el: Node | null; p: Rect; c: Rect }> }>; __adds: Array<{ t: number; el: Element }>; __imgs: Array<{ t: number; el: Element }>; __fonts: number[] };
      w.__ls = []; w.__adds = []; w.__imgs = []; w.__fonts = [];
      const rc = (r: DOMRectReadOnly): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; w.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).map((s) => ({ el: s.node, p: rc(s.previousRect), c: rc(s.currentRect) })) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      try { new MutationObserver((ms) => { const t = Math.round(performance.now()); for (const m of ms) for (const a of Array.from(m.addedNodes)) if (a.nodeType === 1 && w.__adds.length < 600) w.__adds.push({ t, el: a as Element }); }).observe(document, { childList: true, subtree: true }); } catch { /* ignore */ }
      document.addEventListener('load', (ev) => { const el = ev.target as Element; if (el && el.tagName === 'IMG' && w.__imgs.length < 200) w.__imgs.push({ t: Math.round(performance.now()), el }); }, true);
      try { (document as unknown as { fonts: { addEventListener: (k: string, f: () => void) => void } }).fonts.addEventListener('loadingdone', () => { w.__fonts.push(Math.round(performance.now())); }); } catch { /* ignore */ }
    });
    if (mode === 'cookie') await ctx.addCookies([{ name: 'lhq_lang', value: 'ru', url: (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000' }]);
    const page = await ctx.newPage();
    try {
      const resp = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.waitForTimeout(8000);
      const out = await page.evaluate(() => {
        type Rect = { x: number; y: number; w: number; h: number };
        const w = window as unknown as { __ls: Array<{ t: number; v: number; src: Array<{ el: Node | null; p: Rect; c: Rect }> }>; __adds: Array<{ t: number; el: Element }>; __imgs: Array<{ t: number; el: Element }>; __fonts: number[] };
        const desc = (n: Node | null): string => { let e: Element | null = !n ? null : n.nodeType === 1 ? (n as Element) : (n as Node).parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? String((e as HTMLElement).className).trim().split(/\s+/).slice(0, 2).join('.') : ''; const anc = e.closest('[data-testid],[data-arena-part],header,nav,main,section,aside,footer'); const ancs = anc && anc !== e ? `${anc.tagName.toLowerCase()}${anc.getAttribute('data-testid') ? '[' + anc.getAttribute('data-testid') + ']' : ''} > ` : ''; const tx = (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28); return `${ancs}${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${e.id ? '#' + e.id : ''}${tx ? ' "' + tx + '"' : ''}`; };
        const total = w.__ls.reduce((a, s) => a + s.v, 0);
        const shifts = w.__ls.slice().sort((a, b) => b.v - a.v).slice(0, 6).map((s) => {
          const moved = s.src.slice(0, 4).map((x) => ({ el: desc(x.el), dy: x.c.y - x.p.y, dx: x.c.x - x.p.x, dh: x.c.h - x.p.h, h: x.c.h, w: x.c.w }));
          const topPrev = s.src.length ? Math.min(...s.src.map((x) => x.p.y)) : 0;
          const pushers: string[] = [];
          for (const a of w.__adds) { if (a.t < s.t - 300 || a.t > s.t + 16) continue; const r = a.el.getBoundingClientRect(); if (r.height < 2 || !a.el.isConnected) continue; if (r.top + scrollY > topPrev + scrollY + 1) continue; const d = desc(a.el); if (!pushers.some((p) => p.startsWith(d))) pushers.push(`${d} h=${Math.round(r.height)} added@${a.t}`); if (pushers.length >= 5) break; }
          for (const im of w.__imgs) { if (im.t < s.t - 300 || im.t > s.t + 16) continue; const r = im.el.getBoundingClientRect(); if (r.top > topPrev + 1) continue; pushers.push(`img ${(im.el as HTMLImageElement).currentSrc.slice(-50)} h=${Math.round(r.height)} loaded@${im.t}`); if (pushers.length >= 7) break; }
          return { t: s.t, v: Math.round(s.v * 1000) / 1000, moved, pushers };
        });
        return { cls: Math.round(total * 1000) / 1000, n: w.__ls.length, shifts, fonts: w.__fonts.slice(0, 6) };
      });
      console.log(`[CLSARENARU] ${path} ${width} ${mode} #${n}: ${JSON.stringify({ status: resp?.status() ?? 0, ...out })}`);
    } finally { await ctx.close().catch(() => {}); await new Promise((r) => setTimeout(r, 1500)); }
  });
}
