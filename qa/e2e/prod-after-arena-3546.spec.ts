/* THE NEW ARENA ON THE LIVE SITE, AFTER THE v2026.12.24 DEPLOY (PM, 2026-12-24): the verdict row without scrolling, the phone tabs, the chart size handle, the History rows.
 * READ-ONLY: page loads, signed out, nothing typed, nothing sent; the one interaction is a tab tap and a drag of the chart's size handle, which change this browser's own display only. No AI read.
 * One line per cell:   [AFTERARENA] <width>x<height> <theme>: {json}
 *   verdict   the verdict row's top and bottom, the window height and the top of the bottom bar: fully on the first screen = bottom is above both
 *   tabs      every tab (id, text, visible)
 *   handle    the chart size handle: drawn?, chart height before and after a 80 px drag down
 *   history   History opened with 3 seeded session rows (sessionStorage, this browser only): row count and the first words shown
 *   sideways  page width minus window width; consoleErrors  count of page errors (the refused Binance connection excluded)
 * Asserts nothing: it is read by a person.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=prod-after-arena-3546 -f base_url=https://liquidity-hq.com -f project=desktop */
import { test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL)');

const CELLS = [{ w: 390, h: 844, theme: 'dark' }, { w: 390, h: 844, theme: 'light' }, { w: 981, h: 800, theme: 'dark' }, { w: 1280, h: 900, theme: 'dark' }, { w: 1280, h: 900, theme: 'light' }];

test.describe.configure({ mode: 'default', retries: 0 });

for (const c of CELLS) {
  test(`after ${c.w}x${c.h} ${c.theme}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(150_000);
    const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, colorScheme: c.theme as 'dark' | 'light' });
    await ctx.addInitScript((theme) => {
      try { localStorage.setItem('theme', theme as string); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); sessionStorage.setItem('arena-session-history-v1', JSON.stringify([{ signal: 'LONG', confidence: 70, coin: 'BTC', time: '12:00' }, { signal: 'SHORT', confidence: 62, coin: 'ETH', time: '12:05' }, { signal: 'WAIT', confidence: 50, coin: 'SOL', time: '12:10' }])); } catch { /* private */ }
    }, c.theme);
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/binance|WebSocket|ERR_/i.test(m.text())) errs.push(m.text().slice(0, 100)); });
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
    try {
      const resp = await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(6000);
      const verdict = await page.evaluate(() => {
        const v = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement | null;
        if (!v) return { present: false };
        const r = v.getBoundingClientRect();
        let barTop = innerHeight;
        for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const cs = getComputedStyle(e); if (cs.position !== 'fixed') continue; const b = e.getBoundingClientRect(); if (b.width >= innerWidth * 0.9 && b.height > 30 && b.height < 120 && b.bottom >= innerHeight - 4) barTop = Math.min(barTop, b.top); }
        return { present: true, top: Math.round(r.top), bottom: Math.round(r.bottom), windowH: innerHeight, barTop: Math.round(barTop), fullyOnFirstScreen: r.bottom <= Math.min(innerHeight, barTop) && r.top >= 0 };
      });
      const tabs = await page.locator('[data-testid="arena-tabs"] [role="tab"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.getAttribute('data-arena-tab'), t: (e.textContent ?? '').trim().slice(0, 14), vis: r.width > 0 && r.height > 0 }; }));
      const chartH = () => page.evaluate(() => { const e = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().height) : -1; });
      const handle = page.locator('.klc-resize-handle').first();
      const handleDrawn = await handle.isVisible().catch(() => false);
      const before = await chartH();
      let after = before;
      if (handleDrawn) { const b = await handle.boundingBox(); if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 80, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(800); after = await chartH(); } }
      let history: unknown = { opened: false };
      const histTab = page.locator('[data-testid="arena-tabs"] [data-arena-tab="history"]').first();
      const histByRole = page.getByRole('tab', { name: /history/i }).first();
      const target = (await histTab.isVisible().catch(() => false)) ? histTab : histByRole;
      if (await target.isVisible().catch(() => false)) {
        await target.click({ timeout: 8000 }).catch(() => {}); await page.waitForTimeout(1200);
        history = await page.evaluate(() => { const rows = Array.from(document.querySelectorAll('.arena-hist-item, [data-testid^="history-item"]')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }); const host = document.querySelector('[data-arena-part="session-history"], [data-testid="arena-history-empty"]') as HTMLElement | null; return { opened: true, rows: rows.length, first: rows[0] ? (rows[0] as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 70) : null, hostText: host ? host.innerText.replace(/\s+/g, ' ').slice(0, 90) : null }; });
      }
      const sideways = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth));
      console.log(`[AFTERARENA] ${c.w}x${c.h} ${c.theme}: ${JSON.stringify({ status: resp?.status(), verdict, tabs, handle: { drawn: handleDrawn, chartBefore: before, chartAfter: after }, history, sideways, consoleErrors: errs.slice(0, 4) })}`);
    } finally { await ctx.close().catch(() => {}); }
    await new Promise((r) => setTimeout(r, 1500));
  });
}
