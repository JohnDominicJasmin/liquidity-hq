/* PIN: THE ARENA HEAD DOES NOT RE-FIT, AND THE VERDICT ROW DOES NOT MOVE, WHEN THE PRICE ARRIVES (PM 2026-12-24: live /arena in Russian, layout shift 0.45 at 390 and 0.52 at 1280: the price lands, the head
 * re-fits itself (data-hfit to two / wrap), the verdict bar jumps 566 px sideways and down a row, the workspace moves 28 px; run 51551440952, and the same with the language cookie, run 51551558317).
 * THE STUB: the first price frame is held back by 1, 2 or 4 s (installSyntheticSocket startDelayMs, and every REST read that can carry a price delayed by the same time), so the head is drawn WITHOUT a price and then the price lands.
 * A long price (123456789.12345678) and a tiny one (0.00001234) are the two ends of what the slot may have to show.
 * THE CHECK, from the last frame before the price is in the page to the end (price + 3 s):
 *   - the head's data-hfit value is the same,
 *   - the verdict bar (.arena-verdicts) has the same left, top and width (1 px), and the head the same height (1 px),
 *   - the workspace (.arena-ws) has the same top (1 px),
 *   - the page's total layout shift is under 0.1,
 *   - the price DID arrive after the stub's delay (a price that came earlier means the stub did not hold it back, and nothing was proven).
 * Signed out; en and ru, 390 / 981 / 1280 / 1440 / 1920, one delay (2 s), both prices, in the default suite; dispatched with the spec name in the filter: all five languages and 1, 2 and 4 s.
 * Languages: localStorage AND the lhq_lang cookie (a visitor who picked the language: the server renders it from the first byte). Arabic is not offered by the site (it renders English).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-head-price-late -f project=desktop */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

test.describe.configure({ retries: 0 });

const FULL = /arena-head-price-late/.test(process.env.QA_SPEC ?? '');
const LANGS = FULL ? ['en', 'ko', 'zh', 'ru', 'ar'] : ['en', 'ru'];
const DELAYS = FULL ? [1000, 2000, 4000] : [2000];
const WIDTHS: Array<[number, number]> = [[390, 844], [981, 800], [1280, 900], [1440, 900], [1920, 1080]];
const PRICES: Array<[string, string]> = [['long', '123456789.12345678'], ['tiny', '0.00001234']];

type Snap = { t: number; hfit: string; vl: number; vt: number; vw: number; hh: number; wsTop: number; price: boolean };

for (const lang of LANGS) for (const [w, h] of WIDTHS) for (const delay of DELAYS) for (const [pname, pval] of PRICES) {
  test(`the head keeps its shape when the price lands ${delay / 1000} s late: ${lang} ${w} px, ${pname} price`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(150_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    const base = (ti.project.use.baseURL as string | undefined) ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: base }]);
    await ctx.addInitScript((l) => {
      try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const wd = window as unknown as { __s: Snap[]; __ls: number[] };
      wd.__s = []; wd.__ls = [];
      try { new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) wd.__ls.push(e.value); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      let last = '';
      const loop = () => {
        try {
          const head = document.querySelector('.arena-head') as HTMLElement | null;
          const v = document.querySelector('.arena-verdicts') as HTMLElement | null;
          const ws = document.querySelector('.arena-ws, .arena-term-wrap') as HTMLElement | null;
          if (head && v) {
            const hr = head.getBoundingClientRect(), vr = v.getBoundingClientRect();
            const px = document.querySelector('.arena-head-price');
            const s = { t: Math.round(performance.now()), hfit: head.getAttribute('data-hfit') ?? '', vl: Math.round(vr.left), vt: Math.round(vr.top), vw: Math.round(vr.width), hh: Math.round(hr.height), wsTop: ws ? Math.round(ws.getBoundingClientRect().top) : -1, price: !!(px && (px.textContent ?? '').trim()) };
            const k = JSON.stringify({ ...s, t: 0 });
            if (k !== last) { last = k; if (wd.__s.length < 300) wd.__s.push(s); }
          }
        } catch { /* page tearing down */ }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }, lang);
    const page = await ctx.newPage();
    await installSyntheticSocket(page, { startDelayMs: delay, priceOverride: (sym) => (sym === 'BTCUSDT' ? pval : undefined) });
    /* every other way the price can reach the page: the exchanges' REST reads, and the app's own price reads (MarketProvider: /api/proxy, /api/market/price-backup, /api/coinbase-price), all held back by the same time */
    await page.route((u) => /binance\.com|bybit\.com|coinbase\.com/.test(u.hostname) || /^\/api\/(proxy|market\/price-backup|coinbase-price)/.test(u.pathname), async (route) => { if (route.request().method() !== 'GET') return route.continue(); await new Promise((r) => setTimeout(r, delay)); await route.continue().catch(() => {}); });
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('.arena-head-price').first().waitFor({ state: 'attached', timeout: delay + 30_000 });
      await page.waitForTimeout(3000);
      const out = await page.evaluate(() => { const wd = window as unknown as { __s: Snap[]; __ls: number[] }; return { s: wd.__s, cls: Math.round(wd.__ls.reduce((a, b) => a + b, 0) * 1000) / 1000 }; });
      const firstPrice = out.s.findIndex((x) => x.price);
      expect(firstPrice, 'the price never showed in the head').toBeGreaterThan(0);
      const before = out.s[firstPrice - 1], after = out.s[out.s.length - 1];
      const priceAt = out.s[firstPrice].t;
      console.log(`[HEADLATE] ${lang} ${w} ${delay} ${pname}: ${JSON.stringify({ cls: out.cls, priceAt, before, after, snaps: out.s.length })}`);
      expect(priceAt, `the price showed at ${priceAt} ms, before the stub's ${delay} ms: the stub did not hold it back`).toBeGreaterThanOrEqual(delay * 0.7);
      expect(after.hfit, `the head's data-hfit changed when the price landed: "${before.hfit}" to "${after.hfit}"`).toBe(before.hfit);
      expect(Math.abs(after.vl - before.vl) + Math.abs(after.vt - before.vt) + Math.abs(after.vw - before.vw), `the verdict bar moved or resized when the price landed (before left ${before.vl} top ${before.vt} width ${before.vw}; after ${after.vl} ${after.vt} ${after.vw})`).toBeLessThanOrEqual(3);
      expect(Math.abs(after.hh - before.hh), `the head changed height when the price landed (${before.hh} to ${after.hh})`).toBeLessThanOrEqual(1);
      if (before.wsTop >= 0 && after.wsTop >= 0) expect(Math.abs(after.wsTop - before.wsTop), `the workspace moved when the price landed (top ${before.wsTop} to ${after.wsTop})`).toBeLessThanOrEqual(1);
      expect(out.cls, 'total layout shift').toBeLessThan(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });
}
